import type { Role, TicketVisibility } from "@prisma/client.ts";

/** Canonical permission keys — modular enterprise RBAC */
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
  TICKETS_ASSIGN_VENDOR: "tickets:assign_vendor",
  TICKETS_APPROVE_VENDOR: "tickets:approve_vendor",
  TICKETS_COMMENT: "tickets:comment",
  TICKETS_ATTACHMENT: "tickets:attachment",
  TICKETS_HISTORY: "tickets:history",

  // Users / employees
  USERS_READ: "users:read",
  USERS_CREATE: "users:create",
  USERS_EDIT: "users:edit",
  USERS_DISABLE: "users:disable",
  USERS_DELETE: "users:delete",
  USERS_RESET_PASSWORD: "users:reset_password",
  USERS_INVITE: "users:invite",

  // Legacy aliases (kept for existing OrgRole permission arrays + FE)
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
  VENDORS_READ: "vendors:read",
  VENDORS_WRITE: "vendors:write",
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
} as const;

export type Permission = (typeof P)[keyof typeof P];

export const ALL_PERMISSIONS: Permission[] = Object.values(P);

/** Grouped for Roles UI permission matrix */
export const PERMISSION_MODULES: {
  key: string;
  label: string;
  permissions: { key: Permission; label: string }[];
}[] = [
  {
    key: "tickets",
    label: "Tickets",
    permissions: [
      { key: P.TICKETS_READ, label: "View tickets" },
      { key: P.TICKETS_CREATE, label: "Create tickets" },
      { key: P.TICKETS_UPDATE, label: "Edit tickets" },
      { key: P.TICKETS_DELETE, label: "Delete tickets" },
      { key: P.TICKETS_ASSIGN, label: "Assign tickets" },
      { key: P.TICKETS_REASSIGN, label: "Reassign tickets" },
      { key: P.TICKETS_ESCALATE, label: "Escalate tickets" },
      { key: P.TICKETS_RESOLVE, label: "Resolve tickets" },
      { key: P.TICKETS_CLOSE, label: "Close tickets" },
      { key: P.TICKETS_REOPEN, label: "Reopen tickets" },
      { key: P.TICKETS_ASSIGN_VENDOR, label: "Assign tickets to external vendors" },
      { key: P.TICKETS_APPROVE_VENDOR, label: "Approve/reject external vendor requests & closures" },
      { key: P.TICKETS_COMMENT, label: "Comment on tickets" },
      { key: P.TICKETS_ATTACHMENT, label: "Upload attachments" },
      { key: P.TICKETS_HISTORY, label: "View ticket history" },
    ],
  },
  {
    key: "users",
    label: "Users",
    permissions: [
      { key: P.USERS_READ, label: "View users" },
      { key: P.USERS_CREATE, label: "Create users" },
      { key: P.USERS_EDIT, label: "Edit users" },
      { key: P.USERS_DISABLE, label: "Disable users" },
      { key: P.USERS_DELETE, label: "Delete users" },
      { key: P.AGENTS_READ, label: "View employees (legacy)" },
      { key: P.AGENTS_WRITE, label: "Manage employees (legacy)" },
      { key: P.CONTACTS_READ, label: "View customers" },
      { key: P.CONTACTS_WRITE, label: "Manage customers" },
    ],
  },
  {
    key: "structure",
    label: "Organization structure",
    permissions: [
      { key: P.DEPARTMENTS_READ, label: "View departments" },
      { key: P.DEPARTMENTS_WRITE, label: "Manage departments (add/edit/delete)" },
      { key: P.BRANCHES_READ, label: "View branches" },
      { key: P.BRANCHES_WRITE, label: "Manage branches (add/edit/delete offices)" },
      { key: P.VENDORS_READ, label: "View external vendors" },
      { key: P.VENDORS_WRITE, label: "Manage external vendors" },
    ],
  },
  {
    key: "catalog",
    label: "Catalog & settings",
    permissions: [
      { key: P.CATALOG_READ, label: "View categories" },
      { key: P.CATALOG_WRITE, label: "Manage categories" },
      { key: P.SLA_READ, label: "View SLA" },
      { key: P.SLA_WRITE, label: "Manage SLA" },
      { key: P.SETTINGS_READ, label: "View settings" },
      { key: P.SETTINGS_WRITE, label: "Manage settings" },
    ],
  },
  {
    key: "reports",
    label: "Reports & dashboard",
    permissions: [
      { key: P.DASHBOARD_READ, label: "View dashboard" },
      { key: P.REPORTS_READ, label: "View reports" },
      { key: P.REPORTS_EXPORT, label: "Export reports" },
      { key: P.ANALYTICS_READ, label: "View analytics" },
    ],
  },
  {
    key: "admin",
    label: "Roles & audit",
    permissions: [
      { key: P.ROLES_MANAGE, label: "Manage roles" },
      { key: P.AUDIT_READ, label: "View audit logs" },
    ],
  },
];

