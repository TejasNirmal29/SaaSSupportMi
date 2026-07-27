# Internal Ticketing SaaS — Product Design

**Product:** SaaSSupportMi as **internal helpdesk ticketing only**  
**Rule:** If it is not about tickets, it does not ship.

---

## 1. Product definition

A multi-tenant SaaS for **companies to run internal IT / ops support**:

- Employees open tickets
- Agents work tickets
- Admins configure users, SLA, categories, and reports

**Out of scope:** warranty, expenses, GST/customer CRM, field clock-in, sales enquiry, inventory, billing catalogs, visitor/geofence, or any non-ticket workflow.

---

## 2. Roles (enterprise RBAC)

| System role (`User.role`) | Access |
|---|---|
| **Platform Super Admin** (`PLATFORM_SUPER_ADMIN`) | Create/suspend orgs, assign plans, platform analytics — not org-scoped |
| **Org Admin** (`ORG_ADMIN`) | Tenant admin portal; capabilities from OrgRole (`org-owner` / `administrator`) |
| **Employee** (`EMPLOYEE`) | Employee portal; capabilities from OrgRole only |

Custom OrgRoles (Helpdesk Agent, Supervisor, Employee, Field Technician, …) define modular permissions and **ticket visibility** (`OWN` | `ASSIGNED` | `TEAM` | `DEPARTMENT` | `BRANCH` | `ORGANIZATION`).

Org structure: **Departments**, **Teams**, **Branches** — used for membership and ticket visibility scopes.

Plans: **Basic** / **Business** / **Enterprise** (manual assignment by Platform SA; limits enforced in API).

No public customer portal. Employees are internal users in the same organization.

---

## 3. Ticket model

### Priority
`Low` · `Medium` · `High` · `Critical`

### Status
`Open` → `In Progress` → `Pending` → `Resolved` → `Closed`

### Ticket fields (minimum)
- Subject, description
- Priority, status
- Requester, assignee (agent)
- Category / issue type (optional taxonomy)
- Created / updated / first-response / resolved timestamps
- SLA due / breach flags

### Collaboration
- **Comments** (threaded discussion)
- **Attachments** (on ticket or comment)
- **History** (status changes + key field changes)
- **Audit log** (admin/security actions)

### Notifications (email + in-app)
- Ticket created / assigned
- Comment added
- Status changed
- SLA warning / breach

### Discovery
- Full-text search (subject, body, ticket no.)
- Filters: status, priority, assignee, requester, category, SLA state, date range
- Dashboard: open volume, by priority, SLA compliance, agent workload, age buckets
- Reports: export CSV/Excel for ticket lists and SLA metrics

---

## 4. Navigation (tickets only)

**Admin:** Dashboard · Tickets · Agents & Users · Categories · SLA Policies · Reports · Audit Log · Settings  

**Agent:** My Queue · All Tickets · New Ticket · SLA At Risk · Profile  

**Requester:** My Tickets · New Ticket · Profile  

---

## 5. What to remove from current SupportMi

| Remove | Reason |
|--------|--------|
| Warranty | Not ticketing |
| Expenses | Not ticketing |
| GST fields / certificate uploads | CRM/tax, not tickets |
| Heavy Customers CRM + bulk import | Replace with lightweight Requester users |
| Clock-in / End of Day | Attendance, not tickets |
| Performance leaderboards | Replace with ticket/SLA reports |
| Sale Enquiry | Dead / non-ticket |

**Keep and evolve:** tickets, assignment, priority/status, history, attachments, escalation→SLA, notifications, audit, minimal categories.

---

## 6. Architecture

| Layer | Approach |
|-------|----------|
| Frontend | Existing React + Vite + Ant Design; responsive admin/agent/requester shells |
| Backend | Existing Express + Prisma; delete non-ticket modules |
| Database | PostgreSQL; add `Organization` + `organizationId` on all tenant rows |
| Files | Attachment storage only (`proof` → `attachments`) |
| Email | SMTP for transactional ticket events |
| Deploy | Existing Docker/nginx; host ports **3008 / 8008** (storage internal-only) |

### Target entities
`Organization`, `User` (role), `Ticket`, `TicketComment`, `TicketAttachment`, `TicketStatusHistory`, `SlaPolicy`, `SlaClock`, `Notification`, `AuditLog`, `Category` / `IssueType`

---

## 7. Security & scale

- JWT auth + role middleware; **every query scoped by `organizationId`**
- Rate-limit login; secure password reset
- Attachment size/MIME allowlist
- Append-only audit log
- Indexes on status, assignee, priority, SLA due
- Paginated lists; background jobs for SLA timers and email

---

## Implementation status

| Phase | Status |
|-------|--------|
| 1 — Strip non-ticket nav/API (warranty, expenses, GST UI, clock-out, bulk) | **Done** |
| 2 — Rename Calls→Tickets, Technician→Agent (UI); status/priority product labels | **Done** |
| 2b — Fresh Prisma schema + init migration (enums + drop unused tables) | **Done** |
| 3 — Comments thread + email notifications | Pending |
| 4 — Formal SLA policies | Pending (reminders = SLA At Risk for now) |
| 5 — Requester portal | Pending |
| 6 — Multi-tenant Organization | Pending |
| 7 — Polish | Pending |

**DB enums (fresh start — see `backend/FRESH_DB.md`):**
- Status: `OPEN` · `IN_PROGRESS` · `PENDING` · `RESOLVED` · `CLOSED`
- Priority: `LOW` · `MEDIUM` · `HIGH` · `CRITICAL`
- Paths: `/super-admin/tickets`, `/technician/tickets` (+ legacy `/all-calls` aliases)

## Success criteria

- A company can invite agents and requesters and run support **using only ticket screens**
- No nav item exists for non-ticket domains
- SLA breaches are visible and email-notified
- Admins can export ticket/SLA reports and review audit logs
