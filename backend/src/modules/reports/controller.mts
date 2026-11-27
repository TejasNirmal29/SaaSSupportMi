// src/modules/reports/reports.controller.mts
import { Request, Response } from "express";
import reportsService from "./service.mts";
import * as reportsExportService from "./export.service.mts";
import { escapeReportCsvCell } from "./export.service.mts";
import HttpResponse from "@/utils/response.mts";
import type {
  TechReportQueryDtoType,
  OverviewQueryDtoType,
  CustomerReportQueryDtoType,
} from "./dto.mts";
import type { AuthRequest } from "@/middlewares/authMiddleware.mts";

function parsedQuery<T>(req: Request): T {
  return (
    ((req as any).parsedQuery as T | undefined) ?? (req.query as unknown as T)
  );
}

class ReportsController {
  getOverview = async (req: Request, res: Response): Promise<void> => {
    const query = parsedQuery<OverviewQueryDtoType>(req);
    const result = await reportsService.getOverview(
      query,
      (req as AuthRequest).user,
    );
    HttpResponse.ok(res, result, "Overview report fetched successfully");
  };

  getTechReport = async (req: Request, res: Response): Promise<void> => {
    const query = parsedQuery<TechReportQueryDtoType>(req);
    const result = await reportsService.getTechReport(
      query,
      (req as AuthRequest).user,
    );
    const message =
      result.type === "detail"
        ? "User detail fetched successfully"
        : "User report fetched successfully";
    HttpResponse.ok(res, result, message);
  };

  getCustomerReport = async (req: Request, res: Response): Promise<void> => {
    const query = parsedQuery<CustomerReportQueryDtoType>(req);
    const result = await reportsService.getCustomerReport(
      query,
      (req as AuthRequest).user,
    );
    const message =
      result.type === "detail"
        ? "Customer detail fetched successfully"
        : "Customer report fetched successfully";
    HttpResponse.ok(res, result, message);
  };
  getMyReport = async (req: Request, res: Response): Promise<void> => {
    const query = parsedQuery<OverviewQueryDtoType>(req);
    const technicianId = (req as AuthRequest).user.id;
    const result = await reportsService.getMyTechReport(
      query,
      technicianId,
      (req as AuthRequest).user,
    );
    HttpResponse.ok(res, result, "My report fetched");
  };

