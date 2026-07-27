# SaaSSupportMi

Multi-tenant internal ticketing (Express / Prisma + React / Vite).

## Quick start (local)

```bash
# Backend
cd backend
cp ../.env.example .env.development   # fill secrets
npm ci
npx prisma generate
npm run dev

# Frontend (separate terminal)
cd frontend
cp .env.example .env                  # if present
npm ci
npm run dev
```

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
