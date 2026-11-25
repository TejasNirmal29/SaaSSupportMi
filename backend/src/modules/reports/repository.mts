// src/modules/reports/reports.repository.mts
import { prisma } from "@/lib/prisma.mts";
import { Prisma, Role } from "@prisma/client.ts";
import { eachDayOfInterval, format } from "date-fns";
import type {
  TicketSummary,
  LeaderboardEntry,
  SiteOverviewRow,
  SiteOverviewReport,
  TechnicianDetailReport,
  TechnicianSummaryRow,
  ClockLogEntry,
  OverviewReport,
  OverviewKpis,
  CategoryBreakdown,
  CityBreakdown,
  DailyTrend,
  PriorityBreakdown,
  OverviewSla,
  CustomerDetailReport,
  RecentTicketRow,
} from "./interface.mts";

// ─── Helpers ──────────────────────────────────────────────────────────────────

type BranchScope = string | string[] | null | undefined;

function branchTicketWhere(scope: BranchScope): Prisma.TicketWhereInput {
  if (Array.isArray(scope)) return { branchId: { in: scope } };
  return scope ? { branchId: scope } : {};
}

function branchAgentWhere(
  scope: BranchScope,
): Prisma.UserWhereInput {
  if (typeof scope === "string") {
    return {
      OR: [
        { branchId: scope },
        { branchMemberships: { some: { branchId: scope } } },
      ],
    };
  }
  if (!Array.isArray(scope)) return {};
  return {
    OR: [
      { branchId: { in: scope } },
      { branchMemberships: { some: { branchId: { in: scope } } } },
    ],
  };
}

function branchCustomerWhere(scope: BranchScope): Prisma.CustomerWhereInput {
  return scope ? { tickets: { some: branchTicketWhere(scope) } } : {};
}

function initials(name: string): string {
  return name
    .split(" ")
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("");
}

function agentWhere(organizationId: string, extra: Prisma.UserWhereInput = {}) {
  return { organizationId, role: Role.EMPLOYEE, ...extra };
}

function ticketsForAgents(ids: string[]): Prisma.TicketWhereInput {
  return {
    OR: [
      { assigneeId: { in: ids } },
      { ticketAssignments: { some: { assigneeId: { in: ids } } } },
    ],
  };
}
function ticketWhere(
  from: Date,
  to: Date,
  organizationId: string,
  extra: Prisma.TicketWhereInput = {},
): Prisma.TicketWhereInput {
  return {
    createdAt: { gte: from, lte: to },
    organizationId,
    deletedAt: null,
    ...extra,
  };
}

function buildSummary(
  rows: { status: string; _count: number }[],
): TicketSummary {
  const get = (s: string) => rows.find((r) => r.status === s)?._count ?? 0;
  const total = rows.reduce((a, r) => a + r._count, 0);
  const done = get("CLOSED");
  const partialDone = get("IN_PROGRESS");
  return {
    total,
    done,
    pending: get("OPEN"),
    partialDone,
    inProgress: partialDone,
    waiting: get("PENDING"),
    completionRate: total > 0 ? Math.round((done / total) * 100) : 0,
  };
}

async function groupTicketsByStatus(
  where: Prisma.TicketWhereInput,
  groupField: string,
): Promise<{ key: string | null; status: string; _count: number }[]> {
  const rows = await prisma.ticket.groupBy({
    by: [groupField, "status"] as any,
    where,
    orderBy: [],
    _count: { _all: true },
  });
  return (rows as any[]).map((r) => ({
    key: (r[groupField] as string | null) ?? null,
    status: r.status as string,
    _count: r._count._all as number,
  }));
}

// ─── Repository ───────────────────────────────────────────────────────────────

class ReportsRepository {
  // ═══════════════════════════════════════════════════════════════════════════
  //  OVERVIEW  — cross-entity KPIs for super-admin dashboard
  // ═══════════════════════════════════════════════════════════════════════════

