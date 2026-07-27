import { lazy } from "react";
import Constants from "@constants";
import { P } from "@helpers/permissions";

const superAdminReportRoutes = [
  {
    path: "/super-admin/performance",
    component: lazy(() => import("@views/SuperAdmin/ReportsAndPerformance")),
    protected: true,
    role: Constants.Role.ORG_ADMIN,
    permissionKey: P.REPORTS_READ,
    featureKey: "reports",
  },
  
];

export default superAdminReportRoutes;
