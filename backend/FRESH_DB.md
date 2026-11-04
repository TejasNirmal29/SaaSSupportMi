# Fresh database setup (unified users, multi-tenant SaaS)

This product uses a **clean schema** — drop and recreate when upgrading from older builds that had separate `technicians` / `tech_notifications` tables.

## Schema highlights

| Area | Values |
|------|--------|
| **Users** | Single `users` table: `PLATFORM_SUPER_ADMIN`, `ORG_ADMIN`, `EMPLOYEE` |
| **Removed** | `technicians`, `tech_notifications`, warranty/expense legacy modules |
| **Org roles** | `org_roles` with permissions + `ticketVisibility` per organization |
| **Org structure** | `departments`, `branches`, multi-branch user memberships |
| **Tickets** | Required branch + `assigneeId` → `users`; comments; attachments; soft delete; `slaDueAt` |
| **Helpdesk** | Org `settings.tickets` (SLA hours), saved views, canned responses |
| **Notifications** | One `notifications` table for all org members |
| Plans | Basic / Business / Enterprise |
| Tenancy | `organizationId` on all tenant tables |

**Out of scope for now:** external customer portal, vendor assignment.

Existing organizations receive a `Head Office` branch during the branch migrations. Existing users are assigned a primary membership, and legacy tickets are backfilled to their requester's/creator's branch (or the organization HQ) before `tickets.branchId` becomes required.

Init migration: `backend/prisma/migrations/20260719200000_saas_tenancy/`  
RBAC / org-structure migration: `backend/prisma/migrations/20260722120000_enterprise_rbac/`

**Production note:** Apply both migrations in a maintenance window. The Role enum remap (`SUPER_ADMIN`/`TECHNICIAN`/`REQUESTER` → `ORG_ADMIN`/`EMPLOYEE`) is not online-safe under concurrent traffic. Always `migrate deploy` on a DB clone first.

## Local / server (empty Postgres)

```bash
cd backend
# Point DATABASE_URL at an empty database (or drop/recreate)
npx prisma migrate reset --force
# or on a brand-new DB:
npx prisma migrate deploy
npx prisma generate
npm run seed
```

## Seed accounts

| Role | Email (default) | Notes |
|------|-----------------|-------|
| Platform Super Admin | `SA_L1_EMAIL` / `PLATFORM_SA_EMAIL` | Creates orgs, assigns plans |
| Demo Org Admin | `SA_L2_EMAIL` | Org slug `demo`, Business plan |

## Login routes

| Portal | UI | API |
|--------|-----|-----|
| **Organization** (admins + agents) | `/auth/org/{slug}` e.g. `/auth/org/demo` | `POST /api/v1/auth/org/login` (body includes `orgSlug` from URL) |
| Workspace picker | `/auth/org` | Enter slug → redirects to `/auth/org/{slug}` |
| **Platform console** (SaaS operator) | `/auth/platform` | `POST /api/v1/auth/platform/login` |
| **Sign-in hub** | `/auth/login` | — |

Requester portal login is blocked until that UI ships. Legacy URLs (`/auth/admin-login`, `/auth/technician-login`, etc.) redirect to `/auth/org`.

## Deploy note

Use a dedicated database (e.g. `saassupportmi`) — do not reuse sibling product DBs.
