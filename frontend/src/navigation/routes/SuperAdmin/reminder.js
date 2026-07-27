import { lazy } from "react";
import Constants from "@constants";
import { P } from "@helpers/permissions";

const superAdminReminderRoutes = [
  {
    path: "/super-admin/reminders",
    component: lazy(() => import("@views/SuperAdmin/Reminder")),
    protected: true,
    role: Constants.Role.ORG_ADMIN,
    permissionKey: P.SLA_READ,
    featureKey: "sla",
  },
  
];

export default superAdminReminderRoutes;
