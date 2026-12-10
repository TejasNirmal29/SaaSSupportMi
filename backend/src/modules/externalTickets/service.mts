import crypto from "node:crypto";
import { z } from "zod";
import { prisma } from "@/lib/prisma.mts";
import { AppError } from "@/middlewares/error.middleware.mts";
import { parseExternalVendorSettings } from "@/lib/ticket-settings.mts";
import { hashToken, generateRawToken } from "../tickets/services/ticket-vendor.mts";
import { enqueueTicketEmail } from "@/utils/ticketEmail.outbox.mts";
import { buildVendorOtpEmail, buildVendorAssignmentEmail, buildVendorLifecycleEmail } from "@/utils/vendorMailer.mts";
import { appPublicUrl } from "@/lib/appBranding.mts";
import AuditService from "@/utils/audit.service.mts";

export const VENDOR_SESSION_COOKIE = "smi_vendor_session";

function maskEmail(email: string): string {
  const [local, domain] = email.split("@");
  if (!local || !domain) return "***";
  return `${local.slice(0, 2)}***@${domain}`;
}

const VALID_WORK_TRANSITIONS: Record<string, string[]> = {
  ASSIGNED: ["ACCEPTED", "IN_PROGRESS"],
  ACCEPTED: ["IN_PROGRESS", "ON_HOLD", "PARTIALLY_COMPLETED", "COMPLETED_PENDING_CLOSURE"],
  IN_PROGRESS: ["ON_HOLD", "PARTIALLY_COMPLETED", "COMPLETED_PENDING_CLOSURE"],
  PARTIALLY_COMPLETED: ["IN_PROGRESS", "ON_HOLD", "COMPLETED_PENDING_CLOSURE"],
  ON_HOLD: ["IN_PROGRESS", "PARTIALLY_COMPLETED", "COMPLETED_PENDING_CLOSURE"],
  COMPLETED_PENDING_CLOSURE: [],
};

const statusUpdateSchema = z.object({
  workStatus: z.enum(["ACCEPTED", "IN_PROGRESS", "PARTIALLY_COMPLETED", "ON_HOLD"]),
  remarks: z.string().trim().max(2000).optional().nullable(),
  technicianName: z.string().trim().max(120).optional().nullable(),
  estimatedCompletion: z.string().datetime().optional().nullable(),
  workCompleted: z.string().trim().max(2000).optional().nullable(),
  remainingWork: z.string().trim().max(2000).optional().nullable(),
  incompleteReason: z.string().trim().max(1000).optional().nullable(),
});

const requestClosureSchema = z.object({
  resolutionSummary: z.string().trim().min(5, "Resolution description is required").max(3000),
  workCompleted: z.string().trim().min(5, "Work completed description is required").max(3000),
  technicianName: z.string().trim().max(120).optional().nullable(),
  evidenceAttachmentIds: z.array(z.string().min(1)).optional().default([]),
});

export class ExternalTicketService {
  async checkAccessToken(rawToken: string) {
    if (!rawToken) return { state: "UNAVAILABLE" as const };
    const grant = await prisma.vendorAccessGrant.findUnique({
      where: { tokenHash: hashToken(rawToken) },
      include: {
        ticket: { select: { status: true, ticketNo: true, deletedAt: true } },
        assignment: { select: { isActive: true } },
      },
    });

    if (!grant || grant.revokedAt || !grant.assignment.isActive || grant.ticket.status === "CLOSED" || grant.ticket.deletedAt) {
      return { state: "UNAVAILABLE" as const };
    }
    if (grant.expiresAt.getTime() <= Date.now()) {
      return { state: "EXPIRED" as const, maskedEmail: maskEmail(grant.recipientEmail) };
    }
    return {
      state: "OTP_REQUIRED" as const,
      maskedEmail: maskEmail(grant.recipientEmail),
      ticketNo: grant.ticket.ticketNo,
    };
  }

