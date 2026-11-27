# SupportMI Service Catalog Usage and Dependency Audit

**Scope:** Local `production` branch checkout at `J:\Iravya\SaaSSupportMi-production`  
**Audit type:** Read-only source, runtime, and local database audit  
**Date:** 2026-11-25  
**Result:** The five Service Catalog tabs are CRUD-managed, but they are not wired into current ticket, customer, or employee workflows. Ticket Categories are a separate, actively used classification.

## Executive summary

The local checkout contains five catalog modules: Product Categories, Issue Types, Job Types, Customer Categories, and Customer Types. Their frontend pages and authenticated CRUD/options APIs exist, and local database rows exist. Source searches, Prisma relationships, and the live local schema show no references from tickets, customers, employees, imports, or reports to those five catalogs, except that Issue Types belong to Product Categories.

Tickets instead use **Ticket Categories** (`ticket_categories` / `TicketCategory`). Ticket creation and editing expose its selector, ticket list filters on it, ticket comments can be scoped by it, and report queries use its labels. In the local database, 2 of 2 tickets have a Ticket Category and use 2 of the 6 configured Ticket Categories.

The active local development API reports healthy and connects to loopback PostgreSQL database `saassupportmi`. The signed-out browser redirects `/super-admin/categories` to `/auth/org`; therefore authenticated catalog screens and their browser-issued API calls could not be verified in this run. No catalog or business records were written. All SQL ran in an explicit `BEGIN READ ONLY` transaction.

**Recommendation:** Keep Ticket Categories as the operational ticket classification. Do not add the five unused catalogs as required ticket/customer fields without an explicit product requirement. Hide or relabel their management UI only after the business owner confirms they are not needed; preserve existing data and APIs until a separate deprecation review confirms integrations and historical consumers.

## Runtime and database evidence

| Component | Evidence |
|---|---|
| Git checkout | `production` branch; local branch is reported one commit behind `origin/production`. |
| Frontend | Listener on `localhost:5173`; Vite process command points to `J:\Iravya\SaaSSupportMi-production\frontend`. |
| Backend | Listener on port `5000`; Node process runs `src/index.mts` from the local checkout's backend. `GET http://localhost:5000/api/v1/health` returned HTTP 200 and `db.status=healthy`. |
| Database target | Backend development config resolves to `localhost:5432/saassupportmi`; read-only SQL reported `current_database=saassupportmi`, server address `::1`, port `5432`. |
| Database migrations | 25 completed migrations were recorded; latest `finished_at` was `2026-11-24T12:32:05.573Z`. |
| Browser | Direct navigation to `http://localhost:5173/super-admin/categories` redirected to `/auth/org` and displayed Organization Login. No credentials were entered. Authenticated UI/API behavior is therefore unverified. |
| Production isolation | No remote production URL, database, or service was accessed. |

## Catalog inventory and live local counts

Counts below are from the local `saassupportmi` database. All six catalog groups have rows in one organization. The schemas do not define an active flag for five of the six groups; only Customer Types has `isActive`.

| Catalog | Table | Rows | Active / inactive | Tenant ownership and key references | Classification |
|---|---|---:|---|---|---|
| Product Categories | `product_categories` | 5 | Not modeled | `organizationId`; parent of Issue Types | CRUD only operationally; used to organize Issue Types in the catalog UI |
| Issue Types | `issue_types` | 17 | Not modeled | `productCategoryId` FK to Product Categories; tenant derived through parent | CRUD only operationally |
| Job Types | `job_types` | 4 | Not modeled | `organizationId`; no business-entity FK found | CRUD only operationally |
| Customer Categories | `customer_categories` | 6 | Not modeled | `organizationId`; no Customer FK found | CRUD only operationally |
| Customer Types | `customer_types` | 3 | 3 active / 0 inactive | `organizationId`; no Customer FK found | CRUD only operationally; `allowsProductCategory` has no workflow consumer found |
| Ticket Categories | `ticket_categories` | 6 | Not modeled | `organizationId`; referenced by `tickets.categoryId` and `canned_responses.categoryId` | Actively used |

Local ticket/customer/employee totals were 2 tickets, 2 customers, and 3 users. Both tickets had a Ticket Category; 2 distinct Ticket Categories were referenced. Thus 4 of 6 Ticket Category rows were unreferenced by the current ticket rows. This is a current local snapshot, not proof those rows are unused in other environments or integrations.

No duplicate names were found within each catalog's tenant-scoped uniqueness key. No orphaned Issue Type → Product Category, Ticket → Ticket Category, Ticket → Customer, Ticket → Branch, or Ticket → Department references were found. Database unique indexes exist for the declared tenant/name keys and for `(name, productCategoryId)` on Issue Types.

## Database schema and relationships

