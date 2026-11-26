// src/modules/reports/export.service.mts
import ExcelJS from "exceljs";
import type {
  LeaderboardEntry,
  SiteOverviewReport,
  TechnicianDetailReport,
  CustomerDetailReport,
  OverviewReport,
} from "./interface.mts";
import { BRAND, XL, fmtDate, pct } from "@/utils/exportTheme.mts";

export function escapeReportCsvCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  let text = String(value);
  if (
    typeof value === "string" &&
    /^[\s\uFEFF]*[=+\-@]/.test(text)
  ) {
    text = `'${text}`;
  }
  return /[\r\n,"]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function buildReportCsv(
  headers: string[],
  rows: Record<string, unknown>[],
  keys: string[] = headers,
): string {
  const head = headers.map(escapeReportCsvCell).join(",");
  const body = rows.map((row) =>
    keys.map((key) => escapeReportCsvCell(row[key])).join(","),
  );
  return `\uFEFF${[head, ...body].join("\r\n")}`;
}

function createWorkbook(): ExcelJS.Workbook {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Field Service Management System";
  wb.created = new Date();
  return wb;
}

function addTitleRow(
  ws: ExcelJS.Worksheet,
  title: string,
  colCount: number,
): void {
  ws.mergeCells(1, 1, 1, colCount);
  const cell = ws.getCell("A1");
  cell.value = title;
  cell.font = {
    bold: true,
    size: 11,
    color: { argb: BRAND.headerFg },
    name: "Calibri",
  };
  cell.fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: BRAND.primary },
  };
  cell.alignment = { horizontal: "left", vertical: "middle", indent: 1 };
  ws.getRow(1).height = 24;
}

function addHeaderRow(
  ws: ExcelJS.Worksheet,
  headers: string[],
  rowNum: number,
): void {
  const row = ws.getRow(rowNum);
  row.values = headers;
  row.eachCell((c) => XL.applyHeader(c));
  row.height = 22;
}

function addSummarySheet(
  wb: ExcelJS.Workbook,
  rows: { metric: string; value: string | number }[],
  sheetName = "Summary",
): void {
  const ws = wb.addWorksheet(sheetName, {
    properties: { tabColor: { argb: BRAND.primary } },
  });
  ws.columns = [
    { header: "Metric", key: "metric", width: 34 },
    { header: "Value", key: "value", width: 22 },
  ];
  addTitleRow(ws, sheetName, 2);
  addHeaderRow(ws, ["Metric", "Value"], 2);
  rows.forEach((row, i) => {
    const r = ws.addRow(row);
    r.eachCell((cell) => XL.applyDataCell(cell, i % 2 === 1));
    r.height = 18;
  });
}

async function workbookToBuffer(wb: ExcelJS.Workbook): Promise<Buffer> {
  return wb.xlsx.writeBuffer().then((ab) => Buffer.from(ab));
}