  async requestOtp(rawToken: string) {
    const grant = await prisma.vendorAccessGrant.findUnique({
      where: { tokenHash: hashToken(rawToken) },
      include: {
        ticket: { select: { id: true, ticketNo: true, status: true, deletedAt: true } },
        assignment: { select: { isActive: true } },
      },
    });
    if (!grant || grant.revokedAt || !grant.assignment.isActive || grant.ticket.status === "CLOSED" || grant.ticket.deletedAt) {
      throw new AppError("This ticket access link is no longer active.", 403);
    }
    if (grant.expiresAt.getTime() <= Date.now()) {
      throw new AppError("Your secure access link has expired. Request a new link to continue updating this ticket.", 403);
    }

    const otp = String(crypto.randomInt(100000, 999999));
    const otpHash = hashToken(otp);
    const expiresAt = new Date(Date.now() + 10 * 60_000);

    const challenge = await prisma.vendorOtpChallenge.create({
      data: {
        grantId: grant.id,
        email: grant.recipientEmail,
        otpHash,
        expiresAt,
      },
    });

    const mail = buildVendorOtpEmail(grant.ticket.ticketNo, otp);
    await enqueueTicketEmail({
      organizationId: grant.organizationId,
      ticketId: grant.ticketId,
      dedupeKey: `vendor-otp:${challenge.id}`,
      emailType: "VENDOR_OTP",
      recipientEmail: grant.recipientEmail,
      subject: mail.subject,
      htmlBody: mail.html,
    });

    return { sent: true, maskedEmail: maskEmail(grant.recipientEmail) };
  }

  async verifyOtp(rawToken: string, otp: string, ipAddress?: string, userAgent?: string) {
    const grant = await prisma.vendorAccessGrant.findUnique({
      where: { tokenHash: hashToken(rawToken) },
      include: {
        ticket: { select: { id: true, status: true, deletedAt: true } },
        assignment: { select: { isActive: true } },
      },
    });
    if (!grant || grant.revokedAt || !grant.assignment.isActive || grant.ticket.status === "CLOSED" || grant.ticket.deletedAt) {
      throw new AppError("This ticket access link is no longer active.", 403);
    }
    if (grant.expiresAt.getTime() <= Date.now()) {
      throw new AppError("Access link expired.", 403);
    }

    const challenge = await prisma.vendorOtpChallenge.findFirst({
      where: { grantId: grant.id, verifiedAt: null },
      orderBy: { createdAt: "desc" },
    });
    if (!challenge || challenge.expiresAt.getTime() <= Date.now()) {
      throw new AppError("OTP expired or not requested. Please request a new OTP.", 400);
    }
    if (challenge.attempts >= 5) {
      throw new AppError("Too many invalid OTP attempts. Please request a new OTP.", 429);
    }

    if (challenge.otpHash !== hashToken(otp.trim())) {
      await prisma.vendorOtpChallenge.update({
        where: { id: challenge.id },
        data: { attempts: { increment: 1 } },
      });
      throw new AppError("Invalid OTP code.", 401);
    }

    const rawSession = generateRawToken();
    const sessionHash = hashToken(rawSession);
    const now = new Date();

    await prisma.$transaction(async (tx: any) => {
      await tx.vendorOtpChallenge.update({
        where: { id: challenge.id },
        data: { verifiedAt: now },
      });
      await tx.vendorAccessGrant.update({
        where: { id: grant.id },
        data: { lastUsedAt: now },
      });
      await tx.vendorAccessSession.create({
        data: {
          grantId: grant.id,
          sessionHash,
          expiresAt: grant.expiresAt,
          ipAddress: ipAddress ?? null,
          userAgent: userAgent ?? null,
        },
      });
    });

    return { rawSession, expiresAt: grant.expiresAt };
  }

