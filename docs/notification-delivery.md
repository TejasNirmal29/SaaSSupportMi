# Notification delivery

The notification service applies organization, active-account, ticket-read and current ticket-visibility checks to ticket recipients. Branch visibility remains a hard boundary. The actor is excluded except when the branch head must approve their own vendor request. A removed assignee receives a generic notice without a ticket link.

Roles with portal access disabled do not receive ticket notifications. Existing sessions for those roles are rejected by authentication middleware.

## Findings and deployment

- Named requesters were omitted from ticket ownership checks when another user created the ticket. Both database and in-memory access checks now include them.
- Supervisor visibility ignored the role's configured value. Visibility now follows the current role configuration.
- Vendor decisions and updates were routed as generic status events or only emailed. Dedicated notification types now identify the workflow.
- Internal comments had no notification path and could be returned to users without internal-note permissions. Internal notes now require ticket update and comment permissions, including when reading historical notices.
- Notification styling now supplies explicit theme-aware text and surface fallbacks. The original production screenshot could not be reproduced against a live deployment, so its precise cause remains unconfirmed.

Deploy the Prisma migration `20261216120000_internal_notification` and regenerate the Prisma client before starting the updated backend. Deploy the frontend with the updated backend. Existing missing notifications are not backfilled.

## Recipient matrix

| Event | Internal recipients | Other channels |
| --- | --- | --- |
| Ticket created | Organization admins, users with assignment permission, assignees and the named requester | External customer contact email when enabled |
| Assigned / reassigned | Newly assigned users | Assignment email when enabled |
| Removed | Removed user, with a generic notice | Generic email when enabled |
| Status changed | Organization admins, assignees, creator and named requester | Customer email when enabled and requested by the workflow |
| Public comment | Assignees, creator and named requester | External customer contact email when enabled |
| Internal note | Assignees and users with assignment permission who also have update and comment permissions | No external email or note content in the notification |
| Closed / reopened | Organization admins, assignees, creator, named requester and branch head | Customer email when enabled and requested by the workflow |
| SLA reminder | Assignees | Email through the existing SLA outbox |
| Escalation | Organization admins, branch head and users with escalation permission | In-app |
| Vendor assigned | Assignees, creator, named requester and branch head | Authorized vendor contacts receive secure access links |
| Vendor approval requested | Branch head with vendor approval permission | Approval email to the branch head |
| Vendor approved / rejected | Assignees, creator, named requester, approval requester and organization admins | Approved vendors receive secure assignment email |
| Vendor status updated | Assignees, creator, named requester and branch head | In-app |
| Vendor completion submitted | Branch head, creator and named requester | Existing completion review email |
| Completion rejected / evidence requested | Assignees, creator and named requester | Vendor contacts receive action-required email |
| Subscription expiry | Active organization admins | Existing subscription email outbox |
| Enterprise quote | Active platform super admins | In-app |

Creator and named requester can be different people. All ticket recipients must still have access to the ticket. Email delivery depends on the workflow and configured plan where applicable. External customers and vendors use their existing secure flows and have no internal notification bell.

Internal notes require both ticket update and comment permission. Their contents are excluded from notifications and external responses. Historical internal notices are hidden if these permissions are removed.

The open panel refreshes every 30 seconds and the unread count every 60 seconds while the window is focused. Both refresh on focus. Marking a notification read invalidates both queries.

## Verification

Run backend integration tests against an explicitly configured loopback PostgreSQL test database with the `test_admin` login and both `TEST_DATABASE_URL` and `TEST_DATABASE_MIGRATION_URL` set. The integration runner applies migrations to that database.

From `frontend`, run `npx playwright test --config=playwright.notifications.config.js` for mocked UI tests. After applying the test migrations, run `npx playwright test --config=playwright.notifications-live.config.js` with `TEST_DATABASE_URL` set for authenticated browser tests. The live fixture server binds to loopback and does not start email workers.

The live tests use isolated fixture accounts, including each built-in organization role, a branch head, a role without portal access and platform access levels. They exercise the notification component with the real API and authentication middleware. Screenshots from the authenticated test harness are saved in `docs/notification-screenshots`.
