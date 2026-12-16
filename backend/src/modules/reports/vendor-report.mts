import { Prisma } from "@prisma/client.ts";
import { prisma } from "@/lib/prisma.mts";
import { AppError } from "@/middlewares/error.middleware.mts";
import { requireOrganizationId } from "@/lib/planLimits.mts";
import { parseExternalVendorSettings } from "@/lib/ticket-settings.mts";
import { buildTicketAccessWhere, resolveTicketVisibility } from "@/lib/ticketAccess.mts";
import type { JWTPayload } from "@/lib/jwt.mts";
import { resolvePeriod, resolveReportBranchScope } from "./service.mts";
import type { VendorReportQuery } from "./dto.mts";

type Counts = {
  assignments: number;
  tickets: number;
  inProgress: number;
  completed: number;
  averageCompletionHours: number | null;
};
type Aggregate = {
  vendorId: string | null;
  assignments: bigint;
  tickets: bigint;
  inProgress: bigint;
  completed: bigint;
  averageCompletionHours: number | null;
};
const emptyCounts = (): Counts => ({
  assignments: 0, tickets: 0, inProgress: 0, completed: 0, averageCompletionHours: null,
});
function counts(row?: Aggregate): Counts {
  if (!row) return emptyCounts();
  return {
    assignments: Number(row.assignments), tickets: Number(row.tickets),
    inProgress: Number(row.inProgress), completed: Number(row.completed),
    averageCompletionHours: row.averageCompletionHours === null ? null : Number(row.averageCompletionHours),
  };
}

async function scopeFor(query: VendorReportQuery, actor: JWTPayload) {
  const organizationId = requireOrganizationId(actor.organizationId);
  const org = await prisma.organization.findUnique({
    where: { id: organizationId }, select: { settings: true },
  });
  if (!org || !parseExternalVendorSettings(org.settings).enabled) {
    throw new AppError("Vendor reporting is disabled for this organization", 403);
  }
  const branches = await resolveReportBranchScope(actor, query.branchId);
  const visibility = resolveTicketVisibility(actor);
  const departmentId = visibility === "DEPARTMENT"
    ? (await prisma.user.findFirst({
      where: { id: actor.id, organizationId, isActive: true }, select: { departmentId: true },
    }))?.departmentId : null;
  const branchFilter: Prisma.TicketWhereInput = Array.isArray(branches)
    ? { branchId: { in: branches } } : branches ? { branchId: branches } : {};
  const branchSql = Array.isArray(branches)
    ? branches.length ? Prisma.sql`AND t."branchId" IN (${Prisma.join(branches)})` : Prisma.sql`AND FALSE`
    : branches ? Prisma.sql`AND t."branchId" = ${branches}` : Prisma.empty;
  const restrictedSql = ["OWN", "ASSIGNED", "DEPARTMENT"].includes(visibility)
    ? Prisma.sql`AND (t."createdByUserId" = ${actor.id} OR t."requestedByUserId" = ${actor.id}
      OR t."assigneeId" = ${actor.id}
      OR EXISTS (SELECT 1 FROM "ticket_assignments" ta WHERE ta."ticketId" = t.id AND ta."assigneeId" = ${actor.id})
      ${visibility === "DEPARTMENT" && departmentId ? Prisma.sql`OR t."departmentId" = ${departmentId}` : Prisma.empty})`
    : Prisma.empty;
  return {
    organizationId, branchSql, restrictedSql, ...resolvePeriod(query),
    ticketFilter: { organizationId, deletedAt: null, ...branchFilter,
      AND: [buildTicketAccessWhere(actor, { departmentId, branchIds: Array.isArray(branches) ? branches : [] })] },
  };
}
type Scope = Awaited<ReturnType<typeof scopeFor>>;

export async function getReportCapabilities(actor: JWTPayload) {
  const organizationId = requireOrganizationId(actor.organizationId);
  const org = await prisma.organization.findUnique({
    where: { id: organizationId }, select: { settings: true },
  });
  if (!org) throw new AppError("Organization not found", 404);
  return { vendors: parseExternalVendorSettings(org.settings).enabled };
}

// Assignment-date cohort. Completion means approved ticket closure recorded on the assignment.
async function aggregate(scope: Scope, vendorIds?: string[]): Promise<Aggregate[]> {
  if (vendorIds && !vendorIds.length) return [];
  const vendorFilter = vendorIds ? Prisma.sql`AND a."vendorId" IN (${Prisma.join(vendorIds)})` : Prisma.empty;
  const grouping = vendorIds ? Prisma.sql`GROUP BY a."vendorId"` : Prisma.empty;
  const vendorColumn = vendorIds ? Prisma.sql`a."vendorId"` : Prisma.sql`NULL::text`;
  return prisma.$queryRaw<Aggregate[]>(Prisma.sql`
    SELECT ${vendorColumn} AS "vendorId",
      COUNT(*) AS assignments, COUNT(DISTINCT a."ticketId") AS tickets,
      COUNT(*) FILTER (WHERE a."isActive" AND a."workStatus"::text IN
        ('ACCEPTED', 'IN_PROGRESS', 'PARTIALLY_COMPLETED')) AS "inProgress",
      COUNT(*) FILTER (WHERE a."completedAt" IS NOT NULL) AS completed,
      ((AVG(EXTRACT(EPOCH FROM (a."completedAt" - a."assignedAt")))
        FILTER (WHERE a."completedAt" >= a."assignedAt")) / 3600)::float8 AS "averageCompletionHours"
    FROM "ticket_vendor_assignments" a
    JOIN "tickets" t ON t.id = a."ticketId" AND t."organizationId" = a."organizationId"
    JOIN "vendors" v ON v.id = a."vendorId" AND v."organizationId" = a."organizationId"
    WHERE a."organizationId" = ${scope.organizationId} AND t."deletedAt" IS NULL
      AND a."assignedAt" >= ${scope.from} AND a."assignedAt" <= ${scope.to}
      ${scope.branchSql} ${scope.restrictedSql} ${vendorFilter} ${grouping}
  `);
}