export async function exportOverviewToExcel(
  report: OverviewReport,
): Promise<Buffer> {
  const wb = createWorkbook();
  const summary = wb.addWorksheet("Overview KPIs", {
    properties: { tabColor: { argb: BRAND.primary } },
  });
  summary.columns = [
    { header: "Metric", key: "metric", width: 36 },
    { header: "Value", key: "value", width: 24 },
  ];
  addTitleRow(
    summary,
    `Overview Dashboard  ·  ${new Date().toLocaleDateString("en-IN")}`,
    2,
  );
  addHeaderRow(summary, ["Metric", "Value"], 2);

  const kpiRows = [
    { metric: "Total Tickets", value: report.kpis.totalTickets },
    { metric: "Open", value: report.kpis.pending },
    { metric: "In Progress", value: report.kpis.inProgress ?? report.kpis.partialDone },
    { metric: "Pending", value: report.kpis.waiting ?? 0 },
    { metric: "Closed", value: report.kpis.done },
    { metric: "Completion Rate", value: pct(report.kpis.completionRate) },
    { metric: "SLA At Risk", value: report.sla?.atRisk ?? 0 },
    { metric: "Currently Overdue", value: report.sla?.breached ?? 0 },
    { metric: "Active Users", value: report.kpis.activeTechnicians },
    { metric: "Total Users", value: report.kpis.totalTechnicians },
    { metric: "Active Customers", value: report.kpis.activeCustomers },
    { metric: "Total Customers", value: report.kpis.totalCustomers },
    { metric: "Generated At", value: new Date().toLocaleString("en-IN") },
  ];

  kpiRows.forEach((row, i) => {
    const r = summary.addRow(row);
    r.eachCell((c) => XL.applyDataCell(c, i % 2 === 1));
    r.height = 18;
  });

  if (report.byCategory?.length) {
    const cs = wb.addWorksheet("By Category");
    cs.columns = [
      { header: "Category", key: "categoryName", width: 28 },
      { header: "Total", key: "total", width: 12 },
      { header: "Done", key: "done", width: 12 },
      { header: "Pending", key: "pending", width: 12 },
      { header: "Rate", key: "completionRate", width: 14 },
    ];
    addTitleRow(cs, "Tickets by Category", 5);
    addHeaderRow(cs, ["Category", "Total", "Done", "Pending", "Rate"], 2);
    report.byCategory.forEach((row, i) => {
      const r = cs.addRow({
        categoryName: row.categoryName,
        total: row.total,
        done: row.done,
        pending: row.pending,
        completionRate: pct(row.completionRate),
      });
      r.eachCell((c) => XL.applyDataCell(c, i % 2 === 1));
      r.height = 18;
    });
  }

  if (report.byPriority?.length) {
    const ps = wb.addWorksheet("By Priority");
    ps.columns = [
      { header: "Priority", key: "priority", width: 16 },
      { header: "Total", key: "total", width: 12 },
      { header: "Open", key: "open", width: 12 },
    ];
    addTitleRow(ps, "Tickets by Priority", 3);
    addHeaderRow(ps, ["Priority", "Total", "Open"], 2);
    report.byPriority.forEach((row, i) => {
      const r = ps.addRow(row);
      r.eachCell((c) => XL.applyDataCell(c, i % 2 === 1));
      r.height = 18;
    });
  }

  if (report.byCity?.length) {
    const citySheet = wb.addWorksheet("By City");
    citySheet.columns = [
      { header: "City", key: "city", width: 20 },
      { header: "Users", key: "totalTechnicians", width: 14 },
      { header: "Tickets", key: "totalTickets", width: 14 },
      { header: "Done", key: "done", width: 12 },
      { header: "Rate", key: "completionRate", width: 14 },
    ];
    addTitleRow(citySheet, "By City", 5);
    addHeaderRow(
      citySheet,
      ["City", "Users", "Tickets", "Done", "Rate"],
      2,
    );
    report.byCity.forEach((row, i) => {
      const r = citySheet.addRow({
        city: row.city,
        totalTechnicians: row.totalTechnicians,
        totalTickets: row.totalTickets,
        done: row.done,
        completionRate: pct(row.completionRate),
      });
      r.eachCell((c) => XL.applyDataCell(c, i % 2 === 1));
      r.height = 18;
    });
  }

  if (report.dailyTrend?.length) {
    const trend = wb.addWorksheet("Daily Trend");
    trend.columns = [
      { header: "Date", key: "date", width: 16 },
      { header: "Total", key: "total", width: 12 },
      { header: "Done", key: "done", width: 12 },
      { header: "Pending", key: "pending", width: 12 },
    ];
    addTitleRow(trend, "Daily Trend", 4);
    addHeaderRow(trend, ["Date", "Total", "Done", "Pending"], 2);
    report.dailyTrend.forEach((row, i) => {
      const r = trend.addRow(row);
      r.eachCell((c) => XL.applyDataCell(c, i % 2 === 1));
      r.height = 18;
    });
  }

  if (report.topTechnicians?.length) {
    const tech = wb.addWorksheet("Top Users");
    tech.columns = [
      { header: "Rank", key: "rank", width: 8 },
      { header: "Employee ID", key: "techId", width: 14 },
      { header: "Full Name", key: "fullName", width: 24 },
      { header: "City", key: "city", width: 16 },
      { header: "Done", key: "done", width: 10 },
      { header: "Rate", key: "completionRate", width: 14 },
    ];
    addTitleRow(tech, "Top Users", 6);
    addHeaderRow(
      tech,
      ["Rank", "Employee ID", "Full Name", "City", "Done", "Rate"],
      2,
    );
    report.topTechnicians.forEach((row, i) => {
      const r = tech.addRow({
        rank: row.rank,
        techId: row.techId,
        fullName: row.fullName,
        city: row.city,
        done: row.done,
        completionRate: pct(row.completionRate),
      });
      r.eachCell((c) => XL.applyDataCell(c, i % 2 === 1));
      r.height = 18;
    });
  }

  if (report.topCustomers?.length) {
    const cust = wb.addWorksheet("Top Customers");
    cust.columns = [
      { header: "Customer", key: "companyName", width: 28 },
      { header: "City", key: "city", width: 16 },
      { header: "Total Tickets", key: "totalTickets", width: 14 },
    ];
    addTitleRow(cust, "Top Customers", 3);
    addHeaderRow(cust, ["Customer", "City", "Total Tickets"], 2);
    report.topCustomers.forEach((row, i) => {
      const r = cust.addRow(row);
      r.eachCell((c) => XL.applyDataCell(c, i % 2 === 1));
      r.height = 18;
    });
  }

  addSummarySheet(wb, [
    { metric: "Total Tickets", value: report.kpis.totalTickets },
    { metric: "Done", value: report.kpis.done },
    { metric: "Pending", value: report.kpis.pending },
    { metric: "Generated", value: new Date().toLocaleString("en-IN") },
  ]);

  return workbookToBuffer(wb);
}

