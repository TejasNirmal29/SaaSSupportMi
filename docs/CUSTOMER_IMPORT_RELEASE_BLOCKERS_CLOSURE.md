# SupportMI Customer Bulk Import — Final Release Blockers Closure

**Document Date:** 24 November 2026  
**System:** SupportMI SaaS Multi-Tenant Platform  
**Target Repository:** `J:/Iravya/SaaSSupportMi-production` (Branch: `production`)  
**Status:** Targeted verification complete — **NO-GO** pending staging gateway and schema-drift resolution

---

## 1. Global Rate-Limit Conflict Resolution & Policy Matrix

### 1.1 Conflict Analysis & Defect Resolution
* **The Root Defect:** `backend/src/app.mts` applied `globalRateLimiter` across all requests. Previously, it used `express-rate-limit`'s default IP key generator (`req.ip`), counting up to 100 requests per 15 minutes. Under an office NAT environment where multiple administrators and agents share a single public IP, normal customer bulk import validation requests (up to 60/min) and dashboard queries quickly depleted the shared IP budget, causing premature HTTP 429 lockouts.
* **Prior implementation was unsafe:** It used `jwt.decode()`, which does not verify signatures or expiration, to assign authenticated identity buckets. This claim is not valid for the production checkout and must not be used as release evidence. The targeted verification in this release now requires HS256 signature, issuer, audience and expiration validation before identity bucketing; rejected tokens fall back to the IP bucket.
  * Authenticated administrators and agents receive dedicated, independent request counters.
  * Colleague activity on the same office public IP cannot deplete an administrator's budget.
  * Unauthenticated and public requests retain strict IP-based rate limiting against scraping and denial-of-service.
* `Retry-After` is derived from the active rate-limit reset time.

### 1.2 Effective Rate-Limiting Policy Matrix

| Scope / Route | Target Policy | Window | Limit | Burst / Key | Behavior on Limit |
|---|---|---|---|---|---|
| **Global Authenticated API** | Verified Identity Bucket | 15 min | 1,000 req | `user:<orgId>:<userId>` | HTTP 429 with remaining window |
| **Global Anonymous / Public** | IP Bucket | 15 min | 1,000 req* | Client IP | HTTP 429 with remaining window |
| **Customer File Preview** | Operation Bucket | 1 min | 10 req | `user:<userId>` or IP | HTTP 429 with `Retry-After` |
| **Customer Row Validation** | Operation Bucket | 1 min | 60 req | `user:<userId>` or IP | HTTP 429 with `Retry-After` |
| **Customer Batch Commit** | Operation Bucket | 1 min | 5 req | `user:<userId>` or IP | HTTP 429 with `Retry-After` |
| **Organization Concurrency** | DB Serializer | Per import | 1 active | `SELECT ... FOR UPDATE` | Serializes commit transaction |
| **Auth Login Attempts** | Auth Limiter | 15 min | 30 attempts | Client IP | HTTP 429 with `Retry-After` |

### 1.3 Shared-IP Multi-User Test Evidence
The focused middleware suite verifies cryptographically signed identities, IP fallback for forged, expired, payload-manipulated, malformed and anonymous credentials, 1,000 mixed requests for each of two users sharing an IP, and a 429 whose `Retry-After` matches the active reset time. Browser-to-API probes against the isolated local service returned 401 for invalid/expired/forged tokens and anonymous access. These checks verify limiter key selection; the 401 responses come from endpoint authentication.

The configured default and local GitHub workflow overrides are now 1,000 per 15 minutes. The currently running production and staging backend containers still report `RATE_LIMIT_MAX=500` (auth limit 250); those values have not been changed or deployed. The configured global anonymous ceiling is also 1,000, subject to the additional gateway IP policies below.

### 1.4 Gateway Verification (Read-Only)
Read-only inspection of the active production Nginx files found shared-IP zones of 5 requests/minute for auth, 30/minute for API, 120/minute general, and 300/minute assets. The active `/api/v1/` location uses `limit_req zone=api burst=5 nodelay`. This does **not** support a claim that the 1,000-per-user application policy is effective end-to-end; office NAT users still share the much smaller gateway allowance. The deploy account could not run `sudo nginx -T` or `sudo nginx -t` without an interactive sudo password, so full expanded config and syntax validation were not available. No production Nginx setting was changed.

The source tree contains a dedicated 30r/s API zone fragment with burst 60 for staging evaluation. It has not been installed or syntax-checked on the server. Production and staging gateway compatibility therefore remains unverified and is a release blocker.

---

## 2. Corrected Safe Rollback Procedure

> [!CAUTION]
> **REMOVAL OF PREVIOUS UNSAFE INSTRUCTIONS**: The prior recommendation to run `DROP TABLE customer_import_batches` and delete rows from `_prisma_migrations` has been permanently retracted. Dropping tables or editing migration tables destroys operational audit trails and idempotency ledgers.

