# SupportMI Customer Bulk Import — Independent Audit

**Audit date:** 24 November 2026  
**Scope:** Independent source review and safe local verification only. No production changes or deployment were made. The existing local application database was not written to.

## Executive summary

Customer bulk import is implemented in the `production` checkout and mounted in the Customers UI. The local browser runtime (Vite 5174 and API 5001) is also served from `J:/Iravya/SaaSSupportMi-production`, not the sibling `staging` checkout. The staging checkout does not contain the customer import implementation. Both checkouts have extensive pre-existing edits; the production checkout had 92 changed paths at audit start and the staging checkout 86. Those changes were preserved.

The initial implementation report was directionally accurate that persistence and real browser coverage were not verified, but overstated template correction re-import safety, idempotency across fresh keys, and the optional-field matrix. I found and fixed those code defects, plus repeated row-number ambiguity, unsafe URL user-info acceptance, and a manual address validation mismatch. Backend tests now pass 102/102, frontend unit tests 14/14, backend typecheck/build, Prisma validate/generate, customer-screen lint, and frontend production build pass.

**Release recommendation: NO-GO.** Five migration records reported by the application database have no corresponding migration files in either checkout or in available Git branch history. The new migration was not applied to the active application DB. A separate disposable PostgreSQL credential/configuration was not available; the active DB was left untouched. The critical browser test still uses mocked APIs. These conditions prevent independent proof of persistence, migration readiness, or full import completion.

## Checkout, runtime, and Git evidence

| Item | Verified evidence |
|---|---|
| Development/staging checkout | `J:/Iravya/SaaSSupportMi`, branch `staging`, HEAD `29177e330b7ac343d06fe8854a6ec56e4c6d75ab`; customer import implementation absent. |
| Implementation/local runtime checkout | `J:/Iravya/SaaSSupportMi-production`, branch `production`, HEAD `fe1c7251845fd5728324e50d89c918ab261b7536`; contains customer import. Vite 5174 and API 5001 process paths resolve here. |
| Remote heads | `main` and `production` both `fe1c7251845fd5728324e50d89c918ab261b7536`; `staging` is `5260c678866e93b721378de80a564a80eb12c65a`. |
| Working trees | Production checkout: 92 pre-existing changed paths at audit start. Staging checkout: 86. The audit preserved unrelated edits. |
| App datasource | API 5001 held established TCP sessions to local PostgreSQL port 5432. Its exact runtime connection configuration could not be inspected without exposing credentials. The staging `.env.development` points to `saassupportmi`; this was not used to make writes or migrations. |
| Environment | Production checkout has no backend `.env*` file. Frontend Vite uses `VITE_BASE_URL`; Vite process came from the production checkout. |

## Initial findings and closure status

| Severity | Finding | Evidence and disposition |
|---|---|---|
| P1 | Five historical migrations recorded in the local DB are absent from both checkouts and available Git history. | Names: `20260719200000_saas_tenancy`, `20260722120000_enterprise_rbac`, `20260723120000_plan_codes_and_audit`, `20260723140000_plan_catalog_features`, `20260723150000_plan_storage_mb_branches`. `git log --all -- <migration path>` returned no objects; `main`, `production`, and `staging` were checked. Do not reconstruct or resolve by guess. **Unresolved release blocker.** |
| P1 | Import ledger prevented retries only when the same modal-held key was reused. | `CustomerImportBatch` originally keyed by organization and UUID only; a refresh/new UUID bypassed replay detection. Added a tenant-scoped payload fingerprint, transaction-side repeat check, and explicit separate-batch confirmation. Migration extension not applied to any DB. |
| P1 | Real DB-backed customer import and unmocked complete browser journey are absent. | Prior Playwright test `frontend/e2e/customer-import.spec.js` mocks import API calls. Direct database access with a separate disposable credential was unavailable. No persistence/browser claims are made. |
| P1 | Current DB migration status cannot be reconciled safely from this session. | Source migration is pending per previous read-only `migrate status`; five history files are missing. Active DB was not modified. |
| P2 | Correction CSV escaped formula-leading data but re-import stored the escape apostrophe as customer data. | Fixed parser to recognize correction-report metadata, restore the protection prefix in data fields, and retain source row numbers. Regression test covers a formula-leading company name round trip. |
| P2 | Customer import DTO accepted repeated source row numbers. | Added server DTO uniqueness validation; regression test verifies rejection. |
| P2 | Google Maps validator accepted credentials embedded in allowed HTTPS URLs. | Added rejection for URL username/password; regression test covers it. |
| P2 | Manual create/edit allowed one-character office address while API required 2–300 characters. | UI validators now match the API's optional 2–300 character rule. |
| P2 | A shared 30/min limiter covers preview, every correction validation, and commit. | Router has one `customerImportLimiter` for all three routes. An administrator making repeated edits can receive 429 before the limit window clears. **Still needs traffic/performance verification and possible UI request reduction.** |
| P2 | Customer UI/API required-field matrix was inaccurately described as making contact conditional. | `CreateCustomerDto` requires company, city, contact name, Indian mobile, and email. Import reuses the same DTO. Report corrected below. |
| P3 | Earlier report described portal token as database-generated. | Schema uses Prisma `@default(cuid())`, so Prisma generates it. Portal is future/reserved: no customer portal login/invite/API routes were found. Imported/manual UI default is disabled. |
| P3 | Staging and runtime source trees diverge. | The feature is only in `SaaSSupportMi-production`; staging has separate commits and extensive changes. No sync or deploy performed. |