  // Overview export endpoints
  exportOverviewExcel = async (req: Request, res: Response): Promise<void> => {
    const query = parsedQuery<OverviewQueryDtoType>(req);
    const result = await reportsService.getOverview(
      query,
      (req as AuthRequest).user,
    );
    const buffer = await reportsExportService.exportOverviewToExcel(
      result.data,
    );

    const timestamp = new Date().toISOString().split("T")[0];
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="Overview_${timestamp}.xlsx"`,
    );
    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    res.setHeader("Content-Length", buffer.length);
    res.send(buffer);
  };

  exportOverviewCsv = async (req: Request, res: Response): Promise<void> => {
    const query = parsedQuery<OverviewQueryDtoType>(req);
    const result = await reportsService.getOverview(
      query,
      (req as AuthRequest).user,
    );
    const csv = reportsExportService.exportOverviewToCsv(result.data);

    const timestamp = new Date().toISOString().split("T")[0];
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="overview_${timestamp}.csv"`,
    );
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Length", Buffer.byteLength(csv, "utf8"));
    res.send(csv);
  };

  // Leaderboard export endpoints - uses /technicians endpoint with list mode
  exportLeaderboardExcel = async (
    req: Request,
    res: Response,
  ): Promise<void> => {
    const query = parsedQuery<TechReportQueryDtoType>(req);
    const result = await reportsService.getTechReport(
      query,
      (req as AuthRequest).user,
    );

    if (result.type !== "list") {
      res
        .status(400)
        .json({ message: "Invalid report type for leaderboard export" });
      return;
    }

    const buffer = await reportsExportService.exportLeaderboardToExcel(
      result.leaderboard,
    );

    const timestamp = new Date().toISOString().split("T")[0];
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="Leaderboard_${timestamp}.xlsx"`,
    );
    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    res.setHeader("Content-Length", buffer.length);
    res.send(buffer);
  };

  exportLeaderboardCsv = async (req: Request, res: Response): Promise<void> => {
    const query = parsedQuery<TechReportQueryDtoType>(req);
    const result = await reportsService.getTechReport(
      query,
      (req as AuthRequest).user,
    );

    if (result.type !== "list") {
      res
        .status(400)
        .json({ message: "Invalid report type for leaderboard export" });
      return;
    }

    // Stream CSV to avoid large memory use for big leaderboards
    const timestamp = new Date().toISOString().split("T")[0];
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="leaderboard_${timestamp}.csv"`,
    );
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    // Write BOM + header
    const headers = (reportsExportService as any).LB_COLS.map(
      (c: any) => c.header,
    );
    res.write("\uFEFF" + headers.map(escapeReportCsvCell).join(",") + "\n");
    for (const entry of result.leaderboard) {
      const row = (reportsExportService as any).flattenLb(entry);
      const line =
        (reportsExportService as any).LB_COLS.map((c: any) =>
          escapeReportCsvCell(row[c.key]),
        ).join(",") + "\n";
      res.write(line);
    }
    res.end();
  };

  // Customer performance export matches the customer report filter and population.
  exportSiteOverviewExcel = async (
    req: Request,
    res: Response,
  ): Promise<void> => {
    const query = parsedQuery<CustomerReportQueryDtoType>(req);
    const report = await reportsService.getCustomerPerformanceExport(
      query,
      (req as AuthRequest).user,
    );
    const buffer = await reportsExportService.exportSiteOverviewToExcel(report);

    const timestamp = new Date().toISOString().split("T")[0];
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="SiteOverview_${timestamp}.xlsx"`,
    );
    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    res.setHeader("Content-Length", buffer.length);
    res.send(buffer);
  };

  exportSiteOverviewCsv = async (
    req: Request,
    res: Response,
  ): Promise<void> => {
    const query = parsedQuery<CustomerReportQueryDtoType>(req);
    const report = await reportsService.getCustomerPerformanceExport(
      query,
      (req as AuthRequest).user,
    );

    // Stream CSV to avoid building large string in memory
    const timestamp = new Date().toISOString().split("T")[0];
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="site_overview_${timestamp}.csv"`,
    );
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    const headers = (reportsExportService as any).SO_COLS.map(
      (c: any) => c.header,
    );
    res.write("\uFEFF" + headers.map(escapeReportCsvCell).join(",") + "\n");
    for (const s of report.sites) {
      const row = (reportsExportService as any).flattenSo(s);
      const line =
        (reportsExportService as any).SO_COLS.map((c: any) =>
          escapeReportCsvCell(row[c.key]),
        ).join(",") + "\n";
      res.write(line);
    }
    res.end();
  };

  // Technician Detail export endpoints
  exportTechnicianDetailExcel = async (
    req: Request,
    res: Response,
  ): Promise<void> => {
    const query = parsedQuery<TechReportQueryDtoType>(req);
    const result = await reportsService.getTechReport(
      query,
      (req as AuthRequest).user,
    );

    if (result.type !== "detail") {
      res
        .status(400)
        .json({ message: "Invalid report type for user detail export" });
      return;
    }

    const buffer = await reportsExportService.exportTechnicianDetailToExcel(
      result.data,
    );

    const timestamp = new Date().toISOString().split("T")[0];
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="UserDetail_${timestamp}.xlsx"`,
    );
    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    res.setHeader("Content-Length", buffer.length);
    res.send(buffer);
  };

  exportTechnicianDetailCsv = async (
    req: Request,
    res: Response,
  ): Promise<void> => {
    const query = parsedQuery<TechReportQueryDtoType>(req);
    const result = await reportsService.getTechReport(
      query,
      (req as AuthRequest).user,
    );

    if (result.type !== "detail") {
      res
        .status(400)
        .json({ message: "Invalid report type for user detail export" });
      return;
    }

    const csv = reportsExportService.exportTechnicianDetailToCsv(result.data);

    const timestamp = new Date().toISOString().split("T")[0];
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="user_detail_${timestamp}.csv"`,
    );
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Length", Buffer.byteLength(csv, "utf8"));
    res.send(csv);
  };

  exportCustomerDetailExcel = async (
    req: Request,
    res: Response,
  ): Promise<void> => {
    const query = parsedQuery<CustomerReportQueryDtoType>(req);
    const result = await reportsService.getCustomerReport(
      query,
      (req as AuthRequest).user,
    );

    if (result.type !== "detail") {
      res
        .status(400)
        .json({ message: "Invalid report type for customer detail export" });
      return;
    }

    const buffer = await reportsExportService.exportCustomerDetailToExcel(
      result.data,
    );

    const timestamp = new Date().toISOString().split("T")[0];
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="CustomerDetail_${timestamp}.xlsx"`,
    );
    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    res.setHeader("Content-Length", buffer.length);
    res.send(buffer);
  };

  exportCustomerDetailCsv = async (
    req: Request,
    res: Response,
  ): Promise<void> => {
    const query = parsedQuery<CustomerReportQueryDtoType>(req);
    const result = await reportsService.getCustomerReport(
      query,
      (req as AuthRequest).user,
    );

    if (result.type !== "detail") {
      res
        .status(400)
        .json({ message: "Invalid report type for customer detail export" });
      return;
    }

    const csv = reportsExportService.exportCustomerDetailToCsv(result.data);

    const timestamp = new Date().toISOString().split("T")[0];
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="customer_detail_${timestamp}.csv"`,
    );
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Length", Buffer.byteLength(csv, "utf8"));
    res.send(csv);
  };
}

export default new ReportsController();

// ─────────────────────────────────────────────────────────────────────────────
// src/modules/reports/reports.router.mts
// ─────────────────────────────────────────────────────────────────────────────
// GET /api/v1/reports/overview
//   ?preset= | ?from=&to=
//
// GET /api/v1/reports/technicians
//   ?technicianId= → detail | otherwise → list
//   ?preset= | from/to | ?city= | ?search= | ?page= | ?limit=
//
// GET /api/v1/reports/customers
//   ?customerId= → detail | otherwise → list
//   ?preset= | from/to | ?city= | ?search= | ?page= | ?limit=
// ─────────────────────────────────────────────────────────────────────────────
