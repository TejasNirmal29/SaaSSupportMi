# Vendor reporting

The Vendors tab appears in Reports when the organization has vendor fulfillment enabled and the user has report access on a plan with Reports. Export additionally requires `reports:export`. Vendor assignment permission is independent.

The report API rejects requests while vendor fulfillment is disabled. Historical records remain in the database and become visible again if fulfillment is re-enabled. This follows the requested visibility policy.

## Metrics

- Total and active vendors count the organization-wide vendor directory, including inactive vendors in the total.
- Assignments count assignment records by `assignedAt` within the selected period and authorized ticket scope. Reassignments count separately. Unique tickets count distinct ticket IDs in that cohort.
- In progress counts active assignments in ACCEPTED, IN_PROGRESS or PARTIALLY_COMPLETED status within the assignment cohort.
- Completed counts assignments with a recorded `completedAt` in the assignment cohort. The vendor workflow records this at approved ticket closure.
- Average completion hours uses nonnegative assignment-to-completion durations. Completion rate divides completed assignments by all assignments in the cohort, including revoked assignments. Both are unavailable when there is no applicable data.
- Pending approvals count currently pending approval records by `requestedAt` in the selected period.

Search filters the vendor table and export. Summary cards cover the selected period and authorized scope across vendors. Detail history follows assignment dates and includes revoked assignments. Branch filtering and ticket visibility apply to ticket-derived metrics and history. Vendor directory entries are organization-wide.

CSV and Excel export the filtered vendor list across all pages. No schema migration or new environment variable is required.
