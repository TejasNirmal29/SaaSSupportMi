import { prisma } from "@/lib/prisma.mts";
import type { AuditLogListQueryDtoType } from "./dto.mts";
import type { PaginatedAuditLogs } from "./interface.mts";
import type { Prisma } from "@prisma/client.ts";
import { AuditAction, ActorType } from "@prisma/client.ts";
import type { JWTPayload } from "@/lib/jwt.mts";
import { requireOrganizationId } from "@/lib/planLimits.mts";
import { assertOrgOwnership } from "@/lib/orgGuard.mts";

class AuditService {
  async getAuditLogs(
    query: AuditLogListQueryDtoType,
    actor: JWTPayload,
  ): Promise<PaginatedAuditLogs> {
    const organizationId = requireOrganizationId(actor.organizationId);
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;
    const normalizedSearch = query.search?.trim();
    const upperSearch = normalizedSearch?.toUpperCase();
    const enumSearchToken = upperSearch?.replace(/\s+/g, "_");

    const isActionSearch =
      !!upperSearch &&
      Object.values(AuditAction).includes(upperSearch as AuditAction);
    const isActorTypeSearch =
      !!upperSearch &&
      Object.values(ActorType).includes(upperSearch as ActorType);

    const matchingActions = enumSearchToken
      ? Object.values(AuditAction).filter((value) =>
          value.includes(enumSearchToken),
        )
      : [];

    const matchingActorTypes = enumSearchToken
      ? Object.values(ActorType).filter((value) =>
          value.includes(enumSearchToken),
        )
      : [];

    const phraseFilters: Prisma.AuditLogWhereInput[] = [];
    if (normalizedSearch) {
      const lower = normalizedSearch.toLowerCase();
      if (lower.includes("password")) {
        phraseFilters.push({
          detail: { path: ["action"], equals: "PASSWORD_CHANGED" },
        });
        phraseFilters.push({
          detail: { string_contains: "PASSWORD_CHANGED", mode: "insensitive" },
        });
      }
      if (lower.includes("system") && lower.includes("setting")) {
        phraseFilters.push({
          detail: { string_contains: "setting", mode: "insensitive" },
        });
        phraseFilters.push({
          entityType: { contains: "System", mode: "insensitive" },
        });
      }
    }

    let actionFilter: AuditAction | undefined;
    if (query.action) {
      const raw = String(query.action).trim();
      const token = raw.toUpperCase().replace(/\s+/g, "_");
      if (Object.values(AuditAction).includes(token as AuditAction)) {
        actionFilter = token as AuditAction;
      } else {
        const fuzzy = Object.values(AuditAction).filter((v) =>
          v.includes(token),
        );
        if (fuzzy.length === 1) actionFilter = fuzzy[0] as AuditAction;
      }
    }

    const where: Prisma.AuditLogWhereInput = {
      AND: [
        { organizationId },
        normalizedSearch
          ? {
              OR: [
                {
                  actorName: {
                    contains: normalizedSearch,
                    mode: "insensitive",
                  },
                },
                ...(isActionSearch
                  ? [{ action: { equals: upperSearch as AuditAction } }]
                  : []),
                ...(matchingActions.length > 0
                  ? [{ action: { in: matchingActions } }]
                  : []),
                ...(isActorTypeSearch
                  ? [{ actorType: { equals: upperSearch as ActorType } }]
                  : []),
                ...(matchingActorTypes.length > 0
                  ? [{ actorType: { in: matchingActorTypes } }]
                  : []),
                {
                  entityType: {
                    contains: normalizedSearch,
                    mode: "insensitive",
                  },
                },
                {
                  entityId: { contains: normalizedSearch, mode: "insensitive" },
                },
                {
                  ipAddress: {
                    contains: normalizedSearch,
                    mode: "insensitive",
                  },
                },
                {
                  ticketId: { contains: normalizedSearch, mode: "insensitive" },
                },
                {
                  ticket: {
                    is: {
                      ticketNo: {
                        contains: normalizedSearch,
                        mode: "insensitive",
                      },
                    },
                  },
                },
                ...phraseFilters,
              ],
            }
          : undefined,
        actionFilter ? { action: actionFilter } : undefined,
        query.entityType
          ? { entityType: { contains: query.entityType, mode: "insensitive" } }
          : undefined,
        query.actorType ? { actorType: query.actorType } : undefined,
        query.fromDate
          ? { createdAt: { gte: new Date(query.fromDate) } }
          : undefined,
        query.toDate
          ? { createdAt: { lte: new Date(query.toDate) } }
          : undefined,
      ].filter(Boolean) as Prisma.AuditLogWhereInput[],
    };

    const [total, rows] = await Promise.all([
      prisma.auditLog.count({ where }),
      prisma.auditLog.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip,
        take: limit,
        include: {
          performedByUser: {
            select: { id: true, name: true, employeeId: true },
          },
          ticket: { select: { id: true, ticketNo: true } },
        },
      }),
    ]);

    return {
      data: rows,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }

  async getAuditLogById(id: string, actor: JWTPayload) {
    const auditLog = await prisma.auditLog.findUnique({
      where: { id },
      include: {
        performedByUser: {
          select: { id: true, name: true, employeeId: true },
        },
        ticket: { select: { id: true, ticketNo: true } },
      },
    });

    if (!auditLog) return null;
    assertOrgOwnership(auditLog.organizationId, actor);
    return auditLog;
  }
}

export default new AuditService();
