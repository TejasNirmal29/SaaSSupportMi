import { Router, type NextFunction, type Request, type Response } from "express";
import path from "node:path";
import fs from "node:fs";
import asyncHandler from "@/lib/asyncHandler.mts";
import { authRateLimiter, vendorAccessRateLimiter } from "@/middlewares/rate-limit.middleware.mts";
import { externalTicketService, VENDOR_SESSION_COOKIE } from "./service.mts";
import { prisma } from "@/lib/prisma.mts";
import { AppError } from "@/middlewares/error.middleware.mts";
import { BASE_DIR, ticketAttachmentUploadMiddleware } from "@/middlewares/upload.mts";
import { sanitizeAttachmentUrl } from "@/lib/uploadPaths.mts";

const router = Router();
const VENDOR_SESSION_COOKIE_PATH = "/api/v1/external-tickets";

function getCookie(req: Request, name: string): string {
  const header = req.headers.cookie;
  if (!header) return "";
  for (const part of header.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return decodeURIComponent(v.join("="));
  }
  return "";
}

type VendorRequest = Request & {
  vendorSession: Awaited<ReturnType<typeof externalTicketService.resolveActiveSession>>;
};

const requireVendorSession = asyncHandler(async (req: Request, _res: Response, next: NextFunction) => {
  const rawSession = getCookie(req, VENDOR_SESSION_COOKIE);
  (req as VendorRequest).vendorSession = await externalTicketService.resolveActiveSession(rawSession);
  next();
});

// ─── Public Token & OTP Endpoints (Rate-Limited) ─────────────────────────────

router.get(
  "/access",
  vendorAccessRateLimiter,
  asyncHandler(async (req: Request, res: Response) => {
    const token = String(req.query.token ?? "");
    const data = await externalTicketService.checkAccessToken(token);
    res.json({ success: true, data });
  }),
);

// New secure links place the bearer token in the URL fragment so it is not
// sent in HTTP requests, proxy logs, or referrer headers.
router.post(
  "/access",
  vendorAccessRateLimiter,
  asyncHandler(async (req: Request, res: Response) => {
    const data = await externalTicketService.checkAccessToken(String(req.body?.token ?? ""));
    res.json({ success: true, data });
  }),
);

router.post(
  "/request-otp",
  authRateLimiter,
  asyncHandler(async (req: Request, res: Response) => {
    const data = await externalTicketService.requestOtp(String(req.body?.token ?? ""));
    res.json({ success: true, data });
  }),
);

router.post(
  "/verify-otp",
  authRateLimiter,
  asyncHandler(async (req: Request, res: Response) => {
    const { rawSession, expiresAt } = await externalTicketService.verifyOtp(
      String(req.body?.token ?? ""),
      String(req.body?.otp ?? ""),
      req.ip,
      req.get("user-agent"),
      getCookie(req, VENDOR_SESSION_COOKIE),
    );
    res.cookie(VENDOR_SESSION_COOKIE, rawSession, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      expires: expiresAt,
      path: VENDOR_SESSION_COOKIE_PATH,
    });
    res.json({ success: true, data: { verified: true, expiresAt } });
  }),
);

router.post(
  "/renew-link",
  authRateLimiter,
  asyncHandler(async (req: Request, res: Response) => {
    const data = await externalTicketService.renewExpiredLink(String(req.body?.token ?? ""));
    res.json({ success: true, data });
  }),
);

// ─── Authenticated Vendor Session Endpoints ──────────────────────────────────

router.get(
  "/portal/tickets",
  requireVendorSession,
  asyncHandler(async (req: Request, res: Response) => {
    const s = (req as VendorRequest).vendorSession;
    const allowedStatuses = new Set(["ALL", "ASSIGNED", "ACCEPTED", "IN_PROGRESS", "PARTIALLY_COMPLETED", "ON_HOLD", "COMPLETED_PENDING_CLOSURE"]);
    const requestedStatus = String(req.query.workStatus ?? "ALL");
    const data = await externalTicketService.listPortalTickets(s, {
      page: Number(req.query.page) || 1,
      limit: Math.min(50, Number(req.query.limit) || 20),
      search: String(req.query.search ?? ""),
      workStatus: allowedStatuses.has(requestedStatus) ? requestedStatus : "ALL",
    });
    res.json({ success: true, data });
  }),
);

router.post(
  "/portal/open",
  vendorAccessRateLimiter,
  requireVendorSession,
  asyncHandler(async (req: Request, res: Response) => {
    const s = (req as VendorRequest).vendorSession;
    const { rawSession, expiresAt } = await externalTicketService.openPortalTicket(
      s,
      String(req.body?.ticketId ?? ""),
      req.ip,
      req.get("user-agent"),
    );
    res.cookie(VENDOR_SESSION_COOKIE, rawSession, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      expires: expiresAt,
      path: VENDOR_SESSION_COOKIE_PATH,
    });
    res.json({ success: true, data: { opened: true } });
  }),
);