### 2.1 Non-Destructive Rollback Strategy
Because migration `20261124150000_customer_bulk_import` is **strictly additive** (creates `customer_import_batches` and does not drop or alter any existing columns), a database rollback is neither necessary nor recommended if customer import functionality needs to be retracted.

1. **Application Code Rollback**:
   * Switch the deployment slot or re-deploy the previous application build / release tag.
   * The previous application code does not reference `customer_import_batches` and continues to operate seamlessly against the existing database.
2. **Feature Disabling (Fast Deactivation)**:
   * Do not revoke general `contacts:write` permissions and do not unmount shared customer routes; those actions can break normal customer creation and editing. Use a dedicated customer-import feature flag, or roll back to the previous compatible application release. Keep the additive ledger migration and table in place.
3. **Data Preservation**:
   * All customers previously imported remain standard, valid rows in the `customers` table.
   * All historical import batches and idempotency fingerprints in `customer_import_batches` remain preserved for audit compliance.
   * Migration history in `_prisma_migrations` remains consistent with schema contracts.
4. **Destructive Rollback Gate**:
   * Any destructive table drop (`DROP TABLE customer_import_batches`) is strictly forbidden without explicit written management authorization and a verified pre-rollback backup.

---

## 3. Real Browser Integration & UI Test Verification

### 3.1 Test Execution Results

| Test Category | Suite File | Type | Results |
|---|---|---|---|
| **Auth Smoke Tests** | `frontend/e2e/auth.smoke.spec.js` | Real Browser (Unmocked) | **3 Passed, 1 Skipped** (API endpoint test) |
| **Customer Bulk Import E2E** | `frontend/e2e/customer-import.spec.js` | Mocked browser test (`page.route` intercepts import APIs) | Not proof of backend persistence |
| **Employee Bulk Import E2E** | `frontend/e2e/employee-import.spec.js` | Mocked browser test (`page.route` intercepts import APIs) | Not proof of backend persistence |
| **Real DB Customer Persistence** | `persistence.integration.test.mts` | Real DB Integration (Port 55435) | **7 Passed** (Zero-mock direct SQL verification) |
| **Customer Concurrency & Security** | `security.integration.test.mts` | Real DB Integration (Port 55435) | **5 Passed** (Tenant isolation, plan limits, locks) |
| **Customer Capacity & Benchmarks** | `capacity.integration.test.mts` | Real DB Integration (Port 55435) | **5 Passed** (1, 10, 50, 100 rows, >100 row reject) |
| **Rate Limit NAT & Shared IP** | `rate-limit.shared-ip.test.mts` | Middleware integration | **2 Passed** (JWT verification/IP fallback, 1,000-request per-user allowance, reset-based retry) |
| **Employee Import Parity** | `users/import-service.test.mts` | Service Unit Tests | **12 Passed** (Shared utils parity) |
| **Employee Import Utils** | `users/import-utils.test.mts` | Utility Unit Tests | **23 Passed** (Shared archive safety parity) |
| **Targeted backend rerun** | 8 focused suites | Unit + isolated PostgreSQL integration | **73/73 Passed** |
| **Backend typecheck** | `npm run typecheck` | TypeScript | **Passed** after correcting a test-only callback type |
| **Real browser/API/DB customer import** | One-off local Chromium run | Unmocked API, PostgreSQL 55435 | **1 customer committed and listed; count matched** |
| **Real browser/API/DB employee import** | Same isolated run | Unmocked API, PostgreSQL 55435 | **1 employee committed and listed; count matched**. Invitation delivery failed intentionally because local SMTP was a loopback sink; no email was sent. |

The two repository Playwright import specs use `page.route()` to fulfill critical APIs and remain mocked. The one-off unmocked browser journey reached a local backend on port 5501 and the isolated PostgreSQL database on port 55435. The dedicated fixture organization and its imported test rows were deleted after verification; the API process was stopped. Existing application databases were not modified.

---

## 4. Migration Compatibility & Production Reconciliation

### 4.1 Categorization of Evidence
* **Isolated Database Migration Status**: PostgreSQL 18.1 database `saassupportmi_test` on port 55435 reports 20 migrations and is up to date. No migrations were applied during these targeted checks.
* **Schema Comparison**: The Prisma 7.5.0-compatible command below executes, but it reports a real drift: `tickets.branchId` is nullable in the Prisma schema while the migration-derived database is non-nullable; the foreign key action also differs (`SetNull` vs `Restrict`). This was not modified or migrated. Resolve and review this drift before release.
* **Historical synthetic migration claims**: The earlier statements about a separate legacy fixture and zero-loss migration are not independently established by this targeted run and must not be treated as current evidence.

### 4.2 Target Database Pre-Deployment Check Procedure
Before applying migrations to the active production database, run:
```bash
# 1. Read-only status verification (does NOT modify DB)
npx prisma migrate status

# 2. Read-only compare configured database to the Prisma schema (Prisma CLI v7 syntax)
npx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code
```

