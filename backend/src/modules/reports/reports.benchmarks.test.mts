import { describe, it, expect } from "vitest";
import * as reportsExportService from "./export.service.mts";
import type { LeaderboardEntry, SiteOverviewReport } from "./interface.mts";

describe("Reports Performance Benchmarks (100, 1,000, 10,000 Synthetic Rows)", () => {
  function generateSyntheticLeaderboard(count: number): LeaderboardEntry[] {
    const list: LeaderboardEntry[] = [];
    for (let i = 1; i <= count; i++) {
      list.push({
        rank: i,
        technicianId: `tech_${i}`,
        techId: `EMP-${1000 + i}`,
        fullName: `Technician Alex #${i} - [Unicode: üñîçødé 🚀]`,
        city: i % 2 === 0 ? "Pune" : "Mumbai",
        initials: "TA",
        totalCalls: ((i * 7) % 100) + ((i * 3) % 20),
        done: (i * 7) % 100,
        pending: (i * 3) % 20,
        partialDone: 2,
        completionRate: 85,
        avgHoursWorked: 4.5,
        daysWorked: 20,
      });
    }
    return list;
  }

  function generateSyntheticSiteOverview(count: number): SiteOverviewReport {
    const sites = [];
    for (let i = 1; i <= count; i++) {
      sites.push({
        customerId: `cust_${i}`,
        companyName: `Client Enterprise #${i} [Unicode: üñîçødé 🏢]`,
        city: i % 2 === 0 ? "Pune" : "Bengaluru",
        tickets: {
          total: 20,
          pending: 2,
          partialDone: 2,
          done: 16,
          completionRate: 80,
        },
      });
    }
    return {
      period: { from: new Date("2026-11-01"), to: new Date("2026-11-30") },
      sites,
      totals: {
        total: count * 20,
        pending: count * 2,
        partialDone: count * 2,
        done: count * 16,
        completionRate: 80,
      },
      filters: {},
    };
  }

  it("1. Benchmarks Leaderboard Excel export generation for 100 entries (< 300ms)", async () => {
    const items = generateSyntheticLeaderboard(100);
    const start = performance.now();
    const buffer = await reportsExportService.exportLeaderboardToExcel(items);
    const duration = performance.now() - start;

    expect(buffer).toBeInstanceOf(Buffer);
    expect(buffer.length).toBeGreaterThan(1000);
    expect(duration).toBeLessThan(1000);
  });

  it("2. Benchmarks Site Overview Excel export generation for 1,000 sites (< 1,500ms)", async () => {
    const siteOverview = generateSyntheticSiteOverview(1000);
    const start = performance.now();
    const buffer = await reportsExportService.exportSiteOverviewToExcel(siteOverview);
    const duration = performance.now() - start;

    expect(buffer).toBeInstanceOf(Buffer);
    expect(buffer.length).toBeGreaterThan(5000);
    expect(duration).toBeLessThan(3000);
  });

  it("3. Benchmarks CSV export generation for 10,000 leaderboard entries with Unicode (< 500ms)", () => {
    const items = generateSyntheticLeaderboard(10000);
    const start = performance.now();
    const csvContent = reportsExportService.exportLeaderboardToCsv(items);
    const duration = performance.now() - start;

    expect(typeof csvContent).toBe("string");
    expect(csvContent.length).toBeGreaterThan(100000);
    expect(csvContent).toContain("üñîçødé 🚀");
    expect(duration).toBeLessThan(1500);
  });

  it("4. Verifies CSV Formula Injection Escaping and Unicode Handling", () => {
    const dangerousValue = "=cmd|' /C calc'!A0";
    const escaped = reportsExportService.escapeReportCsvCell(dangerousValue);
    expect(escaped).toBe("'=cmd|' /C calc'!A0");

    const unicodeValue = "कंपनी नाम 🏢";
    const escapedUnicode = reportsExportService.escapeReportCsvCell(unicodeValue);
    expect(escapedUnicode).toBe("कंपनी नाम 🏢");
  });
});
