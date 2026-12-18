import { Request, Response, NextFunction } from "express";
import JWTService, {
  type JWTPayload,
  TokenExpiredAuthError,
  TokenInvalidAuthError,
} from "@/lib/jwt.mts";
import { prisma } from "@/lib/prisma.mts";
import type { Role, TicketVisibility } from "@prisma/client.ts";
import {
  assertOrganizationSubscriptionAccess,
  resolveOrgPlanContext,
  SubscriptionAccessError,
} from "@/lib/orgContext.mts";
import type { PlanFeatures } from "@/lib/jwt.mts";
import {
  hasAnyPermission,
  resolvePermissionsFromOrgRole,
  type Permission,
} from "@/lib/permissions.mts";

declare global {
  namespace Express {
    interface Request {
      user: JWTPayload;
    }
  }
}

export interface AuthRequest extends Request {
  user: JWTPayload;
}

const USER_ROLES: Role[] = [
  "PLATFORM_SUPER_ADMIN",
  "ORG_ADMIN",
  "EMPLOYEE",
];

const authMiddleware = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const authHeader = req.headers.authorization;

  if (!authHeader?.startsWith("Bearer ")) {
    res
      .status(401)
      .json({ success: false, message: "Unauthorized: No token provided" });
    return;
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    res
      .status(401)
      .json({ success: false, message: "Unauthorized: No token provided" });
    return;
  }

  let decoded: JWTPayload;
  try {
    decoded = JWTService.verify(token);
  } catch (err) {
    if (err instanceof TokenExpiredAuthError) {
      res
        .status(401)
        .json({ success: false, message: "Unauthorized: Token has expired" });
      return;
    }
    if (err instanceof TokenInvalidAuthError) {
      res
        .status(401)
        .json({ success: false, message: "Unauthorized: Invalid token" });
      return;
    }
    next(err);
    return;
  }

  if (
    !decoded.id ||
    !decoded.role ||
    typeof decoded.tokenVersion !== "number"
  ) {
    res.status(401).json({
      success: false,
      message: "Unauthorized: Malformed token payload",
    });
    return;
  }

  const session = decoded.sessionId && await prisma.authSession.findFirst({
    where: { id: decoded.sessionId, userId: decoded.id, revokedAt: null, challengeHash: null, expiresAt: { gt: new Date() } },
    select: { id: true, lastSeenAt: true },
  }).catch(next);
  if (!session) {
    if (session === undefined && decoded.sessionId) return;
    res.status(401).json({ success: false, message: "Session expired. Please log in again." });
    return;
  }

  let dbTokenVersion: number | null = null;
  let dbOrganizationId: string | null = null;
  let orgStatus: string | null = null;
  let dbIsSystemAdmin = decoded.isSystemAdmin;
  let dbRole: Role | null = null;
  let dbPlanCode = decoded.planCode;
  let dbFeatures: PlanFeatures | null = decoded.features;
  let dbPermissions = decoded.permissions ?? [];
  let dbOrgRoleId = decoded.orgRoleId ?? null;
  let dbOrgRoleName = decoded.orgRoleName ?? null;
  let dbOrgRoleSlug = decoded.orgRoleSlug ?? null;
  let dbTicketVisibility: TicketVisibility | null =
    decoded.ticketVisibility ?? null;
  let dbSuperAdminLevel: import("@prisma/client.ts").SuperAdminLevel | null =
    decoded.superAdminLevel ?? null;

  try {
    // Always load by id — do not trust JWT role for authorization
    let user = await prisma.user.findFirst({
      where: { id: decoded.id, isActive: true },
      select: {
        tokenVersion: true,
        organizationId: true,
        isSystemAdmin: true,
        role: true,
        superAdminLevel: true,
        organization: { select: { status: true } },
        orgRole: {
          select: {
            id: true,
            name: true,
            slug: true,
            baseRole: true,
            portalAccess: true,
            permissions: true,
            ticketVisibility: true,
          },
        },
      },
    });

    if (!user || !USER_ROLES.includes(user.role)) {
      res.status(401).json({
        success: false,
        message: "Unauthorized: Unknown role in token",
      });
      return;
    }
    if (user.role !== "PLATFORM_SUPER_ADMIN" && user.orgRole?.portalAccess === false) {
      res.status(403).json({ success: false, message: "This role does not have portal access." });
      return;
    }

    // Self-heal portal role drift (OrgRole.baseRole / owner flags vs User.role).
    // Platform operators may carry isSystemAdmin for platform RBAC — never remap them.
    if (user.role !== "PLATFORM_SUPER_ADMIN") {
      const orgSlug = user.orgRole?.slug ?? "";
      const orgBase = user.orgRole?.baseRole;
      const shouldBeOrgAdmin =
        orgBase === "ORG_ADMIN" ||
        user.isSystemAdmin ||
        orgSlug === "org-owner" ||
        orgSlug === "administrator";
      if (shouldBeOrgAdmin && user.role !== "ORG_ADMIN") {
        const asOwner = user.isSystemAdmin || orgSlug === "org-owner";
        user = await prisma.user.update({
          where: { id: decoded.id },
          data: {
            role: "ORG_ADMIN",
            isSystemAdmin: asOwner,
            superAdminLevel: user.superAdminLevel ?? "LEVEL_1",
          },
          select: {
            tokenVersion: true,
            organizationId: true,
            isSystemAdmin: true,
            role: true,
            superAdminLevel: true,
            organization: { select: { status: true } },
            orgRole: {
              select: {
                id: true,
                name: true,
                slug: true,
                baseRole: true,
                portalAccess: true,
                permissions: true,
                ticketVisibility: true,
              },
            },
          },
        });
      }
    }

    dbTokenVersion = user.tokenVersion ?? null;
    dbOrganizationId = user.organizationId ?? null;
    dbIsSystemAdmin = user.isSystemAdmin ?? false;
    dbRole = user.role;
    dbSuperAdminLevel = user.superAdminLevel ?? null;

    const rbac = resolvePermissionsFromOrgRole(
      user.orgRole,
      user.role,
      user.isSystemAdmin,
    );
    dbPermissions = rbac.permissions;
    dbOrgRoleId = rbac.orgRoleId;
    dbOrgRoleName = rbac.orgRoleName;
    dbOrgRoleSlug = rbac.orgRoleSlug;
    dbTicketVisibility = rbac.ticketVisibility;

    if (user.role === "PLATFORM_SUPER_ADMIN") {
      // Platform session ignores org context (see `authService.getSession`),
      // so we allow drift where `organizationId` may be non-null.
      // This prevents `/auth/me` from failing after role repairs/seed repairs.
    } else {
      if (!dbOrganizationId) {
        res.status(403).json({
          success: false,
          message: "Forbidden: Organization context required",
        });
        return;
      }
      if (
        decoded.organizationId &&
        decoded.organizationId !== dbOrganizationId
      ) {
        res.status(401).json({
          success: false,
          message: "Unauthorized: Session expired. Please log in again",
        });
        return;
      }
      orgStatus = user.organization?.status ?? null;
    }
  } catch (err) {
    next(err);
    return;
  }

  if (dbTokenVersion === null || dbTokenVersion !== decoded.tokenVersion) {
    res.status(401).json({
      success: false,
      message: "Unauthorized: Session expired. Please log in again",
    });
    return;
  }

  if (dbRole !== "PLATFORM_SUPER_ADMIN" && orgStatus === "SUSPENDED") {
    res.status(403).json({
      success: false,
      message: "Organization is suspended. Contact support.",
    });
    return;
  }

  if (dbOrganizationId && dbRole !== "PLATFORM_SUPER_ADMIN") {
    try {
      const orgCtx = await resolveOrgPlanContext(dbOrganizationId);
      dbPlanCode = orgCtx.planCode;
      dbFeatures = orgCtx.features;
      const requestPath = req.originalUrl.split("?")[0];
      const isBillingRequest = requestPath.includes("/orgPlan/billing");
      const isSessionRefresh = requestPath.endsWith("/auth/me") || requestPath.includes("/auth/security");
        if (!isBillingRequest && !isSessionRefresh) {
          try {
            await assertOrganizationSubscriptionAccess(dbOrganizationId);
          } catch (error) {
            // The primary admin can inspect and reduce seats while billing is blocked.
            const recoveryPath = /\/(?:agents|technicians)(?:\/[a-zA-Z0-9_-]+)?$/.test(requestPath) ||
              /\/orgStructure\/branches(?:\/[a-zA-Z0-9_-]+)?$/.test(requestPath);
            const prune = req.method === "DELETE" || (req.method === "PATCH" &&
              req.body?.isActive === false && Object.keys(req.body).length === 1);
            const read = req.method === "GET" || req.method === "HEAD";
            if (!(error instanceof SubscriptionAccessError && dbRole === "ORG_ADMIN" && dbIsSystemAdmin && recoveryPath && (read || prune))) throw error;
          }
      }
    } catch (err) {
      next(err);
      return;
    }
  }

  // Limit activity writes while keeping the session list current.
  if (session.lastSeenAt.getTime() < Date.now() - 300000) {
    await prisma.authSession.updateMany({
      where: { id: session.id, revokedAt: null, lastSeenAt: { lt: new Date(Date.now() - 300000) } },
      data: { lastSeenAt: new Date() },
    }).catch(() => {});
  }

  (req as AuthRequest).user = {
    ...decoded,
    role: dbRole!,
    organizationId: dbRole === "PLATFORM_SUPER_ADMIN" ? null : dbOrganizationId,
    // isSystemAdmin is an org-operator flag — never apply to platform accounts
    isSystemAdmin:
      dbRole === "PLATFORM_SUPER_ADMIN" ? false : dbIsSystemAdmin,
    planCode: dbPlanCode,
    features: dbFeatures,
    permissions: dbRole === "PLATFORM_SUPER_ADMIN" ? [] : dbPermissions,
    orgRoleId: dbRole === "PLATFORM_SUPER_ADMIN" ? null : dbOrgRoleId,
    orgRoleName: dbRole === "PLATFORM_SUPER_ADMIN" ? null : dbOrgRoleName,
    orgRoleSlug: dbRole === "PLATFORM_SUPER_ADMIN" ? null : dbOrgRoleSlug,
    ticketVisibility:
      dbRole === "PLATFORM_SUPER_ADMIN" ? null : dbTicketVisibility,
    superAdminLevel:
      dbRole === "PLATFORM_SUPER_ADMIN"
        ? (dbSuperAdminLevel ?? "LEVEL_1")
        : null,
  };
  next();
};

