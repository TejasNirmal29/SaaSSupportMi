import { lazy, createElement } from "react";
import Constants from "@constants";
import { P } from "@helpers/permissions";
import { LegacyAllCallsRedirect } from "@navigation/LegacyAllCallsRedirect";

/** Admin ticket routes — canonical /tickets; /all-calls redirects only */
const TicketList = lazy(() => import("@views/SuperAdmin/Tickets"));
const TicketCreate = lazy(() => import("@views/SuperAdmin/Tickets/CreateTicket"));
const TicketDetails = lazy(
  () => import("@views/SuperAdmin/Tickets/TicketDetails"),
);
const TicketEdit = lazy(
  () => import("@views/SuperAdmin/Tickets/EditTicketDetails"),
);

const role = Constants.Role.ORG_ADMIN;
const base = "/super-admin";

function AllCallsRedirect() {
  return createElement(LegacyAllCallsRedirect, { base });
}

const superAdminTicketsRoutes = [
  {
    path: "/super-admin/tickets/new",
    component: TicketCreate,
    protected: true,
    role,
    permissionKey: P.TICKETS_CREATE,
  },
  {
    path: "/super-admin/tickets",
    component: TicketList,
    protected: true,
    role,
    permissionKey: P.TICKETS_READ,
  },
  {
    path: "/super-admin/tickets/:id/edit",
    component: TicketEdit,
    protected: true,
    role,
    permissionKey: P.TICKETS_UPDATE,
  },
  {
    path: "/super-admin/tickets/:id",
    component: TicketDetails,
    protected: true,
    role,
    permissionKey: P.TICKETS_READ,
  },
  // Legacy aliases → redirects (CRMMI-style)
  { path: "/super-admin/all-calls/add-call", component: AllCallsRedirect, protected: true, role, permissionKey: P.TICKETS_CREATE },
  { path: "/super-admin/all-calls/:id/edit", component: AllCallsRedirect, protected: true, role, permissionKey: P.TICKETS_UPDATE },
  { path: "/super-admin/all-calls/:id", component: AllCallsRedirect, protected: true, role, permissionKey: P.TICKETS_READ },
  { path: "/super-admin/all-calls", component: AllCallsRedirect, protected: true, role, permissionKey: P.TICKETS_READ },
];

export default superAdminTicketsRoutes;