export function exportOverviewToCsv(report: OverviewReport): string {
  const rows = [
    { Metric: "Total Tickets", Value: report.kpis.totalTickets },
    { Metric: "Open", Value: report.kpis.pending },
    {
      Metric: "In Progress",
      Value: report.kpis.inProgress ?? report.kpis.partialDone,
    },
    { Metric: "Pending", Value: report.kpis.waiting ?? 0 },
    { Metric: "Closed", Value: report.kpis.done },
    { Metric: "Completion Rate", Value: pct(report.kpis.completionRate) },
    { Metric: "SLA At Risk", Value: report.sla?.atRisk ?? 0 },
    { Metric: "Currently Overdue", Value: report.sla?.breached ?? 0 },
    { Metric: "Active Users", Value: report.kpis.activeTechnicians },
    { Metric: "Total Users", Value: report.kpis.totalTechnicians },
    { Metric: "Active Customers", Value: report.kpis.activeCustomers },
    { Metric: "Total Customers", Value: report.kpis.totalCustomers },
    { Metric: "Generated", Value: new Date().toLocaleString("en-IN") },
  ];
  return buildReportCsv(["Metric", "Value"], rows as Record<string, unknown>[]);
}

export const LB_COLS = [
  { header: "Rank", key: "rank", width: 8 },
  { header: "Employee ID", key: "techId", width: 12 },
  { header: "Full Name", key: "fullName", width: 22 },
  { header: "City", key: "city", width: 14 },
  { header: "Total Calls", key: "totalCalls", width: 12 },
  { header: "Done", key: "done", width: 10 },
  { header: "Pending", key: "pending", width: 10 },
  { header: "Partial Done", key: "partialDone", width: 12 },
  { header: "Completion Rate", key: "completionRate", width: 16 },
  { header: "Avg Hours", key: "avgHoursWorked", width: 12 },
  { header: "Days Worked", key: "daysWorked", width: 12 },
] as const;

