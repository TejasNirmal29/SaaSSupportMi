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
];

export default pagesRoutes;
