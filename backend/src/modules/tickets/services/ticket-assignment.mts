import {
  AuditAction,
  NotificationType,
  TicketStatus,
} from "@prisma/client.ts";
import { AppError } from "@/middlewares/error.middleware.mts";
import AuditService from "@/utils/audit.service.mts";
import MailService from "@/utils/mailer.mts";
import { prisma } from "@/lib/prisma.mts";
import { requireOrganizationId, assertFeature, hasFeature } from "@/lib/planLimits.mts";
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
  sendTechNotification,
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

  void Promise.all(
    newAssigneeIds.map((assigneeId) =>
      sendTechNotification(assigneeId, organizationId, {
        type: NotificationType.USER_ASSIGNED,
        title: "New Ticket Assigned",
        body: `Ticket ${updated.ticketNo} — "${updated.subject}" has been assigned to you.`,
        entityType: "Ticket",
        entityId: id,
      }).catch((err) =>
        console.error("[notify] assignTechnician tech failed:", err),
      ),
    ),
  ).catch((err) =>
    console.error("[notify] assignTechnician tech batch failed:", err),
  );

  const assigneeNames = newAssignees.map((t) => t.name).join(", ");
  if (await hasFeature(organizationId, "emailNotifications")) {
    const org = await prisma.organization.findUnique({
      where: { id: organizationId },
      select: { slug: true },
    });
    const isReassignment = existingAssigneeIds.size > 0 || !!ticket.assigneeId;
    if (ticket.customer) {
      void MailService.sendUserAssigned([ticket.customer.pocEmail], {
        ticketNo: ticket.ticketNo,
        subject: ticket.subject,
        companyName: ticket.customer.companyName,
        serviceName: ticket.category?.name ?? null,
        technicianName: assigneeNames,
        isReassignment,
        orgSlug: org?.slug,
      }).catch((err) =>
        console.error("[mail] assignTechnician customer failed:", err),
      );
    }

    const assigneeEmails = newAssignees.map((t) => t.email).filter(Boolean);
    if (assigneeEmails.length > 0) {
      void MailService.sendUserAssigned(assigneeEmails, {
        ticketNo: ticket.ticketNo,
        subject: ticket.subject,
        companyName: ticket.customer?.companyName ?? null,
        serviceName: ticket.category?.name ?? null,
        technicianName: "You",
        isReassignment,
        orgSlug: org?.slug,
      }).catch((err) =>
        console.error("[mail] assignTechnician technician failed:", err),
      );
    }
  }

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

  void Promise.all(
    assigneeIdsToRemove.map((assigneeId) =>
      sendTechNotification(assigneeId, organizationId, {
        type: NotificationType.USER_ASSIGNED,
        title: "Removed from Ticket",
        body: `You have been removed from Ticket ${updated.ticketNo} — "${updated.subject}".`,
        entityType: "Ticket",
        entityId: id,
      }).catch((err) =>
        console.error("[notify] removeTechnician tech failed:", err),
      ),
    ),
  ).catch((err) =>
    console.error("[notify] removeTechnician tech batch failed:", err),
  );

  const assigneeNames = removedAssignees.map((t) => t.name).join(", ");
  if (await hasFeature(organizationId, "emailNotifications")) {
    const org = await prisma.organization.findUnique({
      where: { id: organizationId },
      select: { slug: true },
    });
    if (ticket.customer) {
      void MailService.sendUserAssigned([ticket.customer.pocEmail], {
        ticketNo: ticket.ticketNo,
        subject: ticket.subject,
        companyName: ticket.customer.companyName,
        serviceName: ticket.category?.name ?? null,
        technicianName: assigneeNames,
        isReassignment: false,
        orgSlug: org?.slug,
      }).catch((err) =>
        console.error("[mail] removeTechnician customer failed:", err),
      );
    }

    const assigneeEmails = removedAssignees.map((t) => t.email).filter(Boolean);
    if (assigneeEmails.length > 0) {
      void MailService.sendUserAssigned(assigneeEmails, {
        ticketNo: ticket.ticketNo,
        subject: ticket.subject,
        companyName: ticket.customer?.companyName ?? null,
        serviceName: ticket.category?.name ?? null,
        technicianName: "You have been removed",
        isReassignment: false,
        orgSlug: org?.slug,
      }).catch((err) =>
        console.error("[mail] removeTechnician technician failed:", err),
      );
    }
  }

  return sanitizeTicketForRole(
    mapTicketRowToApi(updated as unknown as Record<string, unknown>),
    actor,
  );
}
