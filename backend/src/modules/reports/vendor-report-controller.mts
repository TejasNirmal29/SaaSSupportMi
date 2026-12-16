import type { Request, Response } from "express";
import ExcelJS from "exceljs";
import type { AuthRequest } from "@/middlewares/authMiddleware.mts";
import HttpResponse from "@/utils/response.mts";
import { AppError } from "@/middlewares/error.middleware.mts";
import { escapeReportCsvCell } from "./export.service.mts";
import { getVendorReport, getVendorExport, getReportCapabilities, type VendorReportRow } from "./vendor-report.mts";
import type { VendorReportQuery } from "./dto.mts";

function queryOf(req: Request): VendorReportQuery {
  return ((req as AuthRequest).parsedQuery ?? req.query) as unknown as VendorReportQuery;
}

export async function vendorReport(req: Request, res: Response) {
  const report = await getVendorReport(queryOf(req), (req as AuthRequest).user);
  HttpResponse.ok(res, report, "Vendor report fetched successfully");
}

export async function reportCapabilities(req: Request, res: Response) {
  HttpResponse.ok(res, await getReportCapabilities((req as AuthRequest).user), "Report capabilities fetched");
}

const columns: { label: string; value: (row: VendorReportRow) => string | number | null }[] = [
  { label: "Vendor", value: r => r.name },
  { label: "Code", value: r => r.code },
  { label: "Status", value: r => r.isActive ? "Active" : "Inactive" },
  { label: "Assignments", value: r => r.assignments },
  { label: "Unique tickets", value: r => r.tickets },
  { label: "In progress", value: r => r.inProgress },
  { label: "Completed", value: r => r.completed },
  { label: "Pending approvals", value: r => r.pendingApprovals },
  { label: "Average completion hours", value: r => r.averageCompletionHours },
  { label: "Completion rate (%)", value: r => r.assignments ? Math.round(10000 * r.completed / r.assignments) / 100 : null },
];

export async function exportVendorReport(req: Request, res: Response) {
  const format = req.params.format;
  if (format !== "csv" && format !== "excel") throw new AppError("Unsupported export format", 400);
  const rows = await getVendorExport(queryOf(req), (req as AuthRequest).user);
  const date = new Date().toISOString().slice(0, 10);
  if (format === "csv") {
    const lines = [columns.map(c => escapeReportCsvCell(c.label)).join(","),
      ...rows.map(row => columns.map(c => escapeReportCsvCell(c.value(row))).join(","))];
    res.type("text/csv").attachment(`vendors_${date}.csv`).send("\uFEFF" + lines.join("\r\n"));
    return;
  }
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Vendors");
  sheet.columns = columns.map(c => ({ header: c.label, width: 23 }));
  sheet.getRow(1).font = { bold: true };
  for (const row of rows) sheet.addRow(columns.map(c => c.value(row)));
  const buffer = await workbook.xlsx.writeBuffer();
  res.type("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
    .attachment(`vendors_${date}.xlsx`).send(Buffer.from(buffer));
}
