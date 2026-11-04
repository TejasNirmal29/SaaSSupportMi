import {
  PlusCircleOutlined,
  FileTextOutlined,
  TeamOutlined,
  UserOutlined,
  BarChartOutlined,
  BellOutlined,
  AuditOutlined,
  BankOutlined,
  CustomerServiceOutlined,
  CloudOutlined,
  SettingOutlined,
} from "@ant-design/icons";
import Constants from "@constants";
import { hasPermission, hasPlanFeature, P } from "@helpers/permissions";

/**
 * Tickets-only navigation.
 * Paths use /tickets (legacy /all-calls redirects stay in route tables).
 */
export const NAV_CONFIG = {
  platform: {
    label: "Platform Portal",
    accentColor: "#701a40",
    homePath: Constants.Paths.PLATFORM_HOME,
    items: [
      {
        key: "companies",
        label: "Companies",
        icon: <BankOutlined />,
        path: Constants.Paths.PLATFORM_COMPANIES,
        color: "#701a40",
      },
      {
        key: "plans",
        label: "Plans",
        icon: <CloudOutlined />,
        path: Constants.Paths.PLATFORM_PLANS,
        color: "#2563eb",
      },
      {
        key: "settings",
        label: "Settings",
        icon: <SettingOutlined />,
        path: Constants.Paths.PLATFORM_SETTINGS,
        color: "#d97706",
      },
      {
        key: "admins",
        label: "Admins",
        icon: <TeamOutlined />,
        path: Constants.Paths.PLATFORM_ADMINS,
        color: "#1e1b4b",
        systemAdminOnly: true,
      },
      {
        key: "audit-trail",
        label: "Audit",
        icon: <AuditOutlined />,
        path: Constants.Paths.PLATFORM_AUDIT,
        color: "#7c3aed",
        systemAdminOnly: true,
      },
    ],
  },

  superadmin: {
    label: "Org Admin Portal",
    accentColor: "#1e1b4b",
    homePath: Constants.Paths.ADMIN_HOME,
    items: [
      {
        key: "new-ticket",
        label: "New Ticket",
        icon: <PlusCircleOutlined />,
        path: Constants.Paths.ADMIN_TICKET_NEW,
        color: "#701a40",
        permissionKey: P.TICKETS_CREATE,
      },
      {
        key: "tickets",
        label: "Tickets",
        icon: <FileTextOutlined />,
        path: Constants.Paths.ADMIN_TICKETS,
        color: "#2563eb",
        permissionKey: P.TICKETS_READ,
      },
      {
        key: "customers",
        label: "Customers",
        icon: <TeamOutlined />,
        path: Constants.Paths.ADMIN_CONTACTS,
        color: "#059669",
        permissionKey: P.CONTACTS_READ,
      },
      {
        key: "users",
        label: "Users",
        icon: <UserOutlined />,
        path: Constants.Paths.ADMIN_AGENTS,
        color: "#d97706",
        permissionKey: P.AGENTS_READ,
      },
      {
        key: "sla-reminders",
        label: "SLA Alerts",
        icon: <BellOutlined />,
        path: "/super-admin/reminders",
        color: "#ef4444",
        featureKey: "sla",
        permissionKey: P.SLA_READ,
      },
      {
        key: "helpdesk",
        label: "Helpdesk",
        icon: <CustomerServiceOutlined />,
        path: "/super-admin/helpdesk",
        color: "#701a40",
        featureKey: "sla",
        permissionKey: P.SLA_READ,
      },
      {
        key: "reports",
        label: "Reports",
        icon: <BarChartOutlined />,
        path: "/super-admin/performance",
        color: "#0f766e",
        featureKey: "reports",
        permissionKey: P.REPORTS_READ,
      },
      {
        key: "branches",
        label: "Branches",
        icon: <BankOutlined />,
        path: Constants.Paths.ADMIN_BRANCHES,
        color: "#1a3a70",
        permissionKey: P.BRANCHES_READ,
      },
      {
        key: "settings",
        label: "Settings",
        icon: <SettingOutlined />,
        path: Constants.Paths.ADMIN_SETTINGS,
        color: "#64748b",
      },
    ],
  },

  agent: {
    label: "Employee Portal",
    accentColor: "#701a40",
    homePath: Constants.Paths.AGENT_HOME,
    items: [
      {
        key: "new-ticket",
        label: "New Ticket",
        icon: <PlusCircleOutlined />,
        path: Constants.Paths.AGENT_TICKET_NEW,
        color: "#701a40",
        permissionKey: P.TICKETS_CREATE,
      },
      {
        key: "tickets",
        label: "My Queue",
        icon: <FileTextOutlined />,
        path: Constants.Paths.AGENT_TICKETS,
        color: "#2563eb",
        permissionKey: P.TICKETS_READ,
      },
      {
        key: "sla-reminders",
        label: "SLA Alerts",
        icon: <BellOutlined />,
        path: Constants.Paths.AGENT_REMINDERS,
        color: "#ef4444",
        featureKey: "sla",
        permissionKey: P.SLA_READ,
      },
    ],
  },
};

export function getVisibleNavItems(section, user) {
  const config = NAV_CONFIG[section];
  if (!config) return [];

  const isPlatformAdmin = user?.role === "PLATFORM_SUPER_ADMIN";
  const isOrgAdmin = user?.role === "ORG_ADMIN";
  const isOrgSystemAdmin = isOrgAdmin && Boolean(user?.isSystemAdmin);

  return config.items.filter((item) => {
    // Keep each portal's nav tied to its role
    if (section === "platform" && !isPlatformAdmin) return false;
    if (section === "superadmin" && !isOrgAdmin) return false;
    if (section === "agent" && user?.role !== "EMPLOYEE") return false;

    if (item.permissionKey && !hasPermission(user, item.permissionKey)) return false;
    if (item.featureKey && !hasPlanFeature(user, item.featureKey)) return false;
    if (item.systemAdminOnly) {
      if (section === "platform") {
        if (!isPlatformAdmin) return false;
      } else if (!isOrgSystemAdmin) {
        return false;
      }
    }
    if (item.key === "super-admin" && !isOrgSystemAdmin) return false;
    return true;
  });
}

/** @deprecated use NAV_CONFIG — kept for any stray imports */
export default NAV_CONFIG;
