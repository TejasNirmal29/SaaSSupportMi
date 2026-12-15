import crypto from "node:crypto";
import { notifyTicketEvent } from "@/modules/notifications/service.mts";
import {
  AuditAction,
  TicketStatus,
} from "@prisma/client.ts";
import { AppError } from "@/middlewares/error.middleware.mts";
import AuditService from "@/utils/audit.service.mts";
import { prisma } from "@/lib/prisma.mts";
import { requireOrganizationId, assertFeature } from "@/lib/planLimits.mts";
import { assertUserBelongsToBranch } from "@/lib/ticketAccess.mts";
import ticketRepository from "../repository.mts";
import { mapTicketRowToApi } from "../interface.mts";
import type { ITicket } from "../interface.mts";
import type { AssignTechnicianDtoType } from "../dto.mts";
import type { JWTPayload } from "@/lib/jwt.mts";
import {
  collectAssigneeIdsFromAssignDto,
  fetchAndAuthorizeTicket,
  resolveActorType,
  sanitizeTicketForRole,
} from "./ticket-shared.mts";

export async function assignTechnician(
  id: string,
  dto: AssignTechnicianDtoType,
  actor: JWTPayload,
  ip?: string,
): Promise<ITicket> {
  const organizationId = requireOrganizationId(actor.organizationId);
  await assertFeature(organizationId, "assignAgents");
  const ticket = await fetchAndAuthorizeTicket(id, actor);
  if (ticket.status === TicketStatus.CLOSED)
    throw new AppError("Cannot assign a user to a closed ticket", 422);

  const assigneeIds = collectAssigneeIdsFromAssignDto(dto);

  if (assigneeIds.length === 0) {
    throw new AppError("At least one assignee must be provided", 422);
  }

  const existingAssigneeIds = new Set(
    ticket.ticketAssignments.map((a) => a.assigneeId),
  );

  const newAssigneeIds = assigneeIds.filter(
    (assigneeId) => !existingAssigneeIds.has(assigneeId),
  );

  if (newAssigneeIds.length === 0) {
    throw new AppError("All provided users are already assigned", 422);
  }

  const newAssignees = await prisma.user.findMany({
    where: {
      id: { in: newAssigneeIds },
      isActive: true,
      organizationId,
    },
    select: { id: true, name: true, email: true },
  });
  if (newAssignees.length !== newAssigneeIds.length) {
    throw new AppError("One or more users not found or inactive", 404);
  }
  if (ticket.branchId) {
    const branch = await prisma.branch.findFirst({
      where: { id: ticket.branchId, organizationId, isActive: true },
      select: { id: true },
    });
    if (!branch) {
      throw new AppError("Tickets in inactive branches cannot be reassigned", 409);
    }
    await Promise.all(
      newAssigneeIds.map((assigneeId) =>
        assertUserBelongsToBranch(assigneeId, organizationId, ticket.branchId!),
      ),
    );
  }

  const updated = await prisma.$transaction(async (tx) => {
    await tx.ticketAssignment.createMany({
      data: newAssigneeIds.map((assigneeId) => ({
        ticketId: id,
        assigneeId,
        assignedById: actor.id,
      })),
    });

    // When a single new assignee is explicitly provided, update primary assigneeId to them
    const primaryAssigneeId = newAssigneeIds.length === 1 ? newAssigneeIds[0] : (ticket.assigneeId ?? newAssigneeIds[0] ?? null);

    const result = await tx.ticket.update({
      where: { id },
      data: { assigneeId: primaryAssigneeId, assignedById: actor.id },
      include: ticketRepository.include,
    });

    const newAssigneeNames = newAssignees.map((t) => t.name).join(", ");
    await tx.ticketStatusHistory.create({
      data: {
        ticketId: id,
        fromStatus: ticket.status,
        toStatus: ticket.status,
        actorId: actor.id,
        actorName: actor.name,
        actorType: resolveActorType(actor),
        note: `New assignee(s) "${newAssigneeNames}" added to ticket`,
      },
    });

    await notifyTicketEvent(tx, { ticketId: id, organizationId, event: "assigned",
      eventId: crypto.randomUUID(), actorId: actor.id, customerEmail: true, userIds: newAssigneeIds });
    return result;
  });

  void AuditService.log({
    action: AuditAction.USER_ASSIGNED,
    entityType: "Ticket",
    entityId: id,
    actorName: actor.name,
    actorType: resolveActorType(actor),
    ticketId: id,
    detail: {
      newAssigneeIds,
      newAssigneeNames: newAssignees.map((t) => t.name),
      existingAssigneeCount: ticket.ticketAssignments.length,
    },
    ipAddress: ip,
  }).catch((err) => console.error("[audit] assignTechnician failed:", err));

  return sanitizeTicketForRole(
    mapTicketRowToApi(updated as unknown as Record<string, unknown>),
    actor,
  );
}