  async getOverviewReport(
    from: Date,
    to: Date,
    organizationId: string,
    branchId?: BranchScope,
  ): Promise<OverviewReport> {
    const tWhere = ticketWhere(
      from,
      to,
      organizationId,
      branchTicketWhere(branchId),
    );

    // src/modules/reports/reports.repository.mts  — getOverviewReport(), Promise.all

    const now = new Date();
    const atRiskHorizon = new Date(now.getTime() + 2 * 3_600_000);

    const [
      allTicketStatuses,
      activeTechCount,
      totalTechCount,
      activeCustomerCount,
      totalCustomerCount,
      ticketCategoryBreakdownRows,
      dailyRaw,
      topCustomerRows,
      priorityRows,
      slaBreached,
      slaAtRisk,
    ] = await Promise.all([
      prisma.ticket.groupBy({
        by: ["status"],
        where: tWhere,
        _count: { _all: true },
      }),

      prisma.user.count({
        where: agentWhere(organizationId, {
          isActive: true,
          ...branchAgentWhere(branchId),
        }),
      }),

      prisma.user.count({
        where: agentWhere(organizationId, branchAgentWhere(branchId)),
      }),

      prisma.ticket
        .findMany({
          where: tWhere,
          select: { customerId: true },
          distinct: ["customerId"],
        })
        .then((rows) => rows.length),

      prisma.customer.count({
        where: {
          isActive: true,
          organizationId,
          deletedAt: null,
          ...(branchId
            ? { tickets: { some: branchTicketWhere(branchId) } }
            : {}),
        },
      }),

      prisma.ticket.groupBy({
        by: ["categoryId", "status"] as any,
        where: tWhere,
        _count: { _all: true },
        orderBy: [],
      }),

      prisma.$queryRaw<{ day: Date; status: string; cnt: bigint }[]>(Prisma.sql`
        SELECT DATE_TRUNC('day', "createdAt") AS day, status, COUNT(*)::int AS cnt
        FROM tickets
        WHERE "createdAt" >= ${from} AND "createdAt" <= ${to}
          AND "organizationId" = ${organizationId}
          AND "deletedAt" IS NULL
          ${Array.isArray(branchId)
            ? branchId.length
              ? Prisma.sql`AND "branchId" IN (${Prisma.join(branchId)})`
              : Prisma.sql`AND FALSE`
            : branchId
              ? Prisma.sql`AND "branchId" = ${branchId}`
              : Prisma.empty}
        GROUP BY 1, 2
        ORDER BY 1
      `),

      prisma.ticket.groupBy({
        by: ["customerId", "status"] as any,
        where: tWhere,
        _count: { _all: true },
        orderBy: [],
      }),

      prisma.ticket.groupBy({
        by: ["priority", "status"] as any,
        where: tWhere,
        _count: { _all: true },
        orderBy: [],
      }),

      prisma.ticket.count({
        where: {
          ...tWhere,
          status: { not: "CLOSED" },
          slaDueAt: { not: null, lte: now },
        },
      }),

      prisma.ticket.count({
        where: {
          ...tWhere,
          status: { not: "CLOSED" },
          slaDueAt: { not: null, gt: now, lte: atRiskHorizon },
        },
      }),
    ]);

    // ── KPIs ────────────────────────────────────────────────────────────────
    const statusMap = new Map(
      allTicketStatuses.map((r: any) => [
        r.status as string,
        r._count._all as number,
      ]),
    );
    const totalTickets = [...statusMap.values()].reduce((a, v) => a + v, 0);
    const done = statusMap.get("CLOSED") ?? 0;
    const pending = statusMap.get("OPEN") ?? 0;
    const partialDone = statusMap.get("IN_PROGRESS") ?? 0;
    const waiting = statusMap.get("PENDING") ?? 0;

    const kpis: OverviewKpis = {
      totalTickets,
      pending,
      partialDone,
      inProgress: partialDone,
      waiting,
      done,
      completionRate:
        totalTickets > 0 ? Math.round((done / totalTickets) * 100) : 0,
      activeTechnicians: activeTechCount,
      totalTechnicians: totalTechCount,
      activeCustomers: activeCustomerCount,
      totalCustomers: totalCustomerCount,
    };

    const sla: OverviewSla = {
      atRisk: slaAtRisk,
      breached: slaBreached,
    };

    // ── By Priority ─────────────────────────────────────────────────────────
    const priAgg = new Map<string, { total: number; open: number }>();
    for (const r of priorityRows as any[]) {
      const priority = (r.priority as string) ?? "UNKNOWN";
      if (!priAgg.has(priority)) priAgg.set(priority, { total: 0, open: 0 });
      const entry = priAgg.get(priority)!;
      const cnt = r._count._all as number;
      entry.total += cnt;
      if (r.status !== "CLOSED") entry.open += cnt;
    }
    const priorityOrder = ["URGENT", "HIGH", "MEDIUM", "LOW"];
    const byPriority: PriorityBreakdown[] = [...priAgg.entries()]
      .map(([priority, v]) => ({
        priority,
        total: v.total,
        open: v.open,
      }))
      .sort(
        (a, b) =>
          (priorityOrder.indexOf(a.priority) + 1 || 99) -
          (priorityOrder.indexOf(b.priority) + 1 || 99),
      );

    // ── Daily Trend ─────────────────────────────────────────────────────────
    const dayMap = new Map<
      string,
      { total: number; done: number; pending: number }
    >();
    for (const r of dailyRaw) {
      const key = format(new Date(r.day), "yyyy-MM-dd");
      if (!dayMap.has(key)) dayMap.set(key, { total: 0, done: 0, pending: 0 });
      const entry = dayMap.get(key)!;
      const cnt = Number(r.cnt);
      entry.total += cnt;
      if (r.status === "CLOSED") entry.done += cnt;
      if (r.status === "OPEN") entry.pending += cnt;
    }
    const dailyTrend: DailyTrend[] = eachDayOfInterval({
      start: from,
      end: to,
    }).map((day) => {
      const key = format(day, "yyyy-MM-dd");
      return {
        date: key,
        ...(dayMap.get(key) ?? { total: 0, done: 0, pending: 0 }),
      };
    });

    // ── By Category ─────────────────────────────────────────────────────────
    const catIds = [
      ...new Set(
        (ticketCategoryBreakdownRows as any[])
          .map((r: any) => r.categoryId as string | null)
          .filter((id): id is string => Boolean(id)),
      ),
    ];
    const cats = await prisma.ticketCategory.findMany({
      where: { id: { in: catIds } },
      select: { id: true, name: true },
    });
    const catNameMap = new Map(cats.map((c) => [c.id, c.name]));

    const catAgg = new Map<
      string,
      { total: number; done: number; pending: number }
    >();
    for (const r of ticketCategoryBreakdownRows as any[]) {
      const id = (r.categoryId as string | null) ?? "uncategorized";
      if (!catAgg.has(id)) catAgg.set(id, { total: 0, done: 0, pending: 0 });
      const entry = catAgg.get(id)!;
      const cnt = r._count._all as number;
      entry.total += cnt;
      if (r.status === "CLOSED") entry.done += cnt;
      if (r.status === "OPEN") entry.pending += cnt;
    }

    const byCategory: CategoryBreakdown[] = [...catAgg.entries()]
      .map(([id, v]) => ({
        categoryId: id,
        categoryName: catNameMap.get(id) ?? "Uncategorized",
        total: v.total,
        done: v.done,
        pending: v.pending,
        completionRate: v.total > 0 ? Math.round((v.done / v.total) * 100) : 0,
      }))
      .sort((a, b) => b.total - a.total);

    // ── By City ─────────────────────────────────────────────────────────────
    const techsByCity = await prisma.user.groupBy({
      by: ["city"] as any,
      where: agentWhere(organizationId, {
        isActive: true,
        ...branchAgentWhere(branchId),
      }),
      _count: { _all: true },
    });

    const cityTickets = await prisma.$queryRaw<
      { city: string; status: string; cnt: bigint }[]
    >`
      SELECT u.city, t.status, COUNT(*)::int AS cnt
      FROM tickets t
      JOIN users u ON t."assigneeId" = u.id AND u.role = 'EMPLOYEE'
      WHERE t."createdAt" >= ${from} AND t."createdAt" <= ${to}
        AND t."organizationId" = ${organizationId}
        AND t."deletedAt" IS NULL
        AND u."organizationId" = ${organizationId}
        AND t."assigneeId" IS NOT NULL
        ${Array.isArray(branchId)
          ? branchId.length
            ? Prisma.sql`AND t."branchId" IN (${Prisma.join(branchId)})`
            : Prisma.sql`AND FALSE`
          : branchId
            ? Prisma.sql`AND t."branchId" = ${branchId}`
            : Prisma.empty}
      GROUP BY 1, 2
    `;

    const cityMap = new Map<
      string,
      { techCount: number; total: number; done: number }
    >();
    for (const r of techsByCity as any[]) {
      const city = r.city as string;
      cityMap.set(city, {
        techCount: r._count._all as number,
        total: 0,
        done: 0,
      });
    }
    for (const r of cityTickets) {
      const city = r.city;
      if (!cityMap.has(city))
        cityMap.set(city, { techCount: 0, total: 0, done: 0 });
      const entry = cityMap.get(city)!;
      const cnt = Number(r.cnt);
      entry.total += cnt;
      if (r.status === "CLOSED") entry.done += cnt;
    }

    const byCity: CityBreakdown[] = [...cityMap.entries()]
      .map(([city, v]) => ({
        city,
        totalTechnicians: v.techCount,
        totalTickets: v.total,
        done: v.done,
        completionRate: v.total > 0 ? Math.round((v.done / v.total) * 100) : 0,
      }))
      .sort((a, b) => b.totalTickets - a.totalTickets)
      .slice(0, 10);

    // ── Top Technicians (leaderboard top 5) ─────────────────────────────────
    const topTechnicians = await this.getLeaderboard(
      from,
      to,
      organizationId,
      undefined,
      branchId,
    );

    // ── Top Customers ────────────────────────────────────────────────────────
    const custAgg = new Map<string, { status: string; _count: number }[]>();
    for (const r of topCustomerRows as any[]) {
      const id = r.customerId as string | null;
      if (id === null) continue;
      if (!custAgg.has(id)) custAgg.set(id, []);
      custAgg
        .get(id)!
        .push({ status: r.status as string, _count: r._count._all as number });
    }
    const topCustIds = [...custAgg.entries()]
      .map(([id, rows]) => ({
        id,
        total: rows.reduce((a, r) => a + r._count, 0),
      }))
      .sort((a, b) => b.total - a.total)
      .slice(0, 5)
      .map((e) => e.id);

    const topCusts = await prisma.customer.findMany({
      where: { id: { in: topCustIds }, organizationId },
      select: {
        id: true,
        companyName: true,
        city: true,
      },
    });

    return {
      period: { from, to },
      kpis,
      dailyTrend,
      byCategory,
      byPriority,
      sla,
      byCity,
      topTechnicians: topTechnicians.slice(0, 5),
      topCustomers: topCusts.map((c) => {
        const rows = custAgg.get(c.id) ?? [];
        const tickets = buildSummary(rows);
        return {
          id: c.id,
          customerId: c.id,
          companyName: c.companyName,
          city: c.city,
          category: null,
          totalTickets: tickets.total,
          tickets,
        };
      }),
    };
  }