router.post(
  "/portal/logout",
  requireVendorSession,
  asyncHandler(async (req: Request, res: Response) => {
    const s = (req as VendorRequest).vendorSession;
    await externalTicketService.logoutVendorSession(s.id);
    res.clearCookie(VENDOR_SESSION_COOKIE, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: VENDOR_SESSION_COOKIE_PATH,
    });
    res.json({ success: true, data: { loggedOut: true } });
  }),
);

router.get(
  "/ticket",
  requireVendorSession,
  asyncHandler(async (req: Request, res: Response) => {
    const s = (req as VendorRequest).vendorSession;
    const data = await externalTicketService.getTicketForVendor(s.id, s.grant.ticketId, s.grantId);
    res.json({ success: true, data });
  }),
);

router.post(
  "/ticket/status",
  requireVendorSession,
  asyncHandler(async (req: Request, res: Response) => {
    const s = (req as VendorRequest).vendorSession;
    const data = await externalTicketService.updateVendorStatus(
      {
        ticketId: s.grant.ticketId,
        organizationId: s.grant.organizationId,
        assignmentId: s.grant.assignmentId,
        recipientEmail: s.grant.recipientEmail,
        vendorName: s.grant.vendor.name,
      },
      req.body,
      req.ip,
    );
    res.json({ success: true, data });
  }),
);

router.post(
  "/ticket/comments",
  requireVendorSession,
  asyncHandler(async (req: Request, res: Response) => {
    const s = (req as VendorRequest).vendorSession;
    const data = await externalTicketService.addVendorComment(
      {
        ticketId: s.grant.ticketId,
        organizationId: s.grant.organizationId,
        recipientEmail: s.grant.recipientEmail,
        vendorName: s.grant.vendor.name,
      },
      String(req.body?.body ?? ""),
    );
    res.status(201).json({ success: true, data });
  }),
);

router.post(
  "/ticket/attachments",
  requireVendorSession,
  ticketAttachmentUploadMiddleware(),
  asyncHandler(async (req: Request, res: Response) => {
    const s = (req as VendorRequest).vendorSession;
    const file = req.file;
    if (!file) throw new AppError("File is required", 400);
    if (file.size >= 5_000_000) {
      throw new AppError("Each attachment must be strictly less than 5 MB (5,000,000 bytes)", 400);
    }
    const fileUrl = sanitizeAttachmentUrl(req.body?.attachmentUrl, s.grant.organizationId);
    if (!fileUrl) throw new AppError("Uploaded attachment path is invalid", 400);

    const attachment = await prisma.ticketAttachment.create({
      data: {
        ticketId: s.grant.ticketId,
        fileName: file.originalname,
        fileUrl,
        mimeType: file.mimetype,
        uploadedByVendorEmail: s.grant.recipientEmail,
        vendorAssignmentId: s.grant.assignmentId,
        attachmentType: typeof req.body?.attachmentType === "string" ? req.body.attachmentType : "DURING_WORK",
        isVendorVisible: true,
      },
    });
    res.status(201).json({ success: true, data: attachment });
  }),
);

router.get(
  "/ticket/attachments/:attachmentId",
  requireVendorSession,
  asyncHandler(async (req: Request, res: Response) => {
    const s = (req as VendorRequest).vendorSession;
    const att = await prisma.ticketAttachment.findFirst({
      where: {
        id: String(req.params.attachmentId),
        ticketId: s.grant.ticketId,
        isVendorVisible: true,
        OR: [
          { vendorAssignmentId: s.grant.assignmentId },
          { id: { in: s.grant.assignment.sharedAttachmentIds } },
        ],
      },
    });
    if (!att) throw new AppError("Attachment not found or not shared with vendor", 404);

    const relativePath = sanitizeAttachmentUrl(att.fileUrl, s.grant.organizationId);
    if (!relativePath) throw new AppError("Attachment path is invalid", 404);
    const fullPath = path.resolve(BASE_DIR, relativePath);
    if (!fullPath.startsWith(`${path.resolve(BASE_DIR)}${path.sep}`)) {
      throw new AppError("Attachment path is invalid", 404);
    }
    if (!fs.existsSync(fullPath)) throw new AppError("File not found on storage", 404);
    res.download(fullPath, att.fileName);
  }),
);

router.post(
  "/ticket/request-closure",
  requireVendorSession,
  asyncHandler(async (req: Request, res: Response) => {
    const s = (req as VendorRequest).vendorSession;
    const data = await externalTicketService.requestClosure(
      {
        ticketId: s.grant.ticketId,
        organizationId: s.grant.organizationId,
        assignmentId: s.grant.assignmentId,
        recipientEmail: s.grant.recipientEmail,
        vendorName: s.grant.vendor.name,
      },
      req.body,
      req.ip,
    );
    res.status(201).json({ success: true, data });
  }),
);

export default router;