export async function removeTechnician(
  id: string,
  dto: AssignTechnicianDtoType,
  actor: JWTPayload,
  ip?: string,
): Promise<ITicket> {
  const organizationId = requireOrganizationId(actor.organizationId);
  await assertFeature(organizationId, "assignAgents");
  const ticket = await fetchAndAuthorizeTicket(id, actor);
  if (ticket.status === TicketStatus.CLOSED)
    throw new AppError("Cannot remove a user from a closed ticket", 422);

  const assigneeIdsToRemove = collectAssigneeIdsFromAssignDto(dto);

  if (assigneeIdsToRemove.length === 0) {
    throw new AppError("At least one assignee must be specified", 422);
  }

  const assignmentIds = ticket.ticketAssignments
    .filter((a) => assigneeIdsToRemove.includes(a.assigneeId))
    .map((a) => a.id);

  if (assignmentIds.length === 0) {
    throw new AppError("None of the specified users are assigned", 404);
  }

  if (assignmentIds.length >= ticket.ticketAssignments.length) {
    throw new AppError(
      "Cannot remove all assignees from a ticket. Keep at least one assigned.",
      422,
    );
  }

  const removedAssignees = await prisma.user.findMany({
    where: {
      id: { in: assigneeIdsToRemove },
      organizationId,
    },
    select: { id: true, name: true, email: true },
  });

  const updated = await prisma.$transaction(async (tx) => {
    await tx.ticketAssignment.deleteMany({
      where: { id: { in: assignmentIds } },
    });

    const remaining = await tx.ticketAssignment.findMany({
      where: { ticketId: id },
      orderBy: { assignedAt: "asc" },
      select: { assigneeId: true },
      take: 1,
    });

    const result = await tx.ticket.update({
      where: { id },
      data: { assigneeId: remaining[0]?.assigneeId ?? null },
      include: ticketRepository.include,
    });

    const removedNames = removedAssignees.map((t) => t.name).join(", ");
    await tx.ticketStatusHistory.create({
      data: {
        ticketId: id,
        fromStatus: ticket.status,
        toStatus: ticket.status,
        actorId: actor.id,
        actorName: actor.name,
        actorType: resolveActorType(actor),
        note: `Assignee(s) "${removedNames}" removed from ticket`,
      },
    });

    await notifyTicketEvent(tx, { ticketId: id, organizationId, event: "unassigned",
      eventId: crypto.randomUUID(), actorId: actor.id, customerEmail: true,
      userIds: ticket.ticketAssignments.filter((a) => assignmentIds.includes(a.id)).map((a) => a.assigneeId) });
    return result;
  });

  void AuditService.log({
    action: AuditAction.USER_ASSIGNED,
    entityType: "Ticket",
    entityId: id,
    actorName: actor.name,
    actorType: resolveActorType(actor),
    ticketId: id,
    detail: {
      removedAssigneeIds: assigneeIdsToRemove,
      removedAssigneeNames: removedAssignees.map((t) => t.name),
    },
    ipAddress: ip,
  }).catch((err) => console.error("[audit] removeTechnician failed:", err));

  return sanitizeTicketForRole(
    mapTicketRowToApi(updated as unknown as Record<string, unknown>),
    actor,
  );
}
