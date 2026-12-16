# Public ticket IDs

Ticket numbers remain unchanged and retain their organization scope. The database generates a random UUID-based `SM-…` public ID for new tickets and enforces uniqueness. The column remains nullable during the rollout so existing tickets can be backfilled in batches. The application displays the public ID in ticket details and includes it in new customer tracking emails.

## Deployment

1. Back up the database and schedule the Prisma migration. Its unique index creation can block writes on a large `tickets` table, so plan the deployment window accordingly.
2. Deploy the migration and compatible backend. Keep the old frontend available until the backfill finishes.
3. In the backend environment, with the intended database credentials supplied securely, run the backfill dry run using `node scripts/backfill-public-ticket-ids.mjs`.
4. For an explicitly approved production rollout, run `node scripts/backfill-public-ticket-ids.mjs --apply --confirm-production`. The script processes batches of 500 and reports remaining rows. Re-run if any rows were locked. Local development only needs `--apply`.
5. Verify the remaining count is zero, then deploy the frontend. Existing `?org=…&ticket=…` links still resolve.

Public lookup displays status and dates. Conversation, subject and description require a 15-minute link emailed to the current ticket contact. Configure SMTP and `APP_PUBLIC_URL` for the public website. Tickets without an active contact email show status only and direct customers to support. Existing links now require email verification for details.
