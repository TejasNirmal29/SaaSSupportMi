import type { Prisma } from "@prisma/client.ts";
import { DEFAULT_ORG_ROLE_TEMPLATES, ALL_PERMISSIONS } from "@/lib/permissions.mts";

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

/** Seed default IT department + main branch (Head Office / HQ). */
export async function seedOrgStructure(
  tx: Prisma.TransactionClient,
  organizationId: string,
): Promise<{
  departmentId: string;
  branchId: string;
}> {
  const department = await tx.department.create({
    data: {
      organizationId,
      name: "IT",
      code: "IT",
      isActive: true,
    },
  });

  const branch = await tx.branch.create({
    data: {
      organizationId,
      name: "Head Office",
      code: "HQ",
      isActive: true,
    },
  });

  return {
    departmentId: department.id,
    branchId: branch.id,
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

/**
 * Ensure built-in roles pick up new permission keys (e.g. branches:*)
 * without wiping extra grants already on the role.
 */
export async function syncBuiltInRolePermissions(
  tx: Prisma.TransactionClient,
  organizationId: string,
): Promise<void> {
  for (const template of DEFAULT_ORG_ROLE_TEMPLATES) {
    const existing = await tx.orgRole.findUnique({
      where: {
        organizationId_slug: { organizationId, slug: template.slug },
      },
      select: { id: true, permissions: true },
    });
    if (!existing) continue;

    const desired =
      template.slug === "org-owner"
        ? [...ALL_PERMISSIONS]
        : [...template.permissions];
    const merged = [...new Set([...existing.permissions, ...desired])];
    const sameLength = merged.length === existing.permissions.length;
    const sameSet =
      sameLength &&
      merged.every((p) => existing.permissions.includes(p));
    if (sameSet) continue;

    await tx.orgRole.update({
      where: { id: existing.id },
      data: { permissions: merged },
    });
  }
}