  async renewExpiredLink(rawToken: string) {
    const grant = await prisma.vendorAccessGrant.findUnique({
      where: { tokenHash: hashToken(rawToken) },
      include: {
        vendor: { select: { id: true, name: true, isActive: true } },
        assignment: { select: { id: true, isActive: true, instructions: true, assignedAt: true } },
        ticket: {
          include: {
            organization: { select: { id: true, name: true, settings: true } },
            branch: { include: { manager: { select: { name: true, phone: true } } } },
            category: { select: { name: true } },
          },
        },
      },
    });

    if (
      !grant ||
      grant.revokedAt ||
      grant.expiresAt.getTime() > Date.now() ||
      !grant.assignment.isActive ||
      !grant.vendor.isActive ||
      grant.ticket.status === "CLOSED" ||
      grant.ticket.deletedAt
    ) {
      throw new AppError("Access renewal is not available for this ticket.", 403);
    }

    const evSettings = parseExternalVendorSettings(grant.ticket.organization.settings);
    if (!evSettings.enabled) {
      throw new AppError("External vendor access is disabled for this organization.", 403);
    }

    const now = new Date();
    const expiresAt = new Date(now.getTime() + evSettings.accessValidityDays * 86_400_000);
    const newRawToken = generateRawToken();

    const newGrant = await prisma.$transaction(async (tx: any) => {
      await tx.vendorAccessGrant.updateMany({
        where: { assignmentId: grant.assignmentId, recipientEmail: grant.recipientEmail, revokedAt: null },
        data: { revokedAt: now, revokeReason: "Superseded by renewal" },
      });
      await tx.vendorAccessSession.updateMany({
        where: { grant: { assignmentId: grant.assignmentId, recipientEmail: grant.recipientEmail }, revokedAt: null },
        data: { revokedAt: now },
      });
      return tx.vendorAccessGrant.create({
        data: {
          organizationId: grant.organizationId,
          ticketId: grant.ticketId,
          vendorId: grant.vendorId,
          assignmentId: grant.assignmentId,
          recipientEmail: grant.recipientEmail,
          tokenHash: hashToken(newRawToken),
          expiresAt,
        },
      });
    });

    const accessUrl = appPublicUrl(`/external-ticket/access?token=${encodeURIComponent(newRawToken)}`);
    const mail = buildVendorAssignmentEmail({
      organizationName: grant.ticket.organization.name,
      ticketNo: grant.ticket.ticketNo,
      subject: grant.ticket.subject,
      description: grant.ticket.description,
      branchName: grant.ticket.branch.name,
      branchCode: grant.ticket.branch.code,
      branchAddress: grant.ticket.branch.address,
      siteContactName: grant.ticket.branch.manager?.name,
      siteContactPhone: grant.ticket.branch.manager?.phone,
      vendorName: grant.vendor.name,
      serviceCategory: grant.ticket.category?.name,
      priority: grant.ticket.priority,
      assignedAt: grant.assignment.assignedAt,
      resolutionDeadline: grant.ticket.slaDueAt,
      instructions: grant.assignment.instructions,
      accessUrl,
      validityDays: evSettings.accessValidityDays,
    });

    await enqueueTicketEmail({
      organizationId: grant.organizationId,
      ticketId: grant.ticketId,
      dedupeKey: `vendor-renew:${newGrant.id}`,
      emailType: "VENDOR_ACCESS_RENEWED",
      recipientEmail: grant.recipientEmail,
      subject: mail.subject,
      htmlBody: mail.html,
    });

    return { renewed: true, maskedEmail: maskEmail(grant.recipientEmail) };
  }

  async resolveActiveSession(rawSession: string) {
    if (!rawSession) throw new AppError("Authentication required", 401);
    const session = await prisma.vendorAccessSession.findUnique({
      where: { sessionHash: hashToken(rawSession) },
      include: {
        grant: {
          include: {
            assignment: true,
            vendor: { select: { id: true, name: true, isActive: true } },
            ticket: { select: { id: true, ticketNo: true, status: true, deletedAt: true, organizationId: true } },
          },
        },
      },
    });

    const now = Date.now();
    if (
      !session ||
      session.revokedAt ||
      session.expiresAt.getTime() <= now ||
      session.grant.revokedAt ||
      session.grant.expiresAt.getTime() <= now ||
      !session.grant.assignment.isActive ||
      !session.grant.vendor.isActive ||
      session.grant.ticket.status === "CLOSED" ||
      session.grant.ticket.deletedAt
    ) {
      throw new AppError("Session expired or revoked. Please verify your access again.", 401);
    }

    await prisma.vendorAccessSession.update({
      where: { id: session.id },
      data: { lastAccessedAt: new Date() },
    });

    return session;
  }

