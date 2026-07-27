import { lazy } from "react";

import Constants from "@constants";

import { P } from "@helpers/permissions";



const superAdminHelpdeskRoutes = [

  {

    path: "/super-admin/helpdesk",

    component: lazy(() => import("@features/helpdesk/HelpdeskPage")),

    protected: true,

    role: Constants.Role.ORG_ADMIN,

    permissionKey: P.SLA_READ,

    featureKey: "sla",

  },

];



export default superAdminHelpdeskRoutes;

