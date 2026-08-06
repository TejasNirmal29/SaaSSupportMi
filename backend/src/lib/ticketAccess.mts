import type { Prisma, TicketVisibility } from "@prisma/client.ts";
import type { JWTPayload } from "@/lib/jwt.mts";
import { requireOrganizationId } from "@/lib/planLimits.mts";
import {
  defaultTicketVisibilityForRole,
  isOrgAdmin,
  isPlatformSuperAdmin,
} from "@/lib/permissions.mts";

export type TicketAccessExtras = {
  departmentId?: string | null;
  /** Primary branch (default for new tickets) */
  branchId?: string | null;
  /** All assigned branch ids for BRANCH visibility */
  branchIds?: string[];
};

export type TicketAccessContext = {
  organizationId: string;
  userId: string;
  visibility: TicketVisibility;
  departmentId: string | null;
  branchId: string | null;
  branchIds: string[];
};

export function resolveTicketVisibility(actor: JWTPayload): TicketVisibility {
  if (isPlatformSuperAdmin(actor.role)) return "ORGANIZATION";
  if (actor.ticketVisibility) return actor.ticketVisibility;
  if (actor.isSystemAdmin || actor.orgRoleSlug === "org-owner") {
    return "ORGANIZATION";
  }
  if (isOrgAdmin(actor.role)) return "ORGANIZATION";
  return defaultTicketVisibilityForRole(actor.role, actor.isSystemAdmin);
}

function selfOrAssignedWhere(actorId: string): Prisma.TicketWhereInput[] {
  return [
    { createdByUserId: actorId },
    { assigneeId: actorId },
    { ticketAssignments: { some: { assigneeId: actorId } } },
  ];
}

function resolveBranchIds(extras?: TicketAccessExtras): string[] {
  const fromList = (extras?.branchIds ?? []).filter(Boolean);
  if (fromList.length) return [...new Set(fromList)];
  if (extras?.branchId) return [extras.branchId];
  return [];
}

/**
 * Prisma where-fragment for ticket lists/stats.
 * Always includes organizationId. Visibility further restricts rows.
 */
export function buildTicketAccessWhere(
  actor: JWTPayload,
  extras?: TicketAccessExtras,
): Prisma.TicketWhereInput {
  const organizationId = requireOrganizationId(actor.organizationId);
  const visibility = resolveTicketVisibility(actor);
  const base: Prisma.TicketWhereInput = { organizationId };
  const mine = selfOrAssignedWhere(actor.id);

  switch (visibility) {
    case "ORGANIZATION":
      return base;
    case "OWN":
    case "ASSIGNED":
      return { ...base, OR: mine };
    case "DEPARTMENT": {
      const departmentId = extras?.departmentId ?? null;
      return {
        ...base,
        OR: [...mine, ...(departmentId ? [{ departmentId }] : [])],
      };
    }
    case "BRANCH": {
      const branchIds = resolveBranchIds(extras);
      return {
        ...base,
        OR: [
          ...mine,
          ...(branchIds.length ? [{ branchId: { in: branchIds } }] : []),
        ],
      };
    }
    default:
      return { ...base, OR: mine };
  }
}

export function ticketMatchesVisibility(
  ticket: {
    organizationId?: string | null;
    createdByUserId?: string | null;
    assigneeId?: string | null;
    departmentId?: string | null;
    branchId?: string | null;
    ticketAssignments?: { assigneeId?: string; technicianId?: string }[];
  },
  actor: JWTPayload,
  extras?: TicketAccessExtras,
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

  if (visibility === "BRANCH") {
    const branchIds = resolveBranchIds(extras);
    return Boolean(ticket.branchId && branchIds.includes(ticket.branchId));
  }

  return false;
}