type LbKey = (typeof LB_COLS)[number]["key"];
type LbRow = Record<LbKey, string | number>;

function flattenLeaderboardEntry(e: LeaderboardEntry): LbRow {
  return {
    rank: e.rank,
    techId: e.techId,
    fullName: e.fullName,
    city: e.city,
    totalCalls: e.totalCalls,
    done: e.done,
    pending: e.pending,
    partialDone: e.partialDone,
    completionRate: pct(e.completionRate),
    avgHoursWorked: e.avgHoursWorked ?? "—",
    daysWorked: e.daysWorked,
  };
}

export const flattenLb = flattenLeaderboardEntry;

export async function exportLeaderboardToExcel(
  data: LeaderboardEntry[],
): Promise<Buffer> {
  const wb = createWorkbook();
  const ws = wb.addWorksheet("Leaderboard", {
    views: [{ state: "frozen", ySplit: 2 }],
    properties: { tabColor: { argb: BRAND.primary } },
  });

  ws.columns = LB_COLS.map((c) => ({
    header: c.header,
    key: c.key,
    width: c.width,
  }));
  addTitleRow(
    ws,
    `User Leaderboard  ·  ${data.length} users  ·  ${new Date().toLocaleDateString("en-IN")}`,
    LB_COLS.length,
  );
  addHeaderRow(
    ws,
    LB_COLS.map((c) => c.header),
    2,
  );

  data.map(flattenLeaderboardEntry).forEach((row, i) => {
    const r = ws.addRow(LB_COLS.map((c) => row[c.key]));
    r.eachCell((cell) => XL.applyDataCell(cell, i % 2 === 1));
    r.height = 18;
  });

  ws.autoFilter = {
    from: { row: 2, column: 1 },
    to: { row: 2, column: LB_COLS.length },
  };

  addSummarySheet(wb, [
    { metric: "Total Users", value: data.length },
    {
      metric: "Total Calls",
      value: data.reduce((s, e) => s + e.totalCalls, 0),
    },
    { metric: "Total Done", value: data.reduce((s, e) => s + e.done, 0) },
    { metric: "Generated", value: new Date().toLocaleString("en-IN") },
  ]);

  return workbookToBuffer(wb);
}

export function exportLeaderboardToCsv(data: LeaderboardEntry[]): string {
  return buildReportCsv(
    LB_COLS.map((c) => c.header),
    data.map(flattenLeaderboardEntry) as unknown as Record<string, unknown>[],
    LB_COLS.map((c) => c.key),
  );
}

export const SO_COLS = [
  { header: "Company Name", key: "companyName", width: 26 },
  { header: "City", key: "city", width: 14 },
  { header: "Total Tickets", key: "total", width: 14 },
  { header: "Pending", key: "pending", width: 12 },
  { header: "Partial Done", key: "partialDone", width: 14 },
  { header: "Done", key: "done", width: 10 },
  { header: "Completion Rate", key: "completionRate", width: 16 },
] as const;

type SoKey = (typeof SO_COLS)[number]["key"];
type SoRow = Record<SoKey, string | number>;

function flattenSiteEntry(s: SiteOverviewReport["sites"][number]): SoRow {
  return {
    companyName: s.companyName,
    city: s.city,
    total: s.tickets.total,
    pending: s.tickets.pending,
    partialDone: s.tickets.partialDone,
    done: s.tickets.done,
    completionRate: pct(s.tickets.completionRate),
  };
}

export const flattenSo = flattenSiteEntry;