  // ═══════════════════════════════════════════════════════════════════════════
  //  LEADERBOARD
  // ═══════════════════════════════════════════════════════════════════════════

  async getLeaderboard(
    from: Date,
    to: Date,
    organizationId: string,
    city?: string,
    branchId?: BranchScope,
    search?: string,
  ): Promise<LeaderboardEntry[]> {
    const branchScope = branchAgentWhere(branchId);
    const technicians = await prisma.user.findMany({
      where: agentWhere(organizationId, {
        isActive: true,
        ...(Object.keys(branchScope).length > 0 ? { AND: [branchScope] } : {}),
        ...(city && { city: { contains: city, mode: "insensitive" } }),
        ...(search && {
          OR: [
            { name: { contains: search, mode: "insensitive" } },
            { city: { contains: search, mode: "insensitive" } },
            { employeeId: { contains: search, mode: "insensitive" } },
          ],
        }),
      }),
      select: { id: true, employeeId: true, name: true, city: true },
      orderBy: { name: "asc" },
    });
    if (technicians.length === 0) return [];

    const ids = technicians.map((t) => t.id);
    const [ticketRows, clockLogs] = await Promise.all([
      groupTicketsByStatus(
        ticketWhere(from, to, organizationId, {
          ...ticketsForAgents(ids),
          ...branchTicketWhere(branchId),
        }),
        "assigneeId",
      ),
      // Clock-in module removed from tickets-only product
      Promise.resolve(
        [] as {
          technicianId: string;
          clockIn: Date | null;
          clockOut: Date | null;
        }[],
      ),
    ]);

    // hours per technician
    const hoursMap = new Map<string, { total: number; days: number }>();
    for (const cl of clockLogs) {
      if (!hoursMap.has(cl.technicianId))
        hoursMap.set(cl.technicianId, { total: 0, days: 0 });
      const entry = hoursMap.get(cl.technicianId)!;
      entry.days += 1;
      if (cl.clockIn && cl.clockOut) {
        entry.total += (cl.clockOut.getTime() - cl.clockIn.getTime()) / 36e5;
      }
    }

    return technicians
      .map((t) => {
        const rows = ticketRows.filter((r) => r.key === t.id);
        const total = rows.reduce((a, r) => a + r._count, 0);
        const done = rows.find((r) => r.status === "CLOSED")?._count ?? 0;
        const pending = rows.find((r) => r.status === "OPEN")?._count ?? 0;
        const partialDone =
          rows.find((r) => r.status === "IN_PROGRESS")?._count ?? 0;
        const hrs = hoursMap.get(t.id);
        return {
          rank: 0,
          technicianId: t.id,
          techId: t.employeeId ?? "",
          fullName: t.name,
          city: t.city ?? "",
          initials: initials(t.name),
          totalCalls: total,
          done,
          pending,
          partialDone,
          completionRate: total > 0 ? Math.round((done / total) * 100) : 0,
          daysWorked: hrs?.days ?? 0,
          avgHoursWorked:
            hrs && hrs.days > 0
              ? Math.round((hrs.total / hrs.days) * 10) / 10
              : null,
        };
      })
      .sort((a, b) => b.done - a.done || b.completionRate - a.completionRate)
      .map((e, i) => ({ ...e, rank: i + 1 }));
  }

