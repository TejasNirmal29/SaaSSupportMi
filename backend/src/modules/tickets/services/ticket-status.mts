import { notifyTicketEvent } from "@/modules/notifications/service.mts";
import {
  AuditAction,
  TicketStatus,
  Role,
} from "@prisma/client.ts";
import { AppError } from "@/middlewares/error.middleware.mts";
import AuditService from "@/utils/audit.service.mts";
import { prisma } from "@/lib/prisma.mts";
import ticketRepository from "../repository.mts";
import { mapTicketRowToApi } from "../interface.mts";
import type { ITicket, ITicketStatusHistory } from "../interface.mts";
import type { CloseTicketDtoType, UpdateStatusDtoType } from "../dto.mts";
import type { JWTPayload } from "@/lib/jwt.mts";
import {
  assertValidTransition,
  fetchAndAuthorizeTicket,
  resolveActorType,
  sanitizeTicketForRole,
} from "./ticket-shared.mts";
import { sanitizeProofPhotoUrls } from "@/lib/uploadPaths.mts";

export async function getStatusHistory(
  id: string,
  actor: JWTPayload,
): Promise<ITicketStatusHistory[]> {
  await fetchAndAuthorizeTicket(id, actor);
  return ticketRepository.getStatusHistory(id);
}

export async function updateStatus(
  id: string,
  dto: UpdateStatusDtoType,
  actor: JWTPayload,
  ip?: string,
): Promise<ITicket> {
  const ticket = await fetchAndAuthorizeTicket(id, actor);
  assertValidTransition(ticket.status, dto.status);

  const safeNewProofs = sanitizeProofPhotoUrls(dto.proofPhotoUrls);
  const updated = await prisma.$transaction(async (tx) => {
    const merged = safeNewProofs.length
      ? Array.from(
          new Set([...(ticket.proofPhotoUrls ?? []), ...safeNewProofs]),
        )
      : ticket.proofPhotoUrls;

    const result = await tx.ticket.update({
      where: { id },
      data: {
        status: dto.status,
        proofPhotoUrls: merged,
        ...(ticket.firstRespondedAt == null && { firstRespondedAt: new Date() }),
      },
      include: ticketRepository.include,
    });

    const history = await tx.ticketStatusHistory.create({
      data: {
        ticketId: id,
        fromStatus: ticket.status,
        toStatus: dto.status,
        actorId: actor.id,
        actorName: actor.name,
        actorType: resolveActorType(actor),
        note: dto.note ?? null,
      },
    });

    await notifyTicketEvent(tx, { ticketId: id, organizationId: ticket.organizationId,
      event: "status", eventId: history.id, actorId: actor.id, status: dto.status, customerEmail: true });

    return result;
  });

  void AuditService.log({
    action: AuditAction.TICKET_STATUS_CHANGED,
    entityType: "Ticket",
    entityId: id,
    actorName: actor.name,
    actorType: resolveActorType(actor),
    ticketId: id,
    detail: { from: ticket.status, to: dto.status, note: dto.note },
    ipAddress: ip,
  }).catch((err) => console.error("[audit] updateStatus failed:", err));

  return sanitizeTicketForRole(
    mapTicketRowToApi(updated as unknown as Record<string, unknown>),
    actor,
  );
}

export async function closeTicket(
  id: string,
  dto: CloseTicketDtoType,
  actor: JWTPayload,
  ip?: string,
): Promise<ITicket> {
  const ticket = await fetchAndAuthorizeTicket(id, actor);
  if (ticket.status === TicketStatus.CLOSED)
    throw new AppError("Ticket is already closed", 422);
  assertValidTransition(ticket.status, TicketStatus.CLOSED);

  const safeNewProofs = sanitizeProofPhotoUrls(dto.proofPhotoUrls);
  const merged = safeNewProofs.length
    ? Array.from(
        new Set([...(ticket.proofPhotoUrls ?? []), ...safeNewProofs]),
      )
    : ticket.proofPhotoUrls;

  const finalProofs = merged ?? [];
  if (
    actor.role === Role.EMPLOYEE &&
    (!finalProofs || finalProofs.length === 0)
  ) {
    throw new AppError(
      "User must upload at least one proof photo before closing the ticket",
      422,
    );
  }

  const updated = await prisma.$transaction(async (tx) => {
    const result = await tx.ticket.update({
      where: { id },
      data: {
        status: TicketStatus.CLOSED,
        resolution: dto.resolution,
        proofPhotoUrls: merged,
        closedByActorId: actor.id,
        closedByActorType: resolveActorType(actor),
        closedAt: new Date(),
      },
      include: ticketRepository.include,
    });

    const history = await tx.ticketStatusHistory.create({
      data: {
        ticketId: id,
        fromStatus: ticket.status,
        toStatus: TicketStatus.CLOSED,
        actorId: actor.id,
        actorName: actor.name,
        actorType: resolveActorType(actor),
        note: dto.note ?? "Ticket closed",
      },
    });

    await notifyTicketEvent(tx, { ticketId: id, organizationId: ticket.organizationId,
      event: "closed", eventId: history.id, actorId: actor.id, customerEmail: true, message: dto.resolution });
    const now = new Date();
    await tx.ticketVendorAssignment.updateMany({
      where: { ticketId: id, isActive: true },
      data: { isActive: false, revokedAt: now, revokedByUserId: actor.id, revokeReason: "Ticket closed" },
    });
    await tx.vendorAccessGrant.updateMany({
      where: { ticketId: id, revokedAt: null },
      data: { revokedAt: now, revokeReason: "Ticket closed" },
    });
    await tx.vendorAccessSession.updateMany({
      where: { grant: { ticketId: id }, revokedAt: null },
      data: { revokedAt: now },
    });

    return result;
  });

  void AuditService.log({
    action: AuditAction.TICKET_CLOSED,
    entityType: "Ticket",
    entityId: id,
    actorName: actor.name,
    actorType: resolveActorType(actor),
    ticketId: id,
    detail: { resolution: dto.resolution, closedByRole: actor.role },
    ipAddress: ip,
  }).catch((err) => console.error("[audit] closeTicket failed:", err));

  return sanitizeTicketForRole(
    mapTicketRowToApi(updated as unknown as Record<string, unknown>),
    actor,
  );
}
