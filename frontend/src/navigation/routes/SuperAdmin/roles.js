import { lazy } from "react";
import Constants from "@constants";
import { P } from "@helpers/permissions";

const orgRoleRoutes = [
  {
    path: "/super-admin/roles",
    component: lazy(() => import("@views/SuperAdmin/Roles")),
    protected: true,
    role: Constants.Role.ORG_ADMIN,
    permissionKey: P.ROLES_MANAGE,
  },
];

export default orgRoleRoutes;