  // ═══════════════════════════════════════════════════════════════════════════
  //  TECHNICIAN LIST
  // ═══════════════════════════════════════════════════════════════════════════

  async getTechnicianSummaryList(
    from: Date,
    to: Date,
    organizationId: string,
    opts: {
      city?: string;
      search?: string;
      page: number;
      limit: number;
      branchId?: BranchScope;
    },
  ): Promise<{ data: TechnicianSummaryRow[]; total: number }> {
    const branchScope = branchAgentWhere(opts.branchId);
    const where: Prisma.UserWhereInput = agentWhere(organizationId, {
      isActive: true,
      ...(Object.keys(branchScope).length > 0 ? { AND: [branchScope] } : {}),
      ...(opts.city && { city: { contains: opts.city, mode: "insensitive" } }),
      ...(opts.search && {
        OR: [
          { name: { contains: opts.search, mode: "insensitive" } },
          { city: { contains: opts.search, mode: "insensitive" } },
          { employeeId: { contains: opts.search, mode: "insensitive" } },
        ],
      }),
    });

    const [technicians, total] = await prisma.$transaction([
      prisma.user.findMany({
        where,
        select: {
          id: true,
          employeeId: true,
          name: true,
          city: true,
          isActive: true,
        },
        orderBy: { name: "asc" },
        skip: (opts.page - 1) * opts.limit,
        take: opts.limit,
      }),
      prisma.user.count({ where }),
    ]);

    if (technicians.length === 0) return { data: [], total };

    const ids = technicians.map((t) => t.id);
    const [ticketRows, clockLogs] = await Promise.all([
      groupTicketsByStatus(
        ticketWhere(from, to, organizationId, {
          ...ticketsForAgents(ids),
          ...branchTicketWhere(opts.branchId),
        }),
        "assigneeId",
      ),
      Promise.resolve([] as { technicianId: string }[]),
    ]);

    const daysMap = new Map<string, number>();
    for (const cl of clockLogs)
      daysMap.set(cl.technicianId, (daysMap.get(cl.technicianId) ?? 0) + 1);

    const data: TechnicianSummaryRow[] = technicians.map((t) => ({
      technicianId: t.id,
      techId: t.employeeId ?? "",
      fullName: t.name,
      city: t.city ?? "",
      initials: initials(t.name),
      isActive: t.isActive,
      tickets: buildSummary(
        ticketRows
          .filter((r) => r.key === t.id)
          .map((r) => ({ status: r.status, _count: r._count })),
      ),
      daysWorked: daysMap.get(t.id) ?? 0,
    }));

    return { data, total };
  }