## Customer field matrix

Validation comes from `backend/src/modules/customer/dto.mts`, shared by manual create and import. Table lengths below reflect Zod source; the database migration/schema uses required columns for the primary customer fields and nullable address/map link.

| Display field | Internal field | Type and requiredness | Normalization / constraints | Import? |
|---|---|---|---|---|
| Company Name | `companyName` | string, required | trim; 2–100 chars; Unicode/punctuation accepted; no company-name unique constraint | Yes |
| City | `city` | string, required | trim; 2–100 chars | Yes |
| Office Address | `address` | nullable string, optional | blank maps to absent/null; trim; 2–300 chars if supplied; multiline accepted | Yes |
| Google Maps Link | `gmapLink` | nullable string, optional | blank maps to absent/null; max 2,048; HTTPS and allowlisted Google Maps hosts/paths; URL credentials now rejected; no fetch | Yes |
| Contact Person Name | `pocName` | string, required | trim; 2–100 chars | Yes |
| Mobile Number | `pocPhone` | string/number input, required | accepts Indian mobile; canonical ten digits beginning 6–9; spaces, punctuation, `+91`/`91` normalized; duplicate country codes invalid | Yes |
| Email Address | `pocEmail` | string, required | trim, lowercase, max 254, Zod email format | Yes |
| Customer status | `isActive` | Boolean, system default `true` | Admin edit/deactivate; not accepted in import | No |
| Customer identifier | `customerId` | string, generated | per-organization CUS counter, `CUS-0001` style; unique with organization | No |
| Organization ownership | `organizationId` | string, required/system-managed | exclusively from authenticated actor; per-tenant | No |
| Portal access token | `portalAccessToken` | string, Prisma `cuid()` default | unique token; not database-generated; never exposed by import | No |
| Portal enabled | `portalEnabled` | Boolean, default false | API accepts explicit admin value; create UI and import default false | No |
| IDs/timestamps/deletion metadata | system fields | generated/default/nullable | Prisma/database managed | No |

Customer model has no separate contact table or branch association. The primary contact is embedded in the customer row. Company name, contact email, and phone have no global uniqueness constraint. Customer identifier uniqueness is scoped to the organization.

## Customer management action matrix

| Action | Source verification | Status |
|---|---|---|
| Add | UI route and `POST /customers`; ORG_ADMIN + CONTACTS_WRITE | Implemented; not independently browser-exercised |
| Edit | UI route and `PATCH /customers/:id`; ownership check | Implemented; not independently browser-exercised |
| View | `GET /customers/:id`; tenant ownership enforced in service | Implemented; not independently browser-exercised |
| Delete/deactivate | soft delete route `DELETE /customers/:id`; ORG_ADMIN + CONTACTS_WRITE; checks open tickets | Implemented; not independently browser-exercised |
| Import | Customers list opens `CustomerImportModal`; admin/write permission; backend preview/validate/import routes | Implemented; mocked browser test only |
| Export | CSV, Excel, PDF routes; ORG_ADMIN + CONTACTS_READ | Implemented in source; no browser proof this audit |
| Search/filter/page | list DTO supports search, city, active, phone/email, pagination | Implemented in source; no browser proof this audit |
| Primary contact | Stored as customer fields; included in view/export/create/edit | Implemented in source |
| Additional contacts/branch | No customer contact relation or customer branch field in schema | Missing/not applicable in current model |
| Portal | Only reserved token/flag and admin display/edit references; no portal authentication/invitation routes found | NOT IMPLEMENTED |
| Empty/loading/error/responsive | Present in frontend patterns and import modal table/steps; requires real browser verification | Implemented but browser-unverified |

