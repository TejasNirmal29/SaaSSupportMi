import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import type { Request, Response, NextFunction } from "express";
import { getIntegrationTestDatabaseUrl } from "@/lib/integrationTestDatabase.mts";
import { prisma, pool } from "@/lib/prisma.mts";
import type { JWTPayload } from "@/lib/jwt.mts";
import { VendorReportQueryDto } from "./dto.mts";
import { getVendorReport, getVendorExport, getReportCapabilities } from "./vendor-report.mts";

getIntegrationTestDatabaseUrl();
const suffix = randomUUID().slice(0, 8);
const date = new Date("2026-11-10T00:00:00Z");
const query = VendorReportQueryDto.parse({
  from: "2026-11-01T00:00:00Z", to: "2026-11-30T23:59:59Z",
});
let org: string, other: string, plan: string, branch: string, second: string;
let vendor: string, inactive: string, foreignVendor: string, actor: JWTPayload, restricted: JWTPayload;

describe("Vendor reports on isolated PostgreSQL", () => {
  beforeAll(async () => {
    const p = await prisma.plan.create({ data: { code: `VENDOR_TEST_${suffix}`, name: "Test", featureReports: true } });
    plan = p.id;
    const organization = await prisma.organization.create({ data: {
      name: "Vendor test", slug: `vendor-test-${suffix}`, planId: plan, monthKey: 202611,
      settings: { tickets: { externalVendor: { enabled: true } } },
    } });
    org = organization.id;
    other = (await prisma.organization.create({ data: {
      name: "Other", slug: `vendor-other-${suffix}`, planId: plan, monthKey: 202611,
      settings: { tickets: { externalVendor: { enabled: true } } },
    } })).id;
    branch = (await prisma.branch.create({ data: { organizationId: org, name: "A" } })).id;
    second = (await prisma.branch.create({ data: { organizationId: org, name: "B" } })).id;
    const foreignBranch = await prisma.branch.create({ data: { organizationId: other, name: "Other" } });
    const user = await prisma.user.create({ data: {
      organizationId: org, branchId: branch, name: "Tester", email: `vendor-${suffix}@example.test`,
      phone: suffix, passwordHash: "test", role: "ORG_ADMIN",
    } });
    actor = { id: user.id, organizationId: org, role: "ORG_ADMIN", isSystemAdmin: true,
      ticketVisibility: "ORGANIZATION" } as JWTPayload;
    restricted = { ...actor, isSystemAdmin: false, ticketVisibility: "BRANCH" };
    const makeVendor = (organizationId: string, code: string, isActive = true) => prisma.vendor.create({
      data: { organizationId, code, name: code, contactPerson: "Test", email: "vendor@example.test", isActive },
    });
    vendor = (await makeVendor(org, "Active")).id;
    inactive = (await makeVendor(org, "Inactive", false)).id;
    foreignVendor = (await makeVendor(other, "Foreign")).id;
    const makeTicket = (organizationId: string, branchId: string, ticketNo: string) => prisma.ticket.create({
      data: { organizationId, branchId, ticketNo, subject: ticketNo, description: "Test" },
    });
    const a = await makeTicket(org, branch, "A");
    const b = await makeTicket(org, second, "B");
    const f = await makeTicket(other, foreignBranch.id, "F");
    await prisma.ticketVendorAssignment.createMany({ data: [
      { organizationId: org, ticketId: a.id, vendorId: vendor, assignedAt: date, completedAt: new Date(date.getTime() + 7200000), isActive: false },
      { organizationId: org, ticketId: a.id, vendorId: inactive, assignedAt: date, isActive: false, revokedAt: date },
      { organizationId: org, ticketId: b.id, vendorId: vendor, assignedAt: date, workStatus: "IN_PROGRESS" },
      { organizationId: other, ticketId: f.id, vendorId: foreignVendor, assignedAt: date },
    ] });
    await prisma.ticketApproval.create({ data: {
      organizationId: org, ticketId: a.id, branchId: branch, vendorId: vendor,
      requestedByUserId: user.id, requestedAt: date,
    } });
  }, 30000);

  afterAll(async () => {
    if (org) await prisma.organization.deleteMany({ where: { id: { in: [org, other].filter(Boolean) } } });
    if (org) await prisma.vendor.deleteMany({ where: { organizationId: { in: [org, other].filter(Boolean) } } });
    if (plan) await prisma.plan.deleteMany({ where: { id: plan } });
    await prisma.$disconnect();
    await pool.end();
  });

  it("counts unique tickets, assignments, approvals and closure time separately", async () => {
    const report = await getVendorReport(query, actor);
    expect(report.type).toBe("list");
    if (report.type !== "list") throw new Error("Expected list");
    expect(report.summary).toMatchObject({ totalVendors: 2, activeVendors: 1, tickets: 2,
      assignments: 3, inProgress: 1, completed: 1, pendingApprovals: 1, averageCompletionHours: 2 });
    expect(report.data.map(v => v.id)).toContain(inactive);
    expect(report.data.map(v => v.id)).not.toContain(foreignVendor);
  });

  it("scopes history and aggregates to allowed branches and rejects foreign IDs", async () => {
    const report = await getVendorReport(query, restricted);
    if (report.type !== "list") throw new Error("Expected list");
    expect(report.summary).toMatchObject({ tickets: 1, assignments: 2, inProgress: 0 });
    await expect(getVendorReport({ ...query, branchId: second }, restricted)).rejects.toMatchObject({ statusCode: 403 });
    await expect(getVendorReport({ ...query, vendorId: foreignVendor }, actor)).rejects.toMatchObject({ statusCode: 404 });
    const detail = await getVendorReport({ ...query, vendorId: vendor }, restricted);
    if (detail.type !== "detail") throw new Error("Expected detail");
    expect(detail.assignments.total).toBe(1);
    const own = await getVendorReport(query, { ...restricted, ticketVisibility: "OWN" });
    if (own.type !== "list") throw new Error("Expected list");
    expect(own.summary.assignments).toBe(0);
    expect(own.summary.pendingApprovals).toBe(0);
  });

  it("filters and paginates rows and exports all matching vendors", async () => {
    const page = await getVendorReport({ ...query, page: 2, limit: 1 }, actor);
    if (page.type !== "list") throw new Error("Expected list");
    expect(page.data).toHaveLength(1);
    expect(page.meta.total).toBe(2);
    expect(await getVendorExport({ ...query, search: "Inactive" }, actor)).toHaveLength(1);
    const empty = await getVendorReport({ ...query, from: new Date("2025-01-01T00:00:00Z"),
      to: new Date("2025-01-31T23:59:59Z") }, actor);
    if (empty.type !== "list") throw new Error("Expected list");
    expect(empty.summary.assignments).toBe(0);
    expect(empty.summary.averageCompletionHours).toBeNull();
  });

  it("hides and rejects reporting when the workflow is disabled", async () => {
    await prisma.organization.update({ where: { id: org }, data: { settings: {} } });
    expect(await getReportCapabilities(actor)).toEqual({ vendors: false });
    await expect(getVendorReport(query, actor)).rejects.toMatchObject({ statusCode: 403 });
    await expect(getVendorExport(query, actor)).rejects.toMatchObject({ statusCode: 403 });
    await prisma.organization.update({ where: { id: org }, data: { settings: { tickets: { externalVendor: { enabled: true } } } } });
  });

  it("enforces report and export permissions over HTTP and exports matching rows", async () => {
    vi.stubEnv("JWT_SECRET", randomUUID());
    vi.stubEnv("PASSWORD_RESET_SECRET", randomUUID());
    const [{ default: express }, { default: router }, { default: jwt }, { default: ExcelJS }] = await Promise.all([
      import("express"), import("./router.mts"), import("@/lib/jwt.mts"), import("exceljs"),
    ]);
    const role = await prisma.orgRole.create({ data: {
      organizationId: org, name: "Report reader", slug: "report-reader",
      baseRole: "ORG_ADMIN", permissions: ["reports:read"], ticketVisibility: "ORGANIZATION",
    } });
    await prisma.user.update({ where: { id: actor.id }, data: { orgRoleId: role.id } });
    const session = await prisma.authSession.create({
      data: { userId: actor.id, expiresAt: new Date(Date.now() + 600000) },
    });
    const token = jwt.sign({ ...actor, tokenVersion: 0, sessionId: session.id });
    const app = express();
    app.use("/reports", router);
    app.use((err: { statusCode?: number }, _req: Request, res: Response, _next: NextFunction) =>
      res.status(err.statusCode ?? 500).json({ message: "Request failed" }));
    const server = app.listen(0, "127.0.0.1");
    await new Promise<void>(resolve => server.once("listening", resolve));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Expected TCP listener");
    const base = `http://127.0.0.1:${address.port}/reports`;
    const get = (path: string) => fetch(base + path, { headers: { authorization: `Bearer ${token}` } });
    const filter = "?from=2026-11-01T00:00:00Z&to=2026-11-30T23:59:59Z&search=Inactive";
    try {
      expect((await fetch(base + "/vendors")).status).toBe(401);
      expect((await get("/vendors" + filter)).status).toBe(200);
      expect((await get("/export/vendors/csv" + filter)).status).toBe(403);
      await prisma.orgRole.update({ where: { id: role.id }, data: { permissions: ["reports:read", "reports:export"] } });
      const csv = await get("/export/vendors/csv" + filter);
      expect(csv.status).toBe(200);
      const text = await csv.text();
      expect(text).toContain("Inactive");
      expect(text).not.toContain("Active,");
      const excel = await get("/export/vendors/excel" + filter);
      expect(excel.status).toBe(200);
      const workbook = new ExcelJS.Workbook();
      await workbook.xlsx.load(Buffer.from(await excel.arrayBuffer()) as any);
      expect(workbook.getWorksheet("Vendors")?.rowCount).toBe(2);
      await prisma.orgRole.update({ where: { id: role.id }, data: { permissions: [] } });
      expect((await get("/vendors" + filter)).status).toBe(403);
      expect((await get("/export/vendors/csv" + filter)).status).toBe(403);
    } finally {
      await new Promise<void>((resolve, reject) => server.close(err => err ? reject(err) : resolve()));
      vi.unstubAllEnvs();
    }
  }, 30000);
});