function approvalWhere(scope: Scope): Prisma.TicketApprovalWhereInput {
  return {
    organizationId: scope.organizationId, status: "PENDING_APPROVAL",
    requestedAt: { gte: scope.from, lte: scope.to },
    ticket: scope.ticketFilter,
  };
}

function vendorFilter(organizationId: string, search?: string): Prisma.VendorWhereInput {
  return {
    organizationId,
    ...(search ? { OR: [
      { name: { contains: search, mode: "insensitive" } },
      { code: { contains: search, mode: "insensitive" } },
    ] } : {}),
  };
}

type VendorIdentity = { id: string; name: string; code: string; isActive: boolean };
async function vendorRows(scope: Scope, vendors: VendorIdentity[]) {
  const ids = vendors.map(v => v.id);
  const [rows, approvals] = await Promise.all([
    aggregate(scope, ids),
    ids.length ? prisma.ticketApproval.groupBy({
      by: ["vendorId"], where: { ...approvalWhere(scope), vendorId: { in: ids } }, _count: { _all: true },
    }) : Promise.resolve([]),
  ]);
  const byVendor = new Map(rows.map(r => [r.vendorId, r]));
  const approvalCounts = new Map(approvals.map(a => [a.vendorId, a._count._all]));
  return vendors.map(v => ({ ...v, ...counts(byVendor.get(v.id)), pendingApprovals: approvalCounts.get(v.id) ?? 0 }));
}

export async function getVendorReport(query: VendorReportQuery, actor: JWTPayload) {
  const scope = await scopeFor(query, actor);
  const { organizationId } = scope;
  const vendorWhere = vendorFilter(organizationId, query.search);
  if (query.vendorId) {
    const vendor = await prisma.vendor.findFirst({
      where: { id: query.vendorId, organizationId },
      select: { id: true, name: true, code: true, isActive: true },
    });
    if (!vendor) throw new AppError("Vendor not found", 404);
    const where: Prisma.TicketVendorAssignmentWhereInput = {
      organizationId, vendorId: vendor.id,
      assignedAt: { gte: scope.from, lte: scope.to }, ticket: scope.ticketFilter,
    };
    const [total, assignments, rows, pendingApprovals] = await Promise.all([
      prisma.ticketVendorAssignment.count({ where }),
      prisma.ticketVendorAssignment.findMany({
        where, orderBy: [{ assignedAt: "desc" }, { id: "desc" }],
        skip: (query.page - 1) * query.limit, take: query.limit,
        select: {
          id: true, assignedAt: true, completedAt: true, revokedAt: true, isActive: true, workStatus: true,
          ticket: { select: { id: true, ticketNo: true, subject: true, status: true, branchId: true } },
        },
      }),
      aggregate(scope, [vendor.id]),
      prisma.ticketApproval.count({ where: { ...approvalWhere(scope), vendorId: vendor.id } }),
    ]);
    return { type: "detail" as const, period: { from: scope.from, to: scope.to }, vendor,
      metrics: { ...counts(rows[0]), pendingApprovals }, assignments: { data: assignments, total, page: query.page, limit: query.limit } };
  }
  const [total, vendorCount, activeVendors, vendors, summaryRows, pendingApprovals] = await Promise.all([
    prisma.vendor.count({ where: vendorWhere }),
    prisma.vendor.count({ where: { organizationId } }),
    prisma.vendor.count({ where: { organizationId, isActive: true } }),
    prisma.vendor.findMany({
      where: vendorWhere, orderBy: [{ name: "asc" }, { id: "asc" }],
      skip: (query.page - 1) * query.limit, take: query.limit,
      select: { id: true, name: true, code: true, isActive: true },
    }),
    aggregate(scope),
    prisma.ticketApproval.count({ where: approvalWhere(scope) }),
  ]);
  return {
    type: "list" as const, period: { from: scope.from, to: scope.to },
    summary: { totalVendors: vendorCount, activeVendors, ...counts(summaryRows[0]), pendingApprovals },
    data: await vendorRows(scope, vendors),
    meta: { total, page: query.page, limit: query.limit },
  };
}

export type VendorReportRow = Extract<Awaited<ReturnType<typeof getVendorReport>>, { type: "list" }>["data"][number];

export async function getVendorExport(query: VendorReportQuery, actor: JWTPayload) {
  if (query.vendorId) throw new AppError("Vendor detail export is not supported", 400);
  const scope = await scopeFor(query, actor);
  const rows: VendorReportRow[] = [];
  let cursor: string | undefined;
  for (;;) {
    const vendors: VendorIdentity[] = await prisma.vendor.findMany({
      where: vendorFilter(scope.organizationId, query.search), orderBy: { id: "asc" },
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}), take: 100,
      select: { id: true, name: true, code: true, isActive: true },
    });
    rows.push(...await vendorRows(scope, vendors));
    if (vendors.length < 100) break;
    cursor = vendors[vendors.length - 1].id;
  }
  return rows.sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
}
