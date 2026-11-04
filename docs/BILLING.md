# Subscription billing operations

SupportMi stores the catalog and subscription history in PostgreSQL. Razorpay is the payment and recurring collection provider; its plan catalog is separate and is not automatically synchronized from SupportMi.

## Plan mappings and prices

- SupportMi plan prices are tax-exclusive. Currency, amount, billing interval, and the linked Razorpay plan ID are stored locally.
- Razorpay plan IDs are immutable. Before checkout, SupportMi verifies a saved provider mapping against amount, currency, period, and interval. If no mapping exists, it searches the configured account for an exact match and creates a new provider plan only when none exists.
- A changed local price is a new provider mapping. Existing subscriptions retain their provider plan ID and local price/tax snapshot.
- Plan visibility is explicit. Public signup and organization plan lists only return active public plans; organization-specific Enterprise plan records stay private.
- India GST defaults to 18%. Set `INDIA_GST_RATE_BPS` to an integer basis-point value from `0` to `10000` to configure the rate. Other jurisdictions currently remain tax-free until a policy is implemented for them. Tax is calculated from the organization billing country, not the selected currency.

## Checkout and state changes

Pending public signups are stored before the Razorpay call; the organization and first admin are created only after provider authorization is verified. Browser signatures and webhooks are complementary verification paths. Both paths fetch/check provider state and rely on the database transaction for idempotent local activation. A local checkout timeout does not prove Razorpay failed: retries inspect the prior provider subscription, reuse a still-open checkout, complete a verified authorization, or cancel and confirm an expired attempt before opening another. Trial eligibility is claimed at the first signup attempt and is not restored after an abandoned checkout.

For organization plan changes, SupportMi writes a billing operation before contacting Razorpay. An immediate upgrade is a two-step replacement flow: collect the prorated amount as a one-time order, then authorize a replacement subscription scheduled for the verified period boundary. SupportMi calculates the expected proration from stored boundaries; same-interval changes prorate the recurring gross-price difference, while cross-interval comparisons use fixed 30-day months and 365-day years. A live trial has no source-plan credit. The current plan stays active until the server confirms both the captured order amount and the replacement subscription's plan, organization, authorization, and scheduled start date. Only then does SupportMi enable the new limits and schedule the source subscription to end at its boundary. An uncertain or incomplete outcome stays visible for reconciliation and blocks another immediate change.

Calls to Razorpay cannot be part of a PostgreSQL transaction. The operation record is persisted first, then the order and replacement subscription are created, then provider state is fetched and validated before local entitlements and charge history are updated. If a browser callback is lost, use the Billing reconciliation action to fetch captured order payments and subscription state. Resume the same operation; do not create a second order or replacement subscription.

Scheduled upgrades use a replacement subscription whose start date is the current subscription boundary. SupportMi keeps current entitlements until authorization; cancellation of the replacement is verified before resuming the source subscription.

An organization admin can abort an incomplete immediate upgrade. SupportMi first cancels and verifies the replacement subscription, then voids an authorized proration payment or refunds a captured proration charge. A refund still processing remains in reconciliation and blocks a new billing change. A separate mandate verification payment is not treated as the proration charge or refunded by SupportMi.

## Environment and verification

Keep `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, and `RAZORPAY_WEBHOOK_SECRET` on the backend. Configure distinct credentials and webhook secrets for Test Mode, staging, and production. Razorpay test transactions must use Test Mode credentials and the corresponding Test Mode webhook secret.

Enterprise quote requests are persisted and create in-app notifications for active platform admins. The public Enterprise catalog plan has standard monthly and yearly pricing and can be selected during signup. Platform admins can also create expiring organization-specific offers with custom limits, features, price, currency, interval, and terms. A stable idempotency key prevents duplicate offer plans; reusing a key with different terms returns a conflict. Offers store a tax snapshot, do not change current entitlements, and remain private. Organization admins can select Upgrade now or At renewal; checkout and finalization revalidate organization, expiry, plan price, currency, interval, and tax snapshot. The offer is marked completed only when the plan change takes effect.

For local development, `npm run db:setup:dev` applies migrations, generates the client, and runs the idempotent seed. The seed creates public Basic, Business, and Enterprise plans with INR monthly and yearly prices, platform admin, demo organization, and organization roles. It reads bootstrap credentials from `.env.development`.

The automated suite covers tax and billing arithmetic, signup checkout persistence/reuse/late authorization, private offer creation and idempotency, quote admin notifications, and immediate-upgrade cancellation/refund reconciliation. It does not yet include the full mocked Razorpay lifecycle matrix for renewals, cancellation ordering, webhook idempotency/order, scheduled Enterprise activation, and every refund failure state. Frontend tests remain helper focused. Razorpay Test Mode credentials and the read-only plans endpoint were verified; no Test Mode checkout or payment was initiated. Before enabling paid plan changes for real customers, run the complete checkout, renewal, cancellation, upgrade, webhook, and refund matrix with the merchant's Test Mode account and review its actual webhook payloads and replacement start dates.
