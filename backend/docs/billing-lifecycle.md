# Subscription billing operations

Self-serve signup creates a local 30-day Basic trial. It creates no Razorpay
mandate. Authorizing a paid plan during the trial schedules its first recurring
charge for the trial end. The primary organization administrator manages billing.
Other organization administrators can view it. Platform-managed plans can have
an end date or remain active without one.

## Configuration

Set `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` and
`RAZORPAY_WEBHOOK_SECRET` in the backend environment. Configure the Razorpay
webhook to deliver subscription events to the application's existing webhook
route, using the same webhook secret. Enable authenticated, activated, charged,
pending, halted, paused, cancelled, completed, expired and resumed events.
Configure the backend mail transport and run the subscription scheduler for
trial reminders. `INDIA_GST_RATE_BPS` defaults to 1800.

Prices are GST-exclusive. India billing addresses receive India GST independently
of display currency. Unknown countries do not receive India GST. Review existing
organization billing countries and provider plan mappings before rollout.
Annual prices derived from monthly prices use a 5% discount.

New immediate upgrades use a Razorpay subscription with a one-time upfront
proration add-on and a recurring start at the current period boundary. The
upgrade is completed after both the captured upfront charge and authorization
are confirmed. Existing order-based attempts remain recoverable. An upgrade
from a Basic trial charges for the remaining trial days and starts recurring
billing at the trial end. Subsequent upgrades credit already-paid coverage.
Eligible international card subscriptions can preview and confirm an immediate
in-place change for the same billing interval. Razorpay applies the adjustment.
Other payment methods use a replacement mandate. Scheduled changes use an
in-place update where supported, with a replacement mandate as needed.

The existing monetary database columns remain decimal for compatibility. Billing
calculations convert amounts to integer minor units for arithmetic and rounding.
Migrating all persisted monetary columns to integer units remains a separate
database migration and application compatibility change.

## Deployment and recovery

Apply the Prisma migration before deploying the new API and frontend. The
migration preserves existing billing countries, leaves existing branch quotas
unlimited and marks existing users' welcome messages as seen. Configure branch
quotas on the platform plan catalog as needed.

Billing mutations require a UUID `Idempotency-Key`. Reuse the same key for a
retry of the same request. A request marked `reconciliation_required` or left
`processing` blocks new billing mutations. First inspect the saved operation,
Razorpay subscription/payment and audit records. Use Billing's reconciliation or
cancellation flow when available. If the provider outcome is still uncertain,
escalate for operator reconciliation before clearing the request lock. Never
retry a charge blindly or delete billing history.

Use Razorpay test mode to verify checkout, deferred start, webhook retries,
cancellation and platform overrides before enabling live payments. A failed
platform override after a provider cancellation may require manual
reconciliation of the provider and local subscription.
