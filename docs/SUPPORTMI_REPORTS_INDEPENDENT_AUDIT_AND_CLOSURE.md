# SupportMI Reports — Independent Audit and Closure

**Date:** 24 November 2026  
**Checkout:** `J:/Iravya/SaaSSupportMi-production`, branch `production`, HEAD `fe1c725`  
**Scope:** `/super-admin/performance` and the corresponding reporting APIs/exports. No production or application-database writes.

## Initial read-only audit and defect matrix

The requested prior report `SUPPORTMI_REPORTS_AUDIT_AND_IMPLEMENTATION.md` was not found in either the production checkout or sibling staging checkout. Findings below are independently based on the current source and schema; no assumptions are carried over from the missing report. This matrix was recorded before corrections.

| Severity | Finding | Evidence | Planned disposition |
|---|---|---|---|
| P1 | Overview date/branch filtering is inconsistent: `dailyTrend` raw SQL and `byCity` queries omit the resolved branch scope, while other Overview metrics use it. A branch user can see cross-branch aggregates within the same organization. | `backend/src/modules/reports/repository.mts`, `getOverviewReport`; service resolves authorized branch scope. | Add the same authorized branch predicate to the raw queries and verify against synthetic records in two branches. |
| P1 | Report ticket queries count soft-deleted tickets. Normal ticket listing uses `excludeDeleted()`, while report `ticketWhere()` has no `deletedAt` condition and Overview raw queries also omit it. | `backend/src/modules/reports/repository.mts`; `backend/src/modules/tickets/repository.mts`. | Exclude deleted tickets consistently from report aggregates, details and exports; verify soft-deleted fixture behavior. |
| P1 | Users search filters the visible list but is not passed by the page-level “Export User Performance” action. The backend leaderboard population also ignores `search`; therefore export can contain employees excluded from the table. | `frontend/src/features/reports/UsersReportPanel.jsx`; `frontend/src/views/SuperAdmin/ReportsAndPerformance/index.jsx`; `backend/src/modules/reports/service.mts` and `repository.mts`. | Share search state with the top-level export; apply the same employee predicate to the unpaginated export population. Preserve date and branch filters. |
| P1 | Combining branch visibility and employee search used two top-level Prisma `OR` clauses in one object; the later search `OR` replaced the branch-membership `OR`, allowing branch-scoped report results to include users outside permitted branches. | `getTechnicianSummaryList()` and `getLeaderboard()` in `backend/src/modules/reports/repository.mts`; `branchAgentWhere()`. | Combine branch membership and search predicates with `AND`, then test branch-only users and employees assigned to multiple branches. |
| P1 | Customer search likewise is not passed to page-level export. The customer list includes active customers (including zero-ticket rows for all-branch scope), while Site Overview export starts from tickets in the selected period and omits customers with no matching tickets. | `CustomersReportPanel.jsx`; Reports `index.jsx`; `getCustomerList()` vs `getSiteOverview()` in `repository.mts`. | Make customer export use the same filters and population as the list, including zero-ticket customers, without restricting it to the current page. |
| P1 | Page-level export opens a second date dialog with different presets from the Reports page and can replace the date currently used by the visible report; its custom date conversion also parses a date-only value in local time before flooring in UTC, shifting the selected day in UTC+ timezones. | `ReportsAndPerformance/ExportButton.jsx`; shared `ExportDateModal`; `index.jsx`. | Use the visible report's single active date filter for page-level export; test custom dates under Asia/Kolkata. |
| P2 | Customer reporting list/detail filters do not consistently exclude soft-deleted customers; the normal customer repository uses `excludeDeleted()`. The report list separately filters `isActive: true`. | `backend/src/modules/reports/repository.mts`; `backend/src/modules/customer/repository.mts`. | Exclude deleted customers. Preserve the existing active-only list rule; verify detail/export tenant scope. |
| P2 | Preset periods use server-local `date-fns` boundaries, while custom ranges are generated in the browser timezone and serialized as instants. No shared organization timezone setting was found in source. | `backend/src/modules/reports/dto.mts`; Reports page date conversion; organization settings are JSON. | Document the unconfigured timezone policy and test deterministic date handling. Avoid silently changing the business timezone. |
| P2 | `OverviewQueryDto` accepted a `city` parameter that the overview service ignores, and its legacy single-date field accepted arbitrary strings and conflicting period controls. | `backend/src/modules/reports/dto.mts`, `service.mts`; current Overview controls. | Removed the ignored Overview city field; validate date-only format and reject mixed date/preset/range inputs. |
| P2 | “SLA breached” currently means tickets in the selected creation cohort that are currently overdue and not CLOSED; it is not historical SLA breach performance. `TicketStatusHistory` exists, but no SLA breach event history is stored. | `repository.mts` SLA predicates; `Ticket.slaDueAt`, `closedAt`, `TicketStatusHistory`. | Keep the current metric definition explicit; test deadline boundaries and ensure labels/exports say currently overdue. Do not fabricate historical breach counts. |
| P3 | Existing report export unit tests only assert generated buffer/string content from in-memory mock objects; they do not parse actual Excel/CSV files or prove endpoint filter propagation. | `backend/src/modules/reports/reports.export.test.mts`; existing E2E requires independent inspection. | Add focused file-content and database-backed/browser evidence; distinguish these results from prior mocks. |

