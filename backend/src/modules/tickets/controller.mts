// src/modules/ticket/controller.mts
import { Request, Response } from "express";
import ticketService from "./service.mts";
import ticketExportService from "./export.service.mts";
import HttpResponse from "@/utils/response.mts";
import type { AuthRequest } from "@/middlewares/authMiddleware.mts";
import type {
  CreateTicketDtoType,
  UpdateTicketDtoType,
  AssignTechnicianDtoType,
  RemoveTechnicianDtoType,
  UpdateStatusDtoType,
  CloseTicketDtoType,
  TicketListQueryDtoType,
  IdParamDtoType,
  CreateCommentDtoType,
} from "./dto.mts";
import { sanitizeAttachmentUrl } from "@/lib/uploadPaths.mts";

function getParsedParams<T>(req: Request): T {
  return ((req as AuthRequest).parsedParams ??
    req.parsedParams) as unknown as T;
}
function getParsedQuery<T>(req: Request): T {
  return ((req as AuthRequest).parsedQuery ?? req.parsedQuery) as unknown as T;
}
function getParsedBody<T>(req: Request): T {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (((req as any).parsedBody as T | undefined) ?? req.body) as T;
}
function resolveExportDateRange(query: any): any {
  let fromDate = query.fromDate; // already a Date if set via fromDate param
  let toDate = query.toDate;

  // preset overrides everything
  const preset = query.preset;
  if (preset && preset !== "all_time") {
    const now = new Date();
    const startOfDay = (d: Date) =>
      new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
    const endOfDay = (d: Date) =>
      new Date(
        Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999),
      );

    switch (preset) {
      case "this_month":
        fromDate = startOfDay(new Date(now.getFullYear(), now.getMonth(), 1));
        toDate = endOfDay(new Date(now.getFullYear(), now.getMonth() + 1, 0));
        break;
      case "last_month":
        fromDate = startOfDay(
          new Date(now.getFullYear(), now.getMonth() - 1, 1),
        );
        toDate = endOfDay(new Date(now.getFullYear(), now.getMonth(), 0));
        break;
      case "this_quarter": {
        const q = Math.floor(now.getMonth() / 3);
        fromDate = startOfDay(new Date(now.getFullYear(), q * 3, 1));
        toDate = endOfDay(new Date(now.getFullYear(), q * 3 + 3, 0));
        break;
      }
      case "this_year":
        fromDate = startOfDay(new Date(now.getFullYear(), 0, 1));
        toDate = endOfDay(new Date(now.getFullYear(), 11, 31));
        break;
    }
  }

  return { ...query, fromDate, toDate };
}

class TicketController {
  // POST /tickets — SUPER_ADMIN only
  createTicket = async (req: Request, res: Response): Promise<void> => {
    const ticket = await ticketService.createTicket(
      getParsedBody<CreateTicketDtoType>(req),
      (req as AuthRequest).user,
      req.ip,
    );
    HttpResponse.created(res, ticket, "Ticket created successfully");
  };

  // GET /tickets
  // SUPER_ADMIN → all tickets
  // TECHNICIAN  → auto-scoped to assigned tickets in service layer
  getAllTickets = async (req: Request, res: Response): Promise<void> => {
    const result = await ticketService.getAllTickets(
      getParsedQuery<TicketListQueryDtoType>(req),
      (req as AuthRequest).user,
    );
    HttpResponse.ok(res, result, "Tickets fetched successfully");
  };

  // GET /tickets/:id
  getTicketById = async (req: Request, res: Response): Promise<void> => {
    const ticket = await ticketService.getTicketById(
      getParsedParams<IdParamDtoType>(req).id,
      (req as AuthRequest).user,
    );
    HttpResponse.ok(res, ticket, "Ticket fetched successfully");
  };

  // GET /tickets/:id/history
  getStatusHistory = async (req: Request, res: Response): Promise<void> => {
    const history = await ticketService.getStatusHistory(
      getParsedParams<IdParamDtoType>(req).id,
      (req as AuthRequest).user,
    );
    HttpResponse.ok(res, history, "Status history fetched successfully");
  };

  // PATCH /tickets/:id — SUPER_ADMIN only (edit fields)
  updateTicket = async (req: Request, res: Response): Promise<void> => {
    const ticket = await ticketService.updateTicket(
      getParsedParams<IdParamDtoType>(req).id,
      getParsedBody<UpdateTicketDtoType>(req),
      (req as AuthRequest).user,
      req.ip,
    );
    HttpResponse.ok(res, ticket, "Ticket updated successfully");
  };

  // PATCH /tickets/:id/assign — SUPER_ADMIN only
  assignTechnician = async (req: Request, res: Response): Promise<void> => {
    const ticket = await ticketService.assignTechnician(
      getParsedParams<IdParamDtoType>(req).id,
      getParsedBody<AssignTechnicianDtoType>(req),
      (req as AuthRequest).user,
      req.ip,
    );
    HttpResponse.ok(res, ticket, "User assigned successfully");
  };

  // PATCH /tickets/:id/remove-technician — SUPER_ADMIN only
  removeTechnician = async (req: Request, res: Response): Promise<void> => {
    const ticket = await ticketService.removeTechnician(
      getParsedParams<IdParamDtoType>(req).id,
      getParsedBody<RemoveTechnicianDtoType>(req),
      (req as AuthRequest).user,
      req.ip,
    );
    HttpResponse.ok(res, ticket, "User removed successfully");
  };