  // ═══════════════════════════════════════════════════════════════════════════
  //  SITE OVERVIEW  (grouped by customer)
  // ═══════════════════════════════════════════════════════════════════════════

  async getSiteOverview(
    from: Date,
    to: Date,
    organizationId: string,
    opts: {
      city?: string;
      search?: string;
      technicianId?: string;
      branchId?: BranchScope;
    },
  ): Promise<SiteOverviewReport> {
    const tWhere = ticketWhere(from, to, organizationId, {
      ...(opts.technicianId && ticketsForAgents([opts.technicianId])),
      ...branchTicketWhere(opts.branchId),
    });

    const rows = await groupTicketsByStatus(tWhere, "customerId");
    const customerIds = [
      ...new Set(
        rows
          .map((r) => r.key)
          .filter((id): id is string => id !== null),
      ),
    ];

    const customers = await prisma.customer.findMany({
      where: {
        organizationId,
        id: { in: customerIds },
        isActive: true,
        deletedAt: null,
        ...(opts.city && {
          city: { contains: opts.city, mode: "insensitive" },
        }),
        ...(opts.search && {
          OR: [
            { companyName: { contains: opts.search, mode: "insensitive" } },
            { city: { contains: opts.search, mode: "insensitive" } },
          ],
        }),
      },
      select: {
        id: true,
        companyName: true,
        city: true,
      },
    });

    const customerMap = new Map(customers.map((c) => [c.id, c]));

    const sites: SiteOverviewRow[] = customers
      .map((c) => ({
        customerId: c.id,
        companyName: c.companyName,
        city: c.city,
        tickets: buildSummary(
          rows
            .filter((r) => r.key === c.id)
            .map((r) => ({ status: r.status, _count: r._count })),
        ),
      }))
      .sort((a, b) => b.tickets.total - a.tickets.total);

    const allRows = rows
      .filter((r) => r.key !== null && customerMap.has(r.key))
      .map((r) => ({ status: r.status, _count: r._count }));
    const totMap = new Map<string, number>();
    for (const r of allRows)
      totMap.set(r.status, (totMap.get(r.status) ?? 0) + r._count);
    const totalsRows = [...totMap.entries()].map(([status, _count]) => ({
      status,
      _count,
    }));

    return {
      period: { from, to },
      filters: { city: opts.city, technicianId: opts.technicianId },
      sites,
      totals: buildSummary(totalsRows),
    };
  }