export interface OrgRoleTemplate {
  slug: string;
  name: string;
  description: string;
  baseRole: Role;
  /** When false, users with this role cannot sign into org portals */
  portalAccess?: boolean;
  permissions: Permission[];
  ticketVisibility: TicketVisibility;
  isBuiltIn: boolean;
}

const ORG_ADMIN_PERMS: Permission[] = [
  P.TICKETS_READ,
  P.TICKETS_CREATE,
  P.TICKETS_UPDATE,
  P.TICKETS_DELETE,
  P.TICKETS_ASSIGN,
  P.TICKETS_REASSIGN,
  P.TICKETS_ESCALATE,
  P.TICKETS_RESOLVE,
  P.TICKETS_CLOSE,
  P.TICKETS_REOPEN,
  P.TICKETS_COMMENT,
  P.TICKETS_ATTACHMENT,
  P.TICKETS_HISTORY,
  P.USERS_READ,
  P.USERS_CREATE,
  P.USERS_EDIT,
  P.USERS_DISABLE,
  P.USERS_DELETE,
  P.CONTACTS_READ,
  P.CONTACTS_WRITE,
  P.AGENTS_READ,
  P.AGENTS_WRITE,
  P.DEPARTMENTS_READ,
  P.DEPARTMENTS_WRITE,
  P.BRANCHES_READ,
  P.BRANCHES_WRITE,
  P.CATALOG_READ,
  P.CATALOG_WRITE,
  P.SLA_READ,
  P.SLA_WRITE,
  P.SETTINGS_READ,
  P.SETTINGS_WRITE,
  P.REPORTS_READ,
  P.REPORTS_EXPORT,
  P.DASHBOARD_READ,
  P.ANALYTICS_READ,
];

/** Default roles seeded into every organization */
export const DEFAULT_ORG_ROLE_TEMPLATES: OrgRoleTemplate[] = [
  {
    slug: "org-owner",
    name: "Org Owner",
    description: "Full access including role management and audit",
    baseRole: "ORG_ADMIN",
    isBuiltIn: true,
    ticketVisibility: "ORGANIZATION",
    permissions: [...ALL_PERMISSIONS],
  },
  {
    slug: "administrator",
    name: "Organization Admin",
    description: "Manage tickets, users, catalog, and settings",
    baseRole: "ORG_ADMIN",
    isBuiltIn: true,
    ticketVisibility: "ORGANIZATION",
    permissions: ORG_ADMIN_PERMS,
  },
  {
    slug: "supervisor",
    name: "Helpdesk Supervisor",
    description: "Lead agents — assign tickets, view reports and SLA",
    baseRole: "EMPLOYEE",
    isBuiltIn: true,
    ticketVisibility: "ORGANIZATION",
    permissions: [
      P.TICKETS_READ,
      P.TICKETS_CREATE,
      P.TICKETS_UPDATE,
      P.TICKETS_ASSIGN,
      P.TICKETS_REASSIGN,
      P.TICKETS_ESCALATE,
      P.TICKETS_RESOLVE,
      P.TICKETS_CLOSE,
      P.TICKETS_COMMENT,
      P.TICKETS_ATTACHMENT,
      P.TICKETS_HISTORY,
      P.CONTACTS_READ,
      P.AGENTS_READ,
      P.USERS_READ,
      P.DEPARTMENTS_READ,
      P.BRANCHES_READ,
      P.REPORTS_READ,
      P.DASHBOARD_READ,
      P.SLA_READ,
    ],
  },
  {
    slug: "agent",
    name: "Helpdesk Agent",
    description: "Work assigned tickets and create new ones",
    baseRole: "EMPLOYEE",
    isBuiltIn: true,
    ticketVisibility: "ASSIGNED",
    permissions: [
      P.TICKETS_READ,
      P.TICKETS_CREATE,
      P.TICKETS_UPDATE,
      P.TICKETS_RESOLVE,
      P.TICKETS_COMMENT,
      P.TICKETS_ATTACHMENT,
      P.TICKETS_HISTORY,
      P.CONTACTS_READ,
      P.DEPARTMENTS_READ,
      P.BRANCHES_READ,
      P.DASHBOARD_READ,
    ],
  },
  {
    slug: "requester",
    name: "Employee",
    description: "Standard employee — create and track own tickets",
    baseRole: "EMPLOYEE",
    isBuiltIn: true,
    ticketVisibility: "OWN",
    permissions: [
      P.TICKETS_READ,
      P.TICKETS_CREATE,
      P.TICKETS_COMMENT,
      P.TICKETS_ATTACHMENT,
      P.TICKETS_HISTORY,
      P.DEPARTMENTS_READ,
      P.BRANCHES_READ,
      P.DASHBOARD_READ,
    ],
  },
];

