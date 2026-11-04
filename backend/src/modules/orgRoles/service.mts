import { AppError } from "@/middlewares/error.middleware.mts";
import type { JWTPayload } from "@/lib/jwt.mts";
import { requireOrganizationId, assertFeature } from "@/lib/planLimits.mts";
import { ALL_PERMISSIONS, PERMISSION_MODULES } from "@/lib/permissions.mts";
import orgRoleRepository from "./repository.mts";
import type { CreateOrgRoleDtoType, UpdateOrgRoleDtoType } from "./dto.mts";

class OrgRoleService {
  async list(actor: JWTPayload) {
    const organizationId = requireOrganizationId(actor.organizationId);
    const rows = await orgRoleRepository.list(organizationId);
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      slug: r.slug,
      description: r.description,
      baseRole: r.baseRole,
      portalAccess: r.portalAccess !== false,
      permissions: r.permissions,
      ticketVisibility: r.ticketVisibility,
      isBuiltIn: r.isBuiltIn,
      userCount: r._count?.users ?? 0,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
    }));
  }

  async getPermissionsCatalog() {
    return {
      permissions: ALL_PERMISSIONS.map((key) => ({
        key,
        label: key
          .replace(":", " — ")
          .replace(/\b\w/g, (c) => c.toUpperCase()),
      })),
      modules: PERMISSION_MODULES,
      ticketVisibilityOptions: [
        {
          key: "OWN",
          label: "Only my tickets",
          description: "Tickets I created or that are assigned to me",
        },
        {
          key: "ASSIGNED",
          label: "Assigned to me",
          description: "Same as own — queue focused on my assignments",
        },
        {
          key: "DEPARTMENT",
          label: "My department tickets",
          description:
            "Own/assigned plus tickets tagged with my department (set on the user)",
        },
        {
          key: "BRANCH",
          label: "My branch tickets",
          description:
            "Own/assigned plus tickets tagged with any of my assigned branches",
        },
        {
          key: "ORGANIZATION",
          label: "All organization tickets",
          description: "See every ticket in this organization",
        },
      ],
    };
  }

  async create(dto: CreateOrgRoleDtoType, actor: JWTPayload) {
    const organizationId = requireOrganizationId(actor.organizationId);
    await assertFeature(organizationId, "rbac");
    const existing = await orgRoleRepository.findBySlug(dto.slug, organizationId);
    if (existing) throw new AppError("Role slug already exists", 409);

    return orgRoleRepository.create({
      organizationId,
      name: dto.name,
      slug: dto.slug,
      description: dto.description,
      baseRole: dto.baseRole,
      portalAccess: dto.portalAccess,
      permissions: dto.permissions,
      ticketVisibility: dto.ticketVisibility,
    });
  }

  async update(id: string, dto: UpdateOrgRoleDtoType, actor: JWTPayload) {
    const organizationId = requireOrganizationId(actor.organizationId);
    await assertFeature(organizationId, "rbac");
    const role = await orgRoleRepository.findById(id, organizationId);
    if (!role) throw new AppError("Role not found", 404);
    if (role.isBuiltIn) {
      throw new AppError("Built-in roles cannot be renamed or deleted", 403);
    }

    return orgRoleRepository.update(id, dto);
  }

  async updateBuiltInPermissions(
    id: string,
    permissions: string[],
    actor: JWTPayload,
    ticketVisibility?: import("@prisma/client.ts").TicketVisibility,
    portalAccess?: boolean,
  ) {
    const organizationId = requireOrganizationId(actor.organizationId);
    await assertFeature(organizationId, "rbac");
    const role = await orgRoleRepository.findById(id, organizationId);
    if (!role) throw new AppError("Role not found", 404);
    if (role.slug === "org-owner") {
      throw new AppError("Org Owner permissions cannot be changed", 403);
    }

    return orgRoleRepository.update(id, {
      permissions,
      ...(ticketVisibility ? { ticketVisibility } : {}),
      ...(portalAccess !== undefined ? { portalAccess } : {}),
    });
  }

  async remove(id: string, actor: JWTPayload) {
    const organizationId = requireOrganizationId(actor.organizationId);
    await assertFeature(organizationId, "rbac");
    const role = await orgRoleRepository.findById(id, organizationId);
    if (!role) throw new AppError("Role not found", 404);
    if (role.isBuiltIn) {
      throw new AppError("Built-in roles cannot be deleted", 403);
    }

    const users = await orgRoleRepository.countUsers(id);
    if (users > 0) {
      throw new AppError("Role is assigned to members — reassign them first", 409);
    }

    await orgRoleRepository.delete(id);
    return { deleted: true };
  }
}

export default new OrgRoleService();