  // ═══════════════════════════════════════════════════════════════════════════
  //  TECHNICIAN DETAIL
  // ═══════════════════════════════════════════════════════════════════════════

  async getTechnicianDetail(
    technicianId: string,
    from: Date,
    to: Date,
    organizationId: string,
    branchId?: BranchScope,
  ): Promise<TechnicianDetailReport | null> {
    const tech = await prisma.user.findFirst({
      where: {
        id: technicianId,
        ...agentWhere(organizationId, branchAgentWhere(branchId)),
      },
      select: {
        id: true,
        employeeId: true,
        name: true,
        city: true,
        isActive: true,
      },
    });
    if (!tech) return null;

    const tWhere = ticketWhere(from, to, organizationId, {
      ...ticketsForAgents([technicianId]),
      ...branchTicketWhere(branchId),
    });

    const [statusRows, recentTickets, clockLogs, leaderboard, catRows] =
      await Promise.all([
        groupTicketsByStatus(tWhere, "assigneeId"),
        prisma.ticket.findMany({
          where: tWhere,
          orderBy: { createdAt: "desc" },
          take: 25,
          select: {
            id: true,
            ticketNo: true,
            subject: true,
            status: true,
            priority: true,
            createdAt: true,
            closedAt: true,
            customer: { select: { companyName: true } },
            category: { select: { name: true } },
          },
        }),
        Promise.resolve(
          [] as { date: Date; clockIn: Date | null; clockOut: Date | null }[],
        ),
        this.getLeaderboard(from, to, organizationId, undefined, branchId),
        // tickets by category
        prisma.ticket.groupBy({
          by: ["categoryId", "status"] as any,
          where: tWhere,
          _count: { _all: true },
          orderBy: [],
        }),
      ]);

    // Timesheet
    const clockMap = new Map(
      clockLogs.map((cl) => [format(cl.date, "yyyy-MM-dd"), cl]),
    );
    const timesheet: ClockLogEntry[] = eachDayOfInterval({
      start: from,
      end: to,
    }).map((day) => {
      const key = format(day, "yyyy-MM-dd");
      const log = clockMap.get(key);
      let hoursWorked: number | null = null;
      if (log?.clockIn && log.clockOut) {
        hoursWorked =
          Math.round(
            ((log.clockOut.getTime() - log.clockIn.getTime()) / 36e5) * 10,
          ) / 10;
      }
      return {
        date: key,
        clockIn: log?.clockIn ?? null,
        clockOut: log?.clockOut ?? null,
        hoursWorked,
      };
    });

    const daysPresent = clockLogs.length;
    const totalHours = clockLogs.reduce((acc, cl) => {
      if (cl.clockIn && cl.clockOut)
        return acc + (cl.clockOut.getTime() - cl.clockIn.getTime()) / 36e5;
      return acc;
    }, 0);

    // Category breakdown
    const catIds = [
      ...new Set(
        (catRows as any[])
          .map((r: any) => r.categoryId as string | null)
          .filter((id): id is string => Boolean(id)),
      ),
    ];
    const catNames = await prisma.ticketCategory.findMany({
      where: { id: { in: catIds } },
      select: { id: true, name: true },
    });
    const catNameMap = new Map(catNames.map((c) => [c.id, c.name]));
    const catAgg = new Map<string, { total: number; done: number }>();
    for (const r of catRows as any[]) {
      const id = (r.categoryId as string | null) ?? "uncategorized";
      if (!catAgg.has(id)) catAgg.set(id, { total: 0, done: 0 });
      const e = catAgg.get(id)!;
      e.total += r._count._all as number;
      if (r.status === "CLOSED") e.done += r._count._all as number;
    }
    const ticketsByCategory = [...catAgg.entries()]
      .map(([id, v]) => ({
        category: catNameMap.get(id) ?? "Uncategorized",
        total: v.total,
        done: v.done,
      }))
      .sort((a, b) => b.total - a.total);

    const myRows = statusRows
      .filter((r) => r.key === technicianId)
      .map((r) => ({ status: r.status, _count: r._count }));

    const recentMapped: RecentTicketRow[] = recentTickets.map((t) => ({
      id: t.id,
      ticketNo: t.ticketNo,
      subject: t.subject,
      status: t.status,
      priority: t.priority,
      customerName: t.customer?.companyName ?? "—",
      category: t.category?.name ?? "—",
      createdAt: t.createdAt,
      closedAt: t.closedAt,
    }));

    return {
      technicianId: tech.id,
      techId: tech.employeeId ?? "",
      fullName: tech.name,
      city: tech.city ?? "",
      isActive: tech.isActive,
      initials: initials(tech.name),
      period: { from, to },
      tickets: { ...buildSummary(myRows), recentTickets: recentMapped },
      ticketsByCategory,
      timesheet,
      timesheetSummary: {
        daysPresent,
        totalHours: Math.round(totalHours * 10) / 10,
        avgHoursPerDay:
          daysPresent > 0
            ? Math.round((totalHours / daysPresent) * 10) / 10
            : null,
      },
      leaderboard,
    };
  }

