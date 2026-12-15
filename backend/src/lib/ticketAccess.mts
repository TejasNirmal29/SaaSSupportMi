import type { Prisma, TicketVisibility } from "@prisma/client.ts";
import type { JWTPayload } from "@/lib/jwt.mts";
import { prisma } from "@/lib/prisma.mts";
import { requireOrganizationId } from "@/lib/planLimits.mts";
import { AppError } from "@/middlewares/error.middleware.mts";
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
    { requestedByUserId: actorId },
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

/** Active branch memberships for a tenant user, with the legacy primary field
 * included during the membership-table rollout. */
export async function getActorBranchIds(actor: JWTPayload): Promise<string[]> {
  const organizationId = requireOrganizationId(actor.organizationId);
  const user = await prisma.user.findFirst({
    where: { id: actor.id, organizationId, isActive: true },
    select: {
      branchId: true,
      branch: { select: { id: true, isActive: true, organizationId: true } },
      branchMemberships: {
        where: { branch: { organizationId, isActive: true } },
        select: { branchId: true },
      },
    },
  });
  if (!user) return [];
  return [
    ...new Set([
      ...user.branchMemberships.map((membership) => membership.branchId),
      ...(user.branch?.isActive && user.branch.organizationId === organizationId
        ? [user.branchId!]
        : []),
    ]),
  ];
}

export async function assertActorCanUseBranch(
  actor: JWTPayload,
  branchId: string,
): Promise<void> {
  if (resolveTicketVisibility(actor) !== "BRANCH") return;
  const branchIds = await getActorBranchIds(actor);
  if (!branchIds.includes(branchId)) {
    throw new AppError("You do not have access to this branch", 403);
  }
}

export async function assertUserBelongsToBranch(
  userId: string,
  organizationId: string,
  branchId: string,
): Promise<void> {
  const user = await prisma.user.findFirst({
    where: {
      id: userId,
      organizationId,
      isActive: true,
      OR: [
        { branchId },
        { branchMemberships: { some: { branchId } } },
      ],
    },
    select: { id: true },
  });
  if (!user) {
    throw new AppError(
      "Assignee must be active and assigned to the selected ticket branch. Update Branch Access under Agents.",
      422,
    );
  }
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
        // BRANCH is a hard data boundary. Ownership or assignment must not
        // expose a ticket from a branch the user is not a member of.
        branchId: { in: branchIds },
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
    requestedByUserId?: string | null;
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
  if (visibility === "BRANCH") {
    return Boolean(ticket.branchId && resolveBranchIds(extras).includes(ticket.branchId));
  }

  const isOwner = ticket.createdByUserId === actor.id || ticket.requestedByUserId === actor.id;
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
