import { notifyTicketEvent, ticketPortalPath } from "@/modules/notifications/service.mts";
import crypto from "node:crypto";
import { z } from "zod";
import { prisma } from "@/lib/prisma.mts";
import { AppError } from "@/middlewares/error.middleware.mts";
import { requireOrganizationId } from "@/lib/planLimits.mts";
import type { JWTPayload } from "@/lib/jwt.mts";
import { parseExternalVendorSettings, parseTicketRules } from "@/lib/ticket-settings.mts";
import AuditService from "@/utils/audit.service.mts";
import { enqueueTicketEmail } from "@/utils/ticketEmail.outbox.mts";
import { buildVendorAssignmentEmail, buildVendorLifecycleEmail } from "@/utils/vendorMailer.mts";
import { appPublicUrl } from "@/lib/appBranding.mts";
import { assertActorCanUseBranch } from "@/lib/ticketAccess.mts";
import { fetchAndAuthorizeTicket } from "./ticket-shared.mts";
import { vendorEligibleWhere } from "../vendor-eligible.mts";

export function hashToken(raw: string): string {
  return crypto.createHash("sha256").update(raw).digest("hex");
}

export function generateRawToken(): string {
  return crypto.randomBytes(32).toString("base64url");
}

const assignVendorSchema = z.object({
  vendorId: z.string().min(1),
  recipientEmails: z.array(z.string().trim().email().toLowerCase()).min(1),
  instructions: z.string().trim().max(2000).optional().nullable(),
  sharedAttachmentIds: z.array(z.string().min(1)).optional().default([]),
  previewOnly: z.boolean().optional().default(false),
});

const approvalDecisionSchema = z.object({
  decision: z.enum(["APPROVE", "REJECT"]),
  remarks: z.string().trim().max(1000).optional().nullable(),
});

const completionReviewSchema = z.object({
  action: z.enum(["APPROVE_AND_CLOSE", "REJECT", "REQUEST_EVIDENCE"]),
  remarks: z.string().trim().max(1000).optional().nullable(),
});

const reopenSchema = z.object({
  reason: z.string().trim().min(3, "Reopening reason is required").max(1000),
});

async function issueGrantsAndEmails(
  tx: any,
  params: {
    organizationId: string;
    organizationName: string;
    ticket: {
      id: string;
      ticketNo: string;
      subject: string;
      description: string;
      priority: string;
      slaDueAt: Date | null;
      branch: { name: string; code: string | null; address: string | null; manager?: { name: string; phone: string | null } | null };
      category?: { name: string } | null;
    };
    vendor: { id: string; name: string };
    assignmentId: string;
    recipientEmails: string[];
    instructions?: string | null;
    validityDays: number;
  },
) {
  const expiresAt = new Date(Date.now() + params.validityDays * 86_400_000);
  const emailsToQueue: { email: string; accessUrl: string; grantId: string }[] = [];

  for (const email of params.recipientEmails) {
    const rawToken = generateRawToken();
    const tokenHash = hashToken(rawToken);
    const grant = await tx.vendorAccessGrant.create({
      data: {
        organizationId: params.organizationId,
        ticketId: params.ticket.id,
        vendorId: params.vendor.id,
        assignmentId: params.assignmentId,
        recipientEmail: email,
        tokenHash,
        expiresAt,
      },
    });
    const accessUrl = appPublicUrl(`/external-ticket/access#token=${encodeURIComponent(rawToken)}`);
    emailsToQueue.push({ email, accessUrl, grantId: grant.id });
  }

  return { expiresAt, emailsToQueue };
}

async function lockVendorTicket(tx: any, organizationId: string, ticketId: string) {
  const locked = await tx.$queryRaw`SELECT id FROM tickets WHERE id = ${ticketId}
    AND "organizationId" = ${organizationId} AND "deletedAt" IS NULL FOR UPDATE`;
  if (!locked.length) throw new AppError("Ticket not found", 404);
}

function canAssignVendor(actor: JWTPayload) {
  return (actor.role === "ORG_ADMIN" && (actor.isSystemAdmin || actor.orgRoleSlug === "org-owner")) ||
    actor.permissions?.includes("tickets:assign_vendor");
}

async function assertAssignmentSnapshot(tx: any, ticketId: string, expected: string[]) {
  const current = await tx.ticketVendorAssignment.findMany({ where: { ticketId, isActive: true }, select: { id: true } });
  if (current.map((a: { id: string }) => a.id).sort().join(",") !== [...expected].sort().join(",")) {
    throw new AppError("Vendor assignment changed. Refresh the ticket and try again.", 409);
  }
}