  // ═══════════════════════════════════════════════════════════════════════════
  //  CUSTOMER LIST
  // ═══════════════════════════════════════════════════════════════════════════

  async getCustomerList(
    from: Date,
    to: Date,
    organizationId: string,
    opts: {
      city?: string;
      search?: string;
      page: number;
      limit: number;
      branchId?: BranchScope;
    },
  ): Promise<{
    data: SiteOverviewRow[];
    totals: TicketSummary;
    total: number;
  }> {
    const where: Prisma.CustomerWhereInput = {
      organizationId,
      isActive: true,
      deletedAt: null,
      ...branchCustomerWhere(opts.branchId),
      ...(opts.city && { city: { contains: opts.city, mode: "insensitive" } }),
      ...(opts.search && {
        OR: [
          { companyName: { contains: opts.search, mode: "insensitive" } },
          { city: { contains: opts.search, mode: "insensitive" } },
        ],
      }),
    };

    const [customers, total] = await prisma.$transaction([
      prisma.customer.findMany({
        where,
        select: {
          id: true,
          companyName: true,
          city: true,
        },
        orderBy: { companyName: "asc" },
        skip: (opts.page - 1) * opts.limit,
        take: opts.limit,
      }),
      prisma.customer.count({ where }),
    ]);

    if (customers.length === 0)
      return { data: [], totals: buildSummary([]), total };

    const rows = await groupTicketsByStatus(
      ticketWhere(from, to, organizationId, {
        customerId: { in: customers.map((c) => c.id) },
      ...branchTicketWhere(opts.branchId),
      }),
      "customerId",
    );

    const data: SiteOverviewRow[] = customers.map((c) => ({
      customerId: c.id,
      companyName: c.companyName,
      city: c.city,
      tickets: buildSummary(
        rows
          .filter((r) => r.key === c.id)
          .map((r) => ({ status: r.status, _count: r._count })),
      ),
    }));

    const allRows = rows.map((r) => ({ status: r.status, _count: r._count }));
    const totMap = new Map<string, number>();
    for (const r of allRows)
      totMap.set(r.status, (totMap.get(r.status) ?? 0) + r._count);
    const totals = buildSummary(
      [...totMap.entries()].map(([status, _count]) => ({ status, _count })),
    );

    return { data, totals, total };
  }

  // ═══════════════════════════════════════════════════════════════════════════
  //  CUSTOMER DETAIL
  // ═══════════════════════════════════════════════════════════════════════════