## Import architecture and security review

- Parser accepts CSV and XLSX, UTF-8 with BOM, UTF-16 LE/BE CSV, quoted/multiline CSV, header aliases and reordering; workbook archive safety helper is shared with employee import.
- Upload cap is 3 MB and 100 nonempty rows. XLSX first worksheet is read as the customer sheet; template contains blank Customers, Instructions, and Example data sheets. CSV template is header-only; separate example CSV endpoint exists.
- Server validation calls the same `CreateCustomerDto` used by manual creation. Optional address/map blank inputs are accepted. The import does not accept status, portal setting, organization, or system IDs.
- Import routes require authentication, `ORG_ADMIN`, and `CONTACTS_WRITE`; organization identity comes from JWT actor context. Duplicate lookup filters organization ID and non-deleted customers, and returns only company name. Import transaction locks the organization row and calls the existing creation business logic, which rechecks current customer plan limits and generates customer IDs. Per-row primary contact data is embedded in the same customer creation transaction.
- Customer creation and ledger writes share one transaction. Unexpected database errors roll back the transaction. Plan-limit failures are caught as row failures; other errors propagate. No external invitations or notifications are sent. Portal defaults false.
- Duplicate company names are warnings, never overwrite/merge. This is appropriate because customer name is not unique and legitimate duplicates may exist. A tenant-scoped hash of validated, normalized rows detects repeat batches during review and again inside the serialized commit transaction; separate intentional re-import requires explicit confirmation. Same-key/different-request remains HTTP 409.
- Existing policy has a 30 requests/minute shared limit for preview, validation, and commit. This is a potential usability issue during inline editing; no rate test or load test was performed.
- Formula-safe correction CSV now recognizes only its `Source Row`/`Correction Needed` metadata signature, restores formula-escape prefixes in original customer fields for re-import, and ignores report metadata in mapping. Spreadsheet formula injection still needs security verification in an actual downloaded-and-opened spreadsheet workflow.
- No production/customer data was used for tests. No tests have established actual tenant isolation against a live isolated DB.

## Migration reconciliation

The current source chain begins at `20260727120000_init`; five earlier names are present in the local app DB migration history according to prior read-only inspection but are absent from the two worktrees and all three advertised remote branches. Their recorded checksums are:

| Migration | Recorded checksum |
|---|---|
| `20260719200000_saas_tenancy` | `36ffe44f1c2be5ecb0a7df2e5969710639f6b24a31223e7e9e587ee064513c01` |
| `20260722120000_enterprise_rbac` | `ed4beb20d3c6cf3b2407b3f2c581a3df0bb6542508e8f93322992c93b39aa226` |
| `20260723120000_plan_codes_and_audit` | `41ec4124a3f9f9c7e19fd3bd0445442729c13beec26ea953793e339408c4875a` |
| `20260723140000_plan_catalog_features` | `2c5115394948a9c5781248364f3857c22ee32f42d7efe1b46ab29e647b62e9a9` |
| `20260723150000_plan_storage_mb_branches` | `67f2434fa8695edfc0afafcf671880d8e0f0f9920f1ed1737a4cba5129b5aca9` |

The source files/checksum contents could not be recovered from available Git history. Do not create substitute migration files or mark migrations applied. The customer import migration creates `customer_import_batches`; this audit added `payloadHash` and its `(organizationId, payloadHash)` index to that migration. It was validated syntactically through Prisma schema validation, but not applied to a database. Fresh, pre-import, and already-applied database scenarios are **BLOCKED**.

The existing app DB schema, branch nullable status, and actual `DATABASE_URL` identity were not queried because the only available configuration for a sibling checkout is not the active runtime credential, and no isolated test credential was available. No migration was run.

## Verification results

