import crypto from "node:crypto";
import {
  AuditAction,
  NotificationType,
  Prisma,
  TicketChannel,
  TicketStatus,
  Role,
} from "@prisma/client.ts";
import { AppError } from "@/middlewares/error.middleware.mts";
import AuditService from "@/utils/audit.service.mts";
import MailService from "@/utils/mailer.mts";
import { prisma } from "@/lib/prisma.mts";
import { generateTicketNo } from "@/utils/generateEntityNo.mts";
import ticketRepository from "../repository.mts";
import { mapTicketRowToApi } from "../interface.mts";
import type { ITicket } from "../interface.mts";
import type { CreateTicketDtoType } from "../dto.mts";
import type { JWTPayload } from "@/lib/jwt.mts";
import {
  reserveTicketSlot,
  requireOrganizationId,
  hasFeature,
  assertFeature,
} from "@/lib/planLimits.mts";
import {
  assertActorCanUseBranch,
  assertUserBelongsToBranch,
} from "@/lib/ticketAccess.mts";
import {
  computeSlaDueAt,
  parseTicketOrgSettings,
  parseTicketRules,
} from "@/lib/ticket-settings.mts";
import {
  collectAssigneeIdsFromCreateDto,
  getSuperAdminIds,
  resolveActorType,
  resolveCreateSource,
  sanitizeTicketForRole,
  sendAdminNotifications,
  sendTechNotification,
} from "./ticket-shared.mts";
import { ticketVendorService } from "./ticket-vendor.mts";