| Table | Columns in local Prisma schema | Primary/unique/index structure | Deletion and lifecycle behavior |
|---|---|---|---|
| `product_categories` | `id`, `name`, `isDefault`, `isOther`, `sortOrder`, `organizationId` | PK `id`; unique `(organizationId,name)`; index `organizationId` | Organization FK cascades; Product Category has no active flag, soft delete, or timestamps. Issue Types reference it with `ON DELETE CASCADE`. |
| `issue_types` | `id`, `name`, `isDefault`, `isOther`, `sortOrder`, `productCategoryId` | PK `id`; unique `(name,productCategoryId)`; index `productCategoryId` | Product Category FK cascades; no active flag, soft delete, or timestamps. Tenant is inherited from parent category. |
| `job_types` | `id`, `name`, `isDefault`, `isOther`, `sortOrder`, `organizationId` | PK `id`; unique `(organizationId,name)`; index `organizationId` | Organization FK cascades; no active flag, soft delete, or timestamps. |
| `customer_categories` | `id`, `name`, `isDefault`, `createdAt`, `organizationId` | PK `id`; unique `(organizationId,name)`; index `organizationId` | Organization FK cascades; no active flag, soft delete, or `updatedAt`. No Customer relation. |
| `customer_types` | `id`, `name`, `allowsProductCategory`, `isSystem`, `isActive`, `organizationId` | PK `id`; unique `(organizationId,name)`; indexes `organizationId`, `isActive` | Organization FK cascades; no timestamps or soft delete. No Customer relation. |
| `ticket_categories` | `id`, `name`, `isDefault`, `sortOrder`, `organizationId` | PK `id`; unique `(organizationId,name)`; index `organizationId` | Organization FK cascades. Ticket and canned-response FKs use `ON DELETE SET NULL`; no active flag, soft delete, or timestamps. |

All catalog IDs use text primary keys in the live database. The table/column metadata and FK targets were checked against PostgreSQL `information_schema` and indexes against `pg_indexes`. The relevant FKs were present and validated by PostgreSQL; explicit orphan-count queries returned zero.

The current `Customer` table has company/contact/address fields, lifecycle flags, and organization ownership, but no `customerCategoryId` or `customerTypeId`. The current `Ticket` table has `categoryId`, `priority`, `status`, `channel`, `source`, `customerId`, `branchId`, `departmentId`, `assigneeId`, `resolution`, and SLA timestamps/fields. It has no `productCategoryId`, `issueTypeId`, or `jobTypeId`.

## Frontend usage matrix

| Catalog | Management UI | Ticket workflows | Customer workflows | Employees, dashboard, reports, exports, imports, public tracking |
|---|---|---|---|---|
| Product Categories | Service Catalog tab; list/create/edit/delete; supplies parent choices to Issue Types editor | No selector or field found in create, edit, detail, assignment, closure, or filters | No field or selector found | No consumer found outside its catalog administration and shared API definitions |
| Issue Types | Service Catalog tab; CRUD; filtered by selected Product Category | No selector, field, filter, or ticket FK found | No consumer found | No consumer found in employee management/import, dashboard, report, export, or public tracking source |
| Job Types | Service Catalog tab; CRUD | No selector, field, filter, or ticket FK found | No consumer found | No consumer found in employee management/import, dashboard, report, export, or public tracking source |
| Customer Categories | Service Catalog tab; CRUD/options | No ticket/customer selector found | Customer create/edit/detail/list/search/import/export have no category field; one ticket party component has a stale optional `customer.category` badge, but the API payload does not supply it | No actual data consumer found in reports, dashboard, employee flows, or public tracking |
| Customer Types | Service Catalog tab; CRUD/options, with `allowsProductCategory` setting | No ticket selector or field found | Customer create/edit/detail/list/search/import/export have no type field | No usage found in reports, dashboard, employee flows, or public tracking |
| Ticket Categories | Separate Ticket Category options used by ticket selector; not one of the five tabs in this page | Used in ticket creation, editing, listing filters, ticket details/comment context, and report queries | No customer classification role | Used by canned-response category scoping and report queries; not found in employee classification or public tracking as a selectable catalog |

The Service Catalog page currently presents exactly the five named tabs. Its tab components call the catalog API hooks for their management CRUD and options. Search of frontend source outside those catalog pages found no operational consumers for the five catalogs. Ticket Category has distinct frontend hooks and consumers.

Related operational classifications are separate: Ticket priority and status are database enums, not catalog tables. Departments and Branches are organization-scoped models used by tickets and employees. Assignee is a User reference. The local database has 1 department and 1 branch; ticket rows referenced the branch twice and department once.

## Backend, API, and permissions

