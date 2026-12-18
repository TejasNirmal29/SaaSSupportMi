import { prisma } from "@/lib/prisma.mts";
import { AppError } from "@/middlewares/error.middleware.mts";
import type { JWTPayload } from "@/lib/jwt.mts";
import { requireOrganizationId } from "@/lib/planLimits.mts";
import { assertOrgOwnership } from "@/lib/orgGuard.mts";
import { resolveTicketVisibility } from "@/lib/ticketAccess.mts";
import { assertFeature } from "@/lib/planLimits.mts";
import AuditService from "@/utils/audit.service.mts";
import { ActorType, AuditAction } from "@prisma/client.ts";
import { buildPaginatedResult } from "@/lib/pagination.mts";
import type {
  CreateDepartmentDtoType,
  CreateBranchDtoType,
  OrgStructureListQueryDtoType,
  UpdateDepartmentDtoType,
  UpdateBranchDtoType,
} from "./dto.mts";

function requireEntity<T extends { organizationId: string }>(
  entity: T | null,
  actor: JWTPayload,
  label: string,
): asserts entity is T {
  if (!entity) throw new AppError(`${label} not found`, 404);
  assertOrgOwnership(entity.organizationId, actor);
}

/** Managers must belong to the same organization (prevents cross-tenant FK). */
async function assertManagerInOrg(
  managerId: string | null | undefined,
  organizationId: string,
): Promise<void> {
  if (!managerId) return;
  const manager = await prisma.user.findFirst({
    where: {
      id: managerId,
      organizationId,
      isActive: true,
      role: { in: ["ORG_ADMIN", "EMPLOYEE"] },
    },
    select: { id: true },
  });
  if (!manager) {
    throw new AppError(
      "Manager must be an active user in this organization",
      400,
    );
  }
}

class OrgStructureService {
  async listDepartments(
    actor: JWTPayload,
    query: OrgStructureListQueryDtoType = {
      page: 1,
      limit: 10,
      search: undefined,
      activeOnly: undefined,
    },
  ) {
    const organizationId = requireOrganizationId(actor.organizationId);
    const { page, limit } = query;
    const skip = (page - 1) * limit;
    const where = {
      organizationId,
      ...(query.search
        ? {
            OR: [
              { name: { contains: query.search, mode: "insensitive" as const } },
              { code: { contains: query.search, mode: "insensitive" as const } },
            ],
          }
        : {}),
    };
    const [data, total] = await prisma.$transaction([
      prisma.department.findMany({
        where,
        include: {
          manager: { select: { id: true, name: true, email: true } },
          _count: { select: { users: true, tickets: true } },
        },
        orderBy: { name: "asc" },
        skip,
        take: limit,
      }),
      prisma.department.count({ where }),
    ]);
    return buildPaginatedResult(data, { page, limit, total });
  }

  async createDepartment(
    dto: CreateDepartmentDtoType,
    actor: JWTPayload,
    ip?: string,
  ) {
    const organizationId = requireOrganizationId(actor.organizationId);
    await assertManagerInOrg(dto.managerId, organizationId);
    const dept = await prisma.department.create({
      data: {
        organizationId,
        name: dto.name,
        code: dto.code || null,
        email: dto.email || null,
        managerId: dto.managerId || null,
      },
    });
    void AuditService.log({
      action: AuditAction.DEPARTMENT_CREATED,
      entityType: "Department",
      entityId: dept.id,
      actorName: actor.name,
      actorType: ActorType.USER,
      performedByUserId: actor.id,
      organizationId,
      detail: { name: dept.name },
      ipAddress: ip,
    }).catch(console.error);
    return dept;
  }

  async updateDepartment(
    id: string,
    dto: UpdateDepartmentDtoType,
    actor: JWTPayload,
    ip?: string,
  ) {
    const organizationId = requireOrganizationId(actor.organizationId);
    const existing = await prisma.department.findFirst({ where: { id } });
    requireEntity(existing, actor, "Department");
    if (dto.managerId !== undefined) {
      await assertManagerInOrg(dto.managerId, organizationId);
    }
    const dept = await prisma.department.update({
      where: { id },
      data: {
        ...(dto.name !== undefined && { name: dto.name }),
        ...(dto.code !== undefined && { code: dto.code || null }),
        ...(dto.email !== undefined && { email: dto.email || null }),
        ...(dto.managerId !== undefined && { managerId: dto.managerId }),
        ...(dto.isActive !== undefined && { isActive: dto.isActive }),
      },
    });
    void AuditService.log({
      action: AuditAction.DEPARTMENT_UPDATED,
      entityType: "Department",
      entityId: dept.id,
      actorName: actor.name,
      actorType: ActorType.USER,
      performedByUserId: actor.id,
      organizationId,
      detail: dto,
      ipAddress: ip,
    }).catch(console.error);
    return dept;
  }