## Verified status definitions from schema

`TicketStatus` currently contains only `OPEN`, `IN_PROGRESS`, `PENDING`, and `CLOSED`. There is no distinct resolved, partially-done, cancelled, or reopened status. The report aliases `partialDone` to `IN_PROGRESS`; completion is `CLOSED / total selected tickets`, rounded to the nearest integer percent. Date-filtered ticket metrics use `createdAt`, not resolution date. This is a creation cohort. Historical reopen/close cycles are not reconstructed by current report metrics.

## Independent verification matrix

| Area | Result | Evidence / limit |
|---|---|---|
| Overview KPI, charts, recent tickets | Implemented and independently verified for a synthetic one-ticket cohort | Real browser screenshot and API response. A one-row fixture showed 1 ticket / 1 open. Branch and created-date cohort integration asserted. Full empty/loading/error UX matrix not exhaustively exercised. |
| Users list/search | Implemented and independently verified | Browser searched a real synthetic employee and verified zero rows for a non-match. PostgreSQL integration compares searched page and leaderboard populations. |
| Users export | Corrected and independently verified | Export now receives shared search/date/branch state; the full leaderboard is exported outside current-page pagination. Browser parsed downloaded CSV for name and employee ID and asserted `search`, `preset`, `branchId` query values. Ranking remains done-count then completion-rate order; the list has no user-controlled sort. |
| Individual user report/export | Implemented and independently verified | Browser drilled into the employee, downloaded detail CSV, checked name, and asserted the employee ID query parameter. |
| Customer list/search/city | Implemented and independently verified for source/API behavior | Generic UI search matches company name or city. There is no dedicated city selector. PostgreSQL fixtures with identical company names in Pune/Mumbai verify both company search results remain distinct and the backend city filter selects Pune. |
| Customer list/export population | Corrected and independently verified | Page-level customer export now uses the same search/city/branch/date customer population as the list, including active customers with zero matching tickets where the selected scope allows them. It exports all records, not the current page. PostgreSQL integration confirms the zero-ticket, duplicate-name, inactive, and deleted cases. |
| Individual customer report/export | Implemented and independently verified | Browser drilled into a customer and downloaded a detail CSV; it contained the target company and used that customer’s ID. Database integration parsed actual generated Excel worksheets and checked ticket history rows and tenant/branch denials. |
| Branch selector and scope | Implemented and independently verified in scoped tests | The real browser request carried its authorized branch. Integration asserts branch-specific Overview, employee search, and customer detail results; unauthorized branch detail returns 403. Raw Overview SQL now applies branch and tenant predicates. |
| Date presets/custom dates | Partially verified | Browser exercised `this_month`; deterministic PostgreSQL tests exercised a custom November range. DTOs enforce paired dates, ordering, supported presets, and no preset/range combination. All six UI presets, leap/year boundaries, invalid browser ranges, and cross-timezone boundaries were not exhaustively executed. |
| Sorting/pagination | Source verified; limited runtime verification | Users and customers are server-ordered by ranking/company name; report exports are full-filtered sets, not the current page. No user-configurable table sorter is exposed. Page boundary cases were not exhaustively tested. |
| Loading/empty/error/responsive/repeated export behavior | Partially implemented; not fully verified | Report query boundaries treat `isFetching` as loading, hiding stale data during filter changes. The export control has a synchronous in-flight guard. Desktop browser workflow succeeded previously; mobile/tablet, API failure, rapid repeated export and filter-during-load were not browser exercised. |
| Authentication / tenant isolation | Implemented and partially independently verified | Anonymous Overview request returned 401 in the real browser test. Report routes use auth middleware, ORG_ADMIN role, `REPORTS_READ`/`REPORTS_EXPORT`, server-derived organization identity, feature gate, and authorized branch resolver. PostgreSQL integration verifies foreign tenant customer detail returns 404 and foreign data is absent from branch summaries. A complete permission-matrix/API fuzz suite was not run. |
| Export files | Implemented and independently verified for representative files | Browser downloaded and read real Overview, user leaderboard, individual user, customer performance, and individual customer CSVs from the actual backend. It checked headers/identifiers and selected filters. Integration opened the generated customer Excel workbook and checked `Customer Summary`, `Ticket History`, `Assigned Users`, `Categories`, and four ticket rows. CSV formula escaping is asserted with a formula-looking Unicode customer name. Full cell-by-cell Excel coverage for every export and all injection/Unicode edge cases remains incomplete. |
| Report status / SLA | Definitions verified; label corrected | Schema has `OPEN`, `IN_PROGRESS`, `PENDING`, `CLOSED` only. Totals are creation-cohort counts over non-deleted tickets and reconcile. Completion is CLOSED/total, rounded to nearest integer. `sla.breached` is *currently overdue*: due date `<= now`, SLA non-null, non-CLOSED; at-risk is `now < due <= now + 2 hours`; both inherit selected `createdAt` cohort and branch. Closed historical breaches are excluded. No durable SLA breach event is stored, so historical breach rate, reopened-cycle history, response time, and resolution-time distributions are unsupported. UI and Excel/CSV now label the value “Currently overdue.” |
| Soft deletion and customer status | Corrected and independently verified | Report ticket queries and raw SQL exclude soft-deleted tickets; customer list/detail exclude soft-deleted customers. Customer list and totals include active rows only; inactive customer detail may still be retrieved directly by an authorized org admin. Employee performance population is active employees. |
| Multi-branch customer meaning | Verified against schema | A customer has no direct branch foreign key. Branch customer lists use existence of a ticket in the selected branch; across all branches, active zero-ticket customers can appear. Branch metrics count only scoped tickets. No customer-to-branch schema was introduced. |
| Rate limiting / performance | Unverified at scale | Single synthetic browser workflow received successful report responses; no 429 occurred. No 100/1,000/10,000-ticket benchmark, query-count measurement, query-plan review, memory profile, or sustained dashboard load run was performed. Production Nginx compatibility is not verified; the separately reported gateway restriction remains a release blocker. |
| Production / migration | Not performed | No production request, deployment, migration, or existing application database write was made. No reporting migration was introduced. |