export class TicketVendorService {
  /** Assign an eligible existing ticket without creating or replacing a ticket. */
  async assignExistingInternalTicket(actor: JWTPayload, ticketId: string, raw: unknown, ipAddress?: string) {
    const organizationId = requireOrganizationId(actor.organizationId);
    const data = assignVendorSchema.parse(raw);
    if (data.previewOnly || data.sharedAttachmentIds.length) {
      throw new AppError("This workflow does not share attachments or support preview mode", 422);
    }
    const scope = await vendorEligibleWhere(actor);
    return prisma.$transaction(async tx => {
      await lockVendorTicket(tx, organizationId, ticketId);
      const ticket = await tx.ticket.findFirst({
        where: { AND: [scope, { id: ticketId }] },
        include: {
          branch: { include: { manager: { select: { name: true, email: true, phone: true } } } },
          category: { select: { name: true } },
        },
      });
      if (!ticket) throw new AppError("Ticket is unavailable or is no longer eligible for vendor assignment", 409);
      return this.createFulfillmentForNewTicketTx(tx, actor, organizationId, ticket, data, ipAddress);
    }, { timeout: 30000 });
  }
  /** Create the vendor approval/assignment side of a new ticket inside the caller's transaction. */
  async createFulfillmentForNewTicketTx(
    tx: any,
    actor: JWTPayload,
    organizationId: string,
    ticket: any,
    raw: unknown,
    ipAddress?: string,
  ) {
    const data = assignVendorSchema.parse(raw);
    if (!canAssignVendor(actor)) {
      throw new AppError("Forbidden: insufficient permission to assign vendors", 403);
    }
    const [org, vendor] = await Promise.all([
      tx.organization.findUnique({ where: { id: organizationId }, select: { id: true, name: true, settings: true } }),
      tx.vendor.findFirst({
        where: { id: data.vendorId, organizationId, isActive: true },
        include: { contacts: { where: { isActive: true } } },
      }),
    ]);
    if (!org) throw new AppError("Organization not found", 404);
    const settings = parseExternalVendorSettings(org.settings);
    if (!settings.enabled) throw new AppError("External vendor workflow is disabled for this organization", 403);
    if (!vendor) throw new AppError("Active vendor not found", 404);
    if (ticket.branchId) await assertActorCanUseBranch(actor, ticket.branchId);
    const allowed = new Set([
      vendor.email.toLowerCase(),
      ...vendor.additionalEmails.map((email: string) => email.toLowerCase()),
      ...vendor.contacts.map((contact: any) => contact.email.toLowerCase()),
    ]);
    const recipients = [...new Set(data.recipientEmails.map((email) => email.toLowerCase()))];
    if (recipients.some((email) => !allowed.has(email))) {
      throw new AppError("One or more recipients are not authorized contacts for this vendor", 400);
    }
    const ticketForMail = {
      ...ticket,
      branch: { ...ticket.branch, manager: ticket.branch?.manager ?? null },
    };

    if (settings.requireBranchHeadApproval) {
      const approval = await tx.ticketApproval.create({
        data: {
          organizationId, ticketId: ticket.id, branchId: ticket.branchId,
          vendorId: vendor.id, recipientEmails: recipients,
          instructions: data.instructions ?? null, requestedByUserId: actor.id,
          status: "PENDING_APPROVAL",
        },
      });
      await tx.ticket.update({ where: { id: ticket.id }, data: { fulfillmentType: "EXTERNAL_VENDOR", approvalStatus: "PENDING_APPROVAL" } });
      await tx.ticketStatusHistory.create({
        data: {
          ticketId: ticket.id, fromStatus: ticket.status, toStatus: ticket.status,
          actorId: actor.id, actorName: actor.name ?? actor.id, actorType: "USER",
          note: `Requested Branch Head approval to assign external vendor: ${vendor.name}`,
        },
      });
      const approvers = await notifyTicketEvent(tx, { ticketId: ticket.id, organizationId, event: "vendorApproval",
        eventId: approval.id, actorId: actor.id });
      if (!approvers.length) throw new AppError("The Branch Head needs ticket access and vendor approval permission", 409);
      const headEmail = ticket.branch?.manager?.email;
      if (!headEmail) throw new AppError("Branch Head email is required for vendor approval", 409);
      const approver = await tx.user.findUniqueOrThrow({ where: { id: approvers[0] }, select: { role: true } });
      const mail = buildVendorLifecycleEmail({
        subject: `[SupportMI] Branch Head Approval Requested — ${ticket.ticketNo}`,
        title: `Approval Requested — ${ticket.ticketNo}`,
        message: `A request has been submitted to assign ticket ${ticket.ticketNo} (${ticket.subject}) to external vendor ${vendor.name}.\n\nPlease review and approve or reject this request in SupportMI.`,
        actionUrl: appPublicUrl(ticketPortalPath(approver.role, ticket.id)),
        actionLabel: "Review Approval Request",
      });
      await enqueueTicketEmail({
        organizationId, ticketId: ticket.id, dedupeKey: `approval-req:${approval.id}:${headEmail}`,
        emailType: "VENDOR_APPROVAL_REQUESTED", recipientEmail: headEmail,
        subject: mail.subject, htmlBody: mail.html,
      }, tx);
      await tx.auditLog.create({
        data: {
          action: "USER_ASSIGNED", entityType: "TicketApproval", entityId: approval.id,
          actorName: actor.name ?? actor.id, actorType: "USER", performedByUserId: actor.id,
          organizationId, ticketId: ticket.id,
          detail: { vendorId: vendor.id, vendorName: vendor.name, status: "PENDING_APPROVAL" },
          ipAddress: ipAddress ?? null,
        },
      });
      return { approvalRequired: true, approval };
    }

    const now = new Date();
    const assignment = await tx.ticketVendorAssignment.create({
      data: {
        organizationId, ticketId: ticket.id, vendorId: vendor.id,
        recipientEmails: recipients, instructions: data.instructions ?? null,
        sharedAttachmentIds: [], workStatus: "ASSIGNED", assignedByUserId: actor.id,
        assignedAt: now, isActive: true,
      },
    });
    await tx.ticket.update({
      where: { id: ticket.id },
      data: { fulfillmentType: "EXTERNAL_VENDOR", vendorWorkStatus: "ASSIGNED", approvalStatus: "APPROVED" },
    });
    await tx.ticketStatusHistory.create({
      data: {
        ticketId: ticket.id, fromStatus: ticket.status, toStatus: ticket.status,
        actorId: actor.id, actorName: actor.name ?? actor.id, actorType: "USER",
        note: `Assigned to external vendor: ${vendor.name} (${recipients.join(", ")})`,
      },
    });
    const issued = await issueGrantsAndEmails(tx, {
      organizationId, organizationName: org.name,
      ticket: ticketForMail, vendor, assignmentId: assignment.id,
      recipientEmails: recipients, instructions: data.instructions,
      validityDays: settings.accessValidityDays,
    });
    for (const item of issued.emailsToQueue) {
      const mail = buildVendorAssignmentEmail({
        organizationName: org.name, ticketNo: ticket.ticketNo, subject: ticket.subject,
        description: ticket.description, branchName: ticket.branch.name,
        branchCode: ticket.branch.code, branchAddress: ticket.branch.address,
        siteContactName: ticketForMail.branch.manager?.name,
        siteContactPhone: ticketForMail.branch.manager?.phone,
        vendorName: vendor.name, serviceCategory: ticket.category?.name,
        priority: ticket.priority, assignedAt: now, resolutionDeadline: ticket.slaDueAt,
        instructions: data.instructions, accessUrl: item.accessUrl,
        validityDays: settings.accessValidityDays,
      });
      await enqueueTicketEmail({
        organizationId, ticketId: ticket.id, dedupeKey: `vendor-assign:${item.grantId}`,
        emailType: "VENDOR_ASSIGNED", recipientEmail: item.email,
        subject: mail.subject, htmlBody: mail.html,
      }, tx);
    }
    await notifyTicketEvent(tx, { ticketId: ticket.id, organizationId, event: "vendorAssigned",
      eventId: assignment.id, actorId: actor.id });
    await tx.auditLog.create({
      data: {
        action: "USER_ASSIGNED", entityType: "TicketVendorAssignment", entityId: assignment.id,
        actorName: actor.name ?? actor.id, actorType: "USER", performedByUserId: actor.id,
        organizationId, ticketId: ticket.id,
        detail: { vendorId: vendor.id, vendorName: vendor.name, recipients },
        ipAddress: ipAddress ?? null,
      },
    });
    return { approvalRequired: false, assignment, expiresAt: issued.expiresAt };
  }

