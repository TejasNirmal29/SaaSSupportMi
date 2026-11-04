import { lazy } from "react";
import Constants from "@constants";
import { P } from "@helpers/permissions";

const role = Constants.Role.ORG_ADMIN;

const orgStructureRoutes = [
  {
    path: Constants.Paths.ADMIN_DEPARTMENTS,
    component: lazy(() => import("@views/SuperAdmin/OrgStructure/Departments")),
    protected: true,
    role,
    permissionKey: P.DEPARTMENTS_READ,
  },
  {
    path: Constants.Paths.ADMIN_BRANCHES,
    component: lazy(() => import("@views/SuperAdmin/OrgStructure/Branches")),
    protected: true,
    role,
    permissionKey: P.BRANCHES_READ,
  },
];

export default orgStructureRoutes;
