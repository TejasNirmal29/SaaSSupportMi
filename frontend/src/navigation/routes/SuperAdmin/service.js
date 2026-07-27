import { lazy } from "react";

import Constants from "@constants";

import { P } from "@helpers/permissions";



const superAdminServiceRoutes = [

  {

    path: "/super-admin/categories",

    component: lazy(() => import("@views/SuperAdmin/Services")),

    protected: true,

    role: Constants.Role.ORG_ADMIN,

    permissionKey: P.CATALOG_READ,

  },

];



export default superAdminServiceRoutes;