  async assignToExternalVendor(actor: JWTPayload, ticketId: string, raw: unknown, ipAddress?: string) {
    if (!canAssignVendor(actor)) throw new AppError("Forbidden: insufficient permission to assign vendors", 403);
    const organizationId = requireOrganizationId(actor.organizationId);
    const data = assignVendorSchema.parse(raw);
    await fetchAndAuthorizeTicket(ticketId, actor);

    const [org, ticket, vendor] = await Promise.all([
      prisma.organization.findUnique({ where: { id: organizationId }, select: { id: true, name: true, settings: true } }),
      prisma.ticket.findFirst({
        where: { id: ticketId, organizationId, deletedAt: null },
        include: {
          branch: { include: { manager: { select: { id: true, name: true, email: true, phone: true } } } },
          category: { select: { name: true } },
          vendorAssignments: { where: { isActive: true }, select: { id: true } },
          attachments: { where: { id: { in: data.sharedAttachmentIds } }, select: { id: true, fileName: true } },
        },
      }),
      prisma.vendor.findFirst({
        where: { id: data.vendorId, organizationId, isActive: true },
        include: { contacts: { where: { isActive: true } } },
      }),
    ]);

    if (!org) throw new AppError("Organization not found", 404);
    const evSettings = parseExternalVendorSettings(org.settings);
    if (!evSettings.enabled) {
      throw new AppError("External vendor workflow is disabled for this organization", 403);
    }
    if (!ticket) throw new AppError("Ticket not found", 404);
    if (ticket.status === "CLOSED") throw new AppError("Cannot assign a closed ticket to a vendor", 400);
    if (!vendor) throw new AppError("Active vendor not found", 404);
    if (ticket.branchId) await assertActorCanUseBranch(actor, ticket.branchId);

    const allowedEmails = new Set([
      vendor.email.toLowerCase(),
      ...vendor.additionalEmails.map((e: string) => e.toLowerCase()),
      ...vendor.contacts.map((c: any) => c.email.toLowerCase()),
    ]);
    const recipients = [...new Set(data.recipientEmails.map((e) => e.toLowerCase()))];
    for (const r of recipients) {
      if (!allowedEmails.has(r)) {
        throw new AppError(`Email "${r}" is not an authorized contact for vendor "${vendor.name}"`, 400);
      }
    }

    const preview = {
      organizationName: org.name,
      ticketNo: ticket.ticketNo,
      subject: ticket.subject,
      description: ticket.description,
      branchName: ticket.branch.name,
      branchCode: ticket.branch.code,
      branchAddress: ticket.branch.address,
      siteContactName: ticket.branch.manager?.name ?? null,
      siteContactPhone: ticket.branch.manager?.phone ?? null,
      vendorName: vendor.name,
      serviceCategory: ticket.category?.name ?? null,
      priority: ticket.priority,
      slaDeadline: ticket.slaDueAt,
      instructions: data.instructions ?? null,
      sharedAttachments: ticket.attachments,
      recipientEmails: recipients,
      requiresApproval: evSettings.requireBranchHeadApproval,
    };

    if (data.previewOnly) {
      return { previewOnly: true, preview };
    }

    if (evSettings.requireBranchHeadApproval) {
      const approverEmail = ticket.branch.manager?.email?.trim().toLowerCase();
      if (!approverEmail) {
        throw new AppError("Branch Head email is required for vendor approval", 409);
      }
      const approval = await prisma.$transaction(async (tx: any) => {
        await lockVendorTicket(tx, organizationId, ticket.id);
        await assertAssignmentSnapshot(tx, ticket.id, ticket.vendorAssignments.map(a => a.id));
        const pending = await tx.ticketApproval.findFirst({ where: { ticketId: ticket.id, status: "PENDING_APPROVAL" }, select: { id: true } });
        if (pending) throw new AppError("A vendor approval is already pending", 409);
        const created = await tx.ticketApproval.create({
          data: {
            organizationId,
            ticketId: ticket.id,
            branchId: ticket.branchId,
            vendorId: vendor.id,
            recipientEmails: recipients,
            instructions: data.instructions ?? null,
            sharedAttachmentIds: data.sharedAttachmentIds,
            requestedByUserId: actor.id,
            status: "PENDING_APPROVAL",
          },
        });
        await tx.ticket.update({
          where: { id: ticket.id },
          data: {
            fulfillmentType: "EXTERNAL_VENDOR",
            approvalStatus: "PENDING_APPROVAL",
          },
        });
        await tx.ticketStatusHistory.create({
          data: {
            ticketId: ticket.id,
            fromStatus: ticket.status,
            toStatus: ticket.status,
            actorId: actor.id,
            actorName: actor.name ?? actor.id,
            actorType: "USER",
            note: `Requested Branch Head approval to assign external vendor: ${vendor.name}`,
          },
        });
        const approvers = await notifyTicketEvent(tx, { ticketId: ticket.id, organizationId, event: "vendorApproval",
          eventId: created.id, actorId: actor.id });
        if (!approvers.length) throw new AppError("The Branch Head needs ticket access and vendor approval permission", 409);
        const approver = await tx.user.findUnique({ where: { id: approvers[0] }, select: { role: true } });
        const mail = buildVendorLifecycleEmail({
          subject: `[SupportMI] Branch Head Approval Requested — ${ticket.ticketNo}`,
          title: `Approval Requested — ${ticket.ticketNo}`,
          message: `A request has been submitted to assign ticket ${ticket.ticketNo} (${ticket.subject}) to external vendor ${vendor.name}. Please review it in SupportMI.`,
          actionUrl: appPublicUrl(ticketPortalPath(approver.role, ticket.id)), actionLabel: "Review Approval Request",
        });
        await enqueueTicketEmail({
          organizationId,
          ticketId: ticket.id,
          dedupeKey: `approval-req:${created.id}:${approverEmail}`,
          emailType: "VENDOR_APPROVAL_REQUESTED",
          recipientEmail: approverEmail,
          subject: mail.subject,
          htmlBody: mail.html,
        }, tx);
        return created;
      });

      await AuditService.log({
        action: "USER_ASSIGNED",
        entityType: "TicketApproval",
        entityId: approval.id,
        actorName: actor.name ?? actor.id,
        actorType: "USER",
        performedByUserId: actor.id,
        organizationId,
        ticketId: ticket.id,
        detail: { vendorId: vendor.id, vendorName: vendor.name, status: "PENDING_APPROVAL" },
        ipAddress,
      });

      return { approvalRequired: true, approval };
    }

    // Direct assignment (no approval required)
    const result = await this.executeVendorAssignment({
      actor,
      organizationId,
      organizationName: org.name,
      ticket,
      vendor,
      recipientEmails: recipients,
      instructions: data.instructions ?? null,
      sharedAttachmentIds: data.sharedAttachmentIds,
      expectedAssignmentIds: ticket.vendorAssignments.map(a => a.id),
      validityDays: evSettings.accessValidityDays,
      ipAddress,
    });

    return { approvalRequired: false, ...result };
  }

