import { z } from "zod";
import { ALL_PERMISSIONS } from "@/lib/permissions.mts";

const permissionEnum = z.enum(ALL_PERMISSIONS as [string, ...string[]]);

const ticketVisibilityEnum = z.enum([
  "OWN",
  "ASSIGNED",
  "DEPARTMENT",
  "BRANCH",
  "ORGANIZATION",
]);

export const CreateOrgRoleDto = z.object({
  name: z.string().min(2).max(64).trim(),
  slug: z
    .string()
    .min(2)
    .max(64)
    .regex(/^[a-z0-9-]+$/)
    .toLowerCase()
    .trim(),
  description: z.string().max(256).trim().optional(),
  baseRole: z.enum(["ORG_ADMIN", "EMPLOYEE"]),
  /** false = users with this role cannot sign into any portal */
  portalAccess: z.boolean().default(true),
  permissions: z.array(permissionEnum).min(1),
  ticketVisibility: ticketVisibilityEnum.default("OWN"),
});
export type CreateOrgRoleDtoType = z.infer<typeof CreateOrgRoleDto>;

export const UpdateOrgRoleDto = z.object({
  name: z.string().min(2).max(64).trim().optional(),
  description: z.string().max(256).trim().optional(),
  portalAccess: z.boolean().optional(),
  permissions: z.array(permissionEnum).min(1).optional(),
  ticketVisibility: ticketVisibilityEnum.optional(),
});
export type UpdateOrgRoleDtoType = z.infer<typeof UpdateOrgRoleDto>;

export const OrgRoleIdParamDto = z.object({
  id: z.string().min(1),
});
