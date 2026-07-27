import { lazy } from "react";
import Constants from "@constants";
import { P } from "@helpers/permissions";

const role = Constants.Role.ORG_ADMIN;

const orgStructureRoutes = [
  {
    path: "/super-admin/departments",
    component: lazy(() => import("@views/SuperAdmin/OrgStructure/Departments")),
    protected: true,
    role,
    permissionKey: P.DEPARTMENTS_READ,
  },
];

export default orgStructureRoutes;