export async function exportSiteOverviewToExcel(
  report: SiteOverviewReport,
): Promise<Buffer> {
  const wb = createWorkbook();
  const ws = wb.addWorksheet("Site Overview", {
    views: [{ state: "frozen", ySplit: 2 }],
    properties: { tabColor: { argb: BRAND.primary } },
  });

  ws.columns = SO_COLS.map((c) => ({
    header: c.header,
    key: c.key,
    width: c.width,
  }));
  addTitleRow(
    ws,
    `Site Overview  ·  ${report.sites.length} sites  ·  ${new Date().toLocaleDateString("en-IN")}`,
    SO_COLS.length,
  );
  addHeaderRow(
    ws,
    SO_COLS.map((c) => c.header),
    2,
  );

  report.sites.map(flattenSiteEntry).forEach((row, i) => {
    const r = ws.addRow(SO_COLS.map((c) => row[c.key]));
    r.eachCell((c) => XL.applyDataCell(c, i % 2 === 1));
    r.height = 18;
  });

  ws.autoFilter = {
    from: { row: 2, column: 1 },
    to: { row: 2, column: SO_COLS.length },
  };

  const byCity = report.sites.reduce<
    Record<string, { sites: number; total: number; done: number }>
  >((acc, s) => {
    acc[s.city] ??= { sites: 0, total: 0, done: 0 };
    acc[s.city].sites++;
    acc[s.city].total += s.tickets.total;
    acc[s.city].done += s.tickets.done;
    return acc;
  }, {});

  addSummarySheet(wb, [
    { metric: "Total Sites", value: report.sites.length },
    {
      metric: "Total Tickets",
      value: report.sites.reduce((s, r) => s + r.tickets.total, 0),
    },
    {
      metric: "Total Done",
      value: report.sites.reduce((s, r) => s + r.tickets.done, 0),
    },
    { metric: "", value: "" },
    { metric: "── By City ──", value: "" },
    ...Object.entries(byCity)
      .sort((a, b) => b[1].total - a[1].total)
      .map(([city, v]) => ({
        metric: `  ${city} (${v.sites} sites)`,
        value: v.total,
      })),
    { metric: "", value: "" },
    { metric: "Generated", value: new Date().toLocaleString("en-IN") },
  ]);

  return workbookToBuffer(wb);
}

export function exportSiteOverviewToCsv(report: SiteOverviewReport): string {
  return buildReportCsv(
    SO_COLS.map((c) => c.header),
    report.sites.map(flattenSiteEntry) as unknown as Record<string, unknown>[],
    SO_COLS.map((c) => c.key),
  );
}

