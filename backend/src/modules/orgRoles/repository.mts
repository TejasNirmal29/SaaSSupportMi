import { prisma } from "@/lib/prisma.mts";

class OrgRoleRepository {
  list(organizationId: string) {
    return prisma.orgRole.findMany({
      where: { organizationId },
      orderBy: [{ isBuiltIn: "desc" }, { name: "asc" }],
      include: {
        _count: { select: { users: true } },
      },
    });
  }

  findById(id: string, organizationId: string) {
    return prisma.orgRole.findFirst({
      where: { id, organizationId },
    });
  }

  findBySlug(slug: string, organizationId: string) {
    return prisma.orgRole.findUnique({
      where: { organizationId_slug: { organizationId, slug } },
    });
  }

  create(data: {
    organizationId: string;
    name: string;
    slug: string;
    description?: string;
    baseRole: string;
    portalAccess?: boolean;
    permissions: string[];
    ticketVisibility?: import("@prisma/client.ts").TicketVisibility;
  }) {
    return prisma.orgRole.create({
      data: {
        organizationId: data.organizationId,
        name: data.name,
        slug: data.slug,
        description: data.description,
        baseRole: data.baseRole as import("@prisma/client.ts").Role,
        portalAccess: data.portalAccess !== false,
        permissions: data.permissions,
        ticketVisibility: data.ticketVisibility ?? "OWN",
        isBuiltIn: false,
      },
    });
  }

  update(
    id: string,
    data: {
      name?: string;
      description?: string;
      portalAccess?: boolean;
      permissions?: string[];
      ticketVisibility?: import("@prisma/client.ts").TicketVisibility;
    },
  ) {
    return prisma.orgRole.update({ where: { id }, data });
  }

  delete(id: string) {
    return prisma.orgRole.delete({ where: { id } });
  }

  countUsers(id: string) {
    return prisma.user.count({ where: { orgRoleId: id } });
  }

  countAgents(id: string) {
    return prisma.user.count({
      where: { orgRoleId: id, role: "EMPLOYEE" },
    });
  }
}

export default new OrgRoleRepository();
