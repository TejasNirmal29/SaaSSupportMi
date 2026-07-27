import { lazy, createElement } from "react";
import { Navigate } from "react-router-dom";
import Constants from "@constants";
import { P } from "@helpers/permissions";

const AGENT_REMINDERS = "/agent/reminders";

const reminderRoutes = [
  {
    path: AGENT_REMINDERS,
    component: lazy(() => import("@views/Agent/Reminder")),
    protected: true,
    role: Constants.Role.EMPLOYEE,
    permissionKey: P.SLA_READ,
    featureKey: "sla",
  },
  {
    path: "/technician/reminders",
    component: () =>
      createElement(Navigate, { to: AGENT_REMINDERS, replace: true }),
    protected: true,
    role: Constants.Role.EMPLOYEE,
    permissionKey: P.SLA_READ,
    featureKey: "sla",
  },
];

export default reminderRoutes;
