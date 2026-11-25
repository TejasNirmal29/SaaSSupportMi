import { prisma } from "@/lib/prisma.mts";
import { Prisma, Role } from "@prisma/client.ts";
import type {
  IOrgUser,
  OrgUserFilters,
  PaginatedOrgUsers,
  OrgUserRow,
} from "./interface.mts";
import { mapUserToOrgUser } from "./interface.mts";

export const orgUserSelect = {
  id: true,
  employeeId: true,
  name: true,
  phone: true,
  email: true,
  city: true,
  dob: true,
  address: true,
  isActive: true,
  joinDate: true,
  createdAt: true,
  updatedAt: true,
  organizationId: true,
  orgRoleId: true,
  departmentId: true,
  branchId: true,
  department: { select: { id: true, name: true } },
  branch: { select: { id: true, name: true, code: true } },
  branchMemberships: {
    select: {
      isPrimary: true,
      branchId: true,
      branch: { select: { id: true, name: true, code: true } },
    },
  },
  orgRole: {
    select: {
      id: true,
      name: true,
      slug: true,
      baseRole: true,
      permissions: true,
      ticketVisibility: true,
    },
  },
} satisfies Prisma.UserSelect;

function memberWhere(organizationId: string): Prisma.UserWhereInput {
  return {
    organizationId,
    role: { in: [Role.EMPLOYEE, Role.ORG_ADMIN] },
  };
}

function assigneeWhere(organizationId: string): Prisma.UserWhereInput {
  return { organizationId, role: Role.EMPLOYEE };
}

class UserRepository {
  async getOptions(organizationId: string, branchId?: string) {
    return prisma.user.findMany({
      where: {
        ...memberWhere(organizationId),
        isActive: true,
        ...(branchId && {
          OR: [
            { branchId },
            { branchMemberships: { some: { branchId } } },
          ],
        }),
      },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    });
  }

  async findAll(filters: OrgUserFilters): Promise<PaginatedOrgUsers> {
    const { page, limit, search, city, isActive, organizationId } = filters;
    const skip = (page - 1) * limit;
    const where: Prisma.UserWhereInput = {
      ...memberWhere(organizationId),
      ...(isActive !== undefined && { isActive }),
      ...(city && { city: { contains: city, mode: "insensitive" } }),
      ...(search && {
        OR: [
          { name: { contains: search, mode: "insensitive" } },
          { email: { contains: search, mode: "insensitive" } },
          { phone: { contains: search, mode: "insensitive" } },
          { employeeId: { contains: search, mode: "insensitive" } },
          { city: { contains: search, mode: "insensitive" } },
        ],
      }),
    };

    const [data, total] = await prisma.$transaction([
      prisma.user.findMany({
        where,
        select: orgUserSelect,
        skip,
        take: limit,
        orderBy: { createdAt: "desc" },
      }),
      prisma.user.count({ where }),
    ]);

    return {
      data: (data as OrgUserRow[]).map(mapUserToOrgUser),
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
    };
  }

  async findById(id: string): Promise<IOrgUser | null> {
    const row = await prisma.user.findFirst({
      where: {
        id,
        role: { in: [Role.EMPLOYEE, Role.ORG_ADMIN] },
      },
      select: orgUserSelect,
    });
    return row ? mapUserToOrgUser(row as OrgUserRow) : null;
  }

  async findByEmailOrPhone(
    email: string,
    phone: string,
    organizationId: string,
    excludeId?: string,
  ): Promise<boolean> {
    const count = await prisma.user.count({
      where: {
        organizationId,
        OR: [{ email }, { phone }],
        ...(excludeId && { NOT: { id: excludeId } }),
      },
    });
    return count > 0;
  }

  async create(data: {
    employeeId: string;
    name: string;
    phone: string;
    email: string;
    city: string;
    address?: string;
    dob?: Date;
    passwordHash: string;
    organizationId: string;
    orgRoleId?: string;
    joinDate?: Date;
  }): Promise<IOrgUser> {
    const row = await prisma.user.create({
      data: {
        ...data,
        role: Role.EMPLOYEE,
        joinDate: data.joinDate ?? new Date(),
      },
      select: orgUserSelect,
    });
    return mapUserToOrgUser(row as OrgUserRow);
  }

  async update(id: string, data: Prisma.UserUpdateInput): Promise<IOrgUser> {
    const row = await prisma.user.update({
      where: { id },
      data,
      select: orgUserSelect,
    });
    return mapUserToOrgUser(row as OrgUserRow);
  }

  async hardDelete(id: string): Promise<void> {
    await prisma.user.delete({ where: { id } });
  }

  async countActiveTickets(id: string): Promise<number> {
    return prisma.ticket.count({
      where: {
        status: { in: ["OPEN", "IN_PROGRESS", "PENDING"] },
        OR: [
          { assigneeId: id },
          { ticketAssignments: { some: { assigneeId: id } } },
        ],
      },
    });
  }

  async findAllByEmailsOrPhones(
    emails: string[],
    phones: string[],
    organizationId: string,
  ): Promise<{ email: string; phone: string }[]> {
    return prisma.user.findMany({
      where: {
        organizationId,
        role: Role.EMPLOYEE,
        OR: [{ email: { in: emails } }, { phone: { in: phones } }],
      },
      select: { email: true, phone: true },
    });
  }

  async bulkCreate(
    records: {
      employeeId: string;
      name: string;
      phone: string;
      email: string;
      city: string;
      address?: string;
      passwordHash: string;
      joinDate: Date;
      dob?: Date;
      organizationId: string;
      orgRoleId?: string;
    }[],
  ): Promise<{ count: number }> {
    return prisma.user.createMany({
      data: records.map((r) => ({
        ...r,
        role: Role.EMPLOYEE,
      })),
      skipDuplicates: false,
    });
  }
}

export default new UserRepository();