  private async executeVendorAssignment(params: {
    approvalId?: string;
    approvalRequesterId?: string | null;
    approvalRemarks?: string | null;
    actor: JWTPayload;
    organizationId: string;
    organizationName: string;
    ticket: {
      id: string;
      ticketNo: string;
      subject: string;
      description: string;
      status: string;
      priority: string;
      slaDueAt: Date | null;
      branch: { name: string; code: string | null; address: string | null; manager?: { name: string; phone: string | null } | null };
      category?: { name: string } | null;
    };
    vendor: { id: string; name: string };
    recipientEmails: string[];
    instructions?: string | null;
    sharedAttachmentIds: string[];
    expectedAssignmentIds?: string[];
    validityDays: number;
    ipAddress?: string;
  }) {
    const now = new Date();
    const txRes = await prisma.$transaction(async (tx: any) => {
      await lockVendorTicket(tx, params.organizationId, params.ticket.id);
      if (params.expectedAssignmentIds) await assertAssignmentSnapshot(tx, params.ticket.id, params.expectedAssignmentIds);
      const current = await tx.ticket.findUnique({ where: { id: params.ticket.id }, select: { status: true } });
      if (!current || current.status === "CLOSED") throw new AppError("Cannot assign a closed ticket to a vendor", 409);
      const vendor = await tx.vendor.findFirst({
        where: { id: params.vendor.id, organizationId: params.organizationId, isActive: true },
        include: { contacts: { where: { isActive: true } } },
      });
      const allowed = new Set(vendor ? [vendor.email, ...vendor.additionalEmails, ...vendor.contacts.map((c: any) => c.email)]
        .map((email: string) => email.toLowerCase()) : []);
      if (!vendor || params.recipientEmails.some(email => !allowed.has(email.toLowerCase()))) {
        throw new AppError("Vendor or authorized recipients are no longer available", 409);
      }
      if (!params.approvalId) {
        const pending = await tx.ticketApproval.findFirst({ where: { ticketId: params.ticket.id, status: "PENDING_APPROVAL" }, select: { id: true } });
        if (pending) throw new AppError("A vendor approval is already pending", 409);
      }
      if (params.approvalId) {
        const claimed = await tx.ticketApproval.updateMany({
          where: { id: params.approvalId, status: "PENDING_APPROVAL" },
          data: {
            status: "APPROVED",
            decidedByUserId: params.actor.id,
            decidedAt: now,
            decisionRemarks: params.approvalRemarks ?? null,
          },
        });
        if (claimed.count !== 1) {
          throw new AppError("This vendor approval has already been decided", 409);
        }
      }

      // Revoke any previous active vendor assignment & grants/sessions (reassignment)
      const prevAssignments = await tx.ticketVendorAssignment.findMany({
        where: { ticketId: params.ticket.id, isActive: true },
        select: { id: true, vendor: { select: { name: true } }, recipientEmails: true },
      });
      if (prevAssignments.length > 0) {
        const prevIds = prevAssignments.map((a: any) => a.id);
        await tx.ticketVendorAssignment.updateMany({
          where: { id: { in: prevIds } },
          data: { isActive: false, revokedAt: now, revokedByUserId: params.actor.id, revokeReason: "Reassigned to another vendor" },
        });
        await tx.vendorAccessGrant.updateMany({
          where: { assignmentId: { in: prevIds }, revokedAt: null },
          data: { revokedAt: now, revokeReason: "Reassigned" },
        });
        await tx.vendorAccessSession.updateMany({
          where: { grant: { assignmentId: { in: prevIds } }, revokedAt: null },
          data: { revokedAt: now },
        });
      }

      if (params.sharedAttachmentIds.length > 0) {
        await tx.ticketAttachment.updateMany({
          where: { ticketId: params.ticket.id, id: { in: params.sharedAttachmentIds } },
          data: { isVendorVisible: true },
        });
      }

      const assignment = await tx.ticketVendorAssignment.create({
        data: {
          organizationId: params.organizationId,
          ticketId: params.ticket.id,
          vendorId: params.vendor.id,
          recipientEmails: params.recipientEmails,
          instructions: params.instructions ?? null,
          sharedAttachmentIds: params.sharedAttachmentIds,
          workStatus: "ASSIGNED",
          assignedByUserId: params.actor.id,
          assignedAt: now,
          isActive: true,
        },
      });

      await tx.ticket.update({
        where: { id: params.ticket.id },
        data: {
          fulfillmentType: "EXTERNAL_VENDOR",
          vendorWorkStatus: "ASSIGNED",
          approvalStatus: "APPROVED",
        },
      });

      await tx.ticketStatusHistory.create({
        data: {
          ticketId: params.ticket.id,
          fromStatus: params.ticket.status as never,
          toStatus: params.ticket.status as never,
          actorId: params.actor.id,
          actorName: params.actor.name ?? params.actor.id,
          actorType: "USER",
          note: `Assigned to external vendor: ${params.vendor.name} (${params.recipientEmails.join(", ")})`,
        },
      });

      const issued = await issueGrantsAndEmails(tx, {
        organizationId: params.organizationId,
        organizationName: params.organizationName,
        ticket: params.ticket,
        vendor: params.vendor,
        assignmentId: assignment.id,
        recipientEmails: params.recipientEmails,
        instructions: params.instructions,
        validityDays: params.validityDays,
      });

      for (const item of issued.emailsToQueue) {
        const mail = buildVendorAssignmentEmail({
          organizationName: params.organizationName,
          ticketNo: params.ticket.ticketNo,
          subject: params.ticket.subject,
          description: params.ticket.description,
          branchName: params.ticket.branch.name,
          branchCode: params.ticket.branch.code,
          branchAddress: params.ticket.branch.address,
          siteContactName: params.ticket.branch.manager?.name,
          siteContactPhone: params.ticket.branch.manager?.phone,
          vendorName: params.vendor.name,
          serviceCategory: params.ticket.category?.name,
          priority: params.ticket.priority,
          assignedAt: now,
          resolutionDeadline: params.ticket.slaDueAt,
          instructions: params.instructions,
          accessUrl: item.accessUrl,
          validityDays: params.validityDays,
        });
        await enqueueTicketEmail({
          organizationId: params.organizationId,
          ticketId: params.ticket.id,
          dedupeKey: `vendor-assign:${item.grantId}`,
          emailType: "VENDOR_ASSIGNED",
          recipientEmail: item.email,
          subject: mail.subject,
          htmlBody: mail.html,
        }, tx);
      }

      await notifyTicketEvent(tx, { ticketId: params.ticket.id, organizationId: params.organizationId,
        event: "vendorAssigned", eventId: assignment.id, actorId: params.actor.id });
      if (params.approvalId) await notifyTicketEvent(tx, { ticketId: params.ticket.id,
        organizationId: params.organizationId, event: "vendorDecision", eventId: params.approvalId,
        actorId: params.actor.id, status: "Approved", userIds: params.approvalRequesterId ? [params.approvalRequesterId] : [] });
      return { assignment, expiresAt: issued.expiresAt };
    });

    await AuditService.log({
      action: "USER_ASSIGNED",
      entityType: "TicketVendorAssignment",
      entityId: txRes.assignment.id,
      actorName: params.actor.name ?? params.actor.id,
      actorType: "USER",
      performedByUserId: params.actor.id,
      organizationId: params.organizationId,
      ticketId: params.ticket.id,
      detail: { vendorId: params.vendor.id, vendorName: params.vendor.name, recipients: params.recipientEmails },
      ipAddress: params.ipAddress,
    });

    return { assignment: txRes.assignment, expiresAt: txRes.expiresAt };
  }

