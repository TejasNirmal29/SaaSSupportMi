// src/modules/customer/controller.mts
import { Request, Response } from "express";
import customerService from "./service.mts";
import customerImportService from "./import-service.mts";
import { AppError } from "@/middlewares/error.middleware.mts";
import * as customerExportService from "./export.service.mts";
import HttpResponse from "@/utils/response.mts";
import type { AuthRequest } from "@/middlewares/authMiddleware.mts";
import type {
  CreateCustomerDtoType,
  QuickCreateCustomerDtoType,
  UpdateCustomerDtoType,
  CustomerListQueryDtoType,
  IdParamDtoType,
  CustomerSearchQueryDtoType,
  SoftDeleteCustomerDtoType,
  CustomerImportCommitDtoType,
  CustomerImportRowsDtoType,
} from "./dto.mts";

class CustomerController {
  // ── Helpers ───────────────────────────────────────────────────────────────

  private id(req: Request): string {
    return (
      (req.parsedParams as IdParamDtoType | undefined)?.id ??
      (req.parsedParams as unknown as IdParamDtoType).id
    );
  }

  private query(req: Request): CustomerListQueryDtoType {
    return (
      (req.parsedQuery as CustomerListQueryDtoType | undefined) ??
      (req.parsedQuery as unknown as CustomerListQueryDtoType)
    );
  }

  private body<T>(req: Request): T {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return ((req as any).parsedBody as T | undefined) ?? (req.body as T);
  }

  // ── Handlers ──────────────────────────────────────────────────────────────

  search = async (req: Request, res: Response): Promise<void> => {
    const { q, limit } = (req as any).parsedQuery as CustomerSearchQueryDtoType;
    const results = await customerService.searchCustomers(
      q,
      limit,
      (req as AuthRequest).user,
    );
    HttpResponse.ok(res, results, "Customer search results");
  };

  // Technician-lite search: return only id + companyName
  searchLite = async (req: Request, res: Response): Promise<void> => {
    const { q, limit } = (req as any).parsedQuery as CustomerSearchQueryDtoType;
    const results = await customerService.searchCustomersLite(
      q,
      limit,
      (req as AuthRequest).user,
    );
    HttpResponse.ok(res, results, "Customer search results (lite)");
  };

  getAllCustomers = async (req: Request, res: Response): Promise<void> => {
    const result = await customerService.getAllCustomers(
      this.query(req),
      (req as AuthRequest).user,
    );
    HttpResponse.ok(res, result, "Customers fetched successfully");
  };

  getCustomerOptions = async (req: Request, res: Response): Promise<void> => {
    const options = await customerService.getCustomerOptions(
      (req as AuthRequest).user,
    );
    HttpResponse.ok(res, options, "Customer options fetched successfully");
  };

  getCustomerById = async (req: Request, res: Response): Promise<void> => {
    const customer = await customerService.getCustomerById(
      this.id(req),
      (req as AuthRequest).user,
    );
    HttpResponse.ok(res, customer, "Customer fetched successfully");
  };

  createCustomer = async (req: Request, res: Response): Promise<void> => {
    const body = this.body<CreateCustomerDtoType>(req);
    const customer = await customerService.createCustomer(
      body,
      (req as AuthRequest).user,
      req.ip,
    );
    HttpResponse.created(res, customer, "Customer created successfully");
  };

  quickCreateCustomer = async (req: Request, res: Response): Promise<void> => {
    const customer = await customerService.quickCreateCustomer(
      this.body<QuickCreateCustomerDtoType>(req),
      (req as AuthRequest).user,
      req.ip,
    );
    HttpResponse.created(res, customer, "Customer created successfully");
  };

  updateCustomer = async (req: Request, res: Response): Promise<void> => {
    const customer = await customerService.updateCustomer(
      this.id(req),
      this.body<UpdateCustomerDtoType>(req),
      (req as AuthRequest).user,
      req.ip,
    );
    HttpResponse.ok(res, customer, "Customer updated successfully");
  };

