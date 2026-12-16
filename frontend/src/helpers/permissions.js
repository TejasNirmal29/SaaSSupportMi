/** Permission keys — mirror backend lib/permissions.mts */
export const P = {
  // Tickets
  TICKETS_READ: "tickets:read",
  TICKETS_CREATE: "tickets:create",
  TICKETS_UPDATE: "tickets:update",
  TICKETS_DELETE: "tickets:delete",
  TICKETS_ASSIGN: "tickets:assign",
  TICKETS_REASSIGN: "tickets:reassign",
  TICKETS_ESCALATE: "tickets:escalate",
  TICKETS_RESOLVE: "tickets:resolve",
  TICKETS_CLOSE: "tickets:close",
  TICKETS_REOPEN: "tickets:reopen",
  TICKETS_COMMENT: "tickets:comment",
  TICKETS_ATTACHMENT: "tickets:attachment",
  TICKETS_HISTORY: "tickets:history",
  TICKETS_ASSIGN_VENDOR: "tickets:assign_vendor",
  TICKETS_APPROVE_VENDOR: "tickets:approve_vendor",
  VENDORS_READ: "vendors:read",
  VENDORS_WRITE: "vendors:write",

  // Users / employees
  USERS_READ: "users:read",
  USERS_CREATE: "users:create",
  USERS_EDIT: "users:edit",
  USERS_DISABLE: "users:disable",
  USERS_DELETE: "users:delete",
  USERS_RESET_PASSWORD: "users:reset_password",
  USERS_INVITE: "users:invite",

  // Legacy permission keys (UI label = Customers; keys kept for existing OrgRoles)
  CONTACTS_READ: "contacts:read",
  CONTACTS_WRITE: "contacts:write",
  AGENTS_READ: "agents:read",
  AGENTS_WRITE: "agents:write",

  // Org structure
  DEPARTMENTS_READ: "departments:read",
  DEPARTMENTS_WRITE: "departments:write",
  BRANCHES_READ: "branches:read",
  BRANCHES_WRITE: "branches:write",

  // Catalog / helpdesk
  CATALOG_READ: "catalog:read",
  CATALOG_WRITE: "catalog:write",
  SLA_READ: "sla:read",
  SLA_WRITE: "sla:write",
  SETTINGS_READ: "settings:read",
  SETTINGS_WRITE: "settings:write",

  // Reports / dashboard
  REPORTS_READ: "reports:read",
  REPORTS_EXPORT: "reports:export",
  DASHBOARD_READ: "dashboard:read",
  ANALYTICS_READ: "analytics:read",

  // Roles / audit
  ROLES_MANAGE: "roles:manage",
  AUDIT_READ: "audit:read",
};

export function hasPermission(user, permission) {
  if (!user) return false;
  // Platform operators never hold org permissions
  if (user.role === "PLATFORM_SUPER_ADMIN") return false;

  // Org Owner / system admin keep full access; all other roles use granted keys
  // so admins can grant or block pages (branches, reports, audit, …) per role.
  const isFullAccess =
    user.isSystemAdmin === true || user.orgRoleSlug === "org-owner";
  if (user.role === "ORG_ADMIN" && isFullAccess) return true;

  const perms = user.permissions ?? [];
  if (Array.isArray(permission)) {
    return permission.some((p) => perms.includes(p));
  }
  return perms.includes(permission);
}

/** Plan feature flags from JWT /auth session (`user.features`). */
export function hasPlanFeature(user, featureKey) {
  if (!user || !featureKey) return false;
  if (user.role === "PLATFORM_SUPER_ADMIN") return false;
  const features = user.features ?? {};
  return Boolean(features[featureKey]);
}

export function homePathForRole(role) {
  switch (role) {
    case "PLATFORM_SUPER_ADMIN":
      return "/platform/home";
    case "ORG_ADMIN":
      return "/super-admin/home";
    case "EMPLOYEE":
      return "/agent/home";
    default:
      return "/auth/login";
  }
}

/** Portal section for a role — used by header/nav isolation */
export function portalSectionForRole(role) {
  switch (role) {
    case "PLATFORM_SUPER_ADMIN":
      return "platform";
    case "ORG_ADMIN":
      return "superadmin";
    case "EMPLOYEE":
      return "agent";
    default:
      return null;
  }
}

/** Expected URL prefix for a role's portal */
export function portalPathPrefixForRole(role) {
  switch (role) {
    case "PLATFORM_SUPER_ADMIN":
      return "/platform";
    case "ORG_ADMIN":
      return "/super-admin";
    case "EMPLOYEE":
      return "/agent";
    default:
      return null;
  }
}
