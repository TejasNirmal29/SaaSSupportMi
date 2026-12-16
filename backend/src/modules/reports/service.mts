// src/modules/reports/reports.service.mts
import { AppError } from "@/middlewares/error.middleware.mts";
import reportsRepository from "./repository.mts";
import { resolvePreset } from "./dto.mts";
import type {
  TechReportQueryDtoType,
  OverviewQueryDtoType,
  CustomerReportQueryDtoType,
} from "./dto.mts";
import type {
  TechReportResponse,
  OverviewReportResponse,
  CustomerReportResponse,
  SiteOverviewReport,
} from "./interface.mts";
import { endOfDay } from "date-fns/endOfDay";
import { startOfDay } from "date-fns/startOfDay";
import type { JWTPayload } from "@/lib/jwt.mts";
import { requireOrganizationId } from "@/lib/planLimits.mts";
import { getActorBranchIds, resolveTicketVisibility } from "@/lib/ticketAccess.mts";
import { prisma } from "@/lib/prisma.mts";

type ReportBranchScope = string | string[] | null;

export async function resolveReportBranchScope(
  actor: JWTPayload,
  requestedBranchId?: string,
): Promise<ReportBranchScope> {
  const organizationId = requireOrganizationId(actor.organizationId);
  const visibility = resolveTicketVisibility(actor);
  if (visibility === "BRANCH") {
    const allowedIds = await getActorBranchIds(actor);
    if (requestedBranchId && requestedBranchId !== "all") {
      if (!allowedIds.includes(requestedBranchId)) {
        throw new AppError("You do not have access to this branch", 403);
      }
      return requestedBranchId;
    }
    return allowedIds;
  }

  if (requestedBranchId && requestedBranchId !== "all") {
    const branch = await prisma.branch.findFirst({
      where: { id: requestedBranchId, organizationId },
      select: { id: true },
    });
    if (!branch) throw new AppError("Branch not found", 404);
    return requestedBranchId;
  }
  return null;
}

export function resolvePeriod(query: {
  preset?: string;
  from?: Date;
  to?: Date;
  date?: string;
}): {
  from: Date;
  to: Date;
} {
  // Single date picker — ?date=2025-06-15
  if (query.date) {
    const d = new Date(query.date);
    return { from: startOfDay(d), to: endOfDay(d) };
  }
  if (query.preset) return resolvePreset(query.preset);
  if (query.from && query.to) return { from: query.from, to: query.to };
  return resolvePreset("this_month");
}

class ReportsService {
  // ── Overview ─────────────────────────────────────────────────────────────
  async getOverview(
    query: OverviewQueryDtoType,
    actor: JWTPayload,
  ): Promise<OverviewReportResponse> {
    const { from, to } = resolvePeriod(query);
    const organizationId = requireOrganizationId(actor.organizationId);
    const branchScope = await resolveReportBranchScope(actor, query.branchId);
    const data = await reportsRepository.getOverviewReport(
      from,
      to,
      organizationId,
      branchScope,
    );
    return { type: "overview", data };
  }

  // ── Technician report (list or detail) ────────────────────────────────────
  async getTechReport(
    query: TechReportQueryDtoType,
    actor: JWTPayload,
  ): Promise<TechReportResponse> {
    const { from, to } = resolvePeriod(query);
    const organizationId = requireOrganizationId(actor.organizationId);
    const branchId = await resolveReportBranchScope(actor, query.branchId);

    if (query.technicianId) {
      const data = await reportsRepository.getTechnicianDetail(
        query.technicianId,
        from,
        to,
        organizationId,
        branchId,
      );
      if (!data) throw new AppError("User not found", 404);
      return { type: "detail", data };
    }

    const [{ data, total }, siteOverview, leaderboard] = await Promise.all([
      reportsRepository.getTechnicianSummaryList(from, to, organizationId, {
        city: query.city,
        search: query.search,
        page: query.page,
        limit: query.limit,
        branchId,
      }),
      reportsRepository.getSiteOverview(from, to, organizationId, {
        city: query.city,
        search: query.search,
        branchId,
      }),
      reportsRepository.getLeaderboard(
        from,
        to,
        organizationId,
        query.city,
        branchId,
        query.search,
      ),
    ]);

    return {
      type: "list",
      summary: {
        period: { from, to },
        data,
        meta: {
          total,
          page: query.page,
          limit: query.limit,
          totalPages: Math.ceil(total / query.limit),
        },
      },
      siteOverview,
      leaderboard,
    };
  }

  // ── Customer report (list or detail) ─────────────────────────────────────
  async getCustomerReport(
    query: CustomerReportQueryDtoType,
    actor: JWTPayload,
  ): Promise<CustomerReportResponse> {
    const { from, to } = resolvePeriod(query);
    const organizationId = requireOrganizationId(actor.organizationId);
    const branchId = await resolveReportBranchScope(actor, query.branchId);

    if (query.customerId) {
      const data = await reportsRepository.getCustomerDetail(
        query.customerId,
        from,
        to,
        organizationId,
        branchId,
      );
      if (!data) throw new AppError("Customer not found", 404);
      return { type: "detail", data };
    }

    const { data, totals, total } = await reportsRepository.getCustomerList(
      from,
      to,
      organizationId,
      {
        city: query.city,
        search: query.search,
        page: query.page,
        limit: query.limit,
        branchId,
      },
    );

    return {
      type: "list",
      data,
      totals,
      meta: {
        total,
        page: query.page,
        limit: query.limit,
        totalPages: Math.ceil(total / query.limit),
      },
    };
  }

  async getCustomerPerformanceExport(
    query: CustomerReportQueryDtoType,
    actor: JWTPayload,
  ): Promise<SiteOverviewReport> {
    const { from, to } = resolvePeriod(query);
    const organizationId = requireOrganizationId(actor.organizationId);
    const branchId = await resolveReportBranchScope(actor, query.branchId);
    const { data, totals, total } = await reportsRepository.getCustomerList(
      from,
      to,
      organizationId,
      {
        city: query.city,
        search: query.search,
        page: 1,
        limit: 10_000,
        branchId,
      },
    );

    if (total > data.length) {
      throw new AppError(
        "This report exceeds the 10,000-customer export limit. Narrow the filters and try again.",
        413,
      );
    }

    return {
      period: { from, to },
      filters: { city: query.city },
      sites: data,
      totals,
    };
  }

  async getMyTechReport(
    query: OverviewQueryDtoType,
    technicianId: string,
    actor: JWTPayload,
  ): Promise<TechReportResponse> {
    const { from, to } = resolvePeriod(query);
    const organizationId = requireOrganizationId(actor.organizationId);
    const branchScope = await resolveReportBranchScope(actor, query.branchId);
    const data = await reportsRepository.getTechnicianDetail(
      technicianId,
      from,
      to,
      organizationId,
      branchScope,
    );
    if (!data) throw new AppError("Not found", 404);
    return { type: "detail", data };
  }
}

export default new ReportsService();