## Metric and date definitions

All ticket metrics use `createdAt` as a **ticket creation cohort**, with inclusive `createdAt >= from AND createdAt <= to`, authenticated organization, authorized branch scope, and `deletedAt IS NULL`. They do not mean tickets resolved during the date range. Current status groups are mutually exclusive: OPEN (UI legacy `pending`/“Open”), PENDING (UI legacy `waiting`/“Pending”), IN_PROGRESS (`partialDone`/“In progress”), and CLOSED (“Closed”). Their sum equals total. The completion rate is `round(CLOSED / total * 100)` and is zero for an empty cohort. Ticket assignment summaries use the ticket’s current `assigneeId` for grouped attribution; historical `TicketAssignment` membership is included in selection but does not create an SLA or historical resolution event.

The UI exposes Today, Yesterday, This Week, Last Week, This Month, Last Month and a custom date range. Presets are resolved by `date-fns` in the backend process timezone. Custom date instants are produced in the browser timezone and passed with offsets. No organization timezone configuration was found. The local backend process resolved to `Asia/Calcutta`; production container timezone parity has not been demonstrated, so exact boundary parity still needs staging verification.

## Corrections made

1. Applied authorized branch and tenant predicates to Overview daily-trend and city raw SQL; excluded soft-deleted tickets from report aggregates/details/exports.
2. Wrapped branch membership conditions in `AND` so search `OR` predicates cannot replace them.
3. Shared Users and Customers search state with page exports; leaderboard backend search now matches the displayed list. Exports carry branch/date/search and include the complete filtered population.
4. Aligned customer performance export with the customer list population, including zero-ticket customers, and filtered out inactive/deleted customer rows consistently with the current list rule.
5. Removed the second conflicting export date dialog; top-level exports use the current Reports page’s date selection.
6. Added report-safe CSV construction that maps display headers to DTO fields and prefixes formula-like text before CSV quoting.
7. Renamed misleading SLA “breached” presentation/export labels to “Currently overdue,” preserving the underlying current-overdue calculation.
8. Fixed conditional `useExportData` hook calls in both detail panels. Targeted ESLint initially found these two hook-order violations; moving the hook before the empty-data return removed both errors.
9. Removed the ignored Overview city DTO field and validated its legacy single-date input; added an exclusivity check against preset and custom ranges.
10. In final targeted verification, parsed all five Excel export types from isolated PostgreSQL report fixtures; corrected two test assertions to match actual workbook headers and column positions.
11. Added a synchronous export submission lock and included `isFetching` in report loading boundaries, preventing duplicate quick exports and stale filtered results from being presented as current.

