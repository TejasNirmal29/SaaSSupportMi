import { lazy, createElement } from "react";
import { Navigate } from "react-router-dom";
import Constants from "@constants";

const AGENT_PROFILE = "/agent/profile";

const agentProfileRoutes = [
  {
    path: "/agent/settings",
    component: lazy(() => import("@views/SuperAdmin/Settings")),
    protected: true,
    role: Constants.Role.EMPLOYEE,
  },
  {
    path: AGENT_PROFILE,
    component: lazy(() => import("@views/Agent/ProfileUpdate")),
    protected: true,
    role: Constants.Role.EMPLOYEE,
  },
  {
    path: "/technician/profile",
    component: () => createElement(Navigate, { to: AGENT_PROFILE, replace: true }),
    protected: true,
    role: Constants.Role.EMPLOYEE,
  },
];

export default agentProfileRoutes;
