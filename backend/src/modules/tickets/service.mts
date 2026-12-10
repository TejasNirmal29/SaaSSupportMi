// src/modules/tickets/service.mts
import { AuditAction, TicketStatus } from "@prisma/client.ts";
import { AppError } from "@/middlewares/error.middleware.mts";
import AuditService from "@/utils/audit.service.mts";
import { prisma } from "@/lib/prisma.mts";
import ticketRepository from "./repository.mts";
import { mapTicketRowToApi } from "./interface.mts";
import type { ITicket, PaginatedTickets } from "./interface.mts";
import type {
  CreateTicketDtoType,
  UpdateTicketDtoType,
  AssignTechnicianDtoType,
  UpdateStatusDtoType,
  CloseTicketDtoType,
  TicketListQueryDtoType,
  CreateCommentDtoType,
} from "./dto.mts";
import type { JWTPayload } from "@/lib/jwt.mts";
import { requireOrganizationId, hasFeature, decrementStorageUsed } from "@/lib/planLimits.mts";
import { BASE_DIR } from "@/middlewares/upload.mts";
import fs from "fs";
import path from "path";
import {
  assertActorCanUseBranch,
  assertUserBelongsToBranch,
  buildTicketAccessWhere,
  getActorBranchIds,
} from "@/lib/ticketAccess.mts";
import {
  computeSlaDueAt,
  parseTicketOrgSettings,
} from "@/lib/ticket-settings.mts";
import {
  fetchAndAuthorizeTicket,
  resolveActorType,
  sanitizePaginatedTicketsForRole,
  sanitizeTicketForRole,
} from "./services/ticket-shared.mts";
import * as createModule from "./services/ticket-create.mts";
import * as assignmentModule from "./services/ticket-assignment.mts";
import * as statusModule from "./services/ticket-status.mts";
import * as commentsModule from "./services/ticket-comments.mts";
import * as attachmentsModule from "./services/ticket-attachments.mts";

async function loadActorStructureExtras(actor: JWTPayload) {
  const actorBranchIds = await getActorBranchIds(actor);
  const user = await prisma.user.findFirst({
    where: { id: actor.id, organizationId: actor.organizationId },
    select: {
      departmentId: true,
      branchId: true,
      branchMemberships: {
        where: {
          branch: {
            organizationId: actor.organizationId ?? undefined,
            isActive: true,
          },
        },
        select: { branchId: true, isPrimary: true },
      },
    },
  });
  const branchIds = actorBranchIds;
  const primary =
    user?.branchMemberships?.find((m) => m.isPrimary)?.branchId ??
    (user?.branchId && branchIds.includes(user.branchId) ? user.branchId : null) ??
    branchIds[0] ??
    null;
  return {
    departmentId: user?.departmentId ?? null,
    branchId: primary,
    branchIds,
  };
}

class TicketService {
  async createTicket(
    dto: CreateTicketDtoType,
    actor: JWTPayload,
    ip?: string,
  ): Promise<ITicket> {
    return createModule.createTicket(dto, actor, ip);
  }

  async getAllTickets(
    query: TicketListQueryDtoType,
    actor: JWTPayload,
  ): Promise<PaginatedTickets> {
    const extras = await loadActorStructureExtras(actor);
    const accessWhere = buildTicketAccessWhere(actor, extras);

    const result = await ticketRepository.findAll({
      page: query.page,
      limit: query.limit,
      organizationId: requireOrganizationId(actor.organizationId),
      accessWhere,
      status: query.status,
      priority: query.priority,
      channel: query.channel,
      fulfillmentType: query.fulfillmentType,
      vendorId: query.vendorId,
      vendorWorkStatus: query.vendorWorkStatus,
      approvalStatus: query.approvalStatus,
      pendingClosureValidation: query.pendingClosureValidation,
      categoryId: query.categoryId,
      departmentId: query.departmentId,
      customerId: query.customerId,
      branchId: query.branchId,
      technicianId: query.assigneeId ?? query.technicianId,
      search: query.search,
      fromDate: query.fromDate,
      toDate: query.toDate,
      overdue: query.overdue,
      preset: query.listPreset,
      actorUserId: actor.id,
    });

    return sanitizePaginatedTicketsForRole(result, actor);
  }

  async getTicketById(id: string, actor: JWTPayload): Promise<ITicket> {
    const ticket = await fetchAndAuthorizeTicket(id, actor);
    return sanitizeTicketForRole(ticket, actor);
  }

  async getStatusHistory(id: string, actor: JWTPayload) {
    return statusModule.getStatusHistory(id, actor);
  }

