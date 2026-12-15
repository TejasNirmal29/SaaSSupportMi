import { notifyTicketEvent, ticketPortalPath } from "@/modules/notifications/service.mts";
import crypto from "node:crypto";
import { z } from "zod";
import { prisma } from "@/lib/prisma.mts";
import { AppError } from "@/middlewares/error.middleware.mts";
import { parseExternalVendorSettings, parseTicketRules } from "@/lib/ticket-settings.mts";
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
  evidenceAttachmentIds: z.array(z.string().min(1)).max(2).refine((ids) => new Set(ids).size === ids.length, "Evidence attachments must be unique").optional().default([]),
});

export class ExternalTicketService {
  private async assertVendorWorkflowEnabled(organizationId: string, client: any = prisma) {
    const organization = await client.organization.findUnique({
      where: { id: organizationId },
      select: { settings: true },
    });
    if (!organization || !parseExternalVendorSettings(organization.settings).enabled) {
      throw new AppError("External vendor access is disabled for this organization.", 403);
    }
  }

  async checkAccessToken(rawToken: string) {
    if (!rawToken) return { state: "UNAVAILABLE" as const };
    const grant = await prisma.vendorAccessGrant.findUnique({
      where: { tokenHash: hashToken(rawToken) },
      include: {
        ticket: { select: { status: true, ticketNo: true, deletedAt: true, organization: { select: { settings: true } } } },
        assignment: { select: { isActive: true } },
      },
    });

    if (!grant || grant.revokedAt || !grant.assignment.isActive || grant.ticket.status === "CLOSED" || grant.ticket.deletedAt || !parseExternalVendorSettings(grant.ticket.organization.settings).enabled) {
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
        ticket: { select: { id: true, ticketNo: true, status: true, deletedAt: true, organization: { select: { settings: true } } } },
        assignment: { select: { isActive: true } },
      },
    });
    if (!grant || grant.revokedAt || !grant.assignment.isActive || grant.ticket.status === "CLOSED" || grant.ticket.deletedAt) {
      throw new AppError("This ticket access link is no longer active.", 403);
    }
    if (!parseExternalVendorSettings(grant.ticket.organization.settings).enabled) {
      throw new AppError("External vendor access is disabled for this organization.", 403);
    }
    if (grant.expiresAt.getTime() <= Date.now()) {
      throw new AppError("Your secure access link has expired. Request a new link to continue updating this ticket.", 403);
    }

    const otp = String(crypto.randomInt(100000, 999999));
    const otpHash = hashToken(otp);
    const expiresAt = new Date(Date.now() + 10 * 60_000);

    const mail = buildVendorOtpEmail(grant.ticket.ticketNo, otp);
    await prisma.$transaction(async (tx: any) => {
      await this.assertVendorWorkflowEnabled(grant.organizationId, tx);
      const challenge = await tx.vendorOtpChallenge.create({
        data: { grantId: grant.id, email: grant.recipientEmail, otpHash, expiresAt },
      });
      await enqueueTicketEmail({
        organizationId: grant.organizationId,
        ticketId: grant.ticketId,
        dedupeKey: `vendor-otp:${challenge.id}`,
        emailType: "VENDOR_OTP",
        recipientEmail: grant.recipientEmail,
        subject: mail.subject,
        htmlBody: mail.html,
      }, tx);
    });

    return { queued: true, maskedEmail: maskEmail(grant.recipientEmail) };
  }

  async verifyOtp(rawToken: string, otp: string, ipAddress?: string, userAgent?: string, previousSession?: string) {
    const grant = await prisma.vendorAccessGrant.findUnique({
      where: { tokenHash: hashToken(rawToken) },
      include: {
        ticket: { select: { id: true, status: true, deletedAt: true, organization: { select: { settings: true } } } },
        assignment: { select: { isActive: true } },
      },
    });
    if (!grant || grant.revokedAt || !grant.assignment.isActive || grant.ticket.status === "CLOSED" || grant.ticket.deletedAt) {
      throw new AppError("This ticket access link is no longer active.", 403);
    }
    if (!parseExternalVendorSettings(grant.ticket.organization.settings).enabled) {
      throw new AppError("External vendor access is disabled for this organization.", 403);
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
    if (challenge.otpHash !== hashToken(otp.trim())) {
      const attempt = await prisma.vendorOtpChallenge.updateMany({
        where: { id: challenge.id, verifiedAt: null, expiresAt: { gt: new Date() }, attempts: { lt: 5 } },
        data: { attempts: { increment: 1 } },
      });
      if (attempt.count === 0) throw new AppError("Too many invalid OTP attempts. Please request a new OTP.", 429);
      throw new AppError("Invalid OTP code.", 401);
    }

    const rawSession = generateRawToken();
    const sessionHash = hashToken(rawSession);
    const now = new Date();

    await prisma.$transaction(async (tx: any) => {
      await this.assertVendorWorkflowEnabled(grant.organizationId, tx);
      if (previousSession) {
        await tx.vendorAccessSession.updateMany({
          where: { sessionHash: hashToken(previousSession), revokedAt: null },
          data: { revokedAt: now },
        });
      }
      const consumed = await tx.vendorOtpChallenge.updateMany({
        where: { id: challenge.id, verifiedAt: null, expiresAt: { gt: now }, attempts: { lt: 5 } },
        data: { verifiedAt: now },
      });
      if (consumed.count !== 1) throw new AppError("OTP already used or expired. Please request a new OTP.", 401);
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

    const accessUrl = appPublicUrl(`/external-ticket/access#token=${encodeURIComponent(newRawToken)}`);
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
    await prisma.$transaction(async (tx: any) => {
      const newGrant = await tx.vendorAccessGrant.create({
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
      await enqueueTicketEmail({
        organizationId: grant.organizationId,
        ticketId: grant.ticketId,
        dedupeKey: `vendor-renew:${newGrant.id}`,
        emailType: "VENDOR_ACCESS_RENEWED",
        recipientEmail: grant.recipientEmail,
        subject: mail.subject,
        htmlBody: mail.html,
      }, tx);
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
            ticket: { select: { id: true, ticketNo: true, status: true, deletedAt: true, organizationId: true, organization: { select: { settings: true } } } },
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
      !parseExternalVendorSettings(session.grant.ticket.organization.settings).enabled ||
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

  async listPortalTickets(
    session: Awaited<ReturnType<typeof this.resolveActiveSession>>,
    options: { page?: number; limit?: number; search?: string; workStatus?: string } = {},
  ) {
    const now = new Date();
    const requestedPage = Number(options.page || 1);
    const page = Number.isSafeInteger(requestedPage) ? Math.min(10_000, Math.max(1, requestedPage)) : 1;
    const limit = Math.min(50, Math.max(1, Math.floor(options.limit || 20)));
    const search = (options.search || "").trim().slice(0, 100);
    const activeGrantWhere: any = {
      organizationId: session.grant.organizationId,
      vendorId: session.grant.vendorId,
      recipientEmail: session.grant.recipientEmail,
      revokedAt: null,
      expiresAt: { gt: now },
      assignment: { isActive: true, ...(options.workStatus && options.workStatus !== "ALL" ? { workStatus: options.workStatus } : {}) },
      vendor: { isActive: true },
    };
    const where: any = {
      organizationId: session.grant.organizationId,
      status: { not: "CLOSED" },
      deletedAt: null,
      accessGrants: { some: activeGrantWhere },
      ...(search ? { OR: [
        { ticketNo: { contains: search, mode: "insensitive" } },
        { subject: { contains: search, mode: "insensitive" } },
        { branch: { name: { contains: search, mode: "insensitive" } } },
        { branch: { code: { contains: search, mode: "insensitive" } } },
      ] } : {}),
    };
    const [tickets, total] = await Promise.all([
      prisma.ticket.findMany({
        where,
        select: {
          id: true,
          ticketNo: true,
          subject: true,
          status: true,
          priority: true,
          vendorWorkStatus: true,
          pendingClosureValidation: true,
          slaDueAt: true,
          createdAt: true,
          branch: { select: { name: true, code: true } },
          accessGrants: {
            where: activeGrantWhere,
            orderBy: { createdAt: "desc" },
            take: 1,
            select: { expiresAt: true, assignment: { select: { workStatus: true } } },
          },
        },
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.ticket.count({ where }),
    ]);

    return {
      vendorName: session.grant.vendor.name,
      email: session.grant.recipientEmail,
      page,
      limit,
      total,
      tickets: tickets.map(({ accessGrants, ...ticket }) => ({
        ...ticket,
        workStatus: accessGrants[0]?.assignment.workStatus ?? ticket.vendorWorkStatus,
        accessExpiresAt: accessGrants[0]?.expiresAt,
      })),
    };
  }

  async openPortalTicket(
    session: Awaited<ReturnType<typeof this.resolveActiveSession>>,
    ticketId: string,
    ipAddress?: string,
    userAgent?: string,
  ) {
    const grant = await prisma.vendorAccessGrant.findFirst({
      where: {
        organizationId: session.grant.organizationId,
        vendorId: session.grant.vendorId,
        recipientEmail: session.grant.recipientEmail,
        ticketId,
        revokedAt: null,
        expiresAt: { gt: new Date() },
        assignment: { isActive: true },
        vendor: { isActive: true },
        ticket: { status: { not: "CLOSED" }, deletedAt: null },
      },
      orderBy: { createdAt: "desc" },
    });
    if (!grant) throw new AppError("This ticket is not available to your vendor account.", 404);

    const rawSession = generateRawToken();
    const expiresAt = grant.expiresAt;
    await prisma.$transaction(async (tx: any) => {
      await tx.vendorAccessSession.updateMany({
        where: { id: session.id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      await tx.vendorAccessSession.create({
        data: {
          grantId: grant.id,
          sessionHash: hashToken(rawSession),
          expiresAt,
          ipAddress: ipAddress ?? null,
          userAgent: userAgent ?? null,
        },
      });
    });
    return { rawSession, expiresAt };
  }

  async logoutVendorSession(sessionId: string) {
    await prisma.vendorAccessSession.updateMany({
      where: { id: sessionId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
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
        organization: { select: { name: true, settings: true } },
        branch: { include: { manager: { select: { name: true, phone: true } } } },
        category: { select: { name: true } },
        comments: {
          where: { isInternal: false },
          orderBy: { createdAt: "asc" },
          select: { id: true, body: true, authorName: true, authorType: true, createdAt: true },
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
    const attachmentRules = parseTicketRules(ticket.organization.settings);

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
      allowedAttachmentTypes: attachmentRules.vendorAllowedTypes,
      attachmentMaxFileBytes: Math.min(attachmentRules.vendorMaxFileBytes, 4_999_999),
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
      const assignmentUpdated = await tx.ticketVendorAssignment.updateMany({
        where: {
          id: ctx.assignmentId,
          ticketId: ctx.ticketId,
          organizationId: ctx.organizationId,
          isActive: true,
          workStatus: assignment.workStatus,
        },
        data: {
          workStatus: data.workStatus,
          ...(data.workStatus === "ACCEPTED" && !assignment.acceptedAt ? { acceptedAt: now } : {}),
          ...(data.technicianName !== undefined ? { technicianName: data.technicianName } : {}),
          ...(data.estimatedCompletion ? { estimatedCompletion: new Date(data.estimatedCompletion) } : {}),
        },
      });
      if (assignmentUpdated.count !== 1) {
        throw new AppError("Vendor assignment changed. Refresh the ticket and try again.", 409);
      }
      const ticketUpdated = await tx.ticket.updateMany({
        where: { id: ctx.ticketId, organizationId: ctx.organizationId, status: { not: "CLOSED" } },
        data: {
          vendorWorkStatus: data.workStatus,
          ...(assignment.ticket.status === "OPEN" && (data.workStatus === "ACCEPTED" || data.workStatus === "IN_PROGRESS")
            ? { status: "IN_PROGRESS", firstRespondedAt: now }
            : {}),
        },
      });
      if (ticketUpdated.count !== 1) throw new AppError("Ticket is no longer available for vendor updates.", 409);
      const history = await tx.ticketStatusHistory.create({
        data: {
          ticketId: ctx.ticketId,
          fromStatus: assignment.ticket.status,
          toStatus: assignment.ticket.status === "OPEN" && (data.workStatus === "ACCEPTED" || data.workStatus === "IN_PROGRESS") ? "IN_PROGRESS" : assignment.ticket.status,
          actorId: ctx.recipientEmail,
          actorName: `${ctx.vendorName} (${ctx.recipientEmail})`,
          actorType: "EXTERNAL_VENDOR",
          note: noteParts.join(" | "),
        },
      });
      await notifyTicketEvent(tx, { ticketId: ctx.ticketId, organizationId: ctx.organizationId,
        event: "vendorStatus", eventId: history.id, status: data.workStatus.replaceAll("_", " ") });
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
    if (clean.length > 5000) throw new AppError("Comment must be 5,000 characters or fewer", 400);

    return prisma.$transaction(async (tx) => {
      const comment = await tx.ticketComment.create({
        data: { ticketId: ctx.ticketId, body: clean, isInternal: false,
          authorName: `${ctx.vendorName} (${ctx.recipientEmail})`,
          authorType: "EXTERNAL_VENDOR", authorEmail: ctx.recipientEmail },
      });
      await notifyTicketEvent(tx, { ticketId: ctx.ticketId, organizationId: ctx.organizationId,
        event: "comment", eventId: comment.id, customerEmail: true, message: clean });
      return comment;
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
      if (data.evidenceAttachmentIds.length) {
        const evidence = await tx.ticketAttachment.findMany({
          where: {
            id: { in: data.evidenceAttachmentIds },
            ticketId: ctx.ticketId,
            vendorAssignmentId: ctx.assignmentId,
            uploadedByVendorEmail: ctx.recipientEmail,
            isVendorVisible: true,
          },
          select: { id: true },
        });
        if (evidence.length !== data.evidenceAttachmentIds.length) {
          throw new AppError("Evidence must be uploaded by you to this ticket and assignment.", 400);
        }
      }
      const assignmentUpdated = await tx.ticketVendorAssignment.updateMany({
        where: {
          id: ctx.assignmentId,
          ticketId: ctx.ticketId,
          organizationId: ctx.organizationId,
          isActive: true,
          workStatus: { in: ["ACCEPTED", "IN_PROGRESS", "PARTIALLY_COMPLETED", "ON_HOLD"] },
        },
        data: { workStatus: "COMPLETED_PENDING_CLOSURE", completedAt: now },
      });
      const ticketUpdated = await tx.ticket.updateMany({
        where: { id: ctx.ticketId, organizationId: ctx.organizationId, status: { not: "CLOSED" }, pendingClosureValidation: false },
        data: { vendorWorkStatus: "COMPLETED_PENDING_CLOSURE", pendingClosureValidation: true },
      });
      if (assignmentUpdated.count !== 1 || ticketUpdated.count !== 1) {
        throw new AppError("A closure request is already pending or this assignment is no longer active.", 409);
      }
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
      const recipients = await notifyTicketEvent(tx, { ticketId: ctx.ticketId, organizationId: ctx.organizationId,
        event: "vendorCompletion", eventId: sub.id });
      const stakeholders = await tx.user.findMany({ where: { id: { in: recipients }, organizationId: ctx.organizationId, isActive: true }, select: { email: true, role: true } });
      for (const stakeholder of stakeholders) {
        const email = stakeholder.email;
        const mail = buildVendorLifecycleEmail({
          subject: `[SupportMI] Completion Submitted for Validation — ${ticket.ticketNo}`,
          title: `Closure Validation Required — ${ticket.ticketNo}`,
          message: `External vendor ${ctx.vendorName} has marked ticket ${ticket.ticketNo} as completed and requested closure.\n\nResolution: ${data.resolutionSummary}`,
          actionUrl: appPublicUrl(ticketPortalPath(stakeholder.role, ticket.id)),
          actionLabel: "Verify and Close Ticket",
        });
        await enqueueTicketEmail({
          organizationId: ctx.organizationId,
          ticketId: ctx.ticketId,
          dedupeKey: `closure-req:${sub.id}:${email}`,
          emailType: "VENDOR_COMPLETION_SUBMITTED",
          recipientEmail: email,
          subject: mail.subject,
          htmlBody: mail.html,
        }, tx);
      }
      return sub;
    });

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
