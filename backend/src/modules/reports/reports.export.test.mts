import { describe, it, expect } from "vitest";
import * as reportsExportService from "@/modules/reports/export.service.mts";
import type { CustomerDetailReport, TechnicianDetailReport } from "@/modules/reports/interface.mts";

describe("Reports Export Service Verification", () => {
  it("generates valid Excel and CSV for customer detail report", async () => {
    const mockReport: CustomerDetailReport = {
      customerId: "cust_12345",
      companyName: "Acme Industrial Pune",
      city: "Pune",
      isActive: true,
      period: { from: new Date("2026-11-01"), to: new Date("2026-11-30") },
      tickets: {
        total: 10,
        done: 7,
        pending: 2,
        partialDone: 1,
        inProgress: 1,
        waiting: 0,
        completionRate: 70,
        recentTickets: [
          {
            id: "t_1",
            ticketNo: "TICK-001",
            subject: "Machine inspection required",
            status: "CLOSED",
            priority: "HIGH",
            customerName: "Acme Industrial Pune",
            category: "Maintenance",
            createdAt: new Date("2026-11-05"),
            closedAt: new Date("2026-11-06"),
          },
        ],
      },
      ticketsByCategory: [
        { category: "Maintenance", total: 6, done: 5 },
        { category: "Hardware", total: 4, done: 2 },
      ],
      technicianBreakdown: [
        {
          technicianId: "tech_001",
          fullName: "Rohan Patil",
          techId: "EMP-101",
          total: 6,
          done: 5,
          completionRate: 83,
        },
      ],
    };

    const excelBuffer = await reportsExportService.exportCustomerDetailToExcel(mockReport);
    expect(excelBuffer).toBeInstanceOf(Buffer);
    expect(excelBuffer.length).toBeGreaterThan(1000);

    const csv = reportsExportService.exportCustomerDetailToCsv(mockReport);
    expect(typeof csv).toBe("string");
    expect(csv).toContain("Acme Industrial Pune");
    expect(csv).toContain("cust_12345");
    expect(csv).toContain("70%");
  });

  it("generates valid Excel and CSV for technician detail report", async () => {
    const mockTechReport: TechnicianDetailReport = {
      technicianId: "tech_001",
      techId: "EMP-101",
      fullName: "Rohan Patil",
      city: "Pune",
      isActive: true,
      initials: "RP",
      period: { from: new Date("2026-11-01"), to: new Date("2026-11-30") },
      tickets: {
        total: 15,
        done: 12,
        pending: 2,
        partialDone: 1,
        inProgress: 1,
        waiting: 0,
        completionRate: 80,
        recentTickets: [],
      },
      ticketsByCategory: [{ category: "Hardware", total: 10, done: 8 }],
      timesheet: [],
      timesheetSummary: {
        daysPresent: 22,
        totalHours: 176,
        avgHoursPerDay: 8,
      },
      leaderboard: [],
    };

    const excelBuffer = await reportsExportService.exportTechnicianDetailToExcel(mockTechReport);
    expect(excelBuffer).toBeInstanceOf(Buffer);
    expect(excelBuffer.length).toBeGreaterThan(1000);

    const csv = reportsExportService.exportTechnicianDetailToCsv(mockTechReport);
    expect(typeof csv).toBe("string");
    expect(csv).toContain("Rohan Patil");
    expect(csv).toContain("EMP-101");
  });
});