`backend/src/modules/main.mts` mounts all six resource routers. The five catalogs each have authenticated list/options/detail/create/update/delete handlers. Reads require ORG_ADMIN or EMPLOYEE plus `P.CATALOG_READ`; writes require ORG_ADMIN plus `P.CATALOG_WRITE`. Tenant-scoped reads and creates use the verified actor's `organizationId`; detail/update/delete paths check organization ownership. Issue Type operations validate ownership through their Product Category parent.

Ticket Category reads allow ORG_ADMIN/EMPLOYEE with catalog and/or ticket permissions as appropriate; mutations require ORG_ADMIN and `P.CATALOG_WRITE`. Ticket Category repository counts linked tickets before deletion. The legacy Product Category, Issue Type, and Job Type repositories explicitly return zero from `countLinkedTickets` because tickets no longer reference them.

The catalog modules record create/update/delete audit events. A source search outside `backend/src/modules/services` and the organization category seeder found no use of the five legacy IDs in ticket, customer, user, import, reporting, notification, or background workflows. Reports do query Ticket Categories. Customer bulk import maps customer identity/contact/location fields, not either customer classification catalog.

Tenant isolation evidence is source-level plus database structure: each applicable catalog has an organization FK and tenant/name uniqueness; Issue Types inherit tenant through Product Category. No foreign-tenant records were queried by API in the browser because the session was unauthenticated. API authorization behavior is therefore reviewed statically, not dynamically exercised.

## Ticket lifecycle and classification comparison

| Field | Frontend/backend/database status | Usage |
|---|---|---|
| Ticket Category (`categoryId`) | Selector in create/edit; DTO/service/repository and DB FK; list filter; report lookup | Operational; 2 current tickets reference it |
| Product Category | Catalog CRUD and DB table; no Ticket field or FK | Not part of ticket lifecycle |
| Issue Type | Catalog CRUD and Product Category FK; no Ticket field or FK | Not part of ticket lifecycle |
| Job Type | Catalog CRUD and DB table; no Ticket field or FK | Not part of ticket lifecycle |
| Priority | Ticket enum and create/edit/details/filter/report logic | Operational; values LOW, MEDIUM, HIGH, URGENT |
| Status | Ticket enum and lifecycle transitions/details/filters/reports | Operational; values OPEN, IN_PROGRESS, PENDING, CLOSED |
| Channel / source | Ticket enums and fields | Operational ticket origin/type metadata |
| Customer | Optional Customer FK and external-ticket form/display | Operational for external tickets |
| Branch | Required Ticket FK; create/edit and scoping; User branch FK | Operational |
| Department | Optional Ticket FK; create/edit/filter/report and User department FK | Operational |
| Assignee | Optional User FK; assignment workflows | Operational |
| SLA | Due/SLA timestamps and calculations | Operational; not a Service Catalog type |
| Tags/custom fields | No corresponding ticket fields/catalog tables found in the inspected schema | Not implemented in this schema |

Ticket Category overlaps with Product/Issue/Job Categories only at a broad “classification” concept level. It is the actual SupportMI ticket classification currently consumed by the application. Product Category → Issue Type is a separate taxonomy that is currently isolated to the catalog module. No evidence supports silently merging them or adding all three to tickets.

## Customer lifecycle

Customer records are linked to tickets by `tickets.customerId`. Customer Categories and Customer Types have no FK into `customers`, no corresponding customer DTO fields, and no frontend consumer in create/edit/details/list/search/export/report/import flows. Current bulk import fields do not include either catalog ID. The schema comment describes Customer Type/Category as retained catalog taxonomy no longer linked to Customer, consistent with the live schema.

This means current customer rows cannot be classified through these catalogs in normal workflows. `CustomerType.allowsProductCategory` does not enforce a current customer or ticket rule based on the source search.

Two remnants indicate an earlier or incomplete customer-classification UI: `CustomerSearchSelect` has a comment promising category/product-category chips, but its rendered option contains only company, contact, phone, and city; `TicketPartyCard` conditionally renders `customer.category.name`, but the current Ticket include and customer search response do not select or return such a relation. These are stale/dead display paths, not evidence that Customer Categories or Product Categories are operationally used.

## API and data dependency risks

1. **Product Category deletion cascades Issue Types.** `issue_types.productCategoryId` has `ON DELETE CASCADE`. Product Category delete checks its default/Other flags and calls ticket/warranty count helpers, but those helpers return constant zero because those relationships were removed. It does not show an explicit dependent-Issue-Type count in the service code. A Product Category delete can therefore remove its child Issue Types. The UI/API should disclose this cascade before any removal; do not delete current rows as part of this audit.
2. **Unreferenced is not safe-to-delete.** Current local counts only describe one local database and do not cover external API consumers, tenant databases, backups, audit history, or exports already distributed.
3. **Customer classification APIs still have data and consumers may exist outside this repository.** No external integration references were found in local source; external consumers cannot be ruled out by source inspection.
4. **Catalog rows are hard-deleted.** No soft-delete mechanism exists for these catalog tables. Product Category removal cascades Issue Types; Customer Category/Type and Job Type are not currently referenced by local business FKs.
5. **Tenant scope:** no cross-tenant runtime API test was performed due the unavailable authenticated session. Static source review found organization ownership checks and DB organization FKs for all tenant-owned catalogs.

