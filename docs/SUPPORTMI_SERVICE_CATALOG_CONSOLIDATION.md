# SupportMI Service Catalog Consolidation

**Checkout:** `J:\Iravya\SaaSSupportMi-production` (`production` branch)  
**Date:** 2026-11-25  
**Release boundary:** local changes and isolated test database only; no production access, deployment, commit, or push.

## Summary

Normal organization administration now exposes **Ticket Categories** from the Settings hub. The legacy `/super-admin/categories` route redirects to Settings. The five unused Service Catalog tabs are no longer reachable from normal navigation, while their existing page components and API endpoints remain in place for compatibility. Ticket Categories continue to be the ticket classification used by the existing ticket lifecycle.

Ticket Category management reuses the existing list/create/update/delete APIs and catalog table/drawer components. It supports search, ordering, default visibility, and permission-based write controls. The API continues to enforce organization ownership and existing roles. Ticket Category deletion now checks ticket and canned-response references under a row lock; default and referenced categories remain protected. Product Category deletion now checks Issue Type dependencies before deleting, preventing the existing `ON DELETE CASCADE` relationship from silently deleting child Issue Types.

## Navigation and UI changes

- Replaced the Settings card labeled “Categories” with “Ticket Categories,” pointing to `/super-admin/ticket-categories`.
- Changed the old `/super-admin/categories` page route into a replace redirect to the organization Settings hub.
- Added a dedicated Ticket Categories management page at `/super-admin/ticket-categories` using existing APIs/components.
- Updated Help Guides labels and links to direct administrators to Ticket Categories.
- Updated the Profile Settings summary text to say “Ticket Categories.” The mobile header provides Settings through the account menu; the ticket catalog is not duplicated in the mobile module list.
- The existing desktop and mobile module navigation contain no Service Catalog entry. No duplicate Ticket Category navigation item was added.
- Retained the legacy Service Catalog implementation and all catalog endpoints. Hiding the route from normal navigation is not treated as authorization.

## Preserved operations and compatibility

- Ticket Categories remain available to ticket forms, editing, details, listing/filtering, comments, canned-response scoping, reports, and exports through existing APIs and relationships.
- No Product Category, Issue Type, or Job Type fields were added to tickets. No Customer Category or Customer Type fields were added to customers.
- No database schema, migrations, public API response property names, endpoints, or foreign keys were changed.
- Product Category → Issue Type remains intact. The existing Product Category deletion cascade is now guarded by an atomic dependency check.
- Ticket Category deletion returns a conflict when tickets or canned responses reference it, and preserves the existing default-category restriction.
- The local development database was not used for mutation tests. Its audited snapshot remains the reported 5 Product Categories, 17 Issue Types, 4 Job Types, 6 Customer Categories, 3 Customer Types, and 6 Ticket Categories; application code does not hardcode these counts.

## Endpoint and policy matrix

| Endpoint / surface | Result |
|---|---|
| `GET /api/v1/ticketCategories`, `/options`, `/:id` | Existing endpoints and response shapes retained; existing read-role/permission checks remain. |
| `POST /api/v1/ticketCategories` | Existing endpoint; organization admin and `catalog:write` authorization retained. |
| `PATCH /api/v1/ticketCategories/:id` | Existing endpoint; tenant ownership and default-category rename rule retained. |
| `DELETE /api/v1/ticketCategories/:id` | Existing endpoint; default returns 400; ticket or canned-response references return 409; missing or cross-tenant records are not exposed. |
| Legacy Product Category / Issue Type / Job Type / Customer Category / Customer Type APIs | Retained with existing route authorization. Product Category deletion returns 409 when Issue Types depend on it and preserves the child records. |
| `/super-admin/categories` | Protected legacy UI route now redirects to `/super-admin/settings`. |
| `/super-admin/ticket-categories` | Organization admin route with `catalog:read`; write controls additionally require `catalog:write`. |

### Existing versus updated behavior

| Area | Before | Updated |
|---|---|---|
| Organization Settings | Generic “Categories” card opened a five-tab Service Catalog. | Settings opens the dedicated Ticket Categories manager. |
| Legacy route | `/super-admin/categories` opened the unused five-tab page. | It redirects to Settings; backend catalog routes and components remain. |
| Ticket Category deletion | Default categories were protected; ticket references were checked, but canned responses were not. | Defaults remain protected; tickets and canned responses are checked atomically before removal. |
| Product Category deletion | Obsolete ticket/warranty count helpers returned zero while the database cascaded deletion to Issue Types. | Linked Issue Types block deletion with HTTP 409; parent/child relationship and records stay intact. |
| Ticket/customer fields and API contract | Existing Ticket Category classification and API response properties. | Unchanged; no new catalog fields or renamed public response properties. |

## Dependency and deletion safeguards

