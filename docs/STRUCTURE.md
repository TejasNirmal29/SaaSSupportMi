# SaaS Support MI — project structure

Tickets-only multi-tenant SaaS (aligned with CRMMI deploy patterns).

## Layout

```
SaaSSupportMi/
  backend/          Express + Prisma API
  frontend/         React + Vite SPA
  infra/            Docker / nginx / blue-green scripts
  docs/             Product & ops notes (see also backend/FRESH_DB.md)
```

## Frontend

| Path | Role |
|------|------|
| `src/features/helpdesk/` | Helpdesk page + SLA / views / canned tabs |
| `src/features/tickets/components/` | Shared comments, attachments, SLA badge |
| `src/features/reports/` | Ops reports panels |
| `src/views/SuperAdmin|Agent/` | Role shells (list/create/detail) |
| `src/views/Auth/` | Hub + `/auth/org/:slug` + platform |
| `src/navigation/` | Route tables |

## Backend

| Path | Role |
|------|------|
| `modules/tickets/` | Create, assignment, status, comments, attachments |
| `modules/helpdesk/` | Stats, SLA settings, saved views, canned responses |
| `modules/auth/` | Platform + org login |
| `modules/reports/` | Ops / users / customers reports |

## Auth

- Platform: `/auth/platform`
- Org: `/auth/org/{slug}` (email + password)
- Out of scope: external customer portal, vendor assign

## Deploy

See `infra/FIRST_DEPLOY.md` and `infra/PORTS.md`. Data disk: `/mnt/racca-data`.

## Removed legacy

Expense, warranty, performance UI/APIs; org “code” login field.