export function isPlatformSuperAdmin(role: Role): boolean {
  return role === "PLATFORM_SUPER_ADMIN";
}

export function isOrgAdmin(role: Role): boolean {
  return role === "ORG_ADMIN";
}

export function isEmployee(role: Role): boolean {
  return role === "EMPLOYEE";
}

/** Fallback when no orgRole is assigned (legacy accounts) */
export function defaultPermissionsForRole(
  role: Role,
  isSystemAdmin: boolean,
): Permission[] {
  // Platform operators have no org permissions
  if (role === "PLATFORM_SUPER_ADMIN") return [];
  if (role === "ORG_ADMIN") {
    return isSystemAdmin
      ? [...ALL_PERMISSIONS]
      : DEFAULT_ORG_ROLE_TEMPLATES.find((r) => r.slug === "administrator")!
          .permissions;
  }
  if (role === "EMPLOYEE") {
    return DEFAULT_ORG_ROLE_TEMPLATES.find((r) => r.slug === "agent")!
      .permissions;
  }
  return [];
}

export function defaultTicketVisibilityForRole(
  role: Role,
  isSystemAdmin: boolean,
): TicketVisibility {
  if (role === "PLATFORM_SUPER_ADMIN") return "OWN";
  if (role === "ORG_ADMIN" || isSystemAdmin) {
    return "ORGANIZATION";
  }
  return "ASSIGNED";
}

export function hasPermission(
  granted: string[] | null | undefined,
  required: Permission | Permission[],
): boolean {
  if (!granted?.length) return false;
  const needed = Array.isArray(required) ? required : [required];
  return needed.some((p) => granted.includes(p));
}

export function hasAnyPermission(
  granted: string[] | null | undefined,
  required: Permission[],
): boolean {
  return hasPermission(granted, required);
}

export function hasAllPermissions(
  granted: string[] | null | undefined,
  required: Permission[],
): boolean {
  if (!granted?.length) return false;
  return required.every((p) => granted.includes(p));
}

export interface OrgRoleSnapshot {
  orgRoleId: string | null;
  orgRoleName: string | null;
  orgRoleSlug: string | null;
  permissions: Permission[];
  ticketVisibility: TicketVisibility;
}

export function resolvePermissionsFromOrgRole(
  orgRole: {
    id: string;
    name: string;
    slug: string;
    permissions: string[];
    ticketVisibility?: TicketVisibility;
  } | null | undefined,
  role: Role,
  isSystemAdmin: boolean,
): OrgRoleSnapshot {
  if (orgRole) {
    return {
      orgRoleId: orgRole.id,
      orgRoleName: orgRole.name,
      orgRoleSlug: orgRole.slug,
      permissions: orgRole.permissions as Permission[],
      ticketVisibility:
        orgRole.ticketVisibility ??
        defaultTicketVisibilityForRole(role, isSystemAdmin),
    };
  }
  return {
    orgRoleId: null,
    orgRoleName: null,
    orgRoleSlug: null,
    permissions: defaultPermissionsForRole(role, isSystemAdmin),
    ticketVisibility: defaultTicketVisibilityForRole(role, isSystemAdmin),
  };
}
