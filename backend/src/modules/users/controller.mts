import { Request, Response } from "express";
import userService from "./service.mts";
import userExportService from "./export.service.mts";
import HttpResponse from "@/utils/response.mts";
import type { AuthRequest } from "@/middlewares/authMiddleware.mts";
import { OrgUserFilters } from "./interface.mts";
import { AppError } from "@/middlewares/error.middleware.mjs";
import type { UpdateUserProfileDtoType } from "./dto.mts";
import userImportService from "./import-service.mts";
import { buildEmployeeTemplate, buildCsvTemplate, buildExampleCsv, parseEmployeeFile } from "./import-utils.mts";

class UserController {
  previewEmployeeImport = async (req: Request, res: Response) => {
    if (!req.file) throw new AppError("Choose a CSV or Excel file", 422);
    HttpResponse.ok(res, await parseEmployeeFile(req.file), "File ready to review");
  };
  validateEmployeeImport = async (req: Request, res: Response) => {
    const data = await userImportService.validate(req.body, (req as AuthRequest).user);
    HttpResponse.ok(res, data, "Import checked");
  };
  importEmployees = async (req: Request, res: Response) => {
    const data = await userImportService.import(req.body, (req as AuthRequest).user, req.ip);
    HttpResponse.ok(res, data, "Employee import completed");
  };
  resendInvitations = async (req: Request, res: Response) => {
    const data = await userImportService.resendInvitations(req.body.userIds, (req as AuthRequest).user, req.ip);
    HttpResponse.ok(res, data, "Invitations processed");
  };
  downloadImportTemplate = async (_req: Request, res: Response) => {
    const buffer = await buildEmployeeTemplate();
    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    res.setHeader("Content-Disposition", 'attachment; filename="supportmi-users-template.xlsx"');
    res.send(buffer);
  };
  downloadImportCsv = async (_req: Request, res: Response) => {
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", 'attachment; filename="supportmi-users-template.csv"');
    res.send(`\uFEFF${buildCsvTemplate()}`);
  };
  downloadImportExampleCsv = async (_req: Request, res: Response) => {
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", 'attachment; filename="supportmi-users-example.csv"');
    res.send(`\uFEFF${buildExampleCsv()}`);
  };
  getOptions = async (req: Request, res: Response) => {
    const data = await userService.getOptions(
      (req as AuthRequest).user,
      req.parsedQuery?.branchId,
    );
    HttpResponse.ok(res, data, "User options fetched");
  };
  getAll = async (req: Request, res: Response) => {
    const data = await userService.getAll(
      req.parsedQuery as OrgUserFilters,
      (req as AuthRequest).user,
    );
    HttpResponse.ok(res, data, "Users fetched");
  };

  getById = async (req: Request, res: Response) => {
    const user = (req as AuthRequest).user;
    const id = req.parsedParams.id as string;

    // Employees can only fetch their own profile
    if (user.role === "EMPLOYEE" && user.id !== id) {
      throw new AppError("Forbidden", 403);
    }

    const data = await userService.getById(id, user);
    HttpResponse.ok(res, data, "User fetched");
  };

  create = async (req: Request, res: Response) => {
    const data = await userService.create(
      req.body,
      (req as AuthRequest).user,
      req.ip,
    );
    HttpResponse.created(res, data, "User created");
  };

  update = async (req: Request, res: Response) => {
    const data = await userService.update(
      req.parsedParams.id as string,
      req.body,
      (req as AuthRequest).user,
      req.ip,
    );
    HttpResponse.ok(res, data, "User updated");
  };

  updateProfile = async (req: Request, res: Response) => {
    const user = (req as AuthRequest).user;
    const data = await userService.updateProfile(
      user.id,
      req.body as UpdateUserProfileDtoType,
      user,
      req.ip,
    );
    HttpResponse.ok(res, data, "Profile updated successfully");
  };

  getProfile = async (req: Request, res: Response) => {
    const user = (req as AuthRequest).user;
    const data = await userService.getById(user.id, user);
    HttpResponse.ok(res, data, "Profile fetched");
  };

  delete = async (req: Request, res: Response) => {
    await userService.delete(
      req.parsedParams.id as string,
      (req as AuthRequest).user,
      req.ip,
    );
    HttpResponse.ok(res, null, "User deleted");
  };
  bulkCreate = async (req: Request, res: Response) => {
    const data = await userService.bulkCreate(
      req.body,
      (req as AuthRequest).user,
      req.ip,
    );
    HttpResponse.created(res, data, `${data.count} user(s) created`);
  };
  bulkSendCredentials = async (req: Request, res: Response) => {
    const data = await userService.bulkSendCredentials(
      req.body,
      (req as AuthRequest).user,
      req.ip,
    );
    HttpResponse.ok(
      res,
      data,
      `Invitations sent to ${data.sent} user(s)${data.failed.length ? `, ${data.failed.length} failed` : ""}`,
    );
  };

  exportUsersExcel = async (req: Request, res: Response) => {
    const users = await userService.exportAllUsers(
      (req as AuthRequest).user,
      req.parsedQuery as any,
    );
    const buffer = await userExportService.exportToExcel(users);

    const timestamp = new Date().toISOString().split("T")[0];
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="Users_${timestamp}.xlsx"`,
    );
    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    res.setHeader("Content-Length", buffer.length);
    res.send(buffer);
  };

  exportUsersCsv = async (req: Request, res: Response) => {
    const users = await userService.exportAllUsers(
      (req as AuthRequest).user,
      req.parsedQuery as any,
    );
    const csv = userExportService.exportToCsv(users);

    const timestamp = new Date().toISOString().split("T")[0];
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="users_${timestamp}.csv"`,
    );
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Length", csv.length);
    res.send(csv);
  };

  exportUsersPdf = async (req: Request, res: Response) => {
    const users = await userService.exportAllUsers(
      (req as AuthRequest).user,
      req.parsedQuery as any,
    );
    const buffer = await userExportService.exportToPdf(users);

    const timestamp = new Date().toISOString().split("T")[0];
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="Users_${timestamp}.pdf"`,
    );
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Length", buffer.length);
    res.send(buffer);
  };
}

export default new UserController();