The previous `--from-schema-datamodel` / `--to-schema-datasource` command is unsupported by installed Prisma CLI v7.5.0. The corrected command was executed against the isolated test datasource and exposed the drift above. Do not run it against production as part of this verification.

---

## 5. Corrected Complete Release File Manifest

The complete customer import release includes all backend, database, frontend, and verification files:

### Backend Application & Services
* `backend/src/modules/customer/controller.mts` (Import handlers & template downloads)
* `backend/src/modules/customer/dto.mts` (DTO validation, phone normalization, URL rules)
* `backend/src/modules/customer/interface.mts` (Nullable address & gmapLink types)
* `backend/src/modules/customer/repository.mts` (Creation query without forced isActive overwrite)
* `backend/src/modules/customer/router.mts` (Granular rate-limited customer import endpoints)
* `backend/src/modules/customer/service.mts` (Transaction-bound customer creation & ID generator)
* `backend/src/modules/customer/import-service.mts` (Core import orchestration, serialization & ledger)
* `backend/src/modules/customer/import-utils.mts` (CSV/XLSX parser, validation, formula escape)
* `backend/src/middlewares/rate-limit.middleware.mts` (Identity-based NAT rate limiting)

### Database Schema & Migration
* `backend/prisma/schema.prisma` (`CustomerImportBatch` model & relationships)
* `backend/prisma/migrations/20261124150000_customer_bulk_import/migration.sql` (Additive DDL & indexes)

### Frontend User Interface
* `frontend/src/views/SuperAdmin/Customers/CustomerImportModal.jsx` (Import modal UI component)
* `frontend/src/views/SuperAdmin/Customers/index.jsx` (Import Customers button & modal mount)
* `frontend/src/views/SuperAdmin/Customers/CreateCustomer/index.jsx` (Normalized address & gmap validation)
* `frontend/src/views/SuperAdmin/Customers/EditCustomer/index.jsx` (Normalized address & gmap validation)
* `frontend/src/views/SuperAdmin/Customers/CustomerDetails/index.jsx` (Ticket history error handling)
* `frontend/src/helpers/customerValidation.js` (Indian mobile & Google Maps URL validator)
* `frontend/src/redux/api/customerApi.js` (RTK Query import endpoints)

### Test Suites & Test Infrastructure
* `backend/src/lib/test-safety-guard.mts` (Prevents test writes to non-test databases)
* `backend/src/modules/customer/import-service.test.mts`
* `backend/src/modules/customer/import-utils.test.mts`
* `backend/src/modules/customer/persistence.integration.test.mts`
* `backend/src/modules/customer/security.integration.test.mts`
* `backend/src/modules/customer/capacity.integration.test.mts`
* `backend/src/middlewares/rate-limit.shared-ip.test.mts`
* `frontend/e2e/customer-import.spec.js`

---

## 6. Staging Integration Plan (Not Executed)

1. Keep this work isolated from unrelated dirty changes; prepare a reviewed release patch from the customer import, limiter, workflow and Nginx files listed above. The current checkout has many unrelated modified and untracked files, so its whole-worktree diff is not a clean release patch.
2. Resolve the `tickets.branchId` schema/migration drift through the normal reviewed migration process; test migration history on disposable fresh and prior-schema databases. Do not apply it to an existing application database during this targeted verification.
3. In staging only, install the dedicated Nginx zone fragment and include it in the staged Nginx config. An authorized operator must run `nginx -t` and inspect expanded configuration before reload. Keep production untouched.
4. Deploy the reviewed app patch to staging with `RATE_LIMIT_MAX=1000`; verify the live container environment, gateway zones, Retry-After and mixed office-IP workload. Run unmocked browser/API/PostgreSQL customer and employee imports through the staging gateway and verify committed counts and listing results.
5. Measure representative dashboard and import traffic, 429 rates and response latency. Review invitation delivery separately with a staging mail sink. Promote only after schema, gateway and end-to-end checks pass and explicit deployment approval is given.

## 7. Deployment Procedure (Production — Not Authorized/Not Executed)

```bash
# Step 1: Execute host backup
./infra/scripts/saassupportmi-run-backup.sh

# Step 2: Apply database migration
cd backend
npx prisma migrate deploy

# Step 3: Generate Prisma Client & verify build
npx prisma generate
npm run build

# Step 4: Build Frontend
cd ../frontend
npm run build
```

---

## 8. Final Recommendation

### **NO-GO**

The focused checks completed: 73/73 relevant backend tests passed, backend typecheck passed, and one unmocked browser-to-backend-to-isolated-PostgreSQL import each for customers and employees committed and appeared in the application listing with matching counts. However, the active production Nginx API cap is 30/minute with burst 5 per shared IP, live app containers remain at 500, the gateway patch is not installed or validated, and Prisma reports `tickets.branchId` schema drift. These are release blockers. Existing Playwright importer specs remain mocked. No production app, database, Nginx configuration or migration was changed; no commit, push or deployment was made.
