import { lazy } from "react";

const pagesRoutes = [
  {
    path: "/",
    component: lazy(() => import("@views/Landing")),
    protected: false,
  },
  {
    path: "/track",
    component: lazy(() => import("@views/TrackTicket")),
    protected: false,
  },
  {
    path: "/external-ticket/access",
    component: lazy(() => import("@views/ExternalTicket")),
    protected: false,
  },
  {
    path: "/vendor/portal",
    component: lazy(() => import("@views/VendorPortal")),
    protected: false,
  },
];

export default pagesRoutes;