export default authMiddleware;

export const requireRole =
  (...roles: Role[]) =>
  (req: Request, res: Response, next: NextFunction): void => {
    const user = (req as AuthRequest).user;

    if (!user?.role) {
      res
        .status(403)
        .json({ success: false, message: "Forbidden: Insufficient role" });
      return;
    }

    if (!roles.includes(user.role)) {
      res
        .status(403)
        .json({ success: false, message: "Forbidden: Insufficient role" });
      return;
    }

    next();
  };

export const requireSystemAdmin = (
  req: Request,
  res: Response,
  next: NextFunction,
): void => {
  const user = (req as AuthRequest).user;

  if (!user) {
    res.status(401).json({ success: false, message: "Unauthorized" });
    return;
  }

  if (user.role !== "ORG_ADMIN" || !user.isSystemAdmin) {
    res
      .status(403)
      .json({ success: false, message: "Forbidden: System admin only" });
    return;
  }

  next();
};

const PLATFORM_LEVEL_RANK: Record<string, number> = {
  LEVEL_1: 1,
  LEVEL_2: 2,
  LEVEL_3: 3,
};

/** Require PLATFORM_SUPER_ADMIN with at least the given SuperAdminLevel (LEVEL_1 strongest). */
export const requireMinPlatformLevel =
  (minLevel: "LEVEL_1" | "LEVEL_2" | "LEVEL_3") =>
  (req: Request, res: Response, next: NextFunction): void => {
    const user = (req as AuthRequest).user;
    if (!user || user.role !== "PLATFORM_SUPER_ADMIN") {
      res
        .status(403)
        .json({ success: false, message: "Forbidden: Platform admin only" });
      return;
    }
    const userRank = PLATFORM_LEVEL_RANK[user.superAdminLevel ?? "LEVEL_3"] ?? 99;
    const minRank = PLATFORM_LEVEL_RANK[minLevel] ?? 1;
    if (userRank > minRank) {
      res.status(403).json({
        success: false,
        message: `Forbidden: requires platform ${minLevel} or higher`,
      });
      return;
    }
    next();
  };

