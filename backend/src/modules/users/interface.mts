import type { Prisma } from "@prisma/client.ts";

/** API shape — org user with EMPLOYEE / ORG_ADMIN portal role (legacy "technician/agent") */
export interface IOrgUser {
  id: string;
  /** Primary employee code from DB `employeeId` */
  employeeId: string;
  /** @deprecated Use `employeeId` — kept for FE compat */
  techId: string;
  fullName: string;
  dob: Date | null;
  phone: string;
  email: string;
  city: string | null;
  address: string | null;
  isActive: boolean;
  joinDate: Date | null;
  createdAt: Date;
  updatedAt: Date;
  organizationId: string;
  orgRoleId: string | null;
  orgRole: {
    id: string;
    name: string;
    slug: string;
    baseRole: string;
    permissions: string[];
    ticketVisibility: string;
  } | null;
}

export type OrgUserRow = Prisma.UserGetPayload<{
  select: {
    id: true;
    employeeId: true;
    name: true;
    phone: true;
    email: true;
    city: true;
    dob: true;
    address: true;
    isActive: true;
    joinDate: true;
    createdAt: true;
    updatedAt: true;
    organizationId: true;
    orgRoleId: true;
    orgRole: {
      select: {
        id: true;
        name: true;
        slug: true;
        baseRole: true;
        permissions: true;
        ticketVisibility: true;
      };
    };
  };
}>;

export function mapUserToOrgUser(row: OrgUserRow): IOrgUser {
  const employeeId = row.employeeId ?? "";
  return {
    id: row.id,
    employeeId,
    techId: employeeId,
    fullName: row.name,
    dob: row.dob,
    phone: row.phone,
    email: row.email,
    city: row.city,
    address: row.address,
    isActive: row.isActive,
    joinDate: row.joinDate,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    organizationId: row.organizationId!,
    orgRoleId: row.orgRoleId,
    orgRole: row.orgRole
      ? {
          id: row.orgRole.id,
          name: row.orgRole.name,
          slug: row.orgRole.slug,
          baseRole: row.orgRole.baseRole,
          permissions: row.orgRole.permissions,
          ticketVisibility: row.orgRole.ticketVisibility,
        }
      : null,
  };
}

export interface OrgUserFilters {
  page: number;
  limit: number;
  organizationId: string;
  search?: string;
  city?: string;
  isActive?: boolean;
}

export interface PaginatedOrgUsers {
  data: IOrgUser[];
  meta: { total: number; page: number; limit: number; totalPages: number };
}
