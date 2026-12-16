// src/modules/ticket/routes.mts
import { Router } from "express";
import ticketController from "./controller.mts";
import { ticketVendorService } from "./services/ticket-vendor.mts";
import { listVendorEligibleTickets, vendorEligibleQuery } from "./vendor-eligible.mts";
import authMiddleware, {
  requireRole,
  requirePermission,
  requireSystemAdmin,
  type AuthRequest,
} from "@/middlewares/authMiddleware.mts";
import { P } from "@/lib/permissions.mts";
import { validate } from "@/lib/validator.mts";
import asyncHandler from "@/lib/asyncHandler.mts";
import {
  CreateTicketDto,
  UpdateTicketDto,
  AssignTechnicianDto,
  RemoveTechnicianDto,
  UpdateStatusDto,
  CloseTicketDto,
  TicketListQueryDto,
  IdParamDto,
  CreateCommentDto,
} from "./dto.mts";
import {
  ticketProofUploadMiddleware,
  ticketAttachmentUploadMiddleware,
  uploadRateLimiter,
} from "@/middlewares/upload.mts";

const router = Router();
router.use(authMiddleware);

// ─── ORG_ADMIN + EMPLOYEE (read) ─────────────────────────────────────────────

router.get(
  "/",
  requireRole("ORG_ADMIN", "EMPLOYEE"),
  requirePermission(P.TICKETS_READ),
  validate(TicketListQueryDto, "query"),
  asyncHandler(ticketController.getAllTickets),
);

// ─── Export routes (ORG_ADMIN + EMPLOYEE) ────────────────────────────────────

router.get(
  "/export/excel",
  requireRole("ORG_ADMIN", "EMPLOYEE"),
  requirePermission(P.TICKETS_READ),
  validate(TicketListQueryDto, "query"),
  asyncHandler(ticketController.exportTicketsExcel),
);

router.get(
  "/export/csv",
  requireRole("ORG_ADMIN", "EMPLOYEE"),
  requirePermission(P.TICKETS_READ),
  validate(TicketListQueryDto, "query"),
  asyncHandler(ticketController.exportTicketsCsv),
);

router.get(
  "/export/pdf",
  requireRole("ORG_ADMIN", "EMPLOYEE"),
  requirePermission(P.TICKETS_READ),
  validate(TicketListQueryDto, "query"),
  asyncHandler(ticketController.exportTicketsPdf),
);

router.get(
  "/vendor-eligible",
  requireRole("ORG_ADMIN", "EMPLOYEE"),
  requirePermission(P.TICKETS_READ),
  requirePermission(P.TICKETS_ASSIGN_VENDOR),
  asyncHandler(async (req, res) => {
    const query = vendorEligibleQuery.parse(req.query);
    res.json({ success: true, data: await listVendorEligibleTickets((req as AuthRequest).user, query) });
  }),
);

router.get(
  "/:id",
  requireRole("ORG_ADMIN", "EMPLOYEE"),
  requirePermission(P.TICKETS_READ),
  validate(IdParamDto, "params"),
  asyncHandler(ticketController.getTicketById),
);

router.get(
  "/:id/history",
  requireRole("ORG_ADMIN", "EMPLOYEE"),
  requirePermission(P.TICKETS_HISTORY),
  validate(IdParamDto, "params"),
  asyncHandler(ticketController.getStatusHistory),
);

router.get(
  "/:id/comments",
  requireRole("ORG_ADMIN", "EMPLOYEE"),
  requirePermission(P.TICKETS_READ),
  validate(IdParamDto, "params"),
  asyncHandler(ticketController.listComments),
);

router.post(
  "/:id/comments",
  requireRole("ORG_ADMIN", "EMPLOYEE"),
  requirePermission(P.TICKETS_COMMENT),
  validate(IdParamDto, "params"),
  validate(CreateCommentDto),
  asyncHandler(ticketController.createComment),
);

router.get(
  "/:id/attachments",
  requireRole("ORG_ADMIN", "EMPLOYEE"),
  requirePermission(P.TICKETS_READ),
  validate(IdParamDto, "params"),
  asyncHandler(ticketController.listAttachments),
);

router.post(
  "/:id/attachments",
  requireRole("ORG_ADMIN", "EMPLOYEE"),
  requirePermission(P.TICKETS_ATTACHMENT),
  uploadRateLimiter,
  ticketAttachmentUploadMiddleware(),
  validate(IdParamDto, "params"),
  asyncHandler(ticketController.createAttachment),
);

// ─── ORG_ADMIN + EMPLOYEE (write) ────────────────────────────────────────────

router.patch(
  "/:id/status",
  requireRole("ORG_ADMIN", "EMPLOYEE"),
  requirePermission(P.TICKETS_UPDATE),
  uploadRateLimiter,
  ticketProofUploadMiddleware(),
  validate(IdParamDto, "params"),
  validate(UpdateStatusDto),
  asyncHandler(ticketController.updateStatus),
);

router.patch(
  "/:id/close",
  requireRole("ORG_ADMIN", "EMPLOYEE"),
  requirePermission(P.TICKETS_CLOSE),
  uploadRateLimiter,
  ticketProofUploadMiddleware(),
  validate(IdParamDto, "params"),
  validate(CloseTicketDto),
  asyncHandler(ticketController.closeTicket),
);

// ─── ORG_ADMIN only ──────────────────────────────────────────────────────────

router.post(
  "/",
  requireRole("ORG_ADMIN", "EMPLOYEE"),
  requirePermission(P.TICKETS_CREATE),
  validate(CreateTicketDto),
  asyncHandler(ticketController.createTicket),
);

router.patch(
  "/:id",
  requireRole("ORG_ADMIN"),
  requirePermission(P.TICKETS_UPDATE),
  validate(IdParamDto, "params"),
  validate(UpdateTicketDto),
  asyncHandler(ticketController.updateTicket),
);

