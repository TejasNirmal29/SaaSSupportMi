import { lazy } from "react";
import Constants from "@constants";

const superAdminProfileRoutes = [
  {
    path: "/super-admin/profile",
    component: lazy(() => import("@views/Agent/ProfileUpdate")),
    protected: true,
    role: Constants.Role.ORG_ADMIN,
  },
];

export default superAdminProfileRoutes;
