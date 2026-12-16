import { z } from "zod";
import type { Prisma } from "@prisma/client.ts";
import { prisma } from "@/lib/prisma.mts";
import type { JWTPayload } from "@/lib/jwt.mts";
import { buildTicketAccessWhere, getActorBranchIds } from "@/lib/ticketAccess.mts";
import { requireOrganizationId } from "@/lib/planLimits.mts";
import { parseExternalVendorSettings } from "@/lib/ticket-settings.mts";
import { AppError } from "@/middlewares/error.middleware.mts";

export const vendorEligibleQuery = z.object({
  search: z.string().trim().max(100).default(""),
  page: z.coerce.number().int().min(1).max(10000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export async function vendorEligibleWhere(actor: JWTPayload): Promise<Prisma.TicketWhereInput> {
  const organizationId = requireOrganizationId(actor.organizationId);
  const [user, branchIds, org] = await Promise.all([
    prisma.user.findFirst({ where: { id: actor.id, organizationId, isActive: true }, select: { departmentId: true } }),
    getActorBranchIds(actor),
    prisma.organization.findUnique({ where: { id: organizationId }, select: { settings: true } }),
  ]);
  if (!user || !org || !parseExternalVendorSettings(org.settings).enabled) {
    throw new AppError("Vendor workflow is unavailable", 403);
  }
  return {
    AND: [
      buildTicketAccessWhere(actor, { departmentId: user.departmentId, branchIds }),
      { organizationId, deletedAt: null, channel: "INTERNAL", fulfillmentType: "INTERNAL_TEAM",
        status: { not: "CLOSED" }, approvalStatus: { not: "PENDING_APPROVAL" },
        vendorAssignments: { none: { isActive: true } },
        approvals: { none: { status: "PENDING_APPROVAL" } } },
    ],
  };
}

export async function listVendorEligibleTickets(actor: JWTPayload, query: z.infer<typeof vendorEligibleQuery>) {
  const scope = await vendorEligibleWhere(actor);
  const where: Prisma.TicketWhereInput = { AND: [scope, ...(query.search ? [{ OR: [
    { ticketNo: { contains: query.search, mode: "insensitive" as const } },
    { publicId: { contains: query.search, mode: "insensitive" as const } },
    { subject: { contains: query.search, mode: "insensitive" as const } },
  ] }] : [])] };
  const [data, total] = await prisma.$transaction([
    prisma.ticket.findMany({ where, select: { id: true, ticketNo: true, publicId: true, subject: true,
      description: true, status: true }, orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (query.page - 1) * query.limit, take: query.limit }),
    prisma.ticket.count({ where }),
  ]);
  return { data, meta: { page: query.page, limit: query.limit, total, totalPages: Math.ceil(total / query.limit) } };
}
