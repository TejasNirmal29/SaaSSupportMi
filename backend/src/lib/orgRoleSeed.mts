import type { Prisma } from "@prisma/client.ts";
import { DEFAULT_ORG_ROLE_TEMPLATES } from "@/lib/permissions.mts";

export type OrgRoleSlugMap = Record<string, string>;

/** Seed built-in org roles; returns slug → role id map */
export async function seedOrgRoles(
  tx: Prisma.TransactionClient,
  organizationId: string,
): Promise<OrgRoleSlugMap> {
  const map: OrgRoleSlugMap = {};

  for (const template of DEFAULT_ORG_ROLE_TEMPLATES) {
    const role = await tx.orgRole.create({
      data: {
        organizationId,
        slug: template.slug,
        name: template.name,
        description: template.description,
        baseRole: template.baseRole,
        portalAccess: template.portalAccess !== false,
        permissions: [...template.permissions],
        ticketVisibility: template.ticketVisibility,
        isBuiltIn: template.isBuiltIn,
      },
    });
    map[template.slug] = role.id;
  }

  return map;
}

/** Seed default IT department */
export async function seedOrgStructure(
  tx: Prisma.TransactionClient,
  organizationId: string,
): Promise<{
  departmentId: string;
}> {
  const department = await tx.department.create({
    data: {
      organizationId,
      name: "IT",
      code: "IT",
      isActive: true,
    },
  });

  return {
    departmentId: department.id,
  };
}

export async function getDefaultOrgRoleId(
  organizationId: string,
  slug:
    | "org-owner"
    | "administrator"
    | "supervisor"
    | "agent"
    | "requester",
): Promise<string | null> {
  const { prisma } = await import("@/lib/prisma.mts");
  const role = await prisma.orgRole.findUnique({
    where: { organizationId_slug: { organizationId, slug } },
    select: { id: true },
  });
  return role?.id ?? null;
}
