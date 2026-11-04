# SaaSSupportMi

Multi-tenant internal ticketing (Express / Prisma + React / Vite).

## Quick start (local)

Use your local PostgreSQL service by setting `DATABASE_URL` in
`backend/.env.development`. The ignored frontend and backend env files are
provided locally; do not commit them. The PostgreSQL service must be running
and the database/user in `DATABASE_URL` must already exist.

```powershell
# Install dependencies once
cd backend
npm ci
cd ../frontend
npm ci
cd ..

# Apply migrations and seed plans + the demo organization
cd backend
npm run db:setup:dev

# In separate terminals
cd backend
npm run dev

cd frontend
npm run dev
```

Docker is optional. To run an isolated PostgreSQL 16 database instead, use:

```powershell
docker compose --env-file backend/.env.development -f infra/docker-compose.local.yml up -d
```

The seeded platform admin and demo organization admin credentials are in
`backend/.env.development`. Sign in at `/auth/platform` or `/auth/org/demo`.
## Deploy

- First-time host setup: [`infra/FIRST_DEPLOY.md`](infra/FIRST_DEPLOY.md)
- Ports & data paths: [`infra/PORTS.md`](infra/PORTS.md)
- Make targets: `make bootstrap-prod`, `make deploy-staging`, `make deploy-prod`
- Branches: **`staging`** → staging host · **`production`** → prod host (no other branches deploy)

Canonical data root on the server: **`/mnt/racca-data/saassupportmi`** (not `/mnt/saassupportmi-data`).

## Docs

- Product design: [`docs/INTERNAL_TICKETING_DESIGN.md`](docs/INTERNAL_TICKETING_DESIGN.md)
- Layout notes: [`docs/STRUCTURE.md`](docs/STRUCTURE.md)
- Fresh DB: [`backend/FRESH_DB.md`](backend/FRESH_DB.md)

Never commit `.env*` files or `data/` uploads.
# Razorpay subscriptions (SupportMi)

New organizations can visit `/auth/signup` to compare plan limits and features, choose monthly or yearly billing, and select a configured currency before continuing to Razorpay checkout. INR yearly prices default to 12× the monthly price. Platform admins can edit plan prices for INR, USD, EUR, GBP, and JPY under **Platform → Plans**; a currency/period is available only after its price is configured. Enterprise uses a quote request instead of self-service checkout. Organization admins can open **Settings → Billing & subscription** to inspect subscription status and invoices, update payment details, renew, cancel at period end, or change plans. Immediate upgrades are supported for eligible international card mandates; otherwise the UI directs the admin to schedule the change at renewal. Checkout and webhook handling use the backend Razorpay keys; the key secret is never sent to the browser. Seeded INR monthly prices are Basic ₹999 and Business ₹2,499; Enterprise is quote based, and Basic includes a one-time 30-day trial.

Set `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` in the backend environment. In the matching Razorpay account, configure a webhook to `https://<your-api-host>/api/v1/webhooks/razorpay`, copy that webhook's secret into backend `RAZORPAY_WEBHOOK_SECRET`, and subscribe to `subscription.authenticated`, `subscription.activated`, `subscription.charged`, `subscription.resumed`, `subscription.pending`, `subscription.halted`, `subscription.paused`, `subscription.cancelled`, `subscription.completed`, and `subscription.expired`. The backend queues idempotent subscription notices in an outbox and retries mail delivery on a schedule using SupportMi's SMTP configuration. For local development, expose the backend with a webhook tunnel and use the tunnel URL. The migrations add subscription lifecycle records, billing operations, webhook idempotency, prices by currency and billing period, Enterprise quote requests, and the subscription email outbox.