  deleteCustomer = async (req: Request, res: Response): Promise<void> => {
    const { reason } = this.body<SoftDeleteCustomerDtoType>(req) ?? {};
    await customerService.deleteCustomer(
      this.id(req),
      (req as AuthRequest).user,
      req.ip,
      reason,
    );
    HttpResponse.ok(res, null, "Customer deleted successfully");
  };

  restoreCustomer = async (req: Request, res: Response): Promise<void> => {
    const customer = await customerService.restoreCustomer(
      this.id(req),
      (req as AuthRequest).user,
      req.ip,
    );
    HttpResponse.ok(res, customer, "Customer restored successfully");
  };

  downloadCustomerImportTemplate = async (_req: Request, res: Response): Promise<void> => {
    const buffer = await customerImportService.template();
    res.setHeader("Content-Disposition", 'attachment; filename="supportmi-customers-template.xlsx"');
    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    res.setHeader("Content-Length", buffer.length);
    res.send(buffer);
  };

  downloadCustomerImportCsv = async (_req: Request, res: Response): Promise<void> => {
    const csv = customerImportService.csvTemplate(false);
    res.setHeader("Content-Disposition", 'attachment; filename="supportmi-customers-template.csv"');
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Length", Buffer.byteLength(csv));
    res.send(csv);
  };

  downloadCustomerImportExampleCsv = async (_req: Request, res: Response): Promise<void> => {
    const csv = customerImportService.csvTemplate(true);
    res.setHeader("Content-Disposition", 'attachment; filename="supportmi-customers-example.csv"');
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Length", Buffer.byteLength(csv));
    res.send(csv);
  };

  previewCustomerImport = async (req: Request, res: Response): Promise<void> => {
    if (!req.file) throw new AppError("Choose a CSV or Excel file to preview.", 422);
    const preview = await customerImportService.previewFile(
      { buffer: req.file.buffer, originalname: req.file.originalname },
      (req as AuthRequest).user,
    );
    HttpResponse.ok(res, preview, "Customer import preview");
  };

  validateCustomerImport = async (req: Request, res: Response): Promise<void> => {
    const { rows } = this.body<CustomerImportRowsDtoType>(req);
    const preview = await customerImportService.previewFromRows(rows, (req as AuthRequest).user);
    HttpResponse.ok(res, preview, "Customer rows validated");
  };

  importCustomers = async (req: Request, res: Response): Promise<void> => {
    const result = await customerImportService.commit(
      this.body<CustomerImportCommitDtoType>(req),
      (req as AuthRequest).user,
      req.ip,
    );
    HttpResponse.ok(res, result, "Customer import completed");
  };


  exportCustomersExcel = async (req: Request, res: Response): Promise<void> => {
    const customers = await customerService.exportAllCustomers(
      (req as AuthRequest).user,
      req.query as any,
    );
    const buffer =
      await customerExportService.exportCustomersToExcel(customers); // ← await

    const timestamp = new Date().toISOString().split("T")[0];
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="Customers_${timestamp}.xlsx"`,
    );
    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    res.setHeader("Content-Length", buffer.length);
    res.send(buffer);
  };

  exportCustomersCsv = async (req: Request, res: Response): Promise<void> => {
    const customers = await customerService.exportAllCustomers(
      (req as AuthRequest).user,
      req.query as any,
    );
    const csv = customerExportService.exportCustomersToCsv(customers);

    const timestamp = new Date().toISOString().split("T")[0];
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="customers_${timestamp}.csv"`,
    );
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Length", Buffer.byteLength(csv));
    res.send(csv);
  };

  exportCustomersPdf = async (req: Request, res: Response): Promise<void> => {
    const customers = await customerService.exportAllCustomers(
      (req as AuthRequest).user,
      req.query as any,
    );
    const buffer = await customerExportService.exportCustomersToPdf(customers); // ← await

    const timestamp = new Date().toISOString().split("T")[0];
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="Customers_${timestamp}.pdf"`,
    );
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Length", buffer.length);
    res.send(buffer);
  };
}

export default new CustomerController();