  async deleteDepartment(id: string, actor: JWTPayload, ip?: string) {
    const organizationId = requireOrganizationId(actor.organizationId);
    const existing = await prisma.department.findFirst({
      where: { id },
      include: { _count: { select: { users: true, tickets: true } } },
    });
    requireEntity(existing, actor, "Department");

    if (existing._count.users > 0 || existing._count.tickets > 0) {
      throw new AppError(
        "This department has members or tickets. Reassign them and deactivate the department instead",
        409,
      );
    }

    await prisma.department.delete({ where: { id } });
    void AuditService.log({
      action: AuditAction.DEPARTMENT_DELETED,
      entityType: "Department",
      entityId: id,
      actorName: actor.name,
      actorType: ActorType.USER,
      performedByUserId: actor.id,
      organizationId,
      ipAddress: ip,
    }).catch(console.error);
    return { deleted: true };
  }

  /**
   * Branches available to the current user for the header switcher.
   * canViewAll → all active org branches; otherwise assigned memberships.
   */
  async getMyBranches(actor: JWTPayload) {
    const organizationId = requireOrganizationId(actor.organizationId);
    const canViewAll = resolveTicketVisibility(actor) === "ORGANIZATION";

    const memberships = await prisma.branchMembership.findMany({
      where: { userId: actor.id, branch: { organizationId } },
      select: {
        branchId: true,
        isPrimary: true,
        branch: {
          select: {
            id: true,
            name: true,
            code: true,
            isActive: true,
          },
        },
      },
      orderBy: [{ isPrimary: "desc" }, { createdAt: "asc" }],
    });

    const primaryBranchId =
      memberships.find((m) => m.isPrimary)?.branchId ??
      (
        await prisma.user.findFirst({
          where: { id: actor.id },
          select: { branchId: true },
        })
      )?.branchId ??
      null;

    let branches: {
      id: string;
      name: string;
      code: string | null;
      isActive: boolean;
    }[];

    if (canViewAll) {
      branches = await prisma.branch.findMany({
        where: { organizationId, isActive: true },
        select: { id: true, name: true, code: true, isActive: true },
        orderBy: { name: "asc" },
      });
    } else {
      const seen = new Set<string>();
      branches = [];
      for (const m of memberships) {
        if (!m.branch || seen.has(m.branch.id)) continue;
        if (m.branch.isActive === false) continue;
        seen.add(m.branch.id);
        branches.push(m.branch);
      }
    }

    return {
      branches,
      primaryBranchId:
        primaryBranchId && branches.some((b) => b.id === primaryBranchId)
          ? primaryBranchId
          : (branches[0]?.id ?? null),
      /** Main / HQ branch for the org (code HQ, else oldest active). */
      defaultBranchId:
        branches.find((b) => b.code === "HQ")?.id ?? branches[0]?.id ?? null,
      canViewAll,
    };
  }

  async listBranches(
    actor: JWTPayload,
    query: OrgStructureListQueryDtoType = {
      page: 1,
      limit: 10,
      search: undefined,
      activeOnly: undefined,
    },
  ) {
    const organizationId = requireOrganizationId(actor.organizationId);
    const { page, limit } = query;
    const skip = (page - 1) * limit;
    const where = {
      organizationId,
      ...(query.activeOnly ? { isActive: true } : {}),
      ...(query.search
        ? {
            OR: [
              { name: { contains: query.search, mode: "insensitive" as const } },
              { code: { contains: query.search, mode: "insensitive" as const } },
              {
                address: {
                  contains: query.search,
                  mode: "insensitive" as const,
                },
              },
            ],
          }
        : {}),
    };
    const [data, total] = await prisma.$transaction([
      prisma.branch.findMany({
        where,
        include: {
          manager: { select: { id: true, name: true, email: true } },
          _count: { select: { users: true, tickets: true, memberships: true } },
        },
        orderBy: [{ isActive: "desc" }, { name: "asc" }],
        skip,
        take: limit,
      }),
      prisma.branch.count({ where }),
    ]);
    return buildPaginatedResult(data, { page, limit, total });
  }

