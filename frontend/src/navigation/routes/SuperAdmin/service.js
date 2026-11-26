import { createElement, lazy } from "react";
import { Navigate } from "react-router-dom";

import Constants from "@constants";

import { P } from "@helpers/permissions";



const superAdminServiceRoutes = [

  {

    path: "/super-admin/categories",

    component: () =>
      createElement(Navigate, {
        to: Constants.Paths.ADMIN_SETTINGS,
        replace: true,
      }),

    protected: true,

    role: Constants.Role.ORG_ADMIN,

  },
  {
    path: "/super-admin/ticket-categories",
    component: lazy(() => import("@views/SuperAdmin/TicketCategories")),
    protected: true,
    role: Constants.Role.ORG_ADMIN,
    permissionKey: P.CATALOG_READ,

  },

];



export default superAdminServiceRoutes;