  async getTicketForVendor(sessionId: string, ticketId: string, grantId: string) {
    const grant = await prisma.vendorAccessGrant.findUnique({
      where: { id: grantId },
      include: { assignment: true, vendor: { select: { name: true } } },
    });
    if (
      !grant ||
      grant.ticketId !== ticketId ||
      grant.revokedAt ||
      !grant.assignment.isActive
    ) {
      throw new AppError("Vendor access is no longer active", 403);
    }

    const ticket = await prisma.ticket.findUnique({
      where: { id: ticketId },
      include: {
        organization: { select: { name: true } },
        branch: { include: { manager: { select: { name: true, phone: true } } } },
        category: { select: { name: true } },
        comments: {
          where: { isInternal: false },
          orderBy: { createdAt: "asc" },
          select: { id: true, body: true, authorName: true, authorType: true, authorEmail: true, createdAt: true },
        },
        attachments: {
          where: {
            isVendorVisible: true,
            OR: [
              { vendorAssignmentId: grant.assignmentId },
              { id: { in: grant.assignment.sharedAttachmentIds } },
            ],
          },
          orderBy: { createdAt: "desc" },
          select: { id: true, fileName: true, mimeType: true, attachmentType: true, uploadedByVendorEmail: true, createdAt: true },
        },
        statusHistory: {
          orderBy: { changedAt: "asc" },
          // History notes can contain internal staff remarks. Expose only the
          // status transition metadata to external vendor sessions.
          select: { id: true, fromStatus: true, toStatus: true, actorName: true, actorType: true, changedAt: true },
        },
      },
    });
    if (!ticket) throw new AppError("Ticket not found", 404);

    return {
      ticketNo: ticket.ticketNo,
      subject: ticket.subject,
      description: ticket.description,
      organizationName: ticket.organization.name,
      branchName: ticket.branch.name,
      branchCode: ticket.branch.code,
      branchAddress: ticket.branch.address,
      siteContactName: ticket.branch.manager?.name ?? null,
      siteContactPhone: ticket.branch.manager?.phone ?? null,
      serviceCategory: ticket.category?.name ?? null,
      priority: ticket.priority,
      status: ticket.status,
      vendorWorkStatus: ticket.vendorWorkStatus,
      pendingClosureValidation: ticket.pendingClosureValidation,
      slaDueAt: ticket.slaDueAt,
      assignedAt: grant.assignment.assignedAt,
      instructions: grant.assignment.instructions,
      vendorName: grant.vendor.name,
      recipientEmail: grant.recipientEmail,
      accessExpiresAt: grant.expiresAt,
      comments: ticket.comments,
      attachments: ticket.attachments,
      history: ticket.statusHistory,
    };
  }

  async updateVendorStatus(
    ctx: { ticketId: string; organizationId: string; assignmentId: string; recipientEmail: string; vendorName: string },
    raw: unknown,
    ipAddress?: string,
  ) {
    const data = statusUpdateSchema.parse(raw);
    if ((data.workStatus === "PARTIALLY_COMPLETED" || data.workStatus === "ON_HOLD") && !data.remarks?.trim()) {
      throw new AppError("Remarks are required for Partially Completed or On Hold status", 400);
    }

    const assignment = await prisma.ticketVendorAssignment.findUnique({
      where: { id: ctx.assignmentId },
      include: { ticket: { select: { status: true, ticketNo: true } } },
    });
    if (!assignment || !assignment.isActive) throw new AppError("Active assignment not found", 403);

    const allowedNext = VALID_WORK_TRANSITIONS[assignment.workStatus] ?? [];
    if (!allowedNext.includes(data.workStatus)) {
      throw new AppError(`Cannot transition vendor work status from ${assignment.workStatus} to ${data.workStatus}`, 400);
    }

    const now = new Date();
    const noteParts = [`Vendor work status updated to ${data.workStatus}`];
    if (data.technicianName) noteParts.push(`Technician: ${data.technicianName}`);
    if (data.workCompleted) noteParts.push(`Completed: ${data.workCompleted}`);
    if (data.remainingWork) noteParts.push(`Remaining: ${data.remainingWork}`);
    if (data.incompleteReason) noteParts.push(`Reason: ${data.incompleteReason}`);
    if (data.remarks) noteParts.push(`Remarks: ${data.remarks}`);

    await prisma.$transaction(async (tx: any) => {
      await tx.ticketVendorAssignment.update({
        where: { id: ctx.assignmentId },
        data: {
          workStatus: data.workStatus,
          ...(data.workStatus === "ACCEPTED" && !assignment.acceptedAt ? { acceptedAt: now } : {}),
          ...(data.technicianName !== undefined ? { technicianName: data.technicianName } : {}),
          ...(data.estimatedCompletion ? { estimatedCompletion: new Date(data.estimatedCompletion) } : {}),
        },
      });
      await tx.ticket.update({
        where: { id: ctx.ticketId },
        data: {
          vendorWorkStatus: data.workStatus,
          ...(assignment.ticket.status === "OPEN" && (data.workStatus === "ACCEPTED" || data.workStatus === "IN_PROGRESS")
            ? { status: "IN_PROGRESS", firstRespondedAt: now }
            : {}),
        },
      });
      await tx.ticketStatusHistory.create({
        data: {
          ticketId: ctx.ticketId,
          fromStatus: assignment.ticket.status,
          toStatus: assignment.ticket.status === "OPEN" ? "IN_PROGRESS" : assignment.ticket.status,
          actorId: ctx.recipientEmail,
          actorName: `${ctx.vendorName} (${ctx.recipientEmail})`,
          actorType: "EXTERNAL_VENDOR",
          note: noteParts.join(" | "),
        },
      });
    });

    await AuditService.log({
      action: "TICKET_STATUS_CHANGED",
      entityType: "TicketVendorAssignment",
      entityId: ctx.assignmentId,
      actorName: ctx.recipientEmail,
      actorType: "EXTERNAL_VENDOR",
      organizationId: ctx.organizationId,
      ticketId: ctx.ticketId,
      detail: { workStatus: data.workStatus, remarks: data.remarks },
      ipAddress,
    });

    return { workStatus: data.workStatus };
  }