  async createBranch(dto: CreateBranchDtoType, actor: JWTPayload, ip?: string) {
    const organizationId = requireOrganizationId(actor.organizationId);
    await assertFeature(organizationId, "multiBranch");
    await assertManagerInOrg(dto.managerId, organizationId);
    const branch = await prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT "id" FROM "organizations" WHERE "id" = ${organizationId} FOR UPDATE`;
      const org = await tx.organization.findUniqueOrThrow({ where: { id: organizationId }, include: { plan: true } });
      const count = await tx.branch.count({ where: { organizationId, isActive: true } });
      if (org.plan.maxBranches != null && count >= org.plan.maxBranches) {
        throw new AppError(`${org.plan.name} allows ${org.plan.maxBranches} active branches.`, 403);
      }
      return tx.branch.create({ data: { organizationId, name: dto.name, code: dto.code || null,
        address: dto.address || null, managerId: dto.managerId || null } });
    });
    void AuditService.log({
      action: AuditAction.BRANCH_CREATED,
      entityType: "Branch",
      entityId: branch.id,
      actorName: actor.name,
      actorType: ActorType.USER,
      performedByUserId: actor.id,
      organizationId,
      detail: { name: branch.name },
      ipAddress: ip,
    }).catch(console.error);
    return branch;
  }

  async updateBranch(
    id: string,
    dto: UpdateBranchDtoType,
    actor: JWTPayload,
    ip?: string,
  ) {
    const organizationId = requireOrganizationId(actor.organizationId);
    const existing = await prisma.branch.findFirst({
      where: { id },
      include: { _count: { select: { memberships: true, tickets: true } } },
    });
    requireEntity(existing, actor, "Branch");
    if (dto.isActive === false && existing.isActive) {
      const activeBranchCount = await prisma.branch.count({
        where: { organizationId, isActive: true },
      });
      if (activeBranchCount <= 1) {
        throw new AppError(
          "An organization must keep at least one active branch",
          409,
        );
      }
      const activeMemberships = await prisma.branchMembership.count({
        where: { branchId: id, user: { isActive: true } },
      });
      if (activeMemberships > 0) {
        throw new AppError(
          "Move active users to another branch before deactivating this branch",
          409,
        );
      }
    }
    if (dto.managerId !== undefined) {
      await assertManagerInOrg(dto.managerId, organizationId);
    }
    const branch = await prisma.branch.update({
      where: { id },
      data: {
        ...(dto.name !== undefined && { name: dto.name }),
        ...(dto.code !== undefined && { code: dto.code || null }),
        ...(dto.address !== undefined && { address: dto.address || null }),
        ...(dto.managerId !== undefined && { managerId: dto.managerId }),
        ...(dto.isActive !== undefined && { isActive: dto.isActive }),
      },
    });
    void AuditService.log({
      action: AuditAction.BRANCH_UPDATED,
      entityType: "Branch",
      entityId: branch.id,
      actorName: actor.name,
      actorType: ActorType.USER,
      performedByUserId: actor.id,
      organizationId,
      detail: dto,
      ipAddress: ip,
    }).catch(console.error);
    return branch;
  }

  async deleteBranch(id: string, actor: JWTPayload, ip?: string) {
    const organizationId = requireOrganizationId(actor.organizationId);
    const existing = await prisma.branch.findFirst({
      where: { id },
      include: { _count: { select: { memberships: true, tickets: true } } },
    });
    requireEntity(existing, actor, "Branch");
    const activeBranchCount = await prisma.branch.count({
      where: { organizationId, isActive: true },
    });
    if (existing.isActive && activeBranchCount <= 1) {
      throw new AppError("An organization must keep at least one active branch", 409);
    }
    if (existing._count.memberships > 0 || existing._count.tickets > 0) {
      throw new AppError(
        "This branch has users or tickets. Reassign them and deactivate the branch instead",
        409,
      );
    }
    await prisma.branch.delete({ where: { id } });
    void AuditService.log({
      action: AuditAction.BRANCH_DELETED,
      entityType: "Branch",
      entityId: id,
      actorName: actor.name,
      actorType: ActorType.USER,
      performedByUserId: actor.id,
      organizationId,
      ipAddress: ip,
    }).catch(console.error);
    return { deleted: true };
  }
}

export default new OrgStructureService();
