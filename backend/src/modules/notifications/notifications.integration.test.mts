import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import express from "express";
import type { Server } from "node:http";
import { randomUUID } from "node:crypto";
import { getIntegrationTestDatabaseUrl } from "@/lib/integrationTestDatabase.mts";
import { prisma } from "@/lib/prisma.mts";
import type { JWTPayload } from "@/lib/jwt.mts";
import { P } from "@/lib/permissions.mts";
import { notifyTicketEvent } from "./service.mts";
import { assignTechnician, removeTechnician } from "@/modules/tickets/services/ticket-assignment.mts";
import { createComment } from "@/modules/tickets/services/ticket-comments.mts";
import { updateStatus, closeTicket } from "@/modules/tickets/services/ticket-status.mts";
import { submitEnterpriseQuote } from "@/modules/public/signup.mts";
import { queueSubscriptionExpiryReminders } from "@/utils/subscriptionEmail.scheduler.mts";
import { runEscalationNotifications } from "@/utils/escalation.scheduler.mts";
import { ticketVendorService } from "@/modules/tickets/services/ticket-vendor.mts";
import { externalTicketService } from "@/modules/externalTickets/service.mts";
import notificationRouter from "./router.mts";

const auth = vi.hoisted(() => ({ actors: new Map<string, unknown>() }));
vi.mock("@/middlewares/authMiddleware.mts", () => ({
  default: (req: any, res: any, next: any) => {
    req.user = auth.actors.get(req.headers["x-test-actor"]);
    if (!req.user) return res.sendStatus(401);
    next();
  },
  requireRole: (...roles: string[]) => (req: any, res: any, next: any) =>
    roles.includes(req.user.role) ? next() : res.sendStatus(403),
}));
vi.mock("@/utils/mailer.mts", () => ({
  ticketTrackUrl: () => null,
  default: { sendSubscriptionNotification: vi.fn(), sendMail: vi.fn() },
}));