  async addVendorComment(
    ctx: { ticketId: string; organizationId: string; recipientEmail: string; vendorName: string },
    body: string,
  ) {
    const clean = body?.trim();
    if (!clean) throw new AppError("Comment body is required", 400);

    return prisma.ticketComment.create({
      data: {
        ticketId: ctx.ticketId,
        body: clean,
        isInternal: false,
        authorName: `${ctx.vendorName} (${ctx.recipientEmail})`,
        authorType: "EXTERNAL_VENDOR",
        authorEmail: ctx.recipientEmail,
      },
    });
  }

  async requestClosure(
    ctx: { ticketId: string; organizationId: string; assignmentId: string; recipientEmail: string; vendorName: string },
    raw: unknown,
    ipAddress?: string,
  ) {
    const data = requestClosureSchema.parse(raw);
    const ticket = await prisma.ticket.findUnique({
      where: { id: ctx.ticketId },
      include: {
        branch: { include: { manager: { select: { email: true } } } },
        requestedByUser: { select: { email: true } },
      },
    });
    if (!ticket || ticket.status === "CLOSED") throw new AppError("Ticket is already closed", 400);

    const now = new Date();
    const submission = await prisma.$transaction(async (tx: any) => {
      const sub = await tx.ticketResolutionSubmission.create({
        data: {
          organizationId: ctx.organizationId,
          ticketId: ctx.ticketId,
          assignmentId: ctx.assignmentId,
          submittedByEmail: ctx.recipientEmail,
          technicianName: data.technicianName ?? null,
          resolutionSummary: data.resolutionSummary,
          workCompleted: data.workCompleted,
          evidenceAttachmentIds: data.evidenceAttachmentIds,
          status: "PENDING_VALIDATION",
        },
      });
      await tx.ticketVendorAssignment.update({
        where: { id: ctx.assignmentId },
        data: { workStatus: "COMPLETED_PENDING_CLOSURE", completedAt: now },
      });
      await tx.ticket.update({
        where: { id: ctx.ticketId },
        data: { vendorWorkStatus: "COMPLETED_PENDING_CLOSURE", pendingClosureValidation: true },
      });
      await tx.ticketStatusHistory.create({
        data: {
          ticketId: ctx.ticketId,
          fromStatus: ticket.status,
          toStatus: ticket.status,
          actorId: ctx.recipientEmail,
          actorName: `${ctx.vendorName} (${ctx.recipientEmail})`,
          actorType: "EXTERNAL_VENDOR",
          note: `Vendor requested closure: ${data.resolutionSummary}`,
        },
      });
      return sub;
    });

    const stakeholders = [...new Set([ticket.branch.manager?.email, ticket.requestedByUser?.email].filter(Boolean) as string[])];
    for (const email of stakeholders) {
      const mail = buildVendorLifecycleEmail({
        subject: `[SupportMI] Completion Submitted for Validation — ${ticket.ticketNo}`,
        title: `Closure Validation Required — ${ticket.ticketNo}`,
        message: `<p>External vendor <strong>${ctx.vendorName}</strong> has marked ticket <strong>${ticket.ticketNo}</strong> as completed and requested closure.</p><p><strong>Resolution:</strong> ${data.resolutionSummary}</p>`,
        actionUrl: appPublicUrl(`/super-admin/tickets/${ticket.id}`),
        actionLabel: "Verify and Close Ticket",
      });
      await enqueueTicketEmail({
        organizationId: ctx.organizationId,
        ticketId: ctx.ticketId,
        dedupeKey: `closure-req:${submission.id}:${email}`,
        emailType: "VENDOR_COMPLETION_SUBMITTED",
        recipientEmail: email,
        subject: mail.subject,
        htmlBody: mail.html,
      });
    }

    await AuditService.log({
      action: "TICKET_UPDATED",
      entityType: "TicketResolutionSubmission",
      entityId: submission.id,
      actorName: ctx.recipientEmail,
      actorType: "EXTERNAL_VENDOR",
      organizationId: ctx.organizationId,
      ticketId: ctx.ticketId,
      detail: { action: "REQUEST_CLOSURE", resolutionSummary: data.resolutionSummary },
      ipAddress,
    });

    return submission;
  }
}

export const externalTicketService = new ExternalTicketService();
