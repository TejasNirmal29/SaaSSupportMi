import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { getIntegrationTestDatabaseUrl } from "@/lib/integrationTestDatabase.mts";
import { prisma, pool } from "@/lib/prisma.mts";
import type { JWTPayload } from "@/lib/jwt.mts";
import { listVendorEligibleTickets } from "./vendor-eligible.mts";
import { ticketVendorService } from "./services/ticket-vendor.mts";
import { createTicket } from "./services/ticket-create.mts";

getIntegrationTestDatabaseUrl();
const suffix = randomUUID().slice(0, 8);
let planId: string, orgId: string, otherOrg: string, branchId: string, otherBranch: string;
let vendorId: string, actor: JWTPayload, employee: JWTPayload;
const assignment = () => ({ vendorId, recipientEmails: ["vendor@example.test"] });
const settings = (approval: boolean) => ({ tickets: { externalVendor: { enabled: true, requireBranchHeadApproval: approval } } });
const ticket = (number: string, branch = branchId, organizationId = orgId) => prisma.ticket.create({
  data: { organizationId, branchId: branch, ticketNo: number, subject: `Repair ${number}`,
    description: "Equipment needs repair", channel: "INTERNAL", createdByUserId: actor.id },
});

describe("Existing internal ticket vendor requests", () => {
  beforeAll(async () => {
    const identity = await pool.query("SELECT current_database() AS db, current_user AS role");
    expect(identity.rows[0].db).toContain("test");
    expect(identity.rows[0].role).toBe("test_admin");
    planId = (await prisma.plan.create({ data: { code: `VE-${suffix}`, name: "Test" } })).id;
    orgId = (await prisma.organization.create({ data: { name: "Vendor test", slug: `ve-${suffix}`, planId, monthKey: 202612, settings: settings(false) } })).id;
    otherOrg = (await prisma.organization.create({ data: { name: "Other", slug: `ve-other-${suffix}`, planId, monthKey: 202612 } })).id;
    branchId = (await prisma.branch.create({ data: { organizationId: orgId, name: "HQ" } })).id;
    otherBranch = (await prisma.branch.create({ data: { organizationId: orgId, name: "Remote" } })).id;
    const admin = await prisma.user.create({ data: { organizationId: orgId, branchId, name: "Admin",
      email: `admin-${suffix}@example.test`, phone: "111", passwordHash: "test", role: "ORG_ADMIN", isSystemAdmin: true } });
    const tech = await prisma.user.create({ data: { organizationId: orgId, branchId, name: "Employee",
      email: `tech-${suffix}@example.test`, phone: "222", passwordHash: "test", role: "EMPLOYEE" } });
    await prisma.branch.update({ where: { id: branchId }, data: { managerId: admin.id } });
    actor = { id: admin.id, name: admin.name, role: "ORG_ADMIN", isSystemAdmin: true, organizationId: orgId,
      tokenVersion: 0, permissions: ["tickets:read", "tickets:assign_vendor", "tickets:approve_vendor"], ticketVisibility: "ORGANIZATION" } as JWTPayload;
    employee = { ...actor, id: tech.id, name: tech.name, role: "EMPLOYEE", isSystemAdmin: false, ticketVisibility: "BRANCH" };
    vendorId = (await prisma.vendor.create({ data: { organizationId: orgId, code: "V1", name: "Vendor",
      contactPerson: "Contact", email: "vendor@example.test" } })).id;
  }, 30000);

  afterAll(async () => {
    const ids = [orgId, otherOrg].filter(Boolean);
    if (ids.length) {
      await prisma.ticketEmailOutbox.deleteMany({ where: { organizationId: { in: ids } } });
      await prisma.notification.deleteMany({ where: { organizationId: { in: ids } } });
      await prisma.ticket.deleteMany({ where: { organizationId: { in: ids } } });
      await prisma.auditLog.deleteMany({ where: { organizationId: { in: ids } } });
      await prisma.organization.deleteMany({ where: { id: { in: ids } } });
    }
    if (planId) await prisma.plan.deleteMany({ where: { id: planId } });
    await prisma.$disconnect(); await pool.end();
    vi.unstubAllEnvs();
  }, 30000);

  it("searches and paginates only visible eligible tickets", async () => {
    const visible = await ticket("INT-1");
    await ticket("INT-2", otherBranch);
    const foreignBranch = await prisma.branch.create({ data: { organizationId: otherOrg, name: "Other HQ" } });
    const foreign = await ticket("FOREIGN", foreignBranch.id, otherOrg);
    const closed = await ticket("CLOSED"); await prisma.ticket.update({ where: { id: closed.id }, data: { status: "CLOSED" } });
    const result = await listVendorEligibleTickets(employee, { search: "INT-", page: 1, limit: 1 });
    expect(result.meta.total).toBe(1);
    expect(result.data[0].id).toBe(visible.id);
    expect((await listVendorEligibleTickets(actor, { search: "INT-", page: 2, limit: 1 })).data).toHaveLength(1);
    await expect(ticketVendorService.assignExistingInternalTicket(employee, foreign.id, assignment())).rejects.toThrow();
    const remote = await prisma.ticket.findFirstOrThrow({ where: { organizationId: orgId, ticketNo: "INT-2" } });
    await expect(ticketVendorService.assignExistingInternalTicket(employee, remote.id, assignment())).rejects.toThrow();
    await expect(ticketVendorService.assignExistingInternalTicket(actor, closed.id, assignment())).rejects.toThrow();
  });

  it("serializes concurrent requests, validates recipients and preserves the original ticket", async () => {
    const original = await ticket("RACE");
    await prisma.ticket.update({ where: { id: original.id }, data: { requestedByUserId: employee.id } });
    await expect(ticketVendorService.assignExistingInternalTicket(actor, original.id,
      { vendorId, recipientEmails: ["unknown@example.test"] })).rejects.toThrow();
    const results = await Promise.allSettled([
      ticketVendorService.assignExistingInternalTicket(actor, original.id, assignment()),
      ticketVendorService.assignExistingInternalTicket(actor, original.id, assignment()),
    ]);
    expect(results.filter(r => r.status === "fulfilled")).toHaveLength(1);
    expect(await prisma.ticketVendorAssignment.count({ where: { ticketId: original.id, isActive: true } })).toBe(1);
    expect(await prisma.ticketStatusHistory.count({ where: { ticketId: original.id } })).toBe(1);
    expect(await prisma.vendorAccessGrant.count({ where: { ticketId: original.id } })).toBe(1);
    expect(await prisma.auditLog.count({ where: { ticketId: original.id, entityType: "TicketVendorAssignment" } })).toBe(1);
    expect(await prisma.ticketEmailOutbox.count({ where: { ticketId: original.id, emailType: "VENDOR_ASSIGNED" } })).toBe(1);
    expect(await prisma.notification.count({ where: { recipientId: employee.id, entityId: original.id, type: "VENDOR_ASSIGNED" } })).toBe(1);
    expect(await prisma.ticket.findUniqueOrThrow({ where: { id: original.id } })).toMatchObject({
      ticketNo: "RACE", description: original.description, createdByUserId: original.createdByUserId,
      channel: "INTERNAL", fulfillmentType: "EXTERNAL_VENDOR",
    });
    await expect(ticketVendorService.assignExistingInternalTicket(actor, original.id, assignment())).rejects.toThrow();
  });

  it("requests branch approval without granting vendor access before approval", async () => {
    await prisma.organization.update({ where: { id: orgId }, data: { settings: settings(true) } });
    const original = await ticket("APPROVAL");
    const results = await Promise.allSettled([
      ticketVendorService.assignExistingInternalTicket(actor, original.id, assignment()),
      ticketVendorService.assignExistingInternalTicket(actor, original.id, assignment()),
    ]);
    expect(results.filter(r => r.status === "fulfilled")).toHaveLength(1);
    expect(results.find(r => r.status === "fulfilled")).toMatchObject({ value: { approvalRequired: true } });
    expect(await prisma.ticketApproval.count({ where: { ticketId: original.id, status: "PENDING_APPROVAL" } })).toBe(1);
    expect(await prisma.vendorAccessGrant.count({ where: { ticketId: original.id } })).toBe(0);
    await expect(ticketVendorService.assignExistingInternalTicket(actor, original.id, assignment())).rejects.toThrow();
    await ticketVendorService.decideVendorApproval(actor, original.id, { decision: "APPROVE" });
    expect(await prisma.vendorAccessGrant.count({ where: { ticketId: original.id } })).toBe(1);
    await prisma.organization.update({ where: { id: orgId }, data: { settings: settings(false) } });
  });

  it("rejects inactive and cross-organization vendors and preserves explicit reassignment", async () => {
    const original = await ticket("REASSIGN");
    const foreign = await prisma.vendor.create({ data: { organizationId: otherOrg, code: "V2",
      name: "Other vendor", contactPerson: "Other", email: "other@example.test" } });
    await expect(ticketVendorService.assignExistingInternalTicket(actor, original.id,
      { vendorId: foreign.id, recipientEmails: ["other@example.test"] })).rejects.toThrow();
    await prisma.vendor.update({ where: { id: vendorId }, data: { isActive: false } });
    try {
      await expect(ticketVendorService.assignExistingInternalTicket(actor, original.id, assignment())).rejects.toThrow();
    } finally {
      await prisma.vendor.update({ where: { id: vendorId }, data: { isActive: true } });
    }
    await ticketVendorService.assignExistingInternalTicket(actor, original.id, assignment());
    await expect(ticketVendorService.assignExistingInternalTicket(actor, original.id, assignment())).rejects.toThrow();
    await ticketVendorService.assignToExternalVendor(actor, original.id, assignment());
    expect(await prisma.ticketVendorAssignment.count({ where: { ticketId: original.id, isActive: true } })).toBe(1);
    expect(await prisma.ticketVendorAssignment.count({ where: { ticketId: original.id, isActive: false } })).toBe(1);
  });

  it("continues creating new vendor and customer tickets", async () => {
    const created = await createTicket({ channel: "INTERNAL", subject: "New vendor issue", description: "New issue details",
      priority: "MEDIUM", branchId, vendorAssignment: assignment(), createRequestKey: randomUUID() }, actor);
    expect(created.id).toBeTruthy();
    expect(await prisma.ticketVendorAssignment.count({ where: { ticketId: created.id, isActive: true } })).toBe(1);
    const customer = await prisma.customer.create({ data: { organizationId: orgId, customerId: "C1",
      companyName: "Customer", pocName: "Contact", pocEmail: "c@example.test", pocPhone: "123", city: "Pune" } });
    const external = await createTicket({ channel: "EXTERNAL", customerId: customer.id, branchId,
      subject: "Customer issue", description: "Customer issue details", priority: "MEDIUM" }, actor);
    expect(external.channel).toBe("EXTERNAL");
  });

  it("requires both ticket read and vendor assignment permissions over HTTP", async () => {
    vi.stubEnv("JWT_SECRET", randomUUID());
    vi.stubEnv("PASSWORD_RESET_SECRET", randomUUID());
    const [{ default: express }, { default: router }, { default: jwt }] = await Promise.all([
      import("express"), import("./router.mts"), import("@/lib/jwt.mts"),
    ]);
    const role = await prisma.orgRole.create({ data: { organizationId: orgId, name: "Reader",
      slug: "reader", baseRole: "EMPLOYEE", permissions: ["tickets:read"], ticketVisibility: "BRANCH" } });
    await prisma.user.update({ where: { id: employee.id }, data: { orgRoleId: role.id } });
    const session = await prisma.authSession.create({ data: { userId: employee.id, expiresAt: new Date(Date.now() + 600000) } });
    const token = jwt.sign({ ...employee, sessionId: session.id });
    const app = express(); app.use(express.json()); app.use("/tickets", router);
    const server = app.listen(0, "127.0.0.1");
    await new Promise<void>(resolve => server.once("listening", resolve));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Expected TCP listener");
    const base = `http://127.0.0.1:${address.port}/tickets`;
    const headers = { authorization: `Bearer ${token}`, "content-type": "application/json" };
    try {
      expect((await fetch(base + "/vendor-eligible")).status).toBe(401);
      expect((await fetch(base + "/vendor-eligible", { headers })).status).toBe(403);
      expect((await fetch(base + "/anything/assign-existing-vendor", { method: "POST", headers,
        body: JSON.stringify(assignment()) })).status).toBe(403);
      await prisma.orgRole.update({ where: { id: role.id }, data: { permissions: ["tickets:read", "tickets:assign_vendor"] } });
      expect((await fetch(base + "/vendor-eligible?search=INT-&page=1&limit=1", { headers })).status).toBe(200);
    } finally {
      await new Promise<void>((resolve, reject) => server.close(err => err ? reject(err) : resolve()));
      vi.unstubAllEnvs();
    }
  }, 30000);
});
