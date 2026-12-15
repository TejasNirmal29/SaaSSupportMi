// Local-only fixture server for Playwright. It never starts mail workers.
import express from "express";
import cors from "cors";
import { randomUUID } from "node:crypto";
import { getIntegrationTestDatabaseUrl } from "@/lib/integrationTestDatabase.mts";
import { prisma } from "@/lib/prisma.mts";
import JWTService, { type JWTPayload } from "@/lib/jwt.mts";
import { DEFAULT_ORG_ROLE_TEMPLATES, P, resolvePermissionsFromOrgRole } from "@/lib/permissions.mts";
import { notifyTicketEvent } from "@/modules/notifications/service.mts";
import notificationRouter from "@/modules/notifications/router.mts";
import ticketRouter from "@/modules/tickets/router.mts";
import { globalErrorHandler } from "@/middlewares/error.middleware.mts";

if (process.env.NODE_ENV !== "test" || process.env.DATABASE_URL !== getIntegrationTestDatabaseUrl()) {
  throw new Error("An explicit isolated test database is required");
}

const suffix = randomUUID();
const plan = await prisma.plan.create({ data: { code: `NOTICE-${suffix}`, name: "Notification test" } });
const org = await prisma.organization.create({ data: { name: "Notification test", slug: `notice-${suffix}`, planId: plan.id, monthKey: 202612 } });
const branch = await prisma.branch.create({ data: { organizationId: org.id, name: "HQ" } });
const fixtures: Record<string, { token: string; user: { id: string; name: string; role: string; permissions: string[] } }> = {};
let accountNumber = 0;

async function makeAccount(name: string, role: "ORG_ADMIN" | "EMPLOYEE" | "PLATFORM_SUPER_ADMIN", orgRole?: Awaited<ReturnType<typeof prisma.orgRole.create>>, level?: "LEVEL_1" | "LEVEL_2" | "LEVEL_3") {
  const platform = role === "PLATFORM_SUPER_ADMIN";
  const user = await prisma.user.create({ data: { name, role, email: `${name}-${suffix}@example.test`,
    phone: String(++accountNumber).padStart(10, "0"), passwordHash: "unused", organizationId: platform ? null : org.id,
    branchId: platform ? null : branch.id, orgRoleId: orgRole?.id, superAdminLevel: level } });
  const session = await prisma.authSession.create({ data: { userId: user.id, expiresAt: new Date(Date.now() + 3600000) } });
  const snapshot = resolvePermissionsFromOrgRole(orgRole, role, false);
  const payload: JWTPayload = { id: user.id, name, role, isSystemAdmin: false, superAdminLevel: level ?? null,
    tokenVersion: user.tokenVersion, sessionId: session.id, organizationId: platform ? null : org.id,
    planCode: null, features: null, ...snapshot };
  fixtures[name] = { token: JWTService.sign(payload), user: { id: user.id, name, role, permissions: snapshot.permissions } };
  return user;
}

for (const template of DEFAULT_ORG_ROLE_TEMPLATES) {
  const role = await prisma.orgRole.create({ data: { organizationId: org.id, ...template } });
  await makeAccount(template.slug, template.baseRole as "ORG_ADMIN" | "EMPLOYEE", role);
}
const headRole = await prisma.orgRole.create({ data: { organizationId: org.id, name: "Branch Head", slug: "branch-head",
  baseRole: "EMPLOYEE", ticketVisibility: "BRANCH", permissions: [P.TICKETS_READ, P.TICKETS_COMMENT, P.TICKETS_APPROVE_VENDOR] } });
const head = await makeAccount("branch-head", "EMPLOYEE", headRole);
const disabledRole = await prisma.orgRole.create({ data: { organizationId: org.id, name: "No portal", slug: "no-portal",
  baseRole: "EMPLOYEE", portalAccess: false, ticketVisibility: "ORGANIZATION", permissions: [P.TICKETS_READ, P.TICKETS_ASSIGN] } });
await makeAccount("no-portal", "EMPLOYEE", disabledRole);
await prisma.branch.update({ where: { id: branch.id }, data: { managerId: head.id } });
for (const level of ["LEVEL_1", "LEVEL_2", "LEVEL_3"] as const) await makeAccount(level, "PLATFORM_SUPER_ADMIN", undefined, level);
const ticket = await prisma.ticket.create({ data: { organizationId: org.id, branchId: branch.id, ticketNo: "NOTICE-1",
  subject: "Printer service", description: "Test request", createdByUserId: fixtures.administrator.user.id,
  requestedByUserId: fixtures.requester.user.id, assigneeId: fixtures.agent.user.id } });
await prisma.ticketAssignment.create({ data: { ticketId: ticket.id, assigneeId: fixtures.agent.user.id, assignedById: fixtures.administrator.user.id } });
let quoteId: string | undefined;
await prisma.$transaction(async (tx) => {
  await notifyTicketEvent(tx, { ticketId: ticket.id, organizationId: org.id, event: "created", eventId: ticket.id, actorId: fixtures.administrator.user.id });
  await notifyTicketEvent(tx, { ticketId: ticket.id, organizationId: org.id, event: "assigned", eventId: ticket.id, userIds: [fixtures.agent.user.id] });
  await notifyTicketEvent(tx, { ticketId: ticket.id, organizationId: org.id, event: "status", eventId: ticket.id, status: "IN_PROGRESS" });
  await notifyTicketEvent(tx, { ticketId: ticket.id, organizationId: org.id, event: "vendorApproval", eventId: ticket.id });
  const quote = await tx.enterpriseQuoteRequest.create({ data: { organizationName: "Test company", contactName: "Test",
    contactEmail: "test@example.test", phone: "0000000000", requestedUsers: 5, requestedAdmins: 1,
    expectedTicketsPerMonth: 10, requestedStorageGb: 1, billingInterval: "monthly", currency: "INR" } });
  quoteId = quote.id;
  await tx.notification.createMany({ data: ["LEVEL_1", "LEVEL_2", "LEVEL_3"].map((level) => ({
    recipientId: fixtures[level].user.id, type: "ENTERPRISE_QUOTE_REQUEST" as const,
    title: "New Enterprise quote request", body: "Test company requested a quote.", entityType: "EnterpriseQuoteRequest", entityId: quote.id,
  })) });
});

const app = express();
app.use(cors({ origin: "http://127.0.0.1:4175" }));
app.use(express.json());
app.get("/health", (_req, res) => res.json({ ready: true }));
app.get("/fixtures", (_req, res) => res.json({ accounts: fixtures, ticketId: ticket.id }));
app.post("/cleanup", async (_req, res) => {
  await prisma.ticket.deleteMany({ where: { organizationId: org.id } });
  await prisma.user.deleteMany({ where: { id: { in: ["LEVEL_1", "LEVEL_2", "LEVEL_3"].map((level) => fixtures[level].user.id) } } });
  await prisma.organization.deleteMany({ where: { id: org.id } });
  if (quoteId) await prisma.enterpriseQuoteRequest.deleteMany({ where: { id: quoteId } });
  await prisma.plan.deleteMany({ where: { id: plan.id } });
  res.json({ cleaned: true });
});
app.use("/api/notifications", notificationRouter);
app.use("/api/tickets", ticketRouter);
app.use(globalErrorHandler);
app.listen(4176, "127.0.0.1");
