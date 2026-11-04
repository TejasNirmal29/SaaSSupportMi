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
  departmentId: string | null;
  /** Primary branch id */
  branchId: string | null;
  primaryBranchId: string | null;
  /** All assigned branch ids */
  branchIds: string[];
  department: { id: string; name: string } | null;
  branch: { id: string; name: string; code?: string | null } | null;
  branches: { id: string; name: string; code: string | null; isPrimary: boolean }[];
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
    departmentId: true;
    branchId: true;
    department: { select: { id: true; name: true } };
    branch: { select: { id: true; name: true; code: true } };
    branchMemberships: {
      select: {
        isPrimary: true;
        branchId: true;
        branch: { select: { id: true; name: true; code: true } };
      };
    };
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
  const memberships = row.branchMemberships ?? [];
  const branches = memberships.map((m) => ({
    id: m.branch.id,
    name: m.branch.name,
    code: m.branch.code,
    isPrimary: m.isPrimary,
  }));
  const branchIds = branches.map((b) => b.id);
  const primaryBranchId =
    branches.find((b) => b.isPrimary)?.id ?? row.branchId ?? null;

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
    departmentId: row.departmentId ?? null,
    branchId: primaryBranchId,
    primaryBranchId,
    branchIds,
    department: row.department ?? null,
    branch: row.branch ?? null,
    branches,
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