  async getCustomerDetail(
    customerId: string,
    from: Date,
    to: Date,
    organizationId: string,
    branchId?: BranchScope,
  ): Promise<CustomerDetailReport | null> {
    const customer = await prisma.customer.findFirst({
        where: {
          id: customerId,
          organizationId,
          deletedAt: null,
          ...branchCustomerWhere(branchId),
        },
      select: {
        id: true,
        companyName: true,
        city: true,
        isActive: true,
      },
    });
    if (!customer) return null;

    const tWhere = ticketWhere(from, to, organizationId, {
      customerId,
      ...branchTicketWhere(branchId),
    });

    const [statusRows, recentTickets, catRows, techRows] = await Promise.all([
      groupTicketsByStatus(tWhere, "customerId"),
      prisma.ticket.findMany({
        where: tWhere,
        orderBy: { createdAt: "desc" },
        take: 25,
        select: {
          id: true,
          ticketNo: true,
          subject: true,
          status: true,
          priority: true,
          createdAt: true,
          closedAt: true,
          customer: { select: { companyName: true } },
          category: { select: { name: true } },
        },
      }),
      prisma.ticket.groupBy({
        by: ["categoryId", "status"] as any,
        where: tWhere,
        _count: { _all: true },
        orderBy: [],
      }),
      prisma.ticket.groupBy({
        by: ["assigneeId", "status"] as any,
        where: { ...tWhere, assigneeId: { not: null } },
        _count: { _all: true },
        orderBy: [],
      }),
    ]);

    // Category breakdown
    const catIds = [
      ...new Set(
        (catRows as any[])
          .map((r: any) => r.categoryId as string | null)
          .filter((id): id is string => Boolean(id)),
      ),
    ];
    const catNames = await prisma.ticketCategory.findMany({
      where: { id: { in: catIds } },
      select: { id: true, name: true },
    });
    const catNameMap = new Map(catNames.map((c) => [c.id, c.name]));
    const catAgg = new Map<string, { total: number; done: number }>();
    for (const r of catRows as any[]) {
      const id = (r.categoryId as string | null) ?? "uncategorized";
      if (!catAgg.has(id)) catAgg.set(id, { total: 0, done: 0 });
      const e = catAgg.get(id)!;
      e.total += r._count._all as number;
      if (r.status === "CLOSED") e.done += r._count._all as number;
    }
    const ticketsByCategory = [...catAgg.entries()]
      .map(([id, v]) => ({
        category: catNameMap.get(id) ?? "Uncategorized",
        total: v.total,
        done: v.done,
      }))
      .sort((a, b) => b.total - a.total);

    // Technician breakdown
    const techIds = [
      ...new Set(
        (techRows as any[])
          .map((r: any) => r.assigneeId as string)
          .filter(Boolean),
      ),
    ];
    const techNames = await prisma.user.findMany({
      where: { id: { in: techIds }, ...agentWhere(organizationId) },
      select: { id: true, name: true, employeeId: true },
    });
    const techNameMap = new Map(techNames.map((t) => [t.id, t]));
    const techAgg = new Map<string, { total: number; done: number }>();
    for (const r of techRows as any[]) {
      const id = r.assigneeId as string;
      if (!id) continue;
      if (!techAgg.has(id)) techAgg.set(id, { total: 0, done: 0 });
      const e = techAgg.get(id)!;
      e.total += r._count._all as number;
      if (r.status === "CLOSED") e.done += r._count._all as number;
    }
    const technicianBreakdown = [...techAgg.entries()]
      .map(([id, v]) => {
        const t = techNameMap.get(id);
        return {
          technicianId: id,
          fullName: t?.name ?? "Unknown",
          techId: t?.employeeId ?? "",
          total: v.total,
          done: v.done,
          completionRate:
            v.total > 0 ? Math.round((v.done / v.total) * 100) : 0,
        };
      })
      .sort((a, b) => b.total - a.total);

    const myRows = statusRows
      .filter((r) => r.key === customerId)
      .map((r) => ({ status: r.status, _count: r._count }));
    const recentMapped: RecentTicketRow[] = recentTickets.map((t) => ({
      id: t.id,
      ticketNo: t.ticketNo,
      subject: t.subject,
      status: t.status,
      priority: t.priority,
      customerName: t.customer?.companyName ?? "—",
      category: t.category?.name ?? "—",
      createdAt: t.createdAt,
      closedAt: t.closedAt,
    }));

    return {
      customerId: customer.id,
      companyName: customer.companyName,
      city: customer.city,
      isActive: customer.isActive,
      period: { from, to },
      tickets: { ...buildSummary(myRows), recentTickets: recentMapped },
      ticketsByCategory,
      technicianBreakdown,
    };
  }
}

export default new ReportsRepository();