## Actual verification performed

The required `SUPPORTMI_REPORTS_AUDIT_AND_IMPLEMENTATION.md` was absent from both checkouts, so this audit independently reviewed the source and schema. The existing isolated cluster was started only after its connection was confirmed as `saassupportmi_test` / `test_admin` / port `55435`; the integration guard passed before test fixture creation. A separately seeded synthetic organization on that database was removed by its exact unique slug after the browser run. Follow-up SQL showed zero remaining `reports-audit-*`, `reports-foreign-*`, or `reports-live-*` organizations. No application database was modified. The isolated PostgreSQL server and test web servers were stopped after verification.

| Check | Actual result |
|---|---|
| Backend `npm run typecheck` | PASS |
| Backend focused reports tests (`reports.integrity.integration.test.mts`, `reports.export.test.mts`, `reports.dto.test.mts`) | 3 files, 10 tests passed in final run; PostgreSQL used for 5 integrity tests |
| Frontend production `npm run build` | PASS after final UI changes |
| Targeted ESLint on Reports panels/page/export button | PASS, 0 errors after hook correction |
| Unmocked Playwright browser-to-backend-to-PostgreSQL flow | 1 passed, 0 failed in final run; real org login, Reports page, user search/no-match, customer search, five CSV downloads (Overview, user list, user detail, customer list, customer detail), branch/date/search propagation, direct anonymous 401, and expected synthetic identifiers checked. `page.route` and mocked API responses are absent from this test. |
| Generated Excel content | All five report Excel types generated from isolated PostgreSQL fixtures and parsed; representative sheets, fields, identities, ticket counts and summary totals asserted. Customer-detail workbook additionally verifies four named worksheets and four synthetic ticket rows. |
| Frontend targeted Vitest discovery | No Reports unit test files matched (`No test files found`); this is not counted as a passing unit suite |
| Backend build | PASS (`npm run build`) |
| Large-scale performance, complete date matrix, full permission matrix, mobile/responsive and error/retry cases | NOT RUN; no results claimed |

The first Playwright iteration failed because a text locator also matched a hidden tab panel. The test was corrected to scope assertions to the active tab, then the full workflow (including detail exports and the anonymous 401 assertion) passed. This was a test-selector correction, not an application data failure.

## Relevant files in this release scope

- Backend: `backend/src/modules/reports/{controller,dto,export.service,interface,repository,router,service}.mts`
- Backend tests: `backend/src/modules/reports/reports.export.test.mts`, `backend/src/modules/reports/reports.integrity.integration.test.mts`
- Backend DTO tests: `backend/src/modules/reports/reports.dto.test.mts`
- Frontend: `frontend/src/features/reports/{CustomersReportPanel,OverviewPanel,UsersReportPanel}.jsx`; `frontend/src/views/SuperAdmin/ReportsAndPerformance/{ExportButton,index}.jsx`
- Browser test: `frontend/e2e/reports-live.spec.js`
- Final release closure: `docs/SUPPORTMI_REPORTS_FINAL_RELEASE_CLOSURE.md`
- Audit: `docs/SUPPORTMI_REPORTS_INDEPENDENT_AUDIT_AND_CLOSURE.md`

Unrelated dirty files in the checkout were not modified as part of this closure. No commit, push, migration, or deployment was performed.

## Release patch, rollout, and rollback

The focused release patch is `docs/SUPPORTMI_REPORTS_RELEASE.patch`; it contains only the report code, report-specific tests, browser spec, and this audit. Exclude the already-dirty customer/employee import, authentication, billing, infrastructure, generated Prisma, and ticket-management changes. Review the focused diff and run staging with its own database before applying it to any shared release branch. No migration is required for these corrections. Staging acceptance should include the real report browser journey, expected branch and timezone behavior, performance at 100/1,000/10,000 tickets, full permission matrix, and Nginx rate-limit compatibility.

Rollback by restoring the prior compatible Reports frontend/backend files as one versioned release, or by disabling report navigation/exports through an existing reports feature control if rollback policy supports that. Keep prior deployment artifacts and configuration available; do not roll back unrelated user/customer permissions or database state.

## Final recommendation: NO-GO

The scoped source corrections, focused real-database tests, production builds, lint, and representative unmocked browser exports pass. Production release remains **NO-GO** until larger-scale report performance, timezone parity, broader permission/security cases, mobile and failure-state workflows, and the separately reported production gateway rate-limit compatibility are verified in staging. This is not a production verification or deployment approval.