  async decideVendorApproval(actor: JWTPayload, ticketId: string, raw: unknown, ipAddress?: string) {
    const organizationId = requireOrganizationId(actor.organizationId);
    const data = approvalDecisionSchema.parse(raw);
    await fetchAndAuthorizeTicket(ticketId, actor);

    if (data.decision === "REJECT" && !data.remarks?.trim()) {
      throw new AppError("Remarks are required when rejecting an approval request", 400);
    }

    const approval = await prisma.ticketApproval.findFirst({
      where: { ticketId, organizationId, status: "PENDING_APPROVAL" },
      orderBy: { requestedAt: "desc" },
      include: {
        vendor: { select: { id: true, name: true } },
        ticket: {
          include: {
            organization: { select: { name: true, settings: true } },
            branch: { include: { manager: { select: { name: true, phone: true } } } },
            category: { select: { name: true } },
          },
        },
      },
    });
    if (!approval) throw new AppError("No pending vendor approval found for this ticket", 404);
    await assertActorCanUseBranch(actor, approval.branchId);

    if (data.decision === "REJECT") {
      await prisma.$transaction(async (tx: any) => {
        const decided = await tx.ticketApproval.updateMany({
          where: { id: approval.id, status: "PENDING_APPROVAL" },
          data: {
            status: "REJECTED",
            decidedByUserId: actor.id,
            decidedAt: new Date(),
            decisionRemarks: data.remarks ?? null,
          },
        });
        if (decided.count !== 1) {
          throw new AppError("This vendor approval has already been decided", 409);
        }
        const activeAssignment = await tx.ticketVendorAssignment.findFirst({
          where: { ticketId, isActive: true },
          select: { id: true },
        });
        await tx.ticket.update({
          where: { id: ticketId },
          data: {
            approvalStatus: "REJECTED",
            ...(activeAssignment
              ? {}
              : { fulfillmentType: "INTERNAL_TEAM", vendorWorkStatus: null }),
          },
        });
        await tx.ticketStatusHistory.create({
          data: {
            ticketId,
            fromStatus: approval.ticket.status,
            toStatus: approval.ticket.status,
            actorId: actor.id,
            actorName: actor.name ?? actor.id,
            actorType: "USER",
            note: `External vendor request rejected: ${data.remarks}`,
          },
        });
        await notifyTicketEvent(tx, { ticketId, organizationId, event: "vendorDecision",
          eventId: approval.id, actorId: actor.id, status: "Rejected",
          userIds: approval.requestedByUserId ? [approval.requestedByUserId] : [] });
      });

      await AuditService.log({
        action: "TICKET_UPDATED",
        entityType: "TicketApproval",
        entityId: approval.id,
        actorName: actor.name ?? actor.id,
        actorType: "USER",
        performedByUserId: actor.id,
        organizationId,
        ticketId,
        detail: { decision: "REJECT", remarks: data.remarks },
        ipAddress,
      });

      return { status: "REJECTED" };
    }

    // APPROVE
    const evSettings = parseExternalVendorSettings(approval.ticket.organization.settings);
    if (!evSettings.enabled) {
      throw new AppError("External vendor workflow is disabled for this organization", 403);
    }
    const res = await this.executeVendorAssignment({
      approvalId: approval.id,
      approvalRequesterId: approval.requestedByUserId,
      approvalRemarks: data.remarks,
      actor,
      organizationId,
      organizationName: approval.ticket.organization.name,
      ticket: approval.ticket,
      vendor: approval.vendor,
      recipientEmails: approval.recipientEmails,
      instructions: approval.instructions,
      sharedAttachmentIds: approval.sharedAttachmentIds,
      validityDays: evSettings.accessValidityDays,
      ipAddress,
    });

    return { status: "APPROVED", ...res };
  }

