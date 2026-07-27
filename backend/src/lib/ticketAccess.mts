import type { Prisma, TicketVisibility } from "@prisma/client.ts";
import type { JWTPayload } from "@/lib/jwt.mts";
import { requireOrganizationId } from "@/lib/planLimits.mts";
import {
  defaultTicketVisibilityForRole,
  isOrgAdmin,
  isPlatformSuperAdmin,
} from "@/lib/permissions.mts";

export type TicketAccessContext = {
  organizationId: string;
  userId: string;
  visibility: TicketVisibility;
  departmentId: string | null;
};

export function resolveTicketVisibility(actor: JWTPayload): TicketVisibility {
  if (isPlatformSuperAdmin(actor.role)) return "ORGANIZATION";
  if (actor.isSystemAdmin || isOrgAdmin(actor.role)) {
    return actor.ticketVisibility ?? "ORGANIZATION";
  }
  return (
    actor.ticketVisibility ??
    defaultTicketVisibilityForRole(actor.role, actor.isSystemAdmin)
  );
}

/**
 * Prisma where-fragment for ticket lists/stats.
 * Always includes organizationId. Visibility further restricts rows.
 */
export function buildTicketAccessWhere(
  actor: JWTPayload,
  extras?: {
    departmentId?: string | null;
  },
): Prisma.TicketWhereInput {
  const organizationId = requireOrganizationId(actor.organizationId);
  const visibility = resolveTicketVisibility(actor);
  const base: Prisma.TicketWhereInput = { organizationId };

  switch (visibility) {
    case "ORGANIZATION":
      return base;
    case "OWN":
      return {
        ...base,
        OR: [
          { createdByUserId: actor.id },
          { assigneeId: actor.id },
          { ticketAssignments: { some: { assigneeId: actor.id } } },
        ],
      };
    case "ASSIGNED":
      return {
        ...base,
        OR: [
          { createdByUserId: actor.id },
          { assigneeId: actor.id },
          { ticketAssignments: { some: { assigneeId: actor.id } } },
        ],
      };
    case "DEPARTMENT": {
      const departmentId = extras?.departmentId ?? null;
      return {
        ...base,
        OR: [
          { createdByUserId: actor.id },
          { assigneeId: actor.id },
          { ticketAssignments: { some: { assigneeId: actor.id } } },
          ...(departmentId ? [{ departmentId }] : []),
        ],
      };
    }
    default:
      return {
        ...base,
        OR: [
          { createdByUserId: actor.id },
          { assigneeId: actor.id },
          { ticketAssignments: { some: { assigneeId: actor.id } } },
        ],
      };
  }
}

export function ticketMatchesVisibility(
  ticket: {
    organizationId?: string | null;
    createdByUserId?: string | null;
    assigneeId?: string | null;
    departmentId?: string | null;
    ticketAssignments?: { assigneeId?: string; technicianId?: string }[];
  },
  actor: JWTPayload,
  extras?: {
    departmentId?: string | null;
  },
): boolean {
  const orgId = requireOrganizationId(actor.organizationId);
  if (ticket.organizationId && ticket.organizationId !== orgId) return false;

  const visibility = resolveTicketVisibility(actor);
  if (visibility === "ORGANIZATION") return true;

  const isOwner = ticket.createdByUserId === actor.id;
  const isAssignee =
    ticket.assigneeId === actor.id ||
    (ticket.ticketAssignments ?? []).some(
      (a) => a.assigneeId === actor.id || a.technicianId === actor.id,
    );

  if (isOwner || isAssignee) return true;

  if (visibility === "OWN" || visibility === "ASSIGNED") return false;

  if (visibility === "DEPARTMENT") {
    return Boolean(
      extras?.departmentId && ticket.departmentId === extras.departmentId,
    );
  }
  return false;
}
