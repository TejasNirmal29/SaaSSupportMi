import { lazy } from "react";
import Constants from "@constants";
import { P } from "@helpers/permissions";

const superAdminHomeRoutes = [
  {
    path: Constants.Paths.ADMIN_HOME,
    component: lazy(() => import("@views/SuperAdmin/Home")),
    protected: true,
    role: Constants.Role.ORG_ADMIN,
    permissionKey: P.DASHBOARD_READ,
  },
  {
    path: Constants.Paths.ADMIN_SETTINGS,
    component: lazy(() => import("@views/SuperAdmin/Settings")),
    protected: true,
    role: Constants.Role.ORG_ADMIN,
  },
  {
    path: "/super-admin/billing",
    component: lazy(() => import("@views/SuperAdmin/Billing")),
    protected: true,
    role: Constants.Role.ORG_ADMIN,
  },
  {
    path: Constants.Paths.ADMIN_HELP_GUIDES,
    component: lazy(() => import("@views/SuperAdmin/HelpGuides")),
    protected: true,
    role: Constants.Role.ORG_ADMIN,
  },
];

export default superAdminHomeRoutes;
