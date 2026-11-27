import {
  NotificationType,
  TicketStatus,
  TicketChannel,
  TicketSource,
  Role,
  ActorType,
} from "@prisma/client.ts";
import { AppError } from "@/middlewares/error.middleware.mts";
import { prisma } from "@/lib/prisma.mts";
import { requireOrganizationId } from "@/lib/planLimits.mts";
import {
  getActorBranchIds,
  ticketMatchesVisibility,
} from "@/lib/ticketAccess.mts";
import type { TicketAccessExtras } from "@/lib/ticketAccess.mts";
import ticketRepository from "../repository.mts";
import type { ITicket, PaginatedTickets } from "../interface.mts";
import type { JWTPayload } from "@/lib/jwt.mts";
import type { AssignTechnicianDtoType, CreateTicketDtoType } from "../dto.mts";

export const ALLOWED_TRANSITIONS: Record<TicketStatus, TicketStatus[]> = {
  [TicketStatus.OPEN]: [
    TicketStatus.IN_PROGRESS,
    TicketStatus.PENDING,
    TicketStatus.CLOSED,
  ],
  [TicketStatus.IN_PROGRESS]: [
    TicketStatus.OPEN,
    TicketStatus.PENDING,
    TicketStatus.CLOSED,
  ],
  [TicketStatus.PENDING]: [
    TicketStatus.OPEN,
    TicketStatus.IN_PROGRESS,
    TicketStatus.CLOSED,
  ],
  [TicketStatus.CLOSED]: [],
};

export function assertValidTransition(from: TicketStatus, to: TicketStatus): void {
  if (!ALLOWED_TRANSITIONS[from]?.includes(to))
    throw new AppError(`Cannot transition ticket from ${from} to ${to}`, 422);
}

export function assertTicketAccess(
  ticket: ITicket & { organizationId?: string; branchId?: string | null },
  actor: JWTPayload,
  extras?: TicketAccessExtras,
): void {
  const orgId = requireOrganizationId(actor.organizationId);
  if (ticket.organizationId && ticket.organizationId !== orgId) {
    throw new AppError("You do not have access to this ticket", 403);
  }

  if (!ticketMatchesVisibility(ticket, actor, extras)) {
    throw new AppError("You do not have access to this ticket", 403);
  }
}

export function resolveActorType(_actor: JWTPayload): ActorType {
  return ActorType.USER;
}

/** Resolve default TicketSource for newly-created tickets based on actor role + channel */
export function resolveCreateSource(
  actor: JWTPayload,
  channel: TicketChannel,
): TicketSource {
  if (channel === TicketChannel.INTERNAL) return TicketSource.INTERNAL;
  if (actor.role === Role.EMPLOYEE) return TicketSource.TECH_APP;
  return TicketSource.WEB;
}

export function collectAssigneeIdsFromCreateDto(dto: CreateTicketDtoType): string[] {
  const ids = new Set<string>();
  const single = dto.assigneeId ?? dto.technicianId;
  if (single) ids.add(single);
  if (dto.assigneeIds?.length) {
    dto.assigneeIds.forEach((id) => ids.add(id));
  }
  if (dto.technicianIds?.length) {
    dto.technicianIds.forEach((id) => ids.add(id));
  }
  return Array.from(ids);
}

export function collectAssigneeIdsFromAssignDto(
  dto: AssignTechnicianDtoType,
): string[] {
  if (dto.assigneeIds?.length) return dto.assigneeIds;
  if (dto.assigneeId) return [dto.assigneeId];
  if (dto.technicianIds?.length) return dto.technicianIds;
  if (dto.technicianId) return [dto.technicianId];
  return [];
}

export function sanitizeTicketForRole(ticket: ITicket, actor: JWTPayload): ITicket {
  if (actor.role !== "EMPLOYEE" || !ticket.customer) return ticket;

  return {
    ...ticket,
    customer: {
      id: ticket.customer.id,
      companyName: ticket.customer.companyName,
      gmapLink: ticket.customer.gmapLink,
    } as ITicket["customer"],
  };
}

export function sanitizePaginatedTicketsForRole(
  result: PaginatedTickets,
  actor: JWTPayload,
): PaginatedTickets {
  if (actor.role !== "EMPLOYEE") return result;

  return {
    ...result,
    data: result.data.map((ticket) => sanitizeTicketForRole(ticket, actor)),
  };
}

export async function getSuperAdminIds(organizationId: string): Promise<string[]> {
  const admins = await prisma.user.findMany({
    where: { role: Role.ORG_ADMIN, isActive: true, organizationId },
    select: { id: true },
  });
  return admins.map((a) => a.id);
}

export async function sendAdminNotifications(
  recipientIds: string[],
  organizationId: string,
  payload: {
    type: NotificationType;
    title: string;
    body: string;
    entityType: string;
    entityId: string;
  },
): Promise<void> {
  if (!recipientIds.length) return;
  await prisma.notification.createMany({
    data: recipientIds.map((recipientId) => ({
      ...payload,
      recipientId,
      organizationId,
    })),
  });
}

export async function sendTechNotification(
  assigneeId: string,
  organizationId: string,
  payload: {
    type: NotificationType;
    title: string;
    body: string;
    entityType: string;
    entityId: string;
  },
): Promise<void> {
  await prisma.notification.create({
    data: { ...payload, recipientId: assigneeId, organizationId },
  });
}

export async function fetchAndAuthorizeTicket(
  id: string,
  actor: JWTPayload,
): Promise<ITicket> {
  const ticket = await ticketRepository.findById(id);
  if (!ticket) throw new AppError("Ticket not found", 404);
  const [user, branchIds] = await Promise.all([
    prisma.user.findFirst({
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
    }),
    getActorBranchIds(actor),
  ]);
  const primary =
    user?.branchMemberships?.find((m) => m.isPrimary)?.branchId ??
    (user?.branchId && branchIds.includes(user.branchId) ? user.branchId : null) ??
    branchIds[0] ??
    null;
  assertTicketAccess(ticket, actor, {
    departmentId: user?.departmentId ?? null,
    branchId: primary,
    branchIds,
  });
  return ticket;
}
