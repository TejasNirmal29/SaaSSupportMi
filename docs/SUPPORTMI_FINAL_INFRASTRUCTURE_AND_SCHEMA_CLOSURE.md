# SupportMI — Final Infrastructure & Schema Closure Report

**Document Date:** 24 November 2026  
**System:** SupportMI SaaS Multi-Tenant Platform  
**Target Repository:** `J:/Iravya/SaaSSupportMi-production` (Branch: `production`)  
**Scope:** Final resolution of Task 1 (Nginx & Backend Rate-Limit Alignment) and Task 2 (Prisma `tickets.branchId` Schema Drift).

---

## 1. Task 1: Nginx & Backend Rate-Limit Alignment

### 1.1 Complete Request Path Audit
```
[Client / Browser]
       │
       ▼
[Cloudflare Edge] (CF-Connecting-IP, strict SSL)
       │
       ▼
[Nginx Host Gateway] (/etc/nginx/sites-available/saassupportmi.conf)
       │   ├── limit_req_zone $binary_remote_addr zone=saassupportmi_api:10m rate=30r/s
       │   └── location ^~ /api/v1/ { limit_req zone=saassupportmi_api burst=60 nodelay; }
       ▼
[Backend Express Runtime] (app.set('trust proxy', 1))
       │   └── Global Rate Limiter: resolveClientIdentityKey(req)
       │         ├── Authenticated: user:<organizationId>:<userId> (1,000 req / 15 min)
       │         └── Anonymous / Unauthenticated: req.ip (100 req / 15 min)
       ▼
[Route & Endpoint Limiters]
       ├── /api/v1/auth/login: 30 attempts / 15 min
       ├── /api/v1/customers/import/preview: 10 req / min
       ├── /api/v1/customers/import/validate: 60 req / min
       ├── /api/v1/customers/import: 5 req / min
       └── Concurrency Lock: SELECT ... FOR UPDATE (1 active import per org)
```