| Check | Result |
|---|---|
| Customer import focused tests | PASS, 19/19 after fixes |
| Full backend unit tests | PASS, 102/102 across 14 files (includes employee import suite) |
| Frontend unit tests | PASS, 14/14 across 4 files |
| Prisma schema validation | PASS |
| Prisma client generation | PASS (local generated files changed) |
| Backend TypeScript typecheck | PASS |
| Backend build | PASS |
| `git diff --check` | PASS; Git emitted only LF-to-CRLF working-copy notices |
| Customer screen targeted ESLint | PASS |
| Full frontend ESLint | FAIL on two unrelated existing errors (`SaveSavedViewModal.jsx` unused React import; Signup unused `enterprisePlan`) and 18 warnings |
| Frontend production build | PASS |
| DB migration test / actual import persistence | BLOCKED: no disposable PostgreSQL credentials; active app DB left unchanged |
| Real API browser workflow | BLOCKED: existing Playwright spec mocks critical APIs; no isolated DB backend available |
| Template HTTP download / authenticated runtime upload | BLOCKED: no safe test tenant credentials for active runtime |
| Concurrency, 1–1000 row performance, 429 measurement | NOT RUN |
| Security integration tests, tenant boundary tests against DB | NOT RUN; unit/source review only |
| Existing report’s mocked Playwright case | Historical result only; not accepted as DB proof |

The report’s earlier counts of backend 99/99 and frontend 14/14 were claims in the prior artifact. The current independent backend run is 102/102 after added regressions. This does not replace missing DB or browser verification.

## Changes made in this audit

- Added tenant-scoped payload fingerprints and explicit repeated-import acknowledgment.
- Added payload fingerprint index to customer ledger migration source.
- Fixed correction CSV metadata parsing and formula-prefix restoration.
- Rejected duplicate source row numbers.
- Rejected Google Maps URLs containing user info.
- Aligned manual create/edit address validation with backend minimum length.
- Added focused regression tests.
- Regenerated local Prisma client after schema change.

No production deploy, migration, or existing DB write occurred.

## Modified files in this audit

The production checkout already had 92 changed paths before this audit, so full working-tree status contains prior edits by other work. This audit intentionally touched only:

- `backend/prisma/schema.prisma`
- `backend/prisma/migrations/20261124150000_customer_bulk_import/migration.sql`
- `backend/src/modules/customer/dto.mts`
- `backend/src/modules/customer/import-service.mts`
- `backend/src/modules/customer/import-service.test.mts`
- `backend/src/modules/customer/import-utils.mts`
- `backend/src/modules/customer/import-utils.test.mts`
- `frontend/src/views/SuperAdmin/Customers/CustomerImportModal.jsx`
- `frontend/src/views/SuperAdmin/Customers/CreateCustomer/index.jsx`
- `frontend/src/views/SuperAdmin/Customers/EditCustomer/index.jsx`
- `docs/CUSTOMER_BULK_IMPORT_INDEPENDENT_AUDIT.md`
- generated Prisma client files from local `prisma generate`

## Remaining limitations and deployment prerequisites

1. Recover the five historical migrations from an authoritative archived checkout/release artifact and match their exact checksums; otherwise reconcile history only through an approved, evidence-based migration plan.
2. Provide a disposable PostgreSQL test credential/database setup isolated from the app’s `saassupportmi` and any production database. Verify fresh schema, prior schema, replay, rollback, tenant isolation, limits, and concurrent imports.
3. Add and execute real backend integration tests and Playwright coverage against the isolated DB; do not count mocked APIs as persistence proof.
4. Measure 1/10/50/100 row imports and request/rate-limit behavior. Current hard cap is 100; the requested 500/1000 cases exceed the implementation’s limit and need an explicit product decision before expanding.
5. Resolve unrelated frontend lint errors separately if a clean full-repo lint gate is required.
6. Verify actual downloaded XLSX/CSV over authenticated runtime and exercise listing, detail, edit, search, export, correction re-import, permission denial, and mobile viewport in a real browser.

## Deployment and rollback

**Do not deploy this state.** Deployment requires migration-history reconciliation, isolated real DB and browser verification, review of the entire existing working tree, and explicit release approval. No CI, production runtime, or deployment was changed in this audit.

For a future approved rollout, back up the target DB, verify the complete migration chain and checksum state first, deploy application and additive ledger migration through the normal release process, then verify import and customer listing in a controlled tenant. Rollback should use the repository’s release rollback to the prior application version; preserve ledger and customer records. Do not drop the ledger or delete imported customers as an automatic rollback action.