export async function exportCustomerDetailToExcel(
  report: CustomerDetailReport,
): Promise<Buffer> {
  const wb = createWorkbook();

  // 1. Customer Summary sheet
  const cs = wb.addWorksheet("Customer Summary", {
    properties: { tabColor: { argb: BRAND.primary } },
  });
  cs.columns = [
    { header: "Field", key: "field", width: 28 },
    { header: "Value", key: "value", width: 36 },
  ];
  addTitleRow(
    cs,
    `Customer Report  ·  ${report.companyName}  ·  ${new Date().toLocaleDateString("en-IN")}`,
    2,
  );
  addHeaderRow(cs, ["Field", "Value"], 2);

  const summaryRows: { field: string; value: string | number }[] = [
    { field: "Customer ID", value: report.customerId },
    { field: "Company Name", value: report.companyName },
    { field: "City", value: report.city },
    { field: "Status", value: report.isActive ? "Active" : "Inactive" },
    { field: "", value: "" },
    { field: "── Ticket Summary ──", value: "" },
    { field: "Total Tickets", value: report.tickets.total },
    { field: "Closed (Done)", value: report.tickets.done },
    { field: "Open (Pending)", value: report.tickets.pending },
    { field: "In Progress", value: report.tickets.partialDone },
    { field: "Completion Rate", value: pct(report.tickets.completionRate) },
  ];

  summaryRows.forEach((row, i) => {
    const r = cs.addRow(row);
    const isSection = String(row.field).startsWith("──");
    r.getCell(1).font = {
      name: "Calibri",
      size: 10,
      bold: isSection || i === 0,
      color: { argb: isSection ? BRAND.primary : "FF334155" },
    };
    r.getCell(2).font = { name: "Calibri", size: 10, bold: isSection };
    r.height = 18;
  });

  // 2. Tickets by Category
  if (report.ticketsByCategory?.length) {
    const wsCat = wb.addWorksheet("Categories");
    wsCat.columns = [
      { header: "Category", key: "category", width: 24 },
      { header: "Total", key: "total", width: 12 },
      { header: "Done", key: "done", width: 12 },
      { header: "Pending", key: "pending", width: 12 },
      { header: "Completion Rate", key: "completionRate", width: 16 },
    ];
    addTitleRow(wsCat, "Tickets by Category", 5);
    addHeaderRow(wsCat, ["Category", "Total", "Done", "Pending", "Rate"], 2);
    report.ticketsByCategory.forEach((row, i) => {
      const pending = (row.total ?? 0) - (row.done ?? 0);
      const completionRate = row.total
        ? Math.round((row.done / row.total) * 100)
        : 0;
      const r = wsCat.addRow({
        category: row.category,
        total: row.total,
        done: row.done,
        pending,
        completionRate: pct(completionRate),
      });
      r.eachCell((c) => XL.applyDataCell(c, i % 2 === 1));
      r.height = 18;
    });
  }

  // 3. Assigned User Breakdown
  if (report.technicianBreakdown?.length) {
    const wsTech = wb.addWorksheet("Assigned Users");
    wsTech.columns = [
      { header: "User", key: "fullName", width: 24 },
      { header: "Employee ID", key: "techId", width: 16 },
      { header: "Total", key: "total", width: 12 },
      { header: "Done", key: "done", width: 12 },
      { header: "Rate", key: "completionRate", width: 16 },
    ];
    addTitleRow(wsTech, "Assigned User Performance", 5);
    addHeaderRow(wsTech, ["User", "Employee ID", "Total", "Done", "Rate"], 2);
    report.technicianBreakdown.forEach((row, i) => {
      const r = wsTech.addRow({
        fullName: row.fullName,
        techId: row.techId || "—",
        total: row.total,
        done: row.done,
        completionRate: pct(row.completionRate),
      });
      r.eachCell((c) => XL.applyDataCell(c, i % 2 === 1));
      r.height = 18;
    });
  }

  // 4. Ticket History
  if (report.tickets.recentTickets?.length) {
    const rts = wb.addWorksheet("Ticket History");
    rts.columns = [
      { header: "Ticket #", key: "ticketNo", width: 16 },
      { header: "Subject", key: "subject", width: 32 },
      { header: "Category", key: "category", width: 18 },
      { header: "Status", key: "status", width: 14 },
      { header: "Priority", key: "priority", width: 12 },
      { header: "Created", key: "createdAt", width: 18 },
      { header: "Closed", key: "closedAt", width: 18 },
    ];
    addTitleRow(rts, "Ticket History", 7);
    addHeaderRow(
      rts,
      [
        "Ticket #",
        "Subject",
        "Category",
        "Status",
        "Priority",
        "Created",
        "Closed",
      ],
      2,
    );
    report.tickets.recentTickets.forEach((row, i) => {
      const r = rts.addRow({
        ticketNo: row.ticketNo,
        subject: row.subject,
        category: row.category,
        status: row.status,
        priority: row.priority,
        createdAt: fmtDate(row.createdAt),
        closedAt: row.closedAt ? fmtDate(row.closedAt) : "—",
      });
      r.eachCell((c, col) => {
        XL.applyDataCell(c, i % 2 === 1);
        if (col === 4) {
          c.font = {
            ...c.font,
            bold: true,
            color: { argb: XL.statusColor(row.status) },
          };
        }
      });
      r.height = 18;
    });
  }

  return workbookToBuffer(wb);
}