router.patch(
  "/:id/assign",
  requireRole("ORG_ADMIN"),
  requirePermission(P.TICKETS_ASSIGN),
  validate(IdParamDto, "params"),
  validate(AssignTechnicianDto),
  asyncHandler(ticketController.assignTechnician),
);

router.patch(
  "/:id/remove-technician",
  requireRole("ORG_ADMIN"),
  requirePermission(P.TICKETS_REASSIGN),
  validate(IdParamDto, "params"),
  validate(RemoveTechnicianDto),
  asyncHandler(ticketController.removeTechnician),
);

router.delete(
  "/:id",
  requireRole("ORG_ADMIN"),
  requirePermission(P.TICKETS_DELETE),
  requireSystemAdmin,
  validate(IdParamDto, "params"),
  asyncHandler(ticketController.deleteTicket),
);

router.post(
  "/:id/restore",
  requireRole("ORG_ADMIN"),
  requirePermission(P.TICKETS_DELETE),
  requireSystemAdmin,
  validate(IdParamDto, "params"),
  asyncHandler(ticketController.restoreTicket),
);

router.get(
  "/:id/vendor-details",
  requireRole("ORG_ADMIN", "EMPLOYEE"),
  requirePermission(P.TICKETS_READ),
  validate(IdParamDto, "params"),
  asyncHandler(async (req, res) => {
    const data = await ticketVendorService.getVendorDetails((req as AuthRequest).user, String(req.params.id));
    res.json({ success: true, data });
  }),
);

router.post(
  "/:id/resend-vendor-link",
  requireRole("ORG_ADMIN", "EMPLOYEE"),
  requirePermission(P.TICKETS_ASSIGN_VENDOR),
  validate(IdParamDto, "params"),
  asyncHandler(async (req, res) => {
    const data = await ticketVendorService.resendVendorLink((req as AuthRequest).user, String(req.params.id), req.body?.recipientEmail, req.ip);
    res.json({ success: true, data });
  }),
);

router.post(
  "/:id/copy-vendor-link",
  requireRole("ORG_ADMIN", "EMPLOYEE"),
  requirePermission(P.TICKETS_ASSIGN_VENDOR),
  validate(IdParamDto, "params"),
  asyncHandler(async (req, res) => {
    const data = await ticketVendorService.resendVendorLink(
      (req as AuthRequest).user,
      String(req.params.id),
      req.body?.recipientEmail,
      req.ip,
      true,
    );
    res.json({ success: true, data });
  }),
);

router.post(
  "/:id/assign-existing-vendor",
  requireRole("ORG_ADMIN", "EMPLOYEE"),
  requirePermission(P.TICKETS_READ),
  requirePermission(P.TICKETS_ASSIGN_VENDOR),
  validate(IdParamDto, "params"),
  asyncHandler(async (req, res) => {
    const data = await ticketVendorService.assignExistingInternalTicket(
      (req as AuthRequest).user, String(req.params.id), req.body, req.ip,
    );
    res.json({ success: true, data });
  }),
);

router.post(
  "/:id/assign-vendor",
  requireRole("ORG_ADMIN", "EMPLOYEE"),
  requirePermission(P.TICKETS_ASSIGN_VENDOR),
  validate(IdParamDto, "params"),
  asyncHandler(async (req, res) => {
    const data = await ticketVendorService.assignToExternalVendor((req as AuthRequest).user, String(req.params.id), req.body, req.ip);
    res.json({ success: true, data });
  }),
);

router.post(
  "/:id/approve-vendor",
  requireRole("ORG_ADMIN", "EMPLOYEE"),
  requirePermission(P.TICKETS_APPROVE_VENDOR),
  validate(IdParamDto, "params"),
  asyncHandler(async (req, res) => {
    const data = await ticketVendorService.decideVendorApproval((req as AuthRequest).user, String(req.params.id), req.body, req.ip);
    res.json({ success: true, data });
  }),
);

router.post(
  "/:id/revoke-vendor",
  requireRole("ORG_ADMIN", "EMPLOYEE"),
  requirePermission(P.TICKETS_ASSIGN_VENDOR),
  validate(IdParamDto, "params"),
  asyncHandler(async (req, res) => {
    const data = await ticketVendorService.revokeVendorAccess((req as AuthRequest).user, String(req.params.id), req.body?.reason, req.ip);
    res.json({ success: true, data });
  }),
);

router.post(
  "/:id/review-completion",
  requireRole("ORG_ADMIN", "EMPLOYEE"),
  requirePermission(P.TICKETS_APPROVE_VENDOR),
  validate(IdParamDto, "params"),
  asyncHandler(async (req, res) => {
    const data = await ticketVendorService.reviewVendorCompletion((req as AuthRequest).user, String(req.params.id), req.body, req.ip);
    res.json({ success: true, data });
  }),
);

router.post(
  "/:id/convert",
  requireRole("ORG_ADMIN", "EMPLOYEE"),
  requirePermission(P.TICKETS_UPDATE),
  validate(IdParamDto, "params"),
  asyncHandler(async (req, res) => {
    const data = await ticketVendorService.convertTicket((req as AuthRequest).user, String(req.params.id), req.body, req.ip);
    res.json({ success: true, data });
  }),
);

router.post(
  "/:id/reopen",
  requireRole("ORG_ADMIN", "EMPLOYEE"),
  requirePermission(P.TICKETS_REOPEN),
  validate(IdParamDto, "params"),
  asyncHandler(async (req, res) => {
    const data = await ticketVendorService.reopenTicket((req as AuthRequest).user, String(req.params.id), req.body, req.ip);
    res.json({ success: true, data });
  }),
);

export default router;
