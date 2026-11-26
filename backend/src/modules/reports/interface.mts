// src/modules/reports/reports.interface.mts

// ─── Shared ───────────────────────────────────────────────────────────────────

export interface PeriodFilter {
  from: Date;
  to: Date;
}

export interface TicketSummary {
  total: number;
  /** OPEN */
  pending: number;
  /** IN_PROGRESS — kept for exports / older clients */
  partialDone: number;
  /** Alias of partialDone */
  inProgress?: number;
  /** PENDING (waiting on customer / external) */
  waiting?: number;
  done: number;
  completionRate: number; // 0-100
}

export interface TechTicketSummary extends TicketSummary {
  // alias used in technician-specific responses
}

// ─── Technician Leaderboard ───────────────────────────────────────────────────

export interface LeaderboardEntry {
  rank: number;
  technicianId: string;
  techId: string;
  fullName: string;
  city: string;
  initials: string;
  totalCalls: number;
  done: number;
  pending: number;
  partialDone: number;
  completionRate: number;
  avgHoursWorked: number | null; // avg daily hours in period
  daysWorked: number;
}

// ─── Site / Customer Overview ─────────────────────────────────────────────────

export interface SiteOverviewRow {
  customerId: string;
  companyName: string;
  city: string;
  tickets: TicketSummary;
}

export interface SiteOverviewReport {
  period: PeriodFilter;
  filters: { city?: string; technicianId?: string };
  sites: SiteOverviewRow[];
  totals: TicketSummary;
}

// ─── Technician Detail ────────────────────────────────────────────────────────

export interface ClockLogEntry {
  date: string; // YYYY-MM-DD
  clockIn: Date | null;
  clockOut: Date | null;
  hoursWorked: number | null;
}

export interface RecentTicketRow {
  id: string;
  ticketNo: string;
  subject: string;
  status: string;
  priority: string;
  customerName: string;
  category: string;
  createdAt: Date;
  closedAt: Date | null;
}

export interface TechnicianDetailReport {
  technicianId: string;
  techId: string;
  fullName: string;
  city: string;
  isActive: boolean;
  initials: string;
  period: PeriodFilter;
  tickets: TicketSummary & { recentTickets: RecentTicketRow[] };
  /** Ticket breakdown by Ticket Category */
  ticketsByCategory: { category: string; total: number; done: number }[];
  timesheet: ClockLogEntry[];
  timesheetSummary: {
    daysPresent: number;
    totalHours: number;
    avgHoursPerDay: number | null;
  };
  leaderboard: LeaderboardEntry[];
}

// ─── Technician Summary List ──────────────────────────────────────────────────

export interface TechnicianSummaryRow {
  technicianId: string;
  techId: string;
  fullName: string;
  city: string;
  initials: string;
  isActive: boolean;
  tickets: TicketSummary;
  daysWorked: number;
}

export interface PaginatedTechnicianSummary {
  period: PeriodFilter;
  data: TechnicianSummaryRow[];
  meta: { total: number; page: number; limit: number; totalPages: number };
}

// ─── Overview Report (cross-entity KPIs) ─────────────────────────────────────

export interface OverviewKpis {
  totalTickets: number;
  /** OPEN */
  pending: number;
  /** IN_PROGRESS (legacy key) */
  partialDone: number;
  /** IN_PROGRESS */
  inProgress: number;
  /** PENDING */
  waiting: number;
  done: number;
  completionRate: number;
  activeTechnicians: number;
  activeCustomers: number;
  totalTechnicians: number;
  totalCustomers: number;
}

export interface PriorityBreakdown {
  priority: string;
  total: number;
  /** Not CLOSED */
  open: number;
}

export interface OverviewSla {
  /** Due within ~2h (warning window), not yet breached */
  atRisk: number;
  /** Selected creation cohort: currently past due and not CLOSED; not historical breach events. */
  breached: number;
}

export interface CategoryBreakdown {
  categoryId: string;
  categoryName: string;
  total: number;
  done: number;
  pending: number;
  completionRate: number;
}

export interface CityBreakdown {
  city: string;
  totalTechnicians: number;
  totalTickets: number;
  done: number;
  completionRate: number;
}

export interface DailyTrend {
  date: string; // YYYY-MM-DD
  total: number;
  done: number;
  pending: number;
}

export interface OverviewReport {
  period: PeriodFilter;
  kpis: OverviewKpis;
  dailyTrend: DailyTrend[];
  byCategory: CategoryBreakdown[];
  byPriority: PriorityBreakdown[];
  sla: OverviewSla;
  byCity: CityBreakdown[];
  topTechnicians: LeaderboardEntry[]; // top 5
  topCustomers: {
    id: string;
    customerId: string;
    companyName: string;
    city: string;
    category?: string | null;
    totalTickets: number;
    tickets: TicketSummary;
  }[]; // top 5
}

// ─── Customer Detail ──────────────────────────────────────────────────────────

export interface CustomerDetailReport {
  customerId: string;
  companyName: string;
  city: string;
  isActive: boolean;
  period: PeriodFilter;
  tickets: TicketSummary & { recentTickets: RecentTicketRow[] };
  ticketsByCategory: { category: string; total: number; done: number }[];
  technicianBreakdown: {
    technicianId: string;
    fullName: string;
    techId: string;
    total: number;
    done: number;
    completionRate: number;
  }[];
}

// ─── Response Unions ──────────────────────────────────────────────────────────

export type TechReportResponse =
  | {
      type: "list";
      summary: PaginatedTechnicianSummary;
      siteOverview: SiteOverviewReport;
      leaderboard: LeaderboardEntry[];
    }
  | { type: "detail"; data: TechnicianDetailReport };

export type OverviewReportResponse = { type: "overview"; data: OverviewReport };

export type CustomerReportResponse =
  | {
      type: "list";
      data: SiteOverviewRow[];
      totals: TicketSummary;
      meta: { total: number; page: number; limit: number; totalPages: number };
    }
  | { type: "detail"; data: CustomerDetailReport };