export function exportCustomerDetailToCsv(
  report: CustomerDetailReport,
): string {
  const catBreakdown = (report.ticketsByCategory ?? [])
    .map((c) => `${c.category}(${c.done}/${c.total})`)
    .join("; ");
  const rows = [
    {
      "Customer ID": report.customerId,
      "Company Name": report.companyName,
      City: report.city,
      "Is Active": report.isActive ? "Yes" : "No",
      "Total Tickets": report.tickets.total,
      Done: report.tickets.done,
      Pending: report.tickets.pending,
      "In Progress": report.tickets.partialDone,
      "Completion Rate": pct(report.tickets.completionRate),
      "By Category": catBreakdown,
    },
  ];
  return buildReportCsv(
    Object.keys(rows[0]),
    rows as unknown as Record<string, unknown>[],
  );
}

export async function exportTechnicianDetailToExcel(
  report: TechnicianDetailReport,
): Promise<Buffer> {
  const wb = createWorkbook();

  const ps = wb.addWorksheet("Profile", {
    properties: { tabColor: { argb: BRAND.primary } },
  });
  ps.columns = [
    { header: "Field", key: "field", width: 30 },
    { header: "Value", key: "value", width: 36 },
  ];
  addTitleRow(
    ps,
    `User Report  ·  ${report.fullName}  ·  ${new Date().toLocaleDateString("en-IN")}`,
    2,
  );
  addHeaderRow(ps, ["Field", "Value"], 2);

  const profileRows: { field: string; value: string | number }[] = [
    { field: "Employee ID", value: report.techId },
    { field: "Full Name", value: report.fullName },
    { field: "City", value: report.city },
    { field: "Status", value: report.isActive ? "Active" : "Inactive" },
    { field: "", value: "" },
    { field: "── Tickets ──", value: "" },
    { field: "Total", value: report.tickets.total },
    { field: "Done", value: report.tickets.done },
    { field: "Pending", value: report.tickets.pending },
    { field: "Partial Done", value: report.tickets.partialDone },
    { field: "Completion Rate", value: pct(report.tickets.completionRate) },
    { field: "", value: "" },
    { field: "── Timesheet ──", value: "" },
    { field: "Days Present", value: report.timesheetSummary.daysPresent },
    { field: "Total Hours", value: report.timesheetSummary.totalHours },
    {
      field: "Avg Hours / Day",
      value: report.timesheetSummary.avgHoursPerDay ?? "—",
    },
  ];

  profileRows.forEach((row, i) => {
    const r = ps.addRow(row);
    const isSection = String(row.field).startsWith("──");
    r.getCell(1).font = {
      bold: isSection,
      size: 9,
      name: "Calibri",
      color: { argb: isSection ? BRAND.primary : "000000" },
    };
    r.getCell(2).font = {
      bold: !isSection && !!row.field,
      size: 9,
      name: "Calibri",
    };
    if (!isSection && row.field && i % 2 === 0) {
      r.eachCell((c) => {
        c.fill = {
          type: "pattern",
          pattern: "solid",
          fgColor: { argb: BRAND.altRowBg },
        };
      });
    }
    r.height = 18;
  });

  if (report.ticketsByCategory?.length) {
    const cs = wb.addWorksheet("By Category");
    cs.columns = [
      { header: "Category", key: "category", width: 28 },
      { header: "Total", key: "total", width: 12 },
      { header: "Done", key: "done", width: 12 },
      { header: "Pending", key: "pending", width: 12 },
      { header: "Rate", key: "completionRate", width: 16 },
    ];
    addTitleRow(cs, "Tickets by Category", 5);
    addHeaderRow(cs, ["Category", "Total", "Done", "Pending", "Rate"], 2);
    report.ticketsByCategory.forEach((row, i) => {
      const pending = (row.total ?? 0) - (row.done ?? 0);
      const completionRate = row.total
        ? Math.round((row.done / row.total) * 100)
        : 0;
      const r = cs.addRow({
        category: row.category,
        total: row.total,
        done: row.done,
        pending,
        completionRate: pct(completionRate),
      });
      r.eachCell((c) => XL.applyDataCell(c, i % 2 === 1));
      r.height = 18;
    });
  }

  const timesheet = report.timesheet ?? [];
  if (timesheet.length) {
    const ts = wb.addWorksheet("Timesheet");
    ts.columns = [
      { header: "Date", key: "date", width: 16 },
      { header: "Clock In", key: "clockIn", width: 16 },
      { header: "Clock Out", key: "clockOut", width: 16 },
      { header: "Hours", key: "hoursWorked", width: 12 },
    ];
    addTitleRow(ts, "Timesheet", 4);
    addHeaderRow(ts, ["Date", "Clock In", "Clock Out", "Hours"], 2);
    timesheet.forEach((row, i) => {
      const r = ts.addRow({
        date: row.date,
        clockIn: row.clockIn
          ? new Date(row.clockIn).toLocaleTimeString("en-IN")
          : "—",
        clockOut: row.clockOut
          ? new Date(row.clockOut).toLocaleTimeString("en-IN")
          : "—",
        hoursWorked: row.hoursWorked ?? "—",
      });
      r.eachCell((c) => XL.applyDataCell(c, i % 2 === 1));
      r.height = 18;
    });
  }

  if (report.tickets.recentTickets?.length) {
    const rts = wb.addWorksheet("Recent Tickets");
    rts.columns = [
      { header: "Ticket #", key: "ticketNo", width: 16 },
      { header: "Subject", key: "subject", width: 32 },
      { header: "Customer", key: "customerName", width: 22 },
      { header: "Category", key: "category", width: 18 },
      { header: "Status", key: "status", width: 14 },
      { header: "Priority", key: "priority", width: 12 },
      { header: "Created", key: "createdAt", width: 18 },
      { header: "Closed", key: "closedAt", width: 18 },
    ];
    addTitleRow(rts, "Recent Tickets", 8);
    addHeaderRow(
      rts,
      [
        "Ticket #",
        "Subject",
        "Customer",
        "Category",
        "Status",
        "Priority",
        "Created",
        "Closed",
      ],
      2,
    );
    report.tickets.recentTickets.forEach((row, i) => {
      const r = rts.addRow({
        ...row,
        createdAt: fmtDate(row.createdAt),
        closedAt: row.closedAt ? fmtDate(row.closedAt) : "—",
      });
      r.eachCell((c, col) => {
        XL.applyDataCell(c, i % 2 === 1);
        if (col === 5) {
          c.font = {
            ...c.font,
            bold: true,
            color: { argb: XL.statusColor(row.status) },
          };
        }
      });
      r.height = 18;
    });
  }

  return workbookToBuffer(wb);
}

export function exportTechnicianDetailToCsv(
  report: TechnicianDetailReport,
): string {
  const catBreakdown = (report.ticketsByCategory ?? [])
    .map((c) => `${c.category}(${c.done}/${c.total})`)
    .join("; ");
  const rows = [
    {
      "Employee ID": report.techId,
      "Full Name": report.fullName,
      City: report.city,
      "Is Active": report.isActive ? "Yes" : "No",
      "Total Tickets": report.tickets.total,
      Done: report.tickets.done,
      Pending: report.tickets.pending,
      "Partial Done": report.tickets.partialDone,
      "Completion Rate": pct(report.tickets.completionRate),
      "By Category": catBreakdown,
      "Days Present": report.timesheetSummary.daysPresent,
      "Total Hours": report.timesheetSummary.totalHours,
      "Avg Hours/Day": report.timesheetSummary.avgHoursPerDay ?? "—",
    },
  ];
  return buildReportCsv(
    Object.keys(rows[0]),
    rows as unknown as Record<string, unknown>[],
  );
}