  async revokeVendorAccess(actor: JWTPayload, ticketId: string, reason?: string, ipAddress?: string) {
    const organizationId = requireOrganizationId(actor.organizationId);
    await fetchAndAuthorizeTicket(ticketId, actor);
    const now = new Date();
    const active = await prisma.ticketVendorAssignment.findMany({
      where: { ticketId, organizationId, isActive: true },
      select: { id: true },
    });
    if (active.length === 0) throw new AppError("No active vendor assignment found", 404);

    const ids = active.map((a: any) => a.id);
    await prisma.$transaction(async (tx: any) => {
      await tx.ticketVendorAssignment.updateMany({
        where: { id: { in: ids } },
        data: { isActive: false, revokedAt: now, revokedByUserId: actor.id, revokeReason: reason || "Revoked by admin" },
      });
      await tx.vendorAccessGrant.updateMany({
        where: { assignmentId: { in: ids }, revokedAt: null },
        data: { revokedAt: now, revokeReason: reason || "Revoked by admin" },
      });
      await tx.vendorAccessSession.updateMany({
        where: { grant: { assignmentId: { in: ids } }, revokedAt: null },
        data: { revokedAt: now },
      });
    });

    await AuditService.log({
      action: "TICKET_UPDATED",
      entityType: "TicketVendorAssignment",
      entityId: ids[0],
      actorName: actor.name ?? actor.id,
      actorType: "USER",
      performedByUserId: actor.id,
      organizationId,
      ticketId,
      detail: { action: "REVOKE_VENDOR_ACCESS", reason },
      ipAddress,
    });

    return { revoked: true };
  }

  async reviewVendorCompletion(actor: JWTPayload, ticketId: string, raw: unknown, ipAddress?: string) {
    const organizationId = requireOrganizationId(actor.organizationId);
    const data = completionReviewSchema.parse(raw);
    await fetchAndAuthorizeTicket(ticketId, actor);

    if ((data.action === "REJECT" || data.action === "REQUEST_EVIDENCE") && !data.remarks?.trim()) {
      throw new AppError("Remarks are required when rejecting completion or requesting additional evidence", 400);
    }

    const ticket = await prisma.ticket.findFirst({
      where: { id: ticketId, organizationId, deletedAt: null },
      include: {
        vendorAssignments: { where: { isActive: true }, include: { vendor: true } },
        resolutionSubmissions: { where: { status: "PENDING_VALIDATION" }, orderBy: { createdAt: "desc" }, take: 1 },
      },
    });
    if (!ticket) throw new AppError("Ticket not found", 404);
    const submission = ticket.resolutionSubmissions[0];
    if (!submission) throw new AppError("No pending completion submission found", 404);

    const now = new Date();
    if (data.action === "APPROVE_AND_CLOSE") {
      await prisma.$transaction(async (tx: any) => {
        await tx.ticketResolutionSubmission.update({
          where: { id: submission.id },
          data: { status: "APPROVED", reviewedByUserId: actor.id, reviewedAt: now, reviewRemarks: data.remarks ?? null },
        });
        await tx.ticket.update({
          where: { id: ticketId },
          data: {
            status: "CLOSED",
            pendingClosureValidation: false,
            resolution: submission.resolutionSummary,
            closedAt: now,
            closedByActorId: actor.id,
            closedByActorType: "USER",
          },
        });
        await tx.ticketVendorAssignment.updateMany({
          where: { ticketId, isActive: true },
          data: { isActive: false, completedAt: now, revokedAt: now, revokedByUserId: actor.id, revokeReason: "Ticket closed" },
        });
        await tx.vendorAccessGrant.updateMany({
          where: { ticketId, revokedAt: null },
          data: { revokedAt: now, revokeReason: "Ticket closed" },
        });
        await tx.vendorAccessSession.updateMany({
          where: { grant: { ticketId }, revokedAt: null },
          data: { revokedAt: now },
        });
        await tx.ticketStatusHistory.create({
          data: {
            ticketId,
            fromStatus: ticket.status,
            toStatus: "CLOSED",
            actorId: actor.id,
            actorName: actor.name ?? actor.id,
            actorType: "USER",
            note: `Completion approved and ticket closed. ${data.remarks || ""}`.trim(),
          },
        });
        await notifyTicketEvent(tx, { ticketId, organizationId, event: "closed",
          eventId: submission.id, actorId: actor.id, customerEmail: true, message: submission.resolutionSummary });
      });

      await AuditService.log({
        action: "TICKET_CLOSED",
        entityType: "Ticket",
        entityId: ticketId,
        actorName: actor.name ?? actor.id,
        actorType: "USER",
        performedByUserId: actor.id,
        organizationId,
        ticketId,
        detail: { approvedSubmissionId: submission.id },
        ipAddress,
      });

      return { status: "CLOSED" };
    }

    // REJECT or REQUEST_EVIDENCE
    await prisma.$transaction(async (tx: any) => {
      await tx.ticketResolutionSubmission.update({
        where: { id: submission.id },
        data: {
          status: data.action === "REJECT" ? "REJECTED" : "MORE_EVIDENCE_REQUESTED",
          reviewedByUserId: actor.id,
          reviewedAt: now,
          reviewRemarks: data.remarks ?? null,
        },
      });
      await tx.ticket.update({
        where: { id: ticketId },
        data: { pendingClosureValidation: false, vendorWorkStatus: "IN_PROGRESS" },
      });
      await tx.ticketVendorAssignment.updateMany({
        where: { ticketId, isActive: true },
        data: { workStatus: "IN_PROGRESS" },
      });
      const history = await tx.ticketStatusHistory.create({
        data: {
          ticketId,
          fromStatus: ticket.status,
          toStatus: ticket.status,
          actorId: actor.id,
          actorName: actor.name ?? actor.id,
          actorType: "USER",
          note: `${data.action === "REJECT" ? "Completion rejected" : "Additional evidence requested"}: ${data.remarks}`,
        },
      });
      await notifyTicketEvent(tx, { ticketId, organizationId, event: "vendorReview",
        eventId: history.id, actorId: actor.id,
        status: data.action === "REJECT" ? "Completion rejected" : "Additional evidence requested" });
      const activeAssignment = ticket.vendorAssignments[0];
      if (activeAssignment) {
        for (const email of activeAssignment.recipientEmails) {
          const mail = buildVendorLifecycleEmail({
            subject: `[SupportMI] Action Required on Ticket ${ticket.ticketNo}`,
            title: `Completion ${data.action === "REJECT" ? "Rejected" : "Needs Evidence"} — ${ticket.ticketNo}`,
            message: `Your completion submission for ticket ${ticket.ticketNo} was reviewed.\n\nRemarks: ${data.remarks}\n\nPlease update the ticket and resubmit when ready.`,
          });
          await enqueueTicketEmail({
            organizationId,
            ticketId,
            dedupeKey: `completion-review:${submission.id}:${email}`,
            emailType: "VENDOR_COMPLETION_REJECTED",
            recipientEmail: email,
            subject: mail.subject,
            htmlBody: mail.html,
          }, tx);
        }
      }

    });

    return { status: "IN_PROGRESS" };
  }