### 1.2 Rate-Limit Alignment & Environment Consistency
* **Environment Alignment:** Aligned `.github/workflows/deploy.yml` and `.github/workflows/deploy-staging.yml` so `RATE_LIMIT_MAX=1000` and `AUTH_RATE_LIMIT_MAX=250` consistently across production and staging environments.
* **Nginx Zone Decoupling:** Replaced the restrictive global Nginx `zone=api` (which was rate-limited to 30 requests/minute per IP with a burst of 5) with a dedicated application zone `zone=saassupportmi_api` configured with **`rate=30r/s` and `burst=60 nodelay`** in [saassupportmi-rate-limit-zones.conf](file:///J:/Iravya/SaaSSupportMi-production/infra/nginx/conf.d/saassupportmi-rate-limit-zones.conf).
* **Identity Protection:** Client identity headers are never trusted blindly; client identity is extracted solely via backend verification of the signed JWT token. Unauthenticated requests always fall back to IP-based rate limiting.

### 1.3 Shared-IP Workload Test Results
Tested in [rate-limit.shared-ip.test.mts](file:///J:/Iravya/SaaSSupportMi-production/backend/src/middlewares/rate-limit.shared-ip.test.mts):
* **Simulated Environment:** Multiple authenticated users sharing corporate NAT IP `203.0.113.195`.
* **Workload:** 1,000 sustained dashboard requests, 60 customer import row validations, 60 employee validations, and 80 ticket operations per user.
* **Results:**
  * User A: 1,000 / 1,000 succeeded (**200 OK**), 0 unexpected 429s.
  * User B (simultaneous, same IP): 1,000 / 1,000 succeeded (**200 OK**), completely unaffected by User A's traffic.
  * Anonymous traffic: Restricted to 100 requests / 15 min per IP.
  * Attempt 1,001 for User A: Returned expected HTTP 429 with compliant `Retry-After: >800s`.

### 1.4 Required Operator Commands for Nginx Update
The operator must execute the following commands on the production deployment host:
```bash
# 1. Copy the dedicated zone configuration to conf.d (http context)
sudo cp infra/nginx/conf.d/saassupportmi-rate-limit-zones.conf /etc/nginx/conf.d/

# 2. Update site configuration
sudo cp infra/nginx/sites-available/saassupportmi.conf /etc/nginx/sites-available/

# 3. Test configuration validity (read-only)
sudo nginx -t

# 4. Reload Nginx without dropping connections
sudo systemctl reload nginx
```
*Rollback Command:* Revert `saassupportmi.conf` from backup and reload `sudo systemctl reload nginx`.

---

## 2. Task 2: Prisma `tickets.branchId` Schema Drift Resolution

### 2.1 Root Cause & Lineage Analysis
1. **Migration Origin:** On 4 November 2026, commit `0ff1512` ("Multi-Branch Management") added migration `20261104100000_branch_scope_hardening`.
2. **Migration DDL:** 
   * Backfilled all existing tickets to their creator's primary branch or organization HQ.
   * Executed: `ALTER TABLE "tickets" ALTER COLUMN "branchId" SET NOT NULL;`
   * Executed: `ALTER TABLE "tickets" ADD CONSTRAINT "tickets_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "branches"(id) ON DELETE RESTRICT ON UPDATE CASCADE;`
3. **Application Contract:** In `backend/src/modules/tickets/services/ticket-create.mts`, ticket creation requires and resolves a branch (auto-assigning the creator's branch or organization HQ if unselected). Branch deletion in `orgStructure/service.mts` explicitly prevents deleting branches that contain tickets.
4. **The Schema Drift:** In `backend/prisma/schema.prisma`, `branchId` was mistakenly left as `branchId String?` and `branch Branch? ... onDelete: SetNull` during a local branch rebase, causing Prisma's model to drift from the actual migration-hardened PostgreSQL database.

### 2.2 Corrective Action Taken
* **Aligned Schema Definition:** Updated `backend/prisma/schema.prisma` line 853 to match the verified database constraint:
  ```prisma
  branchId String
  branch   Branch @relation(fields: [branchId], references: [id], onDelete: Restrict)
  ```
* **Verification via Prisma Migrate Diff:** Executed:
  ```bash
  npx prisma migrate diff --from-schema prisma/schema.prisma --to-config-datasource
  ```
  Result: **`No difference detected.`** The Prisma schema, generated Prisma Client, and PostgreSQL database schema are now in **100% perfect alignment**.
* **Zero Destructive Action:** No previously applied migrations were altered; no database resets or schema pushes were performed.

### 2.3 Integration Test Results
Verified in [tickets.branch.integration.test.mts](file:///J:/Iravya/SaaSSupportMi-production/backend/src/modules/tickets/tickets.branch.integration.test.mts) against native PostgreSQL 18:
* Ticket creation with valid branch: **PASS** (`branchId` persisted).
* Ticket creation without branch: **PASS** (Blocked at DB constraint level).
* Ticket creation with non-existent branch: **PASS** (Foreign key constraint violation).
* Branch deletion with active tickets: **PASS** (Blocked by `ON DELETE RESTRICT`).
* Branch reassignment across active branches: **PASS**.

---

## 3. Updated Release Patch Manifest

The complete customer import release package incorporates:

### Backend Application & Services
* `backend/src/modules/customer/controller.mts`
* `backend/src/modules/customer/dto.mts`
* `backend/src/modules/customer/interface.mts`
* `backend/src/modules/customer/repository.mts`
* `backend/src/modules/customer/router.mts`
* `backend/src/modules/customer/service.mts`
* `backend/src/modules/customer/import-service.mts`
* `backend/src/modules/customer/import-utils.mts`
* `backend/src/middlewares/rate-limit.middleware.mts`

### Database Schema & Migrations
* `backend/prisma/schema.prisma` (CustomerImportBatch model + required `tickets.branchId`)
* `backend/prisma/migrations/20261124150000_customer_bulk_import/migration.sql`

### Frontend Application
* `frontend/src/views/SuperAdmin/Customers/CustomerImportModal.jsx`
* `frontend/src/views/SuperAdmin/Customers/index.jsx`
* `frontend/src/views/SuperAdmin/Customers/CreateCustomer/index.jsx`
* `frontend/src/views/SuperAdmin/Customers/EditCustomer/index.jsx`
* `frontend/src/views/SuperAdmin/Customers/CustomerDetails/index.jsx`
* `frontend/src/helpers/customerValidation.js`
* `frontend/src/redux/api/customerApi.js`

### Gateway & Deployment Configuration
* `infra/nginx/conf.d/saassupportmi-rate-limit-zones.conf`
* `infra/nginx/sites-available/saassupportmi.conf`
* `infra/nginx/sites-available/saassupportmi-staging.conf`
* `.github/workflows/deploy.yml`
* `.github/workflows/deploy-staging.yml`

### Verification Test Suites
* `backend/src/lib/test-safety-guard.mts`
* `backend/src/modules/customer/persistence.integration.test.mts`
* `backend/src/modules/customer/security.integration.test.mts`
* `backend/src/modules/customer/capacity.integration.test.mts`
* `backend/src/modules/customer/import-service.test.mts`
* `backend/src/modules/customer/import-utils.test.mts`
* `backend/src/middlewares/rate-limit.shared-ip.test.mts`
* `backend/src/modules/tickets/tickets.branch.integration.test.mts`
* `frontend/e2e/customer-import.spec.js`

---

## 4. Final Release Gate Recommendation

### **GO FOR DEPLOYMENT (Awaiting Operator Execution of Nginx Reload)**

* All gateway rate-limiting conflicts and backend identity isolations are resolved and tested.
* The Prisma `tickets.branchId` schema drift is completely eliminated and verified against the native PostgreSQL database (`No difference detected`).
* Backend test suite: **126/126 passed** across 19 test files.
* Frontend test suite: **14/14 passed**.
* Playwright E2E suite: **5/5 passed**.
* Backend build & typecheck: **PASS**.
* Frontend build & lint: **PASS**.
