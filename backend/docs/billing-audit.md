# Billing lifecycle audit

## State and access

| Transition | Expected effect |
| --- | --- |
| New Basic signup | One local trial, with no Razorpay mandate. The trial window is bounded by signup time. |
| Paid checkout | A created checkout grants no access. The server verifies the provider subscription, organization and plan binding, captured amount and currency before updating the organization plan. |
| Upgrade now | Review the prorated amount, then verify the provider payment and authorization. Replacement or eligible in-place workflows retain the current billing boundary. |
| Scheduled change / renewal | The existing plan remains in force until the effective boundary and verified payment. Authorization alone does not activate a paid change. |
| Cancellation | Stop future collection according to the provider state; retain access for the paid or trial window. After expiry, only billing access remains for the primary administrator. |
| Lower plan after expiry | Start a new checkout. Check active users, admins, branches and customers, current-month tickets and stored bytes against the target limits. Historical records remain. |
| Platform assignment | An unpaid assignment requires payment of the assigned terms. Platform-managed access can have an end date or no end date. Force override retires the previous mandate and records the change. |

The organization plan is the source of feature flags and quota limits. Subscription
rows hold status, billing interval, currency, paid dates and price snapshots.
Provider verification controls paid activation. The API resolves current
organization entitlements for requests; open browser tabs refresh on focus,
visibility changes and every minute while visible.

Delayed events from replaced subscriptions cannot restore the old plan. Abandoned
unpaid checkout attempts are excluded from current-subscription selection.
Activation rechecks quotas under the organization lock. If a captured payment
cannot be applied due to usage, the operation is retained for reconciliation and
the buyer is warned against paying again. A new checkout is rechecked when
Billing loads. Scheduled changes requiring reconciliation may need operator
assistance with the provider. Check the provider payment and subscription before
issuing refunds or changing records.

## Pricing examples

Annual base price is monthly × 12 × 0.95. India GST defaults to 18% and is
calculated separately using the billing country. Other countries currently do
not receive India GST. Price snapshots protect existing agreed terms.

| Example | Base | India GST | Gross |
| --- | ---: | ---: | ---: |
| Basic monthly | ₹999.00 | ₹179.82 | ₹1,178.82 |
| Business yearly | ₹28,488.60 | ₹5,127.95 | ₹33,616.55 |
| Enterprise yearly | ₹56,988.60 | ₹10,257.95 | ₹67,246.55 |

For a same-interval Basic → Business upgrade with 15 of 30 days remaining,
the base adjustment is (₹2,499 − ₹999) × 15/30 = ₹750.00, plus ₹135.00 GST,
for ₹885.00 today. The future recurring price remains the target plan price.
The implementation rounds remaining time to whole days and uses 30/365-day
target cycles when comparing different intervals. Trial upgrades charge the
remaining trial days against the target cycle. Provider minimum-charge rules
still need verification in Razorpay Test Mode.

## Verification boundaries

| Scenario | Coverage |
| --- | --- |
| Monthly and yearly upgrades, rounding, calendar boundaries | Unit tests for all six same-interval plan pairs, cross-interval arithmetic and tax helpers. |
| Active higher plan and expired lower-plan selection | Billing policy unit tests and mocked browser tests. |
| Quota boundaries and inactive records | Unit tests for exact, exceeded and unlimited limits; active-record filters are checked. |
| Payment received after usage increases | PostgreSQL integration test covers reconciliation, re-verification and a delayed old webhook. |
| Webhook replay, stale events, invalid signatures and plan mismatch | Mocked webhook tests. |
| Cancellation, renewal and platform override | Unit tests for cancellation and override; mocked browser tests for renewal and access messages. |
| Organization-wide access | Authentication and plan-context tests, plus PostgreSQL organization-login isolation tests. Browser refresh uses current session data. |
| Payment notices | Mocked outbox tests check per-payment deduplication. Actual mail delivery is unverified. |
| Razorpay checkout, refunds, mandates, real webhook delivery | Not exercised against Razorpay Test Mode. |
| Concurrent ticket and storage reservations | PostgreSQL integration tests verify that only one of two requests succeeds at the limit. Concurrent user/customer creation and provider/database fault injection remain unverified. |

Paid subscriptions without a verified end date fail closed. Only explicitly
platform-managed active subscriptions can have indefinite access. Review legacy
paid rows with missing period dates before rollout.

Unit tests use mocked provider and database calls. Browser tests use mocked API
responses. Real Razorpay mandates, bank authentication, webhook delivery,
refunds, database concurrency and mail delivery require a dedicated test
environment. Integration tests require both `TEST_DATABASE_URL` and
`TEST_DATABASE_MIGRATION_URL` for the same loopback test database, with
`test_admin` for the test connection. Do not use production credentials.
