import {
  ApartmentOutlined, AuditOutlined, BankOutlined, BarChartOutlined,
  CloudOutlined, FileTextOutlined, LockOutlined, MessageOutlined,
  QuestionCircleOutlined, SafetyCertificateOutlined, SettingOutlined, ShopOutlined,
  TeamOutlined, UploadOutlined, UserOutlined,
} from "@ant-design/icons";
import Constants from "@constants";
import { getVisibleNavItems } from "@components/NavigationConfig";
import { hasPermission, hasPlanFeature, P, portalSectionForRole } from "@helpers/permissions";

const paths = Constants.Paths;
const admin = "/super-admin";

// Each entry points to an existing route or a supported action on that route.
const orgScreens = [
  ["Add customer", "Customers", `${admin}/customers/create`, TeamOutlined, [P.CONTACTS_READ, P.CONTACTS_WRITE], "new create company contact"],
  ["Import customers", "Customers", `${admin}/customers?action=import`, UploadOutlined, [P.CONTACTS_READ, P.CONTACTS_WRITE], "upload bulk csv xlsx customer contacts"],
  ["Add employee", "Teams", `${paths.ADMIN_AGENTS}/create`, UserOutlined, [P.AGENTS_READ, P.AGENTS_WRITE], "new create user agent staff team"],
  ["Import employees", "Teams", `${paths.ADMIN_AGENTS}?action=import`, UploadOutlined, [P.AGENTS_READ, P.AGENTS_WRITE], "upload bulk csv xlsx users agents staff team"],
  ["Add vendor", "Vendors", `${admin}/vendors?action=add`, ShopOutlined, [P.VENDORS_READ, P.VENDORS_WRITE], "new create supplier"],
  ["Import vendors", "Vendors", `${admin}/vendors?action=import`, UploadOutlined, [P.VENDORS_READ, P.VENDORS_WRITE], "upload bulk csv xlsx suppliers"],
  ["Create department", "Organization", `${paths.ADMIN_DEPARTMENTS}?action=add`, ApartmentOutlined, [P.DEPARTMENTS_READ, P.DEPARTMENTS_WRITE], "add new departments teams"],
  ["Departments", "Organization", paths.ADMIN_DEPARTMENTS, ApartmentOutlined, [P.DEPARTMENTS_READ], "department teams structure"],
  ["Branches", "Organization", paths.ADMIN_BRANCHES, BankOutlined, [P.BRANCHES_READ], "branch offices locations structure"],
  ["Add branch", "Organization", `${paths.ADMIN_BRANCHES}?action=add`, BankOutlined, [P.BRANCHES_READ, P.BRANCHES_WRITE], "create new office location"],
  ["Ticket categories", "Settings", `${admin}/ticket-categories`, SettingOutlined, [P.CATALOG_READ], "catalog service category"],
  ["Ticket settings", "Settings", `${admin}/settings/sla`, SettingOutlined, [P.SETTINGS_READ], "ticket configuration types"],
  ["Canned responses", "Settings", `${admin}/settings/canned-responses`, MessageOutlined, [P.SETTINGS_READ], "saved replies templates"],
  ["Roles & permissions", "Settings", `${admin}/roles`, SafetyCertificateOutlined, [P.ROLES_MANAGE], "role access rbac"],
  ["Create role", "Settings", `${admin}/roles?action=add`, SafetyCertificateOutlined, [P.ROLES_MANAGE], "add new permissions access"],
  ["Audit log", "Settings", `${admin}/audit-trail`, AuditOutlined, [P.AUDIT_READ], "audit history activity", "auditLogs"],
  ["Billing & subscription", "Settings", `${admin}/billing`, CloudOutlined, [], "plan payment invoice subscription"],
  ["Reports overview", "Reports", `${admin}/performance?tab=overview`, BarChartOutlined, [P.REPORTS_READ], "analytics performance overview", "reports"],
  ["User performance", "Reports", `${admin}/performance?tab=users`, UserOutlined, [P.REPORTS_READ], "reports analytics users", "reports"],
  ["Customer performance", "Reports", `${admin}/performance?tab=customers`, TeamOutlined, [P.REPORTS_READ], "reports analytics customers", "reports"],
];

const settings = [
  ["Profile", "User account name email", "profile", UserOutlined],
  ["Change password", "security credentials password", "password", LockOutlined],
  ["MFA authentication", "two factor authenticator 2fa totp", "mfa", SafetyCertificateOutlined],
  ["Devices & Sessions", "devices sessions logout log out active login", "devices", CloudOutlined],
  ["Recover your account", "recovery backup email security", "recovery", SafetyCertificateOutlined],
  ["Feedback & Reviews", "feedback reviews ratings", "feedback", MessageOutlined],
  ["YouTube Videos", "videos tutorials training", "videos", FileTextOutlined],
  ["FAQ", "frequently asked questions help", "faq", QuestionCircleOutlined],
  ["Talk to an Expert", "support assistance help expert", "expert", QuestionCircleOutlined],
];