export async function createTicket(
  dto: CreateTicketDtoType,
  actor: JWTPayload,
  ip?: string,
): Promise<ITicket> {
  const organizationId = requireOrganizationId(actor.organizationId);
  const channel = dto.channel ?? TicketChannel.INTERNAL;
  if (channel === TicketChannel.EXTERNAL) {
    const organization = await prisma.organization.findUnique({
      where: { id: organizationId },
      select: { settings: true },
    });
    if (!parseTicketRules(organization?.settings).customerEnabled) {
      throw new AppError("Customer tickets are disabled for this organization", 403);
    }
  }

  let customer: {
    id: string;
    companyName: string;
    pocName: string;
    pocPhone: string;
    pocEmail: string;
  } | null = null;

  if (channel === TicketChannel.EXTERNAL) {
    if (!dto.customerId) {
      throw new AppError("customerId is required for external tickets", 422);
    }
    customer = await prisma.customer.findFirst({
      where: { id: dto.customerId, isActive: true, organizationId },
      select: {
        id: true,
        companyName: true,
        pocName: true,
        pocPhone: true,
        pocEmail: true,
      },
    });
    if (!customer) throw new AppError("Customer not found or inactive", 404);
  } else if (dto.customerId) {
    customer = await prisma.customer.findFirst({
      where: { id: dto.customerId, isActive: true, organizationId },
      select: {
        id: true,
        companyName: true,
        pocName: true,
        pocPhone: true,
        pocEmail: true,
      },
    });
    if (!customer) throw new AppError("Customer not found or inactive", 404);
  }

  const requestedByUserId =
    channel === TicketChannel.INTERNAL
      ? (dto.requestedByUserId ?? actor.id)
      : (dto.requestedByUserId ?? null);

  if (requestedByUserId) {
    const requester = await prisma.user.findFirst({
      where: { id: requestedByUserId, organizationId, isActive: true },
      select: { id: true },
    });
    if (!requester) throw new AppError("Requesting user not found or inactive", 404);
  }

  let category: { id: string; name: string } | null = null;
  if (dto.categoryId) {
    category = await prisma.ticketCategory.findFirst({
      where: { id: dto.categoryId, organizationId },
      select: { id: true, name: true },
    });
    if (!category) throw new AppError("Ticket category not found", 404);
  }

  if (dto.departmentId) {
    const dept = await prisma.department.findFirst({
      where: { id: dto.departmentId, organizationId },
      select: { id: true },
    });
    if (!dept) throw new AppError("Department not found", 404);
  }

  if (dto.branchId) {
    const branch = await prisma.branch.findFirst({
      where: { id: dto.branchId, organizationId, isActive: true },
      select: { id: true },
    });
    if (!branch) throw new AppError("Branch not found", 404);
    await assertActorCanUseBranch(actor, dto.branchId);
  }

  // Default new tickets to the creator's primary branch when none selected
  let resolvedBranchId = dto.branchId ?? null;
  if (!resolvedBranchId) {
    const creator = await prisma.user.findFirst({
      where: { id: actor.id },
      select: {
        branchId: true,
        branchMemberships: {
          where: { isPrimary: true },
          select: { branchId: true },
          take: 1,
        },
      },
    });
    resolvedBranchId =
      creator?.branchMemberships?.[0]?.branchId ?? creator?.branchId ?? null;
  }
  if (!resolvedBranchId) {
    const activeBranches = await prisma.branch.findMany({
      where: { organizationId, isActive: true },
      orderBy: { createdAt: "asc" },
      select: { id: true, code: true },
    });
    const defaultBranch =
      activeBranches.find((branch) => branch.code === "HQ") ??
      activeBranches[0] ??
      null;
    resolvedBranchId = defaultBranch?.id ?? null;
  }
  if (!resolvedBranchId) {
    throw new AppError("Create an active branch before opening tickets", 409);
  }
  const resolvedBranch = await prisma.branch.findFirst({
    where: { id: resolvedBranchId, organizationId, isActive: true },
    select: { id: true },
  });
  if (!resolvedBranch) {
    throw new AppError("Ticket branch is inactive or unavailable", 422);
  }
  if (resolvedBranchId) {
    await assertActorCanUseBranch(actor, resolvedBranchId);
  }
  if (requestedByUserId && resolvedBranchId) {
    await assertUserBelongsToBranch(requestedByUserId, organizationId, resolvedBranchId);
  }

  const isTech = actor.role === Role.EMPLOYEE;
  const explicitAssigneeIds = collectAssigneeIdsFromCreateDto(dto);
  const techsToAssign = new Set<string>(explicitAssigneeIds);
  if (isTech && techsToAssign.size === 0) techsToAssign.add(actor.id);

  const assignedById =
    techsToAssign.size > 0 && !isTech ? actor.id : null;

  if (techsToAssign.size > 0) {
    await assertFeature(organizationId, "assignAgents");
    const validAssignees = await prisma.user.findMany({
      where: {
        id: { in: Array.from(techsToAssign) },
        isActive: true,
        organizationId,
      },
      select: { id: true },
    });
    const foundIds = new Set(validAssignees.map((t) => t.id));
    const missingIds = Array.from(techsToAssign).filter(
      (id) => !foundIds.has(id),
    );
    if (missingIds.length > 0) {
      throw new AppError(
        `Assignee(s) not found or inactive: ${missingIds.join(", ")}`,
        404,
      );
    }
    if (resolvedBranchId) {
      await Promise.all(
        Array.from(techsToAssign).map((assigneeId) =>
          assertUserBelongsToBranch(assigneeId, organizationId, resolvedBranchId!),
        ),
      );
    }
  }

  const org = await prisma.organization.findUnique({
    where: { id: organizationId },
    select: { settings: true, slug: true },
  });
  const ticketSettings = parseTicketOrgSettings(org?.settings);
  const slaEnabled = await hasFeature(organizationId, "sla");
  const slaDueAt = slaEnabled
    ? computeSlaDueAt(dto.priority, ticketSettings)
    : null;

  const source = dto.source ?? resolveCreateSource(actor, channel);
  const createRequestHash = dto.createRequestKey
    ? crypto.createHash("sha256").update(JSON.stringify({ actorId: actor.id, ...dto, createRequestKey: undefined })).digest("hex")
    : null;

  let duplicateSubmission = false;
  let ticket: Awaited<ReturnType<typeof prisma.ticket.findUnique>>;
  try {
    ticket = await prisma.$transaction(
    async (tx) => {
      await reserveTicketSlot(organizationId, tx);
      const ticketNo = await generateTicketNo(tx, organizationId);

      const createdRaw = await tx.ticket.create({
        data: {
          ticketNo,
          createRequestKey: dto.createRequestKey ?? null,
          createRequestHash,
          organizationId,
          channel,
          source,
          customerId: customer?.id ?? null,
          secondaryPhone: dto.secondaryPhone ?? null,
          categoryId: category?.id ?? null,
          departmentId: dto.departmentId ?? null,
          branchId: resolvedBranchId,
          requestedByUserId,
          priority: dto.priority,
          subject: dto.subject,
          description: dto.description,
          serviceLocation: dto.serviceLocation ?? null,
          dueAt: dto.dueAt ?? null,
          createdByUserId: actor.id,
          slaDueAt,
        },
      });

      if (techsToAssign.size > 0) {
        await tx.ticketAssignment.createMany({
          data: Array.from(techsToAssign).map((assigneeId) => ({
            ticketId: createdRaw.id,
            assigneeId,
            assignedById: assignedById ?? actor.id,
          })),
        });

        const primaryAssignee = Array.from(techsToAssign)[0];
        if (primaryAssignee) {
          await tx.ticket.update({
            where: { id: createdRaw.id },
            data: { assigneeId: primaryAssignee, assignedById },
          });
        }
      }

      await tx.ticketStatusHistory.create({
        data: {
          ticketId: createdRaw.id,
          fromStatus: null,
          toStatus: TicketStatus.OPEN,
          actorId: actor.id,
          actorName: actor.name,
          actorType: resolveActorType(actor),
          note: "Ticket created",
        },
      });

      if (dto.vendorAssignment) {
        const ticketForVendor = await tx.ticket.findUnique({
          where: { id: createdRaw.id },
          include: {
            branch: { include: { manager: { select: { name: true, email: true, phone: true } } } },
            category: { select: { name: true } },
          },
        });
        if (!ticketForVendor) throw new AppError("Ticket creation failed", 500);
        await ticketVendorService.createFulfillmentForNewTicketTx(
          tx,
          actor,
          organizationId,
          ticketForVendor,
          dto.vendorAssignment,
          ip,
        );
      }

      const created = await tx.ticket.findUnique({
        where: { id: createdRaw.id },
        include: ticketRepository.include,
      });

      return created;
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  } catch (error) {
    if (!dto.createRequestKey) throw error;
    const existing = await prisma.ticket.findFirst({
      where: { organizationId, createRequestKey: dto.createRequestKey },
      include: ticketRepository.include,
    });
    if (!existing) throw error;
    if (existing.createRequestHash !== createRequestHash) {
      throw new AppError("Idempotency key was already used for a different ticket request", 409);
    }
    ticket = existing;
    duplicateSubmission = true;
  }
  if (!ticket) throw new AppError("Ticket creation failed", 500);

  if (duplicateSubmission) {
    return sanitizeTicketForRole(
      mapTicketRowToApi(ticket as unknown as Record<string, unknown>), actor,
    );
  }

  void AuditService.log({
    action: AuditAction.TICKET_CREATED,
    entityType: "Ticket",
    entityId: ticket.id,
    actorName: actor.name,
    actorType: resolveActorType(actor),
    ticketId: ticket.id,
    organizationId,
    detail: {
      ticketNo: ticket.ticketNo,
      channel,
      customerId: customer?.id ?? null,
      categoryId: category?.id ?? null,
      priority: dto.priority,
    },
    ipAddress: ip,
  }).catch((err) => console.error("[audit] createTicket failed:", err));

  void getSuperAdminIds(organizationId)
    .then((ids) =>
      sendAdminNotifications(ids, organizationId, {
        type: NotificationType.TICKET_CREATED,
        title: "New Ticket Created",
        body: `Ticket ${ticket.ticketNo} — "${ticket.subject}" raised${
          customer ? ` for ${customer.companyName}` : ""
        }.`,
        entityType: "Ticket",
        entityId: ticket.id,
      }),
    )
    .catch((err) =>
      console.error("[notify] createTicket admin failed:", err),
    );

  if (techsToAssign.size > 0) {
    void Promise.all(
      Array.from(techsToAssign).map((assigneeId) =>
        sendTechNotification(assigneeId, organizationId, {
          type: NotificationType.USER_ASSIGNED,
          title: "New Ticket Assigned",
          body: `Ticket ${ticket.ticketNo} — "${ticket.subject}" has been assigned to you.`,
          entityType: "Ticket",
          entityId: ticket.id,
        }).catch((err) =>
          console.error(
            `[notify] createTicket assignee ${assigneeId} failed:`,
            err,
          ),
        ),
      ),
    ).catch((err) =>
      console.error("[notify] createTicket tech batch failed:", err),
    );
  }

  const emailOk = customer && (await hasFeature(organizationId, "emailNotifications"));

  if (emailOk && customer) {
    void MailService.sendTicketCreated([customer.pocEmail], {
      ticketNo: ticket.ticketNo,
      subject: ticket.subject,
      priority: dto.priority,
      companyName: customer.companyName,
      serviceName: category?.name ?? null,
      createdBy: actor.name,
      pocName: customer.pocName,
      pocEmail: customer.pocEmail,
      pocPhone: customer.pocPhone,
      orgSlug: org?.slug,
    }).catch((err) =>
      console.error("[mail] createTicket customer failed:", err),
    );
  }

  const assigneeIds = emailOk ? Array.from(techsToAssign) : [];

  for (const assigneeId of assigneeIds) {
    try {
      const assignee = await prisma.user.findUnique({
        where: { id: assigneeId },
        select: { email: true, name: true },
      });

      if (!assignee?.email) {
        console.error(`[mail] assignee ${assigneeId} has no email`);
        continue;
      }

      void MailService.sendUserAssigned([assignee.email], {
        ticketNo: ticket.ticketNo,
        subject: ticket.subject,
        companyName: customer?.companyName ?? null,
        serviceName: category?.name ?? null,
        technicianName: assignee.name,
        orgSlug: org?.slug,
      }).catch((err) =>
        console.error(
          `[mail] createTicket sendUserAssigned failed for ${assignee.email}:`,
          err,
        ),
      );
    } catch (err) {
      console.error(`[mail] assignee ${assigneeId} failed:`, err);
    }
  }

  return sanitizeTicketForRole(
    mapTicketRowToApi(ticket as unknown as Record<string, unknown>),
    actor,
  );
}
