# SupportMi notifications

## Recipient matrix

| Event | In-app recipients | Email recipients |
| --- | --- | --- |
| New ticket | Authorized organization admins and assigned users | External ticket customer POC when email is enabled |
| Assignment | Newly assigned authorized users | Newly assigned users and external ticket POC when enabled |
| Removal | Removed user receives a generic notice without ticket details | Removed user and external ticket POC when enabled |
| Status change | Authorized requester, creator, assignees and organization admins | External ticket POC when enabled |
| Closure / reopening | Authorized requester, creator, assignees, admins and branch head | External ticket POC when enabled |
| Public comment | Authorized requester, creator and assignees | External ticket POC when enabled |
| Internal comment | No notification | None |
| SLA reminder | Authorized assignees | Authorized assignees when enabled |
| SLA escalation | Authorized organization admins and branch head | None |
| Vendor approval requested | Branch manager with ticket read and vendor approval permissions | That branch manager |
| Vendor assignment | No vendor account required | Selected authorized vendor contacts, with secure access links |
| Vendor completion submitted | Authorized branch head and requester / creator | The same authorized users |
| Vendor completion rejected / evidence requested | None | Assigned vendor contacts |
| Subscription expiry | Active organization admins | Active organization admins at the three-day window |
| Enterprise quote request | Active platform super admins | None |

Ticket notifications exclude the acting user, except an approval request to the designated head. A branch head is the branch manager, who may have an admin or employee role. Ticket read permission, organization membership and the current ticket visibility rules apply. Branch-scoped users must belong to the branch even when they created the ticket. Historical ticket notifications are checked against current access on every list, count and read operation. Removed users receive no ticket ID or subject.

## Delivery and decisions

In-app events are written with the domain transaction. A per-event, per-recipient key allows repeated assignments while preventing duplicate delivery of the same event. SLA reminders and escalations occur once per ticket under the configured organization thresholds. Subscription reminders occur once per expiry date and window. Legacy email sentinel rows are hidden.

Ticket and vendor emails use the ticket email outbox. Subscription emails use the subscription email outbox. Workers retry delivery according to their existing policies. Failed ticket email rows require operational review after the retry limit. Email delivery requires the existing SMTP configuration and running workers. Configure `APP_PUBLIC_URL` or `FRONTEND_BASE_URL` for usable links.

The following choices are subject to product confirmation.

- Customer email is limited to external tickets with an active customer POC and the email plan feature enabled.
- An organization admin without ticket permission receives no ticket details. A designated branch head without approval permission cannot receive an actionable vendor approval request.
- Assignment removal uses a generic message because access may have been lost. Vendors receive secure email links and have no in-app bell.
- SLA escalation currently follows the existing one-level escalation model. No escalation email is sent.

## Navigation and verification

Ticket and vendor review notifications open the recipient's ticket detail page. Subscription notices open organization billing. Quote requests open the platform plans page at Enterprise quote requests. Deleted or inaccessible tickets are removed from the notification results.

The migration `20261215120000_notification_events` adds event keys and notification types and replaces the old entity-level uniqueness constraint. Deploy the migration before starting the updated backend. Regenerate the Prisma client after schema changes.

Run the isolated database integration suite with the repository's `TEST_DATABASE_URL` and `TEST_DATABASE_MIGRATION_URL` configuration. Run the UI suite from `frontend` with `npx playwright test --config playwright.notifications.config.js`. Set `PLAYWRIGHT_CHROME_EXECUTABLE` to use an installed Chrome executable when the bundled browser is unavailable. The tests use a mocked mail transport and mocked browser API responses.
