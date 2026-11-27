import BRAND from "@config/brand";

/**
 * Product constants — internal ticketing SaaS (tickets only).
 * Values match Prisma enums 1:1 (fresh DB).
 */
class Constants {
  static APP = {
    MAX_APP_WIDTH: 1400,
    NAME: "Support Ticketing",
    FEATURES: {
      WARRANTY: false,
      EXPENSES: false,
      GST: false,
      CLOCK_IN_OUT: false,
      BULK_CUSTOMERS: false,
      PERFORMANCE_LEADERBOARD: false,
    },
  };

  static AUTH = {
    ACCESS_TOKEN: "access-token",
    USER_DATA: "user-data",
  };

  static Role = {
    PLATFORM_SUPER_ADMIN: "PLATFORM_SUPER_ADMIN",
    ORG_ADMIN: "ORG_ADMIN",
    EMPLOYEE: "EMPLOYEE",
  };

  static RoleLabel = {
    PLATFORM_SUPER_ADMIN: "Super Admin",
    ORG_ADMIN: "Org Admin",
    EMPLOYEE: "Employee",
  };

  static BRAND = {
    PRIMARY: BRAND.PRIMARY,
    ACCENT: BRAND.GOLD,
    SUCCESS: "#10b981",
    WARNING: BRAND.GOLD,
    DANGER: "#ef4444",
    DARK: BRAND.DARK,
  };

  static TicketStatus = {
    OPEN: "OPEN",
    IN_PROGRESS: "IN_PROGRESS",
    PENDING: "PENDING",
    CLOSED: "CLOSED",
  };

  static TicketStatusMeta = {
    OPEN: { color: "blue", label: "Open", antColor: "blue" },
    IN_PROGRESS: { color: "cyan", label: "In Progress", antColor: "cyan" },
    PENDING: { color: "orange", label: "Pending", antColor: "orange" },
    CLOSED: { color: "default", label: "Closed", antColor: "default" },
  };

  static TicketPriority = {
    LOW: "LOW",
    MEDIUM: "MEDIUM",
    HIGH: "HIGH",
    URGENT: "URGENT",
  };

  static TicketPriorityMeta = {
    LOW: { color: "default", label: "Low", hex: "#6b7280", bg: "#f3f4f6" },
    MEDIUM: { color: "blue", label: "Medium", hex: "#3b82f6", bg: "#eff6ff" },
    HIGH: { color: "orange", label: "High", hex: "#f59e0b", bg: "#fffbeb" },
    URGENT: { color: "red", label: "Urgent", hex: "#ef4444", bg: "#fef2f2" },
  };

  /** Canonical auth routes — platform console + organization portal only */
  static AuthPaths = {
    LOGIN_HUB: "/auth/login",
    ORG_LOGIN: "/auth/org",
    PLATFORM_LOGIN: "/auth/platform",
    FORGOT_PASSWORD: "/auth/forgot-password",
  };

  /** Org member login URL for a workspace slug */
  static orgLoginPath(slug) {
    const s = String(slug || "")
      .trim()
      .toLowerCase();
    return s ? `/auth/org/${encodeURIComponent(s)}` : "/auth/org";
  }

  static Paths = {
    TRACK_TICKET: "/track",
    PLATFORM_HOME: "/platform/home",
    PLATFORM_DASHBOARD: "/platform/dashboard",
    PLATFORM_COMPANIES: "/platform/companies",
    PLATFORM_ORG_NEW: "/platform/companies/new",
    PLATFORM_ORG_DETAIL: "/platform/companies",
    PLATFORM_PLANS: "/platform/plans",
    PLATFORM_SETTINGS: "/platform/settings",
    PLATFORM_ADMINS: "/platform/admins",
    PLATFORM_AUDIT: "/platform/audit-trail",
    PLATFORM_LOGIN: "/auth/platform",
    /** @deprecated use PLATFORM_COMPANIES */
    PLATFORM_ORGS: "/platform/companies",
    ADMIN_HOME: "/super-admin/home",
    ADMIN_SETTINGS: "/super-admin/settings",
    ADMIN_HELP_GUIDES: "/super-admin/help-guides",
    ADMIN_BRANCHES: "/super-admin/branches",
    ADMIN_DEPARTMENTS: "/super-admin/departments",
    ADMIN_TICKETS: "/super-admin/tickets",
    ADMIN_TICKET_NEW: "/super-admin/tickets/new",
    ADMIN_AGENTS: "/super-admin/agents",
    ADMIN_CONTACTS: "/super-admin/customers",
    AGENT_HOME: "/agent/home",
    AGENT_TICKETS: "/agent/tickets",
    AGENT_TICKET_NEW: "/agent/tickets/new",
    AGENT_PROFILE: "/agent/profile",
    AGENT_REMINDERS: "/agent/reminders",
  };

  static LOGO_MAIN = "/iravya-logo.svg";
  static LOGO_ALT = "Support MI logo mark";
}

export default Constants;