  async updateTicket(
    id: string,
    dto: UpdateTicketDtoType,
    actor: JWTPayload,
    ip?: string,
  ): Promise<ITicket> {
    const ticket = await fetchAndAuthorizeTicket(id, actor);
    if (ticket.status === TicketStatus.CLOSED)
      throw new AppError("Cannot edit a closed ticket", 422);

    const organizationId = requireOrganizationId(actor.organizationId);

    if (dto.categoryId) {
      const category = await prisma.ticketCategory.findFirst({
        where: { id: dto.categoryId, organizationId },
        select: { id: true },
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
      if (dto.branchId !== ticket.branchId) {
        const relatedUserIds = [
          ticket.requestedByUserId,
          ticket.assigneeId,
          ...ticket.ticketAssignments.map((assignment) => assignment.assigneeId),
        ].filter((id): id is string => Boolean(id));
        const uniqueRelatedUserIds = [...new Set(relatedUserIds)];
        await Promise.all(
          uniqueRelatedUserIds.map((userId) =>
            assertUserBelongsToBranch(userId, organizationId, dto.branchId!),
          ),
        );
      }
    }

    const changes: Record<string, { from: unknown; to: unknown }> = {};
    const trackable: (keyof UpdateTicketDtoType)[] = [
      "priority",
      "subject",
      "description",
      "categoryId",
      "departmentId",
      "branchId",
      "dueAt",
      "serviceLocation",
      "secondaryPhone",
    ];
    for (const key of trackable) {
      if (dto[key] !== undefined && dto[key] !== (ticket as any)[key]) {
        changes[key] = { from: (ticket as any)[key], to: dto[key] };
      }
    }
    if (!Object.keys(changes).length) return ticket;

    let slaDueAtUpdate: Date | null | undefined;
    if (dto.priority !== undefined && dto.priority !== ticket.priority) {
      const slaEnabled = await hasFeature(organizationId, "sla");
      if (slaEnabled) {
        const org = await prisma.organization.findUnique({
          where: { id: organizationId },
          select: { settings: true },
        });
        const settings = parseTicketOrgSettings(org?.settings);
        slaDueAtUpdate = computeSlaDueAt(
          dto.priority,
          settings,
          ticket.createdAt,
        );
      } else {
        slaDueAtUpdate = null;
      }
    }

    const updated = await prisma.$transaction(async (tx) => {
      const result = await tx.ticket.update({
        where: { id },
        data: {
          ...(dto.priority !== undefined && { priority: dto.priority }),
          ...(dto.subject !== undefined && { subject: dto.subject }),
          ...(dto.description !== undefined && {
            description: dto.description,
          }),
          ...(dto.categoryId !== undefined && { categoryId: dto.categoryId }),
          ...(dto.departmentId !== undefined && {
            departmentId: dto.departmentId,
          }),
          ...(dto.branchId !== undefined && {
            branchId: dto.branchId,
          }),
          ...(dto.dueAt !== undefined && { dueAt: dto.dueAt }),
          ...(dto.serviceLocation !== undefined && {
            serviceLocation: dto.serviceLocation,
          }),
          ...(dto.secondaryPhone !== undefined && {
            secondaryPhone: dto.secondaryPhone,
          }),
          ...(slaDueAtUpdate !== undefined && { slaDueAt: slaDueAtUpdate }),
        },
        include: ticketRepository.include,
      });

      await tx.ticketStatusHistory.create({
        data: {
          ticketId: id,
          fromStatus: ticket.status,
          toStatus: ticket.status,
          actorId: actor.id,
          actorName: actor.name,
          actorType: resolveActorType(actor),
          note: `Fields updated: ${Object.keys(changes).join(", ")}`,
        },
      });

      return result;
    });

    void AuditService.log({
      action: AuditAction.TICKET_UPDATED,
      entityType: "Ticket",
      entityId: id,
      actorName: actor.name,
      actorType: resolveActorType(actor),
      ticketId: id,
      detail: { changes },
      ipAddress: ip,
    }).catch((err) => console.error("[audit] updateTicket failed:", err));

    return sanitizeTicketForRole(
      mapTicketRowToApi(updated as unknown as Record<string, unknown>),
      actor,
    );
  }

  async assignTechnician(
    id: string,
    dto: AssignTechnicianDtoType,
    actor: JWTPayload,
    ip?: string,
  ): Promise<ITicket> {
    return assignmentModule.assignTechnician(id, dto, actor, ip);
  }

  async removeTechnician(
    id: string,
    dto: AssignTechnicianDtoType,
    actor: JWTPayload,
    ip?: string,
  ): Promise<ITicket> {
    return assignmentModule.removeTechnician(id, dto, actor, ip);
  }

  async updateStatus(
    id: string,
    dto: UpdateStatusDtoType,
    actor: JWTPayload,
    ip?: string,
  ): Promise<ITicket> {
    return statusModule.updateStatus(id, dto, actor, ip);
  }

  async closeTicket(
    id: string,
    dto: CloseTicketDtoType,
    actor: JWTPayload,
    ip?: string,
  ): Promise<ITicket> {
    return statusModule.closeTicket(id, dto, actor, ip);
  }

  async deleteTicket(
    id: string,
    actor: JWTPayload,
    ip?: string,
    reason?: string,
  ): Promise<void> {
    if (!actor.isSystemAdmin) {
      throw new AppError("Only system admin can delete tickets", 403);
    }

    const ticket = await fetchAndAuthorizeTicket(id, actor);

    let reclaimBytes = 0;
    const proofs = ticket.proofPhotoUrls ?? [];
    for (const rel of proofs) {
      try {
        reclaimBytes += fs.statSync(
          path.join(BASE_DIR, String(rel).replace(/\//g, path.sep)),
        ).size;
      } catch {
        /* missing file */
      }
    }
    const attachments = await prisma.ticketAttachment.findMany({
      where: { ticketId: id },
      select: { fileUrl: true },
    });
    for (const att of attachments) {
      try {
        reclaimBytes += fs.statSync(
          path.join(BASE_DIR, att.fileUrl.replace(/\//g, path.sep)),
        ).size;
      } catch {
        /* missing file */
      }
    }

    await ticketRepository.delete(id, actor.id, reason);

    if (reclaimBytes > 0 && ticket.organizationId) {
      void decrementStorageUsed(ticket.organizationId, reclaimBytes).catch(
        (err) =>
          console.error("[storage] deleteTicket reclaim failed:", err),
      );
    }

    void AuditService.log({
      action: AuditAction.TICKET_DELETED,
      entityType: "Ticket",
      entityId: id,
      actorName: actor.name,
      actorType: resolveActorType(actor),
      ticketId: id,
      detail: {
        deleted: true,
        soft: true,
        ticketNo: ticket.ticketNo,
        reason: reason ?? null,
        storageReclaimedBytes: reclaimBytes,
      },
      ipAddress: ip,
    }).catch((err) => console.error("[audit] deleteTicket failed:", err));
  }

  async restoreTicket(
    id: string,
    actor: JWTPayload,
    ip?: string,
  ): Promise<ITicket> {
    if (!actor.isSystemAdmin) {
      throw new AppError("Only system admin can restore tickets", 403);
    }

    const orgId = requireOrganizationId(actor.organizationId);
    const raw = await prisma.ticket.findUnique({
      where: { id },
      select: { id: true, deletedAt: true, organizationId: true, ticketNo: true },
    });
    if (!raw) throw new AppError("Ticket not found", 404);
    if (raw.organizationId !== orgId) {
      throw new AppError("You do not have access to this ticket", 403);
    }
    if (raw.deletedAt == null) {
      throw new AppError("Ticket is not deleted", 422);
    }

    const restored = await ticketRepository.restore(id, actor.id);

    void AuditService.log({
      action: AuditAction.TICKET_UPDATED,
      entityType: "Ticket",
      entityId: id,
      actorName: actor.name,
      actorType: resolveActorType(actor),
      ticketId: id,
      detail: { restored: true, ticketNo: restored.ticketNo },
      ipAddress: ip,
    }).catch((err) => console.error("[audit] restoreTicket failed:", err));

    return sanitizeTicketForRole(restored, actor);
  }

  async listComments(ticketId: string, actor: JWTPayload) {
    return commentsModule.listComments(ticketId, actor);
  }

  async createComment(
    ticketId: string,
    dto: CreateCommentDtoType,
    actor: JWTPayload,
  ) {
    return commentsModule.createComment(ticketId, dto, actor);
  }

  async listAttachments(ticketId: string, actor: JWTPayload) {
    return attachmentsModule.listAttachments(ticketId, actor);
  }

  async createAttachment(
    ticketId: string,
    actor: JWTPayload,
    file: {
      fileName: string;
      fileUrl: string;
      mimeType?: string | null;
    },
  ) {
    return attachmentsModule.createAttachment(ticketId, actor, file);
  }

  async exportAllTickets(
    query: Omit<TicketListQueryDtoType, "page" | "limit">,
    actor: JWTPayload,
  ): Promise<ITicket[]> {
    const extras = await loadActorStructureExtras(actor);
    const accessWhere = buildTicketAccessWhere(actor, extras);

    const result = await ticketRepository.findAll({
      page: 1,
      limit: 10_000,
      organizationId: requireOrganizationId(actor.organizationId),
      accessWhere,
      status: query.status,
      priority: query.priority,
      channel: query.channel,
      fulfillmentType: query.fulfillmentType,
      vendorId: query.vendorId,
      vendorWorkStatus: query.vendorWorkStatus,
      approvalStatus: query.approvalStatus,
      pendingClosureValidation: query.pendingClosureValidation,
      categoryId: query.categoryId,
      departmentId: query.departmentId,
      customerId: query.customerId,
      branchId: query.branchId,
      technicianId: query.assigneeId ?? query.technicianId,
      search: query.search,
      fromDate: query.fromDate,
      toDate: query.toDate,
      overdue: query.overdue,
      preset: query.listPreset,
      actorUserId: actor.id,
    });

    return sanitizePaginatedTicketsForRole(result, actor).data;
  }
}
export default new TicketService();
