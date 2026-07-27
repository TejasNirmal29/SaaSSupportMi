import { lazy, createElement } from "react";

import { Navigate } from "react-router-dom";

import Constants from "@constants";

import { P } from "@helpers/permissions";



const agentHomeRoutes = [

  {

    path: Constants.Paths.AGENT_HOME,

    component: lazy(() => import("@views/Agent/Home")),

    protected: true,

    role: Constants.Role.EMPLOYEE,

    permissionKey: P.DASHBOARD_READ,

  },

  {

    path: "/technician/home",

    component: () => createElement(Navigate, { to: Constants.Paths.AGENT_HOME, replace: true }),

    protected: true,

    role: Constants.Role.EMPLOYEE,

    permissionKey: P.DASHBOARD_READ,

  },

];



export default agentHomeRoutes;