  async reopenTicket(actor: JWTPayload, ticketId: string, raw: unknown, ipAddress?: string) {
    const organizationId = requireOrganizationId(actor.organizationId);
    const data = reopenSchema.parse(raw);
    await fetchAndAuthorizeTicket(ticketId, actor);
    const ticket = await prisma.ticket.findFirst({ where: { id: ticketId, organizationId, deletedAt: null } });
    if (!ticket) throw new AppError("Ticket not found", 404);
    if (ticket.status !== "CLOSED") throw new AppError("Only closed tickets can be reopened", 400);

    await prisma.$transaction(async (tx: any) => {
      await tx.ticket.update({
        where: { id: ticketId },
        data: { status: "OPEN", closedAt: null, pendingClosureValidation: false },
      });
      await tx.ticketStatusHistory.create({
        data: {
          ticketId,
          fromStatus: "CLOSED",
          toStatus: "OPEN",
          actorId: actor.id,
          actorName: actor.name ?? actor.id,
          actorType: "USER",
          note: `Ticket reopened: ${data.reason}`,
        },
      });
      await notifyTicketEvent(tx, { ticketId, organizationId, event: "reopened",
        eventId: crypto.randomUUID(), actorId: actor.id, customerEmail: true });
    });

    await AuditService.log({
      action: "TICKET_STATUS_CHANGED",
      entityType: "Ticket",
      entityId: ticketId,
      actorName: actor.name ?? actor.id,
      actorType: "USER",
      performedByUserId: actor.id,
      organizationId,
      ticketId,
      detail: { fromStatus: "CLOSED", toStatus: "OPEN", reason: data.reason },
      ipAddress,
    });

    return { status: "OPEN" };
  }

  async getVendorDetails(actor: JWTPayload, ticketId: string) {
    const organizationId = requireOrganizationId(actor.organizationId);
    await fetchAndAuthorizeTicket(ticketId, actor);
    const [org, ticket] = await Promise.all([
      prisma.organization.findUnique({ where: { id: organizationId }, select: { settings: true } }),
      prisma.ticket.findFirst({
        where: { id: ticketId, organizationId, deletedAt: null },
        select: {
          id: true,
          fulfillmentType: true,
          vendorWorkStatus: true,
          approvalStatus: true,
          pendingClosureValidation: true,
          vendorAssignments: {
            orderBy: { assignedAt: "desc" },
            include: { vendor: { select: { id: true, name: true, code: true, email: true, phone: true } } },
          },
          approvals: { orderBy: { requestedAt: "desc" }, include: { vendor: { select: { id: true, name: true } } } },
          accessGrants: {
            where: { revokedAt: null },
            orderBy: { createdAt: "desc" },
            select: { id: true, recipientEmail: true, expiresAt: true, lastUsedAt: true, createdAt: true },
          },
          resolutionSubmissions: { orderBy: { createdAt: "desc" } },
        },
      }),
    ]);
    if (!ticket) throw new AppError("Ticket not found", 404);
    const evSettings = parseExternalVendorSettings(org?.settings);
    return { ...ticket, externalVendorSettings: evSettings };
  }

  async resendVendorLink(
    actor: JWTPayload,
    ticketId: string,
    recipientEmail?: string,
    ipAddress?: string,
    copyOnly = false,
  ) {
    const normalizedRecipient = recipientEmail
      ? z.string().trim().email().toLowerCase().parse(recipientEmail)
      : undefined;
    if (copyOnly && !normalizedRecipient) {
      throw new AppError("Choose an authorized recipient before copying a link", 400);
    }
    const organizationId = requireOrganizationId(actor.organizationId);
    await fetchAndAuthorizeTicket(ticketId, actor);
    const ticket = await prisma.ticket.findFirst({
      where: { id: ticketId, organizationId, deletedAt: null },
      include: {
        organization: { select: { name: true, settings: true } },
        branch: { include: { manager: { select: { name: true, phone: true } } } },
        category: { select: { name: true } },
        vendorAssignments: { where: { isActive: true }, include: { vendor: { select: { id: true, name: true } } } },
      },
    });
    if (!ticket || ticket.status === "CLOSED") throw new AppError("Ticket is not open", 400);
    const assignment = ticket.vendorAssignments[0];
    if (!assignment) throw new AppError("No active vendor assignment found", 404);
    if (ticket.branchId) await assertActorCanUseBranch(actor, ticket.branchId);

    const targets = normalizedRecipient
      ? [normalizedRecipient]
      : assignment.recipientEmails;
    const assignedRecipients = new Set(assignment.recipientEmails.map((email: string) => email.trim().toLowerCase()));
    if (targets.some((email) => !assignedRecipients.has(email))) {
      throw new AppError("Recipient must be an authorized contact on the active vendor assignment", 400);
    }
    const evSettings = parseExternalVendorSettings(ticket.organization.settings);
    if (!evSettings.enabled) {
      throw new AppError("External vendor workflow is disabled for this organization", 403);
    }
    const now = new Date();
    const expiresAt = new Date(now.getTime() + evSettings.accessValidityDays * 86_400_000);

    const issued = await prisma.$transaction(async (tx: any) => {
      // Copy-only links are returned immediately, so revoke prior links now.
      // For email resends, keep prior links valid until SMTP accepts the new
      // message; the outbox worker then revokes them atomically with delivery.
      if (copyOnly) {
        await tx.vendorAccessGrant.updateMany({
          where: { assignmentId: assignment.id, recipientEmail: { in: targets }, revokedAt: null },
          data: { revokedAt: now, revokeReason: "Replaced by copied link" },
        });
        await tx.vendorAccessSession.updateMany({
          where: { grant: { assignmentId: assignment.id, recipientEmail: { in: targets } }, revokedAt: null },
          data: { revokedAt: now },
        });
      }
      return issueGrantsAndEmails(tx, {
        organizationId,
        organizationName: ticket.organization.name,
        ticket,
        vendor: assignment.vendor,
        assignmentId: assignment.id,
        recipientEmails: targets,
        instructions: assignment.instructions,
        validityDays: evSettings.accessValidityDays,
      });
    });

    if (!copyOnly) {
      for (const item of issued.emailsToQueue) {
        const mail = buildVendorAssignmentEmail({
          organizationName: ticket.organization.name,
          ticketNo: ticket.ticketNo,
          subject: ticket.subject,
          description: ticket.description,
          branchName: ticket.branch.name,
          branchCode: ticket.branch.code,
          branchAddress: ticket.branch.address,
          siteContactName: ticket.branch.manager?.name,
          siteContactPhone: ticket.branch.manager?.phone,
          vendorName: assignment.vendor.name,
          serviceCategory: ticket.category?.name,
          priority: ticket.priority,
          assignedAt: assignment.assignedAt,
          resolutionDeadline: ticket.slaDueAt,
          instructions: assignment.instructions,
          accessUrl: item.accessUrl,
          validityDays: evSettings.accessValidityDays,
        });
        await enqueueTicketEmail({
          organizationId,
          ticketId,
          dedupeKey: `vendor-resend:${item.grantId}`,
          emailType: "VENDOR_ACCESS_RESENT",
          recipientEmail: item.email,
          subject: mail.subject,
          htmlBody: mail.html,
        });
      }
    }

    await AuditService.log({
      action: "TICKET_UPDATED",
      entityType: "TicketVendorAssignment",
      entityId: assignment.id,
      actorName: actor.name ?? actor.id,
      actorType: "USER",
      performedByUserId: actor.id,
      organizationId,
      ticketId,
      detail: { action: copyOnly ? "COPY_VENDOR_LINK" : "RESEND_VENDOR_LINK", recipients: targets },
      ipAddress,
    });

    if (copyOnly) {
      return {
        copied: true,
        recipientEmail: targets[0],
        accessUrl: issued.emailsToQueue[0]?.accessUrl,
        expiresAt: issued.expiresAt,
      };
    }
    return { resent: true, expiresAt };
  }

