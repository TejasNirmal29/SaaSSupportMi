import { lazy } from "react";

const vendorRoutes = [
  {
    path: "/super-admin/vendors",
    component: lazy(() => import("@views/SuperAdmin/Vendors")),
    protected: true,
    roles: ["ORG_ADMIN", "EMPLOYEE"],
    permissionKey: "vendors:read",
  },
];

export default vendorRoutes;
