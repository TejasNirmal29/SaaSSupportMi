# SupportMI CI/CD and Production Integrity Closure

**Review date:** 2026-11-25
**Repository:** `J:\Iravya\SaaSSupportMi-production`
**Validation branch:** `codex/supportmi-ci-integrity-d214`
**Validation base:** `d214b2cf6f93e38a1ad4c85593a605c538846d05` (`origin/production` at inspection)

## Executive result

The confirmed CI failures were environment failures: backend integration jobs had no disposable PostgreSQL service/configuration, and the browser acceptance jobs attempted live API calls without starting the API. In the newest reported run, 17 browser tests passed, two were skipped, and two failed with `ECONNREFUSED` at `127.0.0.1:5000`. The deployment workflow was independent from the general CI workflow, so a deployment could succeed while that CI run failed. The d214 deployment run completed before these fixes and is not a deployment of this branch.

The validation branch provisions isolated PostgreSQL and Mailpit services, migrates and seeds them, runs backend unit/integration tests, builds and starts the API, runs frontend tests/build and browser tests, verifies the migration tree inside a Docker-built backend image, and requires the test job before production deployment. Workflow runs are scoped to the triggering commit. A production-branch-head check prevents an older queued release from deploying after a newer production commit.

Hosted GitHub Actions run [45562373513](https://github.com/TejasNirmal29/SaaSSupportMi/actions/runs/45562373513) completed successfully on commit `9d23bf83a1317c6ff4fcdf60a2c1815d877ad98b`: backend unit (118), backend integration (58), frontend unit (14), Playwright (21), typecheck, builds, migrations and Docker image packaging all passed. The backend image check confirmed all 20 repository migrations. Browser evidence uploaded as artifact `playwright-evidence-45562373513`. The run emitted a non-failing annotation that pinned v4 actions are running under Node.js 24 due to the runner's Node.js 20 deprecation.

The exact final source/documentation head `604181482694f7962bcad254fd923ab39a31df00` also passed [CI run 45562939390](https://github.com/TejasNirmal29/SaaSSupportMi/actions/runs/45562939390). The deploy workflow was manually dispatched on that validation branch in [run 45562951945](https://github.com/TejasNirmal29/SaaSSupportMi/actions/runs/45562951945): its required test job passed, while production image-build and deploy jobs were skipped because the ref was not `production`.

Local verification also passed: 118 backend unit tests, 58 backend integration tests, 14 frontend unit tests, all 21 Playwright tests, type checks, builds, and a fresh 20-migration database.

**Production recommendation: NO-GO for a release from this branch.** First obtain a successful hosted validation run, operator-authorized sanitized Nginx effective configuration and proxy-chain review, and complete the outstanding broader acceptance items below. No production files, database, containers, or configuration were changed by this work.

## 1. Workflow and CI audit

| Workflow | Previous behavior observed at d214 | Correction |
|---|---|---|
| `.github/workflows/ci.yml` backend | Unit/type checks could run without a database; integration suites depended on local-only PostgreSQL at port 55435 and local `.env` state. | PostgreSQL 16 service with health check, disposable credentials, explicit test URLs, Prisma generate/validate/migrate/seed, typecheck, unit tests, integration tests and a Docker-built image migration-tree comparison. |
| `.github/workflows/ci.yml` frontend | Live acceptance tests called port 5000 without an API/database process. | Independent disposable PostgreSQL and Mailpit services; migrations and synthetic fixture setup; built API startup with readiness and DB-health checks; frontend unit/build and Playwright against the same API URL; cleanup and artifacts. |
| `.github/workflows/deploy.yml` | Deployment test job did not provision integration/browser infrastructure; production deployment was not gated on the separate CI workflow. | The deploy workflow now runs its own mandatory backend, integration, frontend, Playwright, migration packaging and build gates; production build/deploy needs the successful test job. Its test job can also be manually dispatched on a validation branch, where production build/deploy jobs remain skipped. Exact event SHA is checked out. |

Both workflows have bounded job timeouts. The deploy workflow uses concurrency protection and rejects deployment when the event SHA is no longer the production branch head. There is no `continue-on-error` on mandatory checks. CI now runs on branches to support a temporary non-deploying validation branch; deployment remains limited to `production`.

GitHub Actions evidence reviewed:

- [Run 45544023604](https://github.com/TejasNirmal29/SaaSSupportMi/actions/runs/45544023604) — earlier failing deployment verification.
- [Run 45544541690](https://github.com/TejasNirmal29/SaaSSupportMi/actions/runs/45544541690) — CI failure for the 8ab-era source.
- [Run 45544541811](https://github.com/TejasNirmal29/SaaSSupportMi/actions/runs/45544541811) — 8ab-era deployment succeeded independently of the failed CI run.
- [Run 45554381247](https://github.com/TejasNirmal29/SaaSSupportMi/actions/runs/45554381247) — d214 CI: 17 passed, 2 skipped, 2 failed; both failures were API `ECONNREFUSED`.
- [Run 45554381047](https://github.com/TejasNirmal29/SaaSSupportMi/actions/runs/45554381047) — d214 deployment succeeded before this branch’s changes; it does not validate this branch.

## 2. Database and test safety

Backend integration tests now use `backend/vitest.integration.config.ts` and require explicit `TEST_DATABASE_URL`. The safety guard rejects missing URLs, non-local targets, database names without a test marker, and database users without a test marker. `DATABASE_URL` must match the approved test URL for Playwright fixture setup/cleanup. There is no fallback to development or production configuration, and diagnostics avoid printing the URL.

GitHub jobs use disposable PostgreSQL 16 databases, user `test_admin`, and a CI-only password. The service health check runs before steps. The jobs generate the Prisma client, validate the schema, deploy migrations, seed CI-only accounts, and then run tests. The browser jobs create a run-scoped synthetic organization and related records. Cleanup requires the exact `ci-e2e-` organization slug and the same explicit test database URL; it does not perform broad table cleanup. Suite fixtures use unique synthetic identifiers. Test mode disables SQL query logging.

The local Windows run used the existing isolated instance at port 55435 (`saassupportmi_test`, `test_admin`). Identity was queried and checked before mutation. A separate disposable migration-verification database, `saassupportmi_ci_migrate_test`, was created in that same isolated test instance. Both were distinct from production. The exact Playwright fixture organization created for the final local acceptance run was removed by the guarded cleanup script. The existing `test_pgdata_55435` directory was preserved.

## 3. Test and build results

| Check | Result |
|---|---:|
| Backend unit | 19 files passed; 118 tests passed |
| Backend integration | 8 files passed; 58 tests passed; 0 skipped |
| Frontend unit | 4 files passed; 14 tests passed |
| Playwright | 21 passed; 0 failed; 0 skipped |
| Backend TypeScript check | Passed |
| Backend production build | Passed |
| Frontend production build | Passed |
| Frontend lint | Passed; 0 errors and 19 existing warnings outside the edited E2E code |
| Prisma validation | Passed |
| Fresh isolated database migration | 20 applied; status up to date |
| Fresh database Prisma schema diff | No difference detected |
| Workflow YAML syntax | Both updated workflows parsed successfully |
| `git diff --check` | Passed after whitespace correction |

The Docker image packaging check is configured in CI but could not be executed locally because the local Docker daemon was unavailable. It compares sorted migration directory names in the built runtime image with the repository list and fails on any mismatch. The hosted validation run must provide its first execution evidence.

The integration suite emitted a `pg` concurrent-query deprecation warning; it did not fail tests. Test email assertions used the test transport/mocks. Mailpit is provisioned for browser/deployment test jobs; an actual hosted Mailpit-backed notification assertion remains to be confirmed by the CI run. No email was sent to a customer.

Playwright previously skipped two tests because their live prerequisites were absent. With the explicit API and synthetic fixture setup, the current local browser run executed all 21 tests with zero skips. The GitHub branch run must confirm the same behavior on Linux.

## 4. Browser coverage and evidence

The reports live test now authenticates as a synthetic administrator, validates report totals and filters, and parses actual CSV downloads for overview, user and customer performance/detail paths, including branch filtering. This is focused evidence, not verification of all ten Excel/CSV export types. Reports benchmarks at 100, 1,000 and 10,000 tickets remain outstanding.

Local screenshots captured from the synthetic browser run are in `docs/SUPPORTMI_CI_CD_EVIDENCE/`:

- `service-catalog-consolidation-settings.png`
- `service-catalog-consolidation-management.png`
- `service-catalog-consolidation-mobile.png`
- `reports-live.png`

The modified browser tests use real synthetic login credentials and a valid employee identity for authorization checks rather than a fabricated/expired token. Anonymous/invalid-authentication checks remain separate from employee authorization checks. The full role matrix and every acceptance item in the larger application plan have not yet been completed.

## 5. Rate-limit observation

Local backend startup exposed `express-rate-limit` IPv6 key-generator validation warnings in the customer import routes. The fallback IP key generator now uses the library’s IPv6-safe helper; authenticated keys include verified organization and user identity. The backend was rebuilt and started successfully without those warnings. This is a focused startup/configuration validation, not a full live proxy-chain or distributed Redis rate-limit audit.

## 6. Migration packaging comparison

The user-reported discrepancy (20 migrations in the migration container, 18 in the active backend) could not be reproduced against the current production release inspected on 2026-11-25. Repository, active backend slot B, migration image and production migration history each contain the same 20 migration names. The migration container and active backend use the same image digest. The production schema diff against the checked-out expected Prisma schema was empty. All recorded production migration checksums matched repository checksums after normalizing line endings.

| Migration | Repository | Migration image | Active backend B | Production DB | Checksum |
|---|---|---|---|---|---|
| `20260727120000_init` | Present | Present | Present | Applied, complete | Match |
| `20260806120000_branches_and_branch_visibility` | Present | Present | Present | Applied, complete | Match |
| `20260806140000_branch_memberships` | Present | Present | Present | Applied, complete | Match |
| `20260806150000_backfill_hq_and_memberships` | Present | Present | Present | Applied, complete | Match |
| `20261028100000_plan_monthly_quotas_and_entitlements` | Present | Present | Present | Applied, complete | Match |
| `20261029100000_razorpay_organization_subscriptions` | Present | Present | Present | Applied, complete | Match |
| `20261029113000_public_plan_signup` | Present | Present | Present | Applied, complete | Match |
| `20261029140000_plan_billing_currency_and_enterprise_quotes` | Present | Present | Present | Applied, complete | Match |
| `20261030100000_subscription_lifecycle_parity` | Present | Present | Present | Applied, complete | Match |
| `20261030120000_subscription_gst` | Present | Present | Present | Applied, complete | Match |
| `20261101110000_enterprise_plan_offers` | Present | Present | Present | Applied, complete | Match |
| `20261101120000_enterprise_offer_idempotency` | Present | Present | Present | Applied, complete | Match |
| `20261101130000_enterprise_quote_admin_notifications` | Present | Present | Present | Applied, complete | Match |
| `20261101140000_enterprise_offer_request_hash` | Present | Present | Present | Applied, complete | Match |
| `20261101150000_fix_subscription_gst_columns` | Present | Present | Present | Applied, complete | Match |
| `20261101160000_supportmi_annual_base_prices` | Present | Present | Present | Applied, complete | Match |
| `20261102063319_sync_schema_contract` | Present | Present | Present | Applied, complete | Match |
| `20261104100000_branch_scope_hardening` | Present | Present | Present | Applied, complete | Match |
| `20261124120000_employee_import_activation` | Present | Present | Present | Applied, complete | Match |
| `20261124150000_customer_bulk_import` | Present | Present | Present | Applied, complete | Match |

The historically cited two missing migrations therefore cannot be identified from current evidence; the 18-count may have referred to an older/stale image or observation, but that cause is unproven. No historical migration was modified, no production migration record was changed, and no production migration was applied by this work.

Schema checks specifically compared the current expected schema with the production database and found no Prisma schema diff. This confirms the current aggregate schema, while not replacing a separate semantic review of every constraint named in the request (ticket `branchId` nullability, foreign-key actions, customer import ledger, assignment/category relationships, report/SLA fields, indexes). Fresh database migration application did succeed for all 20 migrations.

## 7. Production provenance and Nginx

At inspection, the d214 deployment run created and activated blue/green slot B. Backend and migration container images had the same observed digest (`sha256:c01c55d4a06fad5d5b94405fc9541c53227111706a0280831c193e6a155fc6c2`) and the current containers exposed 20 migration directories. Existing backend/frontend image labels did not expose a source revision, so the active image’s exact commit cannot be cryptographically established from OCI metadata alone. The successful d214 GitHub deployment and container creation timeline correlate the observed deployment to d214 but are not a substitute for immutable image revision metadata.

The deploy build now labels backend and frontend images with `org.opencontainers.image.revision` (event commit SHA) and `org.opencontainers.image.created`. Future releases can be correlated by SHA and timestamp, subject to the deploy workflow’s successful run and digest capture.

`nginx -t` passed in the reviewed deployment evidence, which validates syntax only. An authorized sanitized effective `nginx -T` could not be obtained because `sudo -n` required operator authentication. Therefore active `limit_req_zone`/`limit_req`, real-IP/Cloudflare trust, origin exposure, routing, timeout and upload settings remain unverified. The previously reported shared 30 requests/minute with burst 5 rule and its effect on office-NAT users are not confirmed. Do not treat this as a passed release gate.

## 8. Broader acceptance still outstanding

This work repairs the CI infrastructure and runs its focused suites; it does not claim completion of the full application acceptance matrix. Remaining work includes:

- Full 10-type Excel/CSV report export verification and the 100/1,000/10,000-ticket benchmark matrix.
- Full SLA lifecycle, timezone boundaries, reassignment and dashboard/report consistency verification without inventing SLA rules.
- Complete ticket assignment/eligibility/branch restriction and customer/employee CRUD/import/duplicate/persistence acceptance matrix.
- Comprehensive notification event coverage against the CI Mailpit API; no external customer email was sent.
- Operator-authorized effective Nginx/proxy configuration review.
- Hosted validation branch CI run and artifact review.
- Runtime evidence of the next built image revisions before any deployment.

Razorpay/payment code was not changed. Payment/webhook end-to-end workflows were not re-exercised as part of these CI corrections.

## 9. Changed files

The scoped tracked changes are in:

- `.github/workflows/ci.yml`, `.github/workflows/deploy.yml`
- Backend package/test config, Prisma/test safety, customer rate-limiter configuration, and the seven requested backend integration suites.
- Frontend Playwright configuration, live acceptance specs and shared synthetic auth helper.
- `scripts/ci/start-playwright-api.sh`
- `backend/prisma/seed-playwright.mts`, `backend/prisma/cleanup-playwright.mts`
- `docs/SUPPORTMI_CI_CD_EVIDENCE/*`

No schema or migration file, payment code, production data, or staging checkout was changed. The unrelated untracked `docs/SUPPORTMI_PRODUCTION_DEPLOYMENT_FINAL_REPORT.md` and local `test_pgdata_55435/` are intentionally excluded.

## 10. Release, rollback and remaining gates

The intended next step is to push this scoped branch and inspect its CI run. The branch is non-deploying because production deployment only triggers from `production`. Do not merge or push to production until the hosted gates pass and remaining operational gates are resolved.

The change contains no database schema migration. For source rollback, revert the eventual validation commit or restore the prior workflow/scripts from the parent revision; no data rollback is required. If a later authorized release is deployed, use the existing blue/green rollback procedure and the previously active image digests, verified with the deployment operator. No production rollback was performed or is warranted by this branch alone.

**Final feature-level recommendation: NO-GO for production deployment at this point.** Local checks are complete and pass, but the hosted run has not yet run on this branch, Nginx effective configuration is unavailable, exact current image revision metadata is absent, and the broader acceptance items above remain unverified. No production deployment was initiated.