  async convertTicket(
    actor: JWTPayload,
    ticketId: string,
    raw: {
      operation: "CONVERT_TO_INTERNAL" | "CONVERT_TO_CUSTOMER" | "ASSIGN_TO_VENDOR" | "RETURN_TO_INTERNAL" | "CHANGE_CUSTOMER" | "REMOVE_VENDOR";
      reason: string;
      customerId?: string;
      vendorId?: string;
      recipientEmails?: string[];
      instructions?: string;
    },
    ipAddress?: string,
  ) {
    const organizationId = requireOrganizationId(actor.organizationId);
    await fetchAndAuthorizeTicket(ticketId, actor);
    const reason = raw.reason?.trim();
    if (!reason || reason.length < 3) {
      throw new AppError("Conversion reason is required (minimum 3 characters)", 400);
    }

    const ticket = await prisma.ticket.findFirst({
      where: { id: ticketId, organizationId, deletedAt: null },
      select: { id: true, status: true, channel: true, fulfillmentType: true, customerId: true },
    });
    if (!ticket) throw new AppError("Ticket not found", 404);
    if (ticket.status === "CLOSED") {
      throw new AppError("Closed tickets must be reopened before conversion", 400);
    }

    if (raw.operation === "CONVERT_TO_CUSTOMER" || raw.operation === "CHANGE_CUSTOMER") {
      const organization = await prisma.organization.findUnique({
        where: { id: organizationId },
        select: { settings: true },
      });
      if (!parseTicketRules(organization?.settings).customerEnabled) {
        throw new AppError("Customer tickets are disabled for this organization", 403);
      }
    }

    if (raw.operation === "ASSIGN_TO_VENDOR") {
      return this.assignToExternalVendor(
        actor,
        ticketId,
        {
          vendorId: raw.vendorId,
          recipientEmails: raw.recipientEmails ?? [],
          instructions: raw.instructions ?? reason,
        },
        ipAddress,
      );
    }

    const now = new Date();
    await prisma.$transaction(async (tx: any) => {
      if (raw.operation === "RETURN_TO_INTERNAL" || raw.operation === "REMOVE_VENDOR" || raw.operation === "CONVERT_TO_INTERNAL" || raw.operation === "CONVERT_TO_CUSTOMER") {
        await tx.ticketVendorAssignment.updateMany({
          where: { ticketId, isActive: true },
          data: { isActive: false, revokedAt: now, revokedByUserId: actor.id, revokeReason: reason },
        });
        await tx.vendorAccessGrant.updateMany({
          where: { ticketId, revokedAt: null },
          data: { revokedAt: now, revokeReason: reason },
        });
        await tx.vendorAccessSession.updateMany({
          where: { grant: { ticketId }, revokedAt: null },
          data: { revokedAt: now },
        });
      }

      const updateData: Record<string, unknown> = {};
      if (raw.operation === "CONVERT_TO_INTERNAL") {
        updateData.channel = "INTERNAL";
        updateData.fulfillmentType = "INTERNAL_TEAM";
        updateData.vendorWorkStatus = null;
      } else if (raw.operation === "CONVERT_TO_CUSTOMER" || raw.operation === "CHANGE_CUSTOMER") {
        if (!raw.customerId) throw new AppError("Customer is required", 400);
        updateData.channel = "EXTERNAL";
        updateData.customerId = raw.customerId;
        if (raw.operation === "CONVERT_TO_CUSTOMER") {
          updateData.fulfillmentType = "INTERNAL_TEAM";
          updateData.vendorWorkStatus = null;
        }
      } else if (raw.operation === "RETURN_TO_INTERNAL" || raw.operation === "REMOVE_VENDOR") {
        // Preserves ticket.customerId and ticket.channel!
        updateData.fulfillmentType = "INTERNAL_TEAM";
        updateData.vendorWorkStatus = null;
        updateData.pendingClosureValidation = false;
      }

      await tx.ticket.update({ where: { id: ticketId }, data: updateData });
      await tx.ticketStatusHistory.create({
        data: {
          ticketId,
          fromStatus: ticket.status,
          toStatus: ticket.status,
          actorId: actor.id,
          actorName: actor.name ?? actor.id,
          actorType: "USER",
          note: `Ticket conversion (${raw.operation}): ${reason}`,
        },
      });
    });

    await AuditService.log({
      action: "TICKET_UPDATED",
      entityType: "Ticket",
      entityId: ticketId,
      actorName: actor.name ?? actor.id,
      actorType: "USER",
      performedByUserId: actor.id,
      organizationId,
      ticketId,
      detail: { operation: raw.operation, reason, customerId: raw.customerId },
      ipAddress,
    });

    return { converted: true, operation: raw.operation };
  }
}

export const ticketVendorService = new TicketVendorService();
