import { lazy } from "react";
import Constants from "@constants";
import { P } from "@helpers/permissions";

const superAdminAuditRoutes = [
  {
    path: "/super-admin/audit-trail",
    component: lazy(() => import("@views/SuperAdmin/AuditTrail")),
    protected: true,
    role: Constants.Role.ORG_ADMIN,
    permissionKey: P.AUDIT_READ,
    featureKey: "auditLogs",
  },
  {
    path: "/super-admin/audit-trail/:id",
    component: lazy(() => import("@views/SuperAdmin/AuditTrail/View")),
    protected: true,
    role: Constants.Role.ORG_ADMIN,
    permissionKey: P.AUDIT_READ,
    featureKey: "auditLogs",
  },
];

export default superAdminAuditRoutes;