export const requireOrgAdmin = (
  req: Request,
  res: Response,
  next: NextFunction,
): void => {
  const user = (req as AuthRequest).user;
  if (!user?.role || user.role !== "ORG_ADMIN") {
    res
      .status(403)
      .json({ success: false, message: "Forbidden: Org admin only" });
    return;
  }
  next();
};

/** Permission gate — org members need at least one listed permission.
 * Platform Super Admin never passes org permission checks.
 */
export const requirePermission =
  (...permissions: Permission[]) =>
  (req: Request, res: Response, next: NextFunction): void => {
    const user = (req as AuthRequest).user;

    if (!user?.role) {
      res.status(403).json({ success: false, message: "Forbidden" });
      return;
    }

    if (user.role === "PLATFORM_SUPER_ADMIN") {
      res.status(403).json({
        success: false,
        message: "Forbidden: Platform admin cannot access organization APIs",
      });
      return;
    }

    // Org Owner / system admin: full org API access.
    // Other ORG_ADMIN accounts must hold the permission (grant/block via Roles).
    if (
      user.role === "ORG_ADMIN" &&
      (user.isSystemAdmin || user.orgRoleSlug === "org-owner")
    ) {
      next();
      return;
    }

    if (hasAnyPermission(user.permissions, permissions)) {
      next();
      return;
    }

    res.status(403).json({
      success: false,
      message: "Forbidden: Insufficient permissions",
    });
  };

/** Plan feature gate for route-level use after auth */
export const requirePlanFeature =
  (
    feature:
      | "reports"
      | "sla"
      | "mfa"
      | "auditLogs"
      | "emailNotifications"
      | "rbac"
      | "assignAgents"
      | "ticketing"
      | "multiBranch"
      | "liveChat",
  ) =>
  async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    try {
      const { assertFeature, requireOrganizationId } = await import(
        "@/lib/planLimits.mts"
      );
      const orgId = requireOrganizationId(
        (req as AuthRequest).user.organizationId,
      );
      await assertFeature(orgId, feature);
      next();
    } catch (err) {
      next(err);
    }
  };