describe("notification delivery and access", () => {
  const suffix = randomUUID();
  let org: string, other: string, branch: string, secondBranch: string, ticket: string, plan: string;
  let admin: JWTPayload, agent: JWTPayload, second: JWTPayload, head: JWTPayload, outsider: JWTPayload, platform: JWTPayload;
  let server: Server, url: string;
  const request = async (actor: JWTPayload, path: string, body?: unknown) => {
    const response = await fetch(url + path, { method: body === undefined ? "GET" : "POST",
      headers: { "x-test-actor": actor.id, "content-type": "application/json" },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    return { status: response.status, json: await response.json() as any };
  };
  beforeAll(async () => {
    const db = new URL(getIntegrationTestDatabaseUrl());
    if (process.env.DATABASE_URL !== db.toString()) throw new Error("Integration database mismatch");
    const p = await prisma.plan.create({ data: { code: `TEST-${suffix}`, name: "Test", featureSla: true } });
    plan = p.id;
    const makeOrg = (name: string) => prisma.organization.create({ data: {
      name, slug: `${name}-${suffix}`, planId: plan, monthKey: 202612,
      settings: { tickets: { escalationTechHours: 1, escalationAdminHours: 2 } },
    } });
    org = (await makeOrg("notify-a")).id;
    other = (await makeOrg("notify-b")).id;
    branch = (await prisma.branch.create({ data: { organizationId: org, name: "HQ" } })).id;
    secondBranch = (await prisma.branch.create({ data: { organizationId: org, name: "Other" } })).id;
    const otherBranch = (await prisma.branch.create({ data: { organizationId: other, name: "HQ" } })).id;
    const role = await prisma.orgRole.create({ data: { organizationId: org, name: "Branch agent", slug: "branch-agent",
      baseRole: "EMPLOYEE", ticketVisibility: "BRANCH", permissions: [P.TICKETS_READ, P.TICKETS_APPROVE_VENDOR] } });
    const makeUser = async (name: string, roleName: "ORG_ADMIN" | "EMPLOYEE" | "PLATFORM_SUPER_ADMIN",
      organizationId: string | null, branchId: string | null, orgRoleId?: string): Promise<JWTPayload> => {
      const u = await prisma.user.create({ data: { name, email: `${name}-${suffix}@example.test`,
        phone: String(Math.random()).slice(2), passwordHash: "unused", role: roleName, organizationId,
        branchId, orgRoleId, isSystemAdmin: roleName === "ORG_ADMIN" } });
      const actor = { id: u.id, name, role: roleName, organizationId, isSystemAdmin: u.isSystemAdmin,
        permissions: roleName === "PLATFORM_SUPER_ADMIN" ? [] : Object.values(P),
        orgRoleId: orgRoleId ?? null, orgRoleName: null, orgRoleSlug: null,
        ticketVisibility: orgRoleId ? "BRANCH" : "ORGANIZATION",
        tokenVersion: 0, superAdminLevel: null, planCode: null, features: null } as JWTPayload;
      if (orgRoleId) { actor.permissions = [P.TICKETS_READ, P.TICKETS_APPROVE_VENDOR]; }
      auth.actors.set(u.id, actor);
      return actor;
    };
    admin = await makeUser("admin", "ORG_ADMIN", org, branch);
    agent = await makeUser("agent", "EMPLOYEE", org, branch, role.id);
    second = await makeUser("second", "EMPLOYEE", org, branch, role.id);
    head = await makeUser("head", "EMPLOYEE", org, branch, role.id);
    outsider = await makeUser("other", "ORG_ADMIN", other, otherBranch);
    platform = await makeUser("platform", "PLATFORM_SUPER_ADMIN", null, null);
    await prisma.branch.update({ where: { id: branch }, data: { managerId: head.id } });
    ticket = (await prisma.ticket.create({ data: { organizationId: org, branchId: branch,
      ticketNo: "TEST-1", subject: "Test issue", description: "Test", createdByUserId: admin.id,
      requestedByUserId: admin.id, assigneeId: agent.id, createdAt: new Date(Date.now() - 4 * 3600000) } })).id;
    await prisma.ticketAssignment.create({ data: { ticketId: ticket, assigneeId: agent.id, assignedById: admin.id } });
    const app = express(); app.use(express.json()); app.use("/notifications", notificationRouter);
    server = app.listen(0, "127.0.0.1");
    await new Promise<void>((resolve) => server.once("listening", resolve));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("No test server");
    url = `http://127.0.0.1:${address.port}/notifications`;
  });
  afterAll(async () => {
    if (server) await new Promise<void>((resolve) => server.close(() => resolve()));
    if (org) await prisma.ticket.deleteMany({ where: { organizationId: { in: [org, other].filter(Boolean) } } });
    if (platform) await prisma.user.deleteMany({ where: { id: platform.id } });
    if (org) await prisma.organization.deleteMany({ where: { id: { in: [org, other].filter(Boolean) } } });
    if (plan) await prisma.plan.deleteMany({ where: { id: plan } });
    await prisma.$disconnect();
  });

  it("routes new tickets and approval requests to authorized users only", async () => {
    await prisma.$transaction(async (tx) => {
      await notifyTicketEvent(tx, { ticketId: ticket, organizationId: org, event: "created", eventId: "created", actorId: admin.id });
      await notifyTicketEvent(tx, { ticketId: ticket, organizationId: org, event: "vendorApproval", eventId: "approval", actorId: admin.id });
    });
    const rows = await prisma.notification.findMany({ where: { organizationId: org } });
    expect(rows.filter((r) => r.type === "TICKET_CREATED").map((r) => r.recipientId)).toEqual([agent.id]);
    expect(rows.filter((r) => r.type === "VENDOR_APPROVAL_REQUESTED").map((r) => r.recipientId)).toEqual([head.id]);
    expect(rows.some((r) => r.recipientId === outsider.id)).toBe(false);
    const role = await prisma.orgRole.create({ data: { organizationId: org, name: "No ticket access",
      slug: "no-ticket-access", baseRole: "EMPLOYEE", ticketVisibility: "BRANCH", permissions: [] } });
    const restricted = await prisma.user.create({ data: { organizationId: org, branchId: branch,
      orgRoleId: role.id, role: "EMPLOYEE", name: "Restricted", email: `restricted-${suffix}@example.test`,
      phone: String(Math.random()).slice(2), passwordHash: "unused" } });
    await prisma.$transaction((tx) => notifyTicketEvent(tx, { ticketId: ticket, organizationId: org,
      event: "assigned", eventId: "restricted", userIds: [restricted.id] }));
    expect(await prisma.notification.count({ where: { recipientId: restricted.id } })).toBe(0);
  });
  it("supports repeated removal and reassignment without exposing a removed ticket", async () => {
    await assignTechnician(ticket, { assigneeId: second.id }, admin);
    await removeTechnician(ticket, { assigneeId: second.id }, admin);
    const removed = await prisma.notification.findFirstOrThrow({ where: { recipientId: second.id, type: "USER_UNASSIGNED" } });
    expect(removed.entityId).toBeNull();
    await assignTechnician(ticket, { assigneeId: second.id }, admin);
    expect(await prisma.notification.count({ where: { recipientId: second.id, type: "USER_ASSIGNED" } })).toBe(2);
  });
  it("keeps internal comments private and delivers public comments and status changes", async () => {
    const before = await prisma.notification.count({ where: { type: "TICKET_COMMENT" } });
    await createComment(ticket, { body: "Internal note", isInternal: true }, admin);
    expect(await prisma.notification.count({ where: { type: "TICKET_COMMENT" } })).toBe(before);
    await createComment(ticket, { body: "Public reply", isInternal: false }, admin);
    expect(await prisma.notification.count({ where: { type: "TICKET_COMMENT", recipientId: { in: [agent.id, second.id] } } })).toBe(2);
    await updateStatus(ticket, { status: "IN_PROGRESS" }, admin);
    expect(await prisma.notification.count({ where: { type: "TICKET_STATUS_CHANGED", recipientId: agent.id } })).toBe(1);
    await closeTicket(ticket, { resolution: "Fixed", proofPhotoUrls: [] }, admin);
    expect(await prisma.notification.count({ where: { type: "TICKET_CLOSED", recipientId: agent.id } })).toBe(1);
    await prisma.ticket.update({ where: { id: ticket }, data: { status: "OPEN", createdAt: new Date(Date.now() - 4 * 3600000) } });
  });
  it("deduplicates SLA reminders and escalations and respects branch access", async () => {
    await runEscalationNotifications(); await runEscalationNotifications();
    expect(await prisma.notification.count({ where: { entityId: ticket, type: "SLA_REMINDER" } })).toBe(2);
    expect(await prisma.notification.count({ where: { entityId: ticket, type: "TICKET_ESCALATION" } })).toBe(2);
    const hidden = (await prisma.ticket.create({ data: { organizationId: org, branchId: secondBranch,
      ticketNo: "TEST-2", subject: "Other branch", description: "Test", createdByUserId: agent.id } })).id;
    await prisma.notification.create({ data: { organizationId: org, recipientId: agent.id, type: "TICKET_CREATED",
      title: "Hidden", body: "Hidden", entityType: "Ticket", entityId: hidden } });
    expect((await request(agent, "?filter=all&limit=50")).json.data.data.some((n: any) => n.title === "Hidden")).toBe(false);
  });
  it("filters, paginates and enforces ownership for read and read-all", async () => {
    const first = (await request(agent, "?filter=unread&limit=1&page=1")).json.data;
    expect(first.meta.hasMore).toBe(true);
    const next = (await request(agent, "?filter=unread&limit=1&page=2")).json.data;
    expect(next.data[0].id).not.toBe(first.data[0].id);
    const id = first.data[0].id;
    expect((await request(outsider, "/read", { ids: [id] })).json.data.updated).toBe(0);
    expect((await request(agent, "/read", { ids: [id] })).json.data.updated).toBe(1);
    expect((await request(agent, "?filter=read")).json.data.data.some((n: any) => n.id === id)).toBe(true);
    await request(agent, "/read-all", {});
    expect((await request(agent, "/unread-count")).json.data.count).toBe(0);
    expect((await request(second, "/unread-count")).json.data.count).toBeGreaterThan(0);
    expect((await request(outsider, "?page=0")).status).toBe(400);
  });
  it("queues customer email only for public external-ticket events", async () => {
    const customer = await prisma.customer.create({ data: { organizationId: org, customerId: "C-TEST",
      companyName: "Test customer", pocName: "Contact", pocEmail: "contact@example.test", pocPhone: "1234567890", city: "Test" } });
    const external = await prisma.ticket.create({ data: { organizationId: org, branchId: branch, customerId: customer.id,
      ticketNo: "TEST-EXTERNAL", subject: "Customer issue", description: "Test", channel: "EXTERNAL", createdByUserId: admin.id } });
    await prisma.$transaction((tx) => notifyTicketEvent(tx, { ticketId: external.id, organizationId: org,
      event: "created", eventId: external.id, actorId: admin.id, customerEmail: true }));
    await prisma.$transaction((tx) => notifyTicketEvent(tx, { ticketId: external.id, organizationId: org,
      event: "assigned", eventId: "initial-assignment", userIds: [agent.id], customerEmail: false }));
    await createComment(external.id, { body: "Private", isInternal: true }, admin);
    expect(await prisma.ticketEmailOutbox.count({ where: { ticketId: external.id, recipientEmail: "contact@example.test" } })).toBe(1);
    await createComment(external.id, { body: "Public reply", isInternal: false }, admin);
    const emails = await prisma.ticketEmailOutbox.findMany({ where: { ticketId: external.id, recipientEmail: "contact@example.test" } });
    expect(emails).toHaveLength(2);
    expect(emails.every((email) => email.recipientEmail === "contact@example.test" && !email.htmlBody.includes("Private"))).toBe(true);
  });
  it("delivers vendor approval, completion and evidence requests through the appropriate channels", async () => {
    await prisma.organization.update({ where: { id: org }, data: { settings: {
      tickets: { externalVendor: { enabled: true, requireBranchHeadApproval: true, accessValidityDays: 7 } },
    } } });
    const vendor = await prisma.vendor.create({ data: { organizationId: org, name: "Test vendor",
      code: "V-TEST", contactPerson: "Vendor", email: "vendor@example.test" } });
    await ticketVendorService.assignToExternalVendor(admin, ticket, { vendorId: vendor.id, recipientEmails: [vendor.email] });
    expect(await prisma.notification.count({ where: { type: "VENDOR_APPROVAL_REQUESTED", recipientId: head.id } })).toBe(2);
    await ticketVendorService.decideVendorApproval(head, ticket, { decision: "APPROVE" });
    const assignment = await prisma.ticketVendorAssignment.findFirstOrThrow({ where: { ticketId: ticket, isActive: true } });
    expect(await prisma.ticketEmailOutbox.count({ where: { ticketId: ticket, emailType: "VENDOR_ASSIGNED" } })).toBe(1);
    const ctx = { ticketId: ticket, organizationId: org, assignmentId: assignment.id,
      recipientEmail: vendor.email, vendorName: vendor.name };
    await externalTicketService.updateVendorStatus(ctx, { workStatus: "ACCEPTED" });
    await externalTicketService.requestClosure(ctx, { resolutionSummary: "Resolved issue", workCompleted: "Repaired unit" });
    expect(await prisma.notification.count({ where: { type: "VENDOR_COMPLETION_SUBMITTED", recipientId: { in: [head.id, admin.id] } } })).toBe(2);
    await ticketVendorService.reviewVendorCompletion(head, ticket, { action: "REQUEST_EVIDENCE", remarks: "Add evidence" });
    expect(await prisma.ticketEmailOutbox.count({ where: { ticketId: ticket, emailType: "VENDOR_COMPLETION_REJECTED" } })).toBe(1);
    await externalTicketService.requestClosure(ctx, { resolutionSummary: "Resolved issue", workCompleted: "Added evidence" });
    await ticketVendorService.reviewVendorCompletion(head, ticket, { action: "APPROVE_AND_CLOSE" });
    expect((await prisma.ticket.findUniqueOrThrow({ where: { id: ticket } })).status).toBe("CLOSED");
    expect(await prisma.vendorAccessGrant.count({ where: { ticketId: ticket, revokedAt: null } })).toBe(0);
    await ticketVendorService.reopenTicket(admin, ticket, { reason: "Issue returned" });
    expect(await prisma.notification.count({ where: { type: "TICKET_REOPENED", recipientId: agent.id } })).toBe(1);
  });
  it("delivers platform quotes and subscription reminders without duplicate email", async () => {
    await submitEnterpriseQuote({ organizationName: "Quote test", contactName: "Test", contactEmail: "quote@example.test",
      phone: "1234567890", requestedUsers: 5, requestedAdmins: 1, expectedTicketsPerMonth: 10,
      requestedStorageGb: 1, billingInterval: "monthly", currency: "INR" });
    expect((await request(platform, "?filter=unread")).json.data.data[0].type).toBe("ENTERPRISE_QUOTE_REQUEST");
    expect((await request(admin, "?filter=all&limit=50")).json.data.data.some((n: any) => n.type === "ENTERPRISE_QUOTE_REQUEST")).toBe(false);
    await prisma.organizationSubscription.create({ data: { organizationId: org, planId: plan,
      razorpaySubscriptionId: `sub-${suffix}`, razorpayPlanId: "test", status: "active",
      currentEnd: new Date(Date.now() + 2 * 86400000) } });
    await queueSubscriptionExpiryReminders(); await queueSubscriptionExpiryReminders();
    expect(await prisma.notification.count({ where: { organizationId: org, type: "SUBSCRIPTION_EXPIRING" } })).toBe(1);
    expect(await prisma.subscriptionEmailOutbox.count({ where: { organizationId: org } })).toBe(1);
  });
});