  // PATCH /tickets/:id/status — SUPER_ADMIN + TECHNICIAN (assigned only)
  updateStatus = async (req: Request, res: Response): Promise<void> => {
    const ticket = await ticketService.updateStatus(
      getParsedParams<IdParamDtoType>(req).id,
      getParsedBody<UpdateStatusDtoType>(req),
      (req as AuthRequest).user,
      req.ip,
    );
    HttpResponse.ok(res, ticket, "Ticket status updated successfully");
  };

  // PATCH /tickets/:id/close — SUPER_ADMIN + TECHNICIAN (assigned only)
  closeTicket = async (req: Request, res: Response): Promise<void> => {
    const ticket = await ticketService.closeTicket(
      getParsedParams<IdParamDtoType>(req).id,
      getParsedBody<CloseTicketDtoType>(req),
      (req as AuthRequest).user,
      req.ip,
    );
    HttpResponse.ok(res, ticket, "Ticket closed successfully");
  };

  // DELETE /tickets/:id — SUPER_ADMIN (isSystemAdmin enforced via middleware)
  deleteTicket = async (req: Request, res: Response): Promise<void> => {
    const reason =
      typeof req.body?.reason === "string" ? req.body.reason : undefined;
    await ticketService.deleteTicket(
      getParsedParams<IdParamDtoType>(req).id,
      (req as AuthRequest).user,
      req.ip,
      reason,
    );
    HttpResponse.ok(res, null, "Ticket deleted successfully");
  };

  // POST /tickets/:id/restore — SUPER_ADMIN (isSystemAdmin)
  restoreTicket = async (req: Request, res: Response): Promise<void> => {
    const ticket = await ticketService.restoreTicket(
      getParsedParams<IdParamDtoType>(req).id,
      (req as AuthRequest).user,
      req.ip,
    );
    HttpResponse.ok(res, ticket, "Ticket restored successfully");
  };

  // GET /tickets/:id/comments
  listComments = async (req: Request, res: Response): Promise<void> => {
    const comments = await ticketService.listComments(
      getParsedParams<IdParamDtoType>(req).id,
      (req as AuthRequest).user,
    );
    HttpResponse.ok(res, comments, "Comments fetched successfully");
  };

  // POST /tickets/:id/comments
  createComment = async (req: Request, res: Response): Promise<void> => {
    const comment = await ticketService.createComment(
      getParsedParams<IdParamDtoType>(req).id,
      getParsedBody<CreateCommentDtoType>(req),
      (req as AuthRequest).user,
    );
    HttpResponse.created(res, comment, "Comment added successfully");
  };

  // GET /tickets/:id/attachments
  listAttachments = async (req: Request, res: Response): Promise<void> => {
    const attachments = await ticketService.listAttachments(
      getParsedParams<IdParamDtoType>(req).id,
      (req as AuthRequest).user,
    );
    HttpResponse.ok(res, attachments, "Attachments fetched successfully");
  };

  // POST /tickets/:id/attachments
  createAttachment = async (req: Request, res: Response): Promise<void> => {
    const actor = (req as AuthRequest).user;
    const rawUrl = (req.body as { attachmentUrl?: string }).attachmentUrl;
    const fileName = (req.body as { attachmentFileName?: string })
      .attachmentFileName;
    const mimeType = (req.body as { attachmentMimeType?: string | null })
      .attachmentMimeType;

    const fileUrl = sanitizeAttachmentUrl(rawUrl, actor.organizationId);

    if (!fileUrl || !fileName) {
      res.status(400).json({
        success: false,
        message: "Attachment file is required",
      });
      return;
    }

    const attachment = await ticketService.createAttachment(
      getParsedParams<IdParamDtoType>(req).id,
      actor,
      { fileName, fileUrl, mimeType },
    );
    HttpResponse.created(res, attachment, "Attachment uploaded successfully");
  };

  exportTicketsPdf = async (req: Request, res: Response): Promise<void> => {
    const rawQuery = getParsedQuery<TicketListQueryDtoType>(req) as any;

    // Resolve date range from preset or from/to params
    const resolvedQuery = resolveExportDateRange(rawQuery);

    const tickets = await ticketService.exportAllTickets(
      resolvedQuery,
      (req as AuthRequest).user,
    );

    const buffer = await ticketExportService.exportToPdf(tickets);
    const timestamp = new Date().toISOString().split("T")[0];
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="tickets_${timestamp}.pdf"`,
    );
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Length", buffer.length);
    res.send(buffer);
  };

  exportTicketsExcel = async (req: Request, res: Response): Promise<void> => {
    const rawQuery = getParsedQuery<TicketListQueryDtoType>(req) as any;
    const resolvedQuery = resolveExportDateRange(rawQuery);

    const tickets = await ticketService.exportAllTickets(
      resolvedQuery,
      (req as AuthRequest).user,
    );

    const buffer = await ticketExportService.exportToExcel(tickets);
    const timestamp = new Date().toISOString().split("T")[0];
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="Tickets_${timestamp}.xlsx"`,
    );
    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    res.setHeader("Content-Length", buffer.length);
    res.send(buffer);
  };

  exportTicketsCsv = async (req: Request, res: Response): Promise<void> => {
    const rawQuery = getParsedQuery<TicketListQueryDtoType>(req) as any;
    const resolvedQuery = resolveExportDateRange(rawQuery);

    const tickets = await ticketService.exportAllTickets(
      resolvedQuery,
      (req as AuthRequest).user,
    );

    const csv = ticketExportService.exportToCsv(tickets);
    const timestamp = new Date().toISOString().split("T")[0];
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="tickets_${timestamp}.csv"`,
    );
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Length", Buffer.byteLength(csv));
    res.send(csv);
  };
}

export default new TicketController();