export function getNavigationSearchIndex(user, capabilities = {}) {
  const section = portalSectionForRole(user?.role);
  if (!section) return [];
  const visible = getVisibleNavItems(section, user);
  const items = visible.filter(item => item.path && item.key !== "end-of-day").map(item => ({
    id: `module-${item.key}`, title: item.label, category: "Module", path: item.path,
    icon: item.icon, description: `Open ${item.label}`, keywords: item.key === "users" ? "employees agents staff users team"
      : item.key === "new-ticket" ? "add create raise request issue" : "",
  }));
  if (section === "superadmin") {
    for (const [title, category, path, icon, permissions, keywords, feature] of orgScreens) {
      // All permissions are required, matching both the destination route and its action.
      if (!permissions.every(permission => hasPermission(user, permission)) || (feature && !hasPlanFeature(user, feature))) continue;
      items.push({ id: path + title, title, category, path, icon, description: `Open ${category}`, keywords });
    }
    if (hasPlanFeature(user, "reports") && hasPermission(user, P.REPORTS_READ) && capabilities?.vendors === true) {
      items.push({ id: "vendor-report", title: "Vendor performance", category: "Reports", path: `${admin}/performance?tab=vendors`, icon: ShopOutlined, description: "Open vendor reports", keywords: "reports analytics vendors" });
    }
    if (hasPlanFeature(user, "sla") && hasPermission(user, P.REPORTS_READ)) {
      items.push({ id: "sla-report", title: "SLA performance", category: "Reports", path: `${admin}/performance?tab=sla`, icon: BarChartOutlined, description: "Open SLA reports", keywords: "reports analytics sla" });
    }
    items.push({ id: "help-guides", title: "Help & guides", category: "Help & support", path: paths.ADMIN_HELP_GUIDES,
      icon: QuestionCircleOutlined, description: "Browse SupportMi guides", keywords: "documentation instructions help" });
  }
  if (section === "platform") {
    items.push({ id: "create-company", title: "Create company", category: "Platform", path: paths.PLATFORM_ORG_NEW,
      icon: BankOutlined, description: "Open company registration", keywords: "add new organization tenant" });
    items.push({ id: "create-plan", title: "Create plan", category: "Platform", path: `${paths.PLATFORM_PLANS}?action=create`,
      icon: CloudOutlined, description: "Open plan creation", keywords: "add new subscription" });
    items.push({ id: "create-platform-admin", title: "Add platform admin", category: "Platform",
      path: `${paths.PLATFORM_ADMINS}?action=add`, icon: UserOutlined, description: "Open admin creation", keywords: "create new operator" });
  }
  if (section === "superadmin" || section === "agent") {
    const base = section === "agent" ? "/agent/settings" : `${admin}/settings`;
    for (const [title, keywords, key, icon] of settings) {
      const path = key === "password" ? "/auth/change-password" : key === "profile"
        ? `${section === "agent" ? "/agent" : admin}/profile` : `${base}?section=${key}`;
      items.push({ id: `settings-${key}`, title, category: "Settings", path, icon, description: "Open account settings and support", keywords });
    }
    if (section === "superadmin") items.push({ id: "settings", title: "Settings", category: "Organization", path: base, icon: SettingOutlined, description: "Manage organization settings", keywords: "configuration account" });
  }
  return items;
}

function words(value) {
  return String(value || "").toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, " ").trim().split(/\s+/).filter(Boolean)
    .map(word => word.length > 3 && word.endsWith("s") ? word.slice(0, -1) : word);
}

export function searchNavigationItems(index, query, limit = 8) {
  const terms = words(query);
  if (!terms.length) return [];
  const phrase = terms.join(" ");
  return index.map(item => {
    const title = words(item.title).join(" ");
    const searchable = words(`${item.title} ${item.category} ${item.keywords}`);
    if (!terms.every(term => searchable.some(word => word.startsWith(term)))) return null;
    const score = title === phrase ? 4 : title.startsWith(phrase) ? 3 : terms.every(term => words(item.title).some(word => word.startsWith(term))) ? 2 : 1;
    return { item, score };
  }).filter(Boolean).sort((a, b) => b.score - a.score).slice(0, limit).map(result => result.item);
}