The audit found that `issue_types.productCategoryId` uses `ON DELETE CASCADE`. Previously, Product Category deletion checked obsolete ticket/warranty helpers that returned zero and did not check child Issue Types. The new repository operation locks the Product Category, checks system/default protection and counts linked Issue Types before deletion. A linked parent now returns HTTP 409 without cascading away its Issue Types.

Ticket Category deletion previously checked tickets but not canned responses. The new transactional operation locks the category and checks both `tickets.categoryId` and `canned_responses.categoryId`. This keeps historical classification and canned-response applicability intact. The database `ON DELETE SET NULL` relationships are unchanged, but the endpoint now refuses to reach that behavior while either dependency exists.

## Files changed for this feature

- `backend/src/modules/reports/interface.mts` — corrected the stale Ticket Category report comment.
- `backend/src/modules/reports/repository.mts` — renamed the internal report query result from `productCategories` to `ticketCategoryBreakdownRows`; public response fields are unchanged.
- `backend/src/modules/services/repository.mts` and `backend/src/modules/services/service.mts` — atomic deletion dependency checks and removal of misleading no-op dependency helpers.
- `backend/src/modules/services/repository-deletion.test.mts` — focused deletion guard tests.
- `frontend/src/components/CustomerSearchSelect/index.jsx` — corrected stale customer-category-chip documentation.
- `frontend/src/features/tickets/components/TicketPartyCard.jsx` — removed the unreachable optional customer-category badge.
- `frontend/src/navigation/routes/SuperAdmin/service.js` — legacy redirect and Ticket Categories route.
- `frontend/src/views/Agent/ProfileUpdate/index.jsx` — updated the existing organization Settings summary label.
- `frontend/src/views/SuperAdmin/HelpGuides/index.jsx` — corrected the category guide and link.
- `frontend/src/views/SuperAdmin/Services/components/CatalogTable/index.jsx` — supports hiding write controls when the user lacks write permission.
- `frontend/src/views/SuperAdmin/Settings/index.jsx` — Ticket Categories Settings card.
- `frontend/src/views/SuperAdmin/TicketCategories/index.jsx` — management page.
- `frontend/e2e/service-catalog-consolidation.spec.js` — focused browser test.
- Screenshots: `frontend/e2e/screenshots/service-catalog-consolidation-settings.png`, `service-catalog-consolidation-mobile.png`, and `service-catalog-consolidation-management.png`.

The checkout contained other pre-existing dirty files before this work. They were preserved and are not included in the feature summary or release patch.

## Verification results

### Passed

- Backend focused test: `npm run test -- src/modules/services/repository-deletion.test.mts` — **1 file, 5 tests passed**.
- Browser test against the existing local frontend on port 5173 and isolated API on port 5501 — **1 passed**. It signs in with a synthetic test account, checks the Settings card and legacy redirect, exercises mobile Settings access, creates and edits a Ticket Category, and captures screenshots.
- Frontend production build — **passed** (Vite transformed 3,939 modules).
- Targeted ESLint run over changed frontend source files — **passed**.
- Isolated API checks on PostgreSQL port 55435 — category create/edit, ticket create, category filter, ticket detail, ticket comment, canned-response category scoping, and safe-delete conflicts passed.
- Product Category with a linked Issue Type returned 409; the Issue Type remained present.
- Authorization checks: unauthenticated category creation returned 401; employee category creation returned 403; cross-organization category lookup returned 404.
- Test fixture cleanup — both synthetic organizations and their tickets, categories, canned responses, Product Categories, and Issue Types were removed from the isolated test database; post-cleanup counts were zero. The test database service remains running.
- Browser screenshots are included at the paths listed above.

### Not passed or not verified

- Backend `npm run typecheck` is **blocked by three errors in the existing untracked `backend/src/modules/reports/reports.benchmarks.test.mts`**: lines 17 (`LeaderboardEntry.total`), 45 (`TicketSummary.totalSites`), and 58 (too many arguments). No changed service/repository file was reported by this check.
- The isolated test database returned HTTP 500 from `GET /api/v1/reports/overview` while its health endpoint remained healthy. The isolated database had 20 applied migrations, compared with 25 in the audited local development database. The failure was not diagnosed; report runtime behavior and exports therefore remain unverified.
- Browser proof covered Settings navigation and category management, not every ticket/report/export screen. Ticket create, filter, detail, comments, and canned-response category scoping were verified through isolated API calls.
- Production environment, production data, deployment behavior, and third-party integrations were not accessed or tested.

## Rollback and release recommendation

No schema or data migration is required. Roll back by reverting the feature-specific source hunks in `SUPPORTMI_SERVICE_CATALOG_CONSOLIDATION_RELEASE.patch`; the legacy Service Catalog route/page and APIs remain available for restoration. Do not revert unrelated pre-existing working-tree changes.

**Feature-level recommendation: NO-GO for production release at this time.** The UI, category CRUD, deletion safeguards, focused browser test, and frontend build passed. Resolve the existing backend typecheck errors and diagnose the isolated reports 500, then rerun report/export checks before production approval. No deployment has been made.
