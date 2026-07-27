import { createElement } from "react";
import { Navigate } from "react-router-dom";
import Constants from "@constants";

import authRoutes from "./auth";
import pagesRoutes from "./pages";
import platformOrganizationRoutes from "./Platform/organizations";
import superAdminHomeRoutes from "./SuperAdmin/home";
import superAdminProfileRoutes from "./SuperAdmin/profile";
import superAdminServiceRoutes from "./SuperAdmin/service";
import superAdminAgentRoutes from "./SuperAdmin/agents";
import superAdminCustomerRoutes from "./SuperAdmin/customer";
import superAdminTicketsRoutes from "./SuperAdmin/tickets";
import superAdminReminderRoutes from "./SuperAdmin/reminder";
import superAdminHelpdeskRoutes from "./SuperAdmin/helpdesk";
import superAdminReportRoutes from "./SuperAdmin/report";
import superAdminAuditRoutes from "./SuperAdmin/audit";
import superAdminRoleRoutes from "./SuperAdmin/roles";
import superAdminOrgStructureRoutes from "./SuperAdmin/orgStructure";
import agentHomeRoutes from "./Agent/home";
import agentTicketsRoutes from "./Agent/tickets";
import agentReminderRoutes from "./Agent/reminder";
import agentProfileRoutes from "./Agent/profile";

const redirect = (to) => () => createElement(Navigate, { to, replace: true });

/** Public marketing / track */
export const publicRoutes = [...pagesRoutes];

/**
 * Auth pages. Logout is marked protected in auth.js and handled as
 * authenticated-any-role in Navigation (not portal-scoped).
 */
export { default as authRoutes } from "./auth";

/** Authenticated routes shared across portals (none today besides auth logout). */
export const sharedAuthProtectedRoutes = [];

/** Platform Super Admin — /platform/* */
export const platformRoutes = [
  ...platformOrganizationRoutes,
];

/** Org Admin — /super-admin/* */
export const orgAdminRoutes = [
  {
    path: "/super-admin",
    component: redirect(Constants.Paths.ADMIN_HOME),
    protected: true,
    role: Constants.Role.ORG_ADMIN,
  },
  ...superAdminHomeRoutes,
  ...superAdminProfileRoutes,
  ...superAdminServiceRoutes,
  ...superAdminAgentRoutes,
  ...superAdminCustomerRoutes,
  ...superAdminTicketsRoutes,
  ...superAdminReminderRoutes,
  ...superAdminHelpdeskRoutes,
  ...superAdminReportRoutes,
  ...superAdminAuditRoutes,
  ...superAdminRoleRoutes,
  ...superAdminOrgStructureRoutes,
];

/** Employee — /agent/* (+ legacy /technician/* redirects in agent route files) */
export const employeeRoutes = [
  {
    path: "/agent",
    component: redirect(Constants.Paths.AGENT_HOME),
    protected: true,
    role: Constants.Role.EMPLOYEE,
  },
  {
    path: "/technician",
    component: redirect(Constants.Paths.AGENT_HOME),
    protected: true,
    role: Constants.Role.EMPLOYEE,
  },
  ...agentHomeRoutes,
  ...agentTicketsRoutes,
  ...agentReminderRoutes,
  ...agentProfileRoutes,
];

/**
 * Flat list kept for any tooling that still expects a single array.
 * Prefer the named portal exports above.
 */
const routes = [
  ...publicRoutes,
  ...authRoutes,
  ...sharedAuthProtectedRoutes,
  ...platformRoutes,
  ...orgAdminRoutes,
  ...employeeRoutes,
];

export default routes;
