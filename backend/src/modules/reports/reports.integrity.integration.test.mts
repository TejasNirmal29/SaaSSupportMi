import { afterAll, beforeAll, describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import { assertTestDatabase } from "@/lib/test-safety-guard.mts";
import { getIntegrationTestDatabaseUrl } from "@/lib/integrationTestDatabase.mts";
import { prisma, pool } from "@/lib/prisma.mts";
import reportsRepository from "./repository.mts";
import reportsService from "./service.mts";
import {
  exportOverviewToExcel,
  exportLeaderboardToExcel,
  exportSiteOverviewToExcel,
  exportTechnicianDetailToExcel,
  exportCustomerDetailToExcel,
  exportLeaderboardToCsv,
  exportSiteOverviewToCsv,
} from "./export.service.mts";
import type { JWTPayload } from "@/lib/jwt.mts";

const TEST_DB_URL = getIntegrationTestDatabaseUrl();
const suffix = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
const orgId = `reports_audit_${suffix}`;
const foreignOrgId = `reports_other_${suffix}`;
const from = new Date("2026-11-01T00:00:00.000Z");
const to = new Date("2026-11-30T23:59:59.999Z");

describe("Reports independent PostgreSQL integrity", () => {
  let branchA = { id: "" };
  let branchB = { id: "" };
  let adminId = "";
  let techAId = "";
  let techBId = "";
  let customerAId = "";
  let customerBId = "";
  let fixturesCreated = false;
  let branchActor: JWTPayload;
  let orgActor: JWTPayload;

  beforeAll(async () => {
    // This is the same guard used by integration suites before any fixture writes.
    assertTestDatabase(TEST_DB_URL);
    const dbIdentity = await pool.query(
      "SELECT current_database() AS database, current_user AS role, inet_server_port() AS port",
    );
    const expectedUrl = new URL(TEST_DB_URL);
    expect(dbIdentity.rows[0]).toMatchObject({
      database: expectedUrl.pathname.replace(/^\//, ""),
      role: decodeURIComponent(expectedUrl.username),
      port: Number(expectedUrl.port || 5432),
    });

    const plan = await prisma.plan.findUnique({ where: { code: "ENTERPRISE" } });
    if (!plan) throw new Error("Isolated test plan ENTERPRISE is unavailable");

    await prisma.organization.createMany({
      data: [
        {
          id: orgId,
          name: `Reports Audit ${suffix}`,
          slug: `reports-audit-${suffix}`,
          planId: plan.id,
          monthKey: 202611,
        },
        {
          id: foreignOrgId,
          name: `Reports Foreign ${suffix}`,
          slug: `reports-foreign-${suffix}`,
          planId: plan.id,
          monthKey: 202611,
        },
      ],
    });
    fixturesCreated = true;

    branchA = await prisma.branch.create({
      data: { organizationId: orgId, name: `Branch A ${suffix}`, code: "A" },
      select: { id: true },
    });
    branchB = await prisma.branch.create({
      data: { organizationId: orgId, name: `Branch B ${suffix}`, code: "B" },
      select: { id: true },
    });
    const foreignBranch = await prisma.branch.create({
      data: {
        organizationId: foreignOrgId,
        name: `Foreign Branch ${suffix}`,
        code: "F",
      },
      select: { id: true },
    });

    adminId = `reports_admin_${suffix}`;
    techAId = `reports_rohan_${suffix}`;
    techBId = `reports_bhavya_${suffix}`;
    await prisma.user.createMany({
      data: [
        {
          id: adminId,
          name: "Report Branch Admin",
          email: `reports-admin-${suffix}@example.test`,
          phone: `91${suffix.slice(-10).padStart(10, "0")}`,
          passwordHash: "test-only-hash",
          role: "ORG_ADMIN",
          isSystemAdmin: true,
          organizationId: orgId,
          branchId: branchA.id,
        },
        {
          id: techAId,
          name: "Rohan Pune",
          email: `rohan-${suffix}@example.test`,
          phone: `92${suffix.slice(-10).padStart(10, "0")}`,
          passwordHash: "test-only-hash",
          role: "EMPLOYEE",
          employeeId: `EMP-A-${suffix}`,
          city: "Pune",
          organizationId: orgId,
          branchId: branchA.id,
        },
        {
          id: techBId,
          name: "Bhavya Mumbai",
          email: `bhavya-${suffix}@example.test`,
          phone: `93${suffix.slice(-10).padStart(10, "0")}`,
          passwordHash: "test-only-hash",
          role: "EMPLOYEE",
          employeeId: `EMP-B-${suffix}`,
          city: "Mumbai",
          organizationId: orgId,
          branchId: branchB.id,
        },
        {
          id: `reports_foreign_user_${suffix}`,
          name: "Other Tenant User",
          email: `foreign-${suffix}@example.test`,
          phone: `94${suffix.slice(-10).padStart(10, "0")}`,
          passwordHash: "test-only-hash",
          role: "EMPLOYEE",
          organizationId: foreignOrgId,
          branchId: foreignBranch.id,
        },
      ],
    });
    await prisma.branchMembership.createMany({
      data: [
        { userId: adminId, branchId: branchA.id, isPrimary: true },
        { userId: techAId, branchId: branchA.id, isPrimary: true },
        { userId: techBId, branchId: branchB.id, isPrimary: true },
      ],
    });

    const makeCustomer = async (
      id: string,
      companyName: string,
      city: string,
      isActive = true,
      deletedAt: Date | null = null,
    ) =>
      prisma.customer.create({
        data: {
          id,
          customerId: `CUS-${id}`,
          companyName,
          pocName: "Synthetic Contact",
          pocPhone: "9876543210",
          pocEmail: `${id}@example.test`,
          city,
          isActive,
          deletedAt,
          organizationId: orgId,
        },
      });

    customerAId = `reports_cust_a_${suffix}`;
    customerBId = `reports_cust_b_${suffix}`;
    await Promise.all([
      makeCustomer(customerAId, "Same Company", "Pune"),
      makeCustomer(customerBId, "Same Company", "Mumbai"),
      makeCustomer(`reports_zero_${suffix}`, "=HYPERLINK(\"https://bad.test\")", "नाशिक"),
      makeCustomer(`reports_inactive_${suffix}`, "Inactive Company", "Pune", false),
      makeCustomer(
        `reports_deleted_${suffix}`,
        "Deleted Company",
        "Pune",
        true,
        new Date(),
      ),
      prisma.customer.create({
        data: {
          id: `reports_foreign_customer_${suffix}`,
          customerId: `FOREIGN-${suffix}`,
          companyName: "Foreign Tenant Company",
          pocName: "Foreign Contact",
          pocPhone: "9876543211",
          pocEmail: `foreign-customer-${suffix}@example.test`,
          city: "Delhi",
          organizationId: foreignOrgId,
        },
      }),
    ]);

    const now = Date.now();
    const ticketRows = [
      {
        id: `reports_open_${suffix}`,
        ticketNo: `RA-${suffix}-1`,
        customerId: customerAId,
        assigneeId: techAId,
        branchId: branchA.id,
        status: "OPEN" as const,
        slaDueAt: new Date(now - 60_000),
      },
      {
        id: `reports_pending_${suffix}`,
        ticketNo: `RA-${suffix}-2`,
        customerId: customerAId,
        assigneeId: techAId,
        branchId: branchA.id,
        status: "PENDING" as const,
        slaDueAt: new Date(now + 60 * 60_000),
      },
      {
        id: `reports_progress_${suffix}`,
        ticketNo: `RA-${suffix}-3`,
        customerId: customerAId,
        assigneeId: techAId,
        branchId: branchA.id,
        status: "IN_PROGRESS" as const,
        slaDueAt: null,
      },
      {
        id: `reports_closed_${suffix}`,
        ticketNo: `RA-${suffix}-4`,
        customerId: customerAId,
        assigneeId: techAId,
        branchId: branchA.id,
        status: "CLOSED" as const,
        slaDueAt: new Date(now - 60 * 60_000),
      },
      {
        id: `reports_deleted_ticket_${suffix}`,
        ticketNo: `RA-${suffix}-5`,
        customerId: customerAId,
        assigneeId: techAId,
        branchId: branchA.id,
        status: "OPEN" as const,
        slaDueAt: new Date(now - 60_000),
        deletedAt: new Date(),
      },
      {
        id: `reports_branch_b_ticket_${suffix}`,
        ticketNo: `RA-${suffix}-6`,
        customerId: customerBId,
        assigneeId: techBId,
        branchId: branchB.id,
        status: "OPEN" as const,
        slaDueAt: null,
      },
      {
        id: `reports_foreign_ticket_${suffix}`,
        ticketNo: `RF-${suffix}-1`,
        customerId: `reports_foreign_customer_${suffix}`,
        assigneeId: `reports_foreign_user_${suffix}`,
        branchId: foreignBranch.id,
        status: "OPEN" as const,
        slaDueAt: null,
        organizationId: foreignOrgId,
      },
    ];
    await prisma.ticket.createMany({
      data: ticketRows.map((ticket, index) => ({
        ...ticket,
        organizationId: ticket.organizationId ?? orgId,
        subject: `Synthetic report ticket ${index + 1}`,
        description: "Isolated reporting integrity fixture",
        createdAt: new Date("2026-11-12T12:00:00.000Z"),
        ...(ticket.status === "CLOSED"
          ? { closedAt: new Date("2026-11-13T12:00:00.000Z") }
          : {}),
      })),
    });

    branchActor = {
      id: adminId,
      name: "Report Branch Admin",
      role: "ORG_ADMIN",
      isSystemAdmin: false,
      organizationId: orgId,
      tokenVersion: 0,
      ticketVisibility: "BRANCH",
    } as JWTPayload;
    orgActor = {
      id: adminId,
      name: "Report Branch Admin",
      role: "ORG_ADMIN",
      isSystemAdmin: true,
      organizationId: orgId,
      tokenVersion: 0,
      ticketVisibility: "ORGANIZATION",
    } as JWTPayload;
  }, 30_000);

  afterAll(async () => {
    try {
      if (fixturesCreated) {
        await prisma.organization.deleteMany({ where: { id: orgId } });
        await prisma.organization.deleteMany({ where: { id: foreignOrgId } });
      }
    } finally {
      await prisma.$disconnect();
      await pool.end();
    }
  }, 30_000);

  it("reconciles Overview branch metrics and excludes deleted tickets", async () => {
    const report = await reportsRepository.getOverviewReport(
      from,
      to,
      orgId,
      branchA.id,
    );
    expect(report.kpis.totalTickets).toBe(4);
    expect(report.kpis.pending).toBe(1);
    expect(report.kpis.waiting).toBe(1);
    expect(report.kpis.inProgress).toBe(1);
    expect(report.kpis.done).toBe(1);
    expect(report.kpis.completionRate).toBe(25);
    expect(report.dailyTrend.reduce((sum, day) => sum + day.total, 0)).toBe(4);
    expect(report.byCity.map((city) => city.city)).toContain("Pune");
    expect(report.byCity.map((city) => city.city)).not.toContain("Mumbai");
    expect(report.topTechnicians.map((tech) => tech.technicianId)).toEqual([
      techAId,
    ]);
    expect(report.sla.breached).toBe(1);
    expect(report.sla.atRisk).toBe(1);
  });

  it("keeps employee list, leaderboard, and branch-scoped search on the same users", async () => {
    const branchSearch = await reportsService.getTechReport(
      { from, to, search: "Bhavya", page: 1, limit: 20 },
      branchActor,
    );
    expect(branchSearch.type).toBe("list");
    if (branchSearch.type !== "list") return;
    expect(branchSearch.summary.data).toHaveLength(0);
    expect(branchSearch.leaderboard).toHaveLength(0);

    const matching = await reportsService.getTechReport(
      { from, to, search: "Rohan", page: 1, limit: 1 },
      branchActor,
    );
    expect(matching.type).toBe("list");
    if (matching.type !== "list") return;
    expect(matching.summary.data.map((user) => user.technicianId)).toEqual([
      techAId,
    ]);
    expect(matching.leaderboard.map((user) => user.technicianId)).toEqual([
      techAId,
    ]);
    expect(matching.summary.meta.total).toBe(1);

    const csv = exportLeaderboardToCsv(matching.leaderboard);
    expect(csv).toContain("Rohan Pune");
    expect(csv).toContain(`EMP-A-${suffix}`);
    expect(csv).not.toContain("Bhavya Mumbai");
  });

  it("keeps customer list and complete export population aligned, including zero-ticket rows", async () => {
    const list = await reportsService.getCustomerReport(
      { from, to, page: 1, limit: 100 },
      orgActor,
    );
    const exportReport = await reportsService.getCustomerPerformanceExport(
      { from, to, page: 1, limit: 20 },
      orgActor,
    );
    expect(list.type).toBe("list");
    if (list.type !== "list") return;

    const listIds = list.data.map((customer) => customer.customerId).sort();
    const exportIds = exportReport.sites.map((customer) => customer.customerId).sort();
    expect(exportIds).toEqual(listIds);
    expect(list.data.filter((customer) => customer.companyName === "Same Company")).toHaveLength(2);
    const sameNameSearch = await reportsService.getCustomerReport(
      { from, to, search: "Same Company", page: 1, limit: 20 },
      orgActor,
    );
    expect(sameNameSearch.type).toBe("list");
    if (sameNameSearch.type === "list") {
      expect(sameNameSearch.data.map((customer) => customer.city).sort()).toEqual([
        "Mumbai",
        "Pune",
      ]);
    }
    const puneOnly = await reportsService.getCustomerReport(
      { from, to, city: "Pune", page: 1, limit: 20 },
      orgActor,
    );
    expect(puneOnly.type).toBe("list");
    if (puneOnly.type === "list") {
      expect(puneOnly.data.some((customer) => customer.city === "Mumbai")).toBe(false);
      expect(puneOnly.data.some((customer) => customer.city === "Pune")).toBe(true);
    }
    expect(exportReport.sites.find((customer) => customer.companyName.startsWith("="))).toMatchObject({
      tickets: { total: 0 },
    });
    expect(list.data.map((customer) => customer.companyName)).not.toContain("Inactive Company");
    expect(list.data.map((customer) => customer.companyName)).not.toContain("Deleted Company");

    const csv = exportSiteOverviewToCsv(exportReport);
    expect(csv).toContain("'=HYPERLINK");
    expect(csv).toContain("Same Company");
    expect(csv).toContain("नाशिक");
  });

  it("keeps customers organization-wide while scoping report tickets to the authorized branch", async () => {
    const branchCustomers = await reportsService.getCustomerReport(
      { from, to, page: 1, limit: 100, branchId: branchA.id },
      branchActor,
    );
    expect(branchCustomers.type).toBe("list");
    if (branchCustomers.type !== "list") return;
    const customerBRow = branchCustomers.data.find((row) => row.customerId === customerBId);
    expect(customerBRow).toBeDefined();
    expect(customerBRow?.tickets.total).toBe(0);

    const detail = await reportsService.getCustomerReport(
      { from, to, customerId: customerAId, page: 1, limit: 20, branchId: branchA.id },
      branchActor,
    );
    expect(detail.type).toBe("detail");
    if (detail.type !== "detail") return;
    expect(detail.data.customerId).toBe(customerAId);
    expect(detail.data.tickets.total).toBe(4);
    expect(detail.data.tickets.recentTickets).toHaveLength(4);

    const customerBDetail = await reportsService.getCustomerReport(
      { from, to, customerId: customerBId, page: 1, limit: 20, branchId: branchA.id },
      branchActor,
    );
    expect(customerBDetail.type).toBe("detail");
    if (customerBDetail.type === "detail") {
      expect(customerBDetail.data.customerId).toBe(customerBId);
      expect(customerBDetail.data.tickets.total).toBe(0);
      expect(customerBDetail.data.tickets.recentTickets).toHaveLength(0);
    }

    const workbookBuffer = await exportCustomerDetailToExcel(detail.data);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(workbookBuffer as any);
    expect(workbook.worksheets.map((sheet) => sheet.name)).toEqual(
      expect.arrayContaining(["Customer Summary", "Ticket History", "Assigned Users", "Categories"]),
    );
    const ticketHistory = workbook.getWorksheet("Ticket History");
    expect(ticketHistory?.rowCount).toBe(6); // title, headers, four committed rows
    expect(ticketHistory?.getRow(3).getCell(1).value).toContain(`RA-${suffix}`);

    const foreignCustomer = `reports_foreign_customer_${suffix}`;
    await expect(
      reportsService.getCustomerReport(
        { from, to, customerId: foreignCustomer, page: 1, limit: 20 },
        orgActor,
      ),
    ).rejects.toMatchObject({ statusCode: 404 });
    await expect(
      reportsService.getCustomerReport(
        { from, to, customerId: customerAId, page: 1, limit: 20, branchId: branchB.id },
        branchActor,
      ),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it("parses all five Excel export types generated from committed report fixtures", async () => {
    const overview = await reportsService.getOverview({ from, to, branchId: branchA.id } as any, branchActor);
    const overviewWb = new ExcelJS.Workbook();
    await overviewWb.xlsx.load((await exportOverviewToExcel(overview.data)) as any);
    expect(overviewWb.getWorksheet("Overview KPIs")?.getRow(3).getCell(1).value).toBe("Total Tickets");
    expect(overviewWb.getWorksheet("Overview KPIs")?.getRow(3).getCell(2).value).toBe(4);

    const users = await reportsService.getTechReport({ from, to, branchId: branchA.id, page: 1, limit: 20 } as any, branchActor);
    expect(users.type).toBe("list");
    if (users.type !== "list") return;
    const usersWb = new ExcelJS.Workbook();
    await usersWb.xlsx.load((await exportLeaderboardToExcel(users.leaderboard)) as any);
    expect(usersWb.getWorksheet("Leaderboard")?.getColumn(3).values).toContain("Rohan Pune");
    expect(usersWb.getWorksheet("Leaderboard")?.rowCount).toBeGreaterThan(2);
    expect(usersWb.getWorksheet("Summary")?.getCell("B3").value).toBe(users.leaderboard.length);

    const customers = await reportsService.getCustomerPerformanceExport(
      { from, to, branchId: branchA.id, page: 1, limit: 20 } as any,
      branchActor,
    );
    const customersWb = new ExcelJS.Workbook();
    await customersWb.xlsx.load((await exportSiteOverviewToExcel(customers)) as any);
    expect(customersWb.getWorksheet("Site Overview")?.getRow(2).getCell(1).value).toBe("Company Name");
    expect(customersWb.getWorksheet("Site Overview")?.getColumn(1).values).toContain("Same Company");

    const userDetail = await reportsService.getTechReport(
      { from, to, branchId: branchA.id, technicianId: techAId, page: 1, limit: 20 } as any,
      branchActor,
    );
    expect(userDetail.type).toBe("detail");
    if (userDetail.type !== "detail") return;
    const userWb = new ExcelJS.Workbook();
    await userWb.xlsx.load((await exportTechnicianDetailToExcel(userDetail.data)) as any);
    expect(userWb.getWorksheet("Profile")?.getCell("A1").text).toContain("Rohan Pune");
    expect(overviewWb.worksheets.map((sheet) => sheet.name)).toContain("Overview KPIs");
  });

  it("handles internal tickets without customers in Overview and technician reports", async () => {
    await prisma.ticket.create({
      data: {
        id: `reports_no_customer_${suffix}`,
        ticketNo: `RA-${suffix}-internal-no-customer`,
        subject: "Internal report regression ticket",
        description: "An internal ticket has no customer relationship.",
        organizationId: orgId,
        branchId: branchA.id,
        assigneeId: techAId,
        createdAt: new Date("2026-11-15T12:00:00.000Z"),
      },
    });

    const overview = await reportsService.getOverview(
      { from, to, branchId: branchA.id } as any,
      branchActor,
    );
    expect(overview.type).toBe("overview");

    const technicians = await reportsService.getTechReport(
      { from, to, branchId: branchA.id, page: 1, limit: 20 } as any,
      branchActor,
    );
    expect(technicians.type).toBe("list");
    if (technicians.type === "list") {
      expect(technicians.summary.data.map((user) => user.technicianId)).toContain(
        techAId,
      );
    }
  });
});
