import { prisma } from "@/lib/prisma.mts";
import { AppError } from "@/middlewares/error.middleware.mts";
import type { JWTPayload } from "@/lib/jwt.mts";
import { requireOrganizationId } from "@/lib/planLimits.mts";
import { assertOrgOwnership } from "@/lib/orgGuard.mts";
import AuditService from "@/utils/audit.service.mts";
import { ActorType, AuditAction } from "@prisma/client.ts";
import { buildPaginatedResult } from "@/lib/pagination.mts";
import type {
  CreateDepartmentDtoType,
  OrgStructureListQueryDtoType,
  UpdateDepartmentDtoType,
} from "./dto.mts";

function requireEntity<T extends { organizationId: string }>(
  entity: T | null,
  actor: JWTPayload,
  label: string,
): T {
  if (!entity) throw new AppError(`${label} not found`, 404);
  assertOrgOwnership(entity.organizationId, actor);
  return entity;
}

class OrgStructureService {
  async listDepartments(
    actor: JWTPayload,
    query: OrgStructureListQueryDtoType = { page: 1, limit: 10, search: undefined },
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
          _count: { select: { users: true } },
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
    const existing = await prisma.department.findFirst({ where: { id } });
    requireEntity(existing, actor, "Department");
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
}

export default new OrgStructureService();