## Confirmed source inconsistencies

- The Overview report's variable named `productCategories` is populated from `Ticket.groupBy({ by: ["categoryId", "status"] })` and subsequently resolved with `prisma.ticketCategory`. The report output is correctly ticket-category based, but the variable name and the `TechnicianDetailReport` comment (“breakdown by product category”) are stale and can mislead maintainers.
- `CustomerSearchSelect` documentation mentions customer category/product-category chips that are not rendered. `TicketPartyCard` has an optional customer-category badge that current API selection and schema cannot populate. No Customer Category/Type catalog linkage exists to make these display paths work.
- Product Category deletion contains historical ticket/warranty guard calls whose repository implementations are constants returning zero. This matches the current absence of those foreign keys, but can create a false impression that ticket/warranty dependency checks protect deletion; the actual current destructive dependency is the database cascade to Issue Types.

## Recommendations

| Module | Recommendation | Reason and impact |
|---|---|---|
| Ticket Categories | Keep unchanged and treat as the supported ticket classification. | It is wired into live ticket workflows and reports. Preserve its FK behavior and permission checks. |
| Product Categories | Keep data/API for now; consider hiding from ordinary navigation if product taxonomy has no current business owner. | It contains 5 local rows and parents 17 Issue Types. Deletion cascades those children; removal needs dependency review and explicit approval. |
| Issue Types | Keep data/API for now; consider hiding with Product Categories. | 17 local rows are used by the catalog manager only. No ticket FK exists. Preserve parent relationship until any approved deprecation plan covers it. |
| Job Types | Keep data/API pending product-owner confirmation; optionally hide management UI if confirmed unused. | 4 local rows, no local workflow references. Removal offers no current ticket/customer behavior and could affect outside consumers. |
| Customer Categories | Keep data/API pending product-owner confirmation; optionally hide management UI if confirmed unused. | 6 local rows but no Customer FK or UI field. Integrating them requires explicit product workflow and migration design; do not make them required. |
| Customer Types | Keep data/API pending product-owner confirmation; optionally hide management UI if confirmed unused. | 3 active local rows but no Customer FK or workflow consumer. `allowsProductCategory` is currently inert in inspected application flows. |

Do not integrate all five into tickets or customers automatically. If the catalogs are retired, use a staged process: confirm business ownership and external consumers; export/retain historical values; stop writes; remove/hide UI; monitor API use; then consider API/schema removal in a separately approved migration. Never remove Product Categories without accounting for its Issue Type cascade.

## Verification boundary and limitations

- **Completed:** Local source trace across frontend/backend/schema; local process and port identification; API health GET; read-only PostgreSQL identity/count/FK/index/orphan/duplicate queries; direct browser navigation check.
- **Blocked:** Authenticated browser inspection, browser catalog API response capture, and dynamic role/tenant authorization checks, because the browser session was at Organization Login and no credentials were supplied. No login attempt was made.
- **Not performed:** Mutations, tests, load tests, remote production access, code/schema/migration/API changes, deployment, commit, or push.
- The checkout already had unrelated working-tree edits before this audit. This report is the only file added by this audit; those existing changes were preserved.

## Evidence locations

- Frontend Service Catalog: `frontend/src/views/SuperAdmin/Services/index.jsx` and `frontend/src/views/SuperAdmin/Services/tabs/*`.
- Frontend catalog endpoints: `frontend/src/redux/api/serviceApi.js`.
- Ticket Category selector: `frontend/src/components/TicketCategorySelect/index.jsx`.
- Ticket create/edit/list: `frontend/src/views/SuperAdmin/Tickets/CreateTicket/index.jsx`, `frontend/src/views/SuperAdmin/Tickets/EditTicketDetails/index.jsx`, `frontend/src/features/tickets/TicketListPage.jsx`.
- Schema: `backend/prisma/schema.prisma` (Customer/Service Catalog/Ticket Category/Ticket models).
- Routes, tenant checks and CRUD services: `backend/src/modules/services/router.mts`, `service.mts`, `repository.mts`; mounts in `backend/src/modules/main.mts`.
- Customer import fields: `backend/src/modules/customer/import-utils.mts`.
- Report Ticket Category queries: `backend/src/modules/reports/repository.mts`.
- Runtime DB config: `backend/src/index.mts`, `backend/.env.development` (only local loopback host and database identity were reported; credentials were not copied into this report).
