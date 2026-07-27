import { lazy, createElement } from "react";
import { Navigate, useParams } from "react-router-dom";
import Constants from "@constants";
import { P } from "@helpers/permissions";
import { LegacyAllCallsRedirect } from "@navigation/LegacyAllCallsRedirect";

const TicketList = lazy(() => import("@views/Agent/Tickets"));
const TicketCreate = lazy(() => import("@views/Agent/Tickets/CreateTicket"));
const TicketDetails = lazy(
  () => import("@views/Agent/Tickets/TicketDetails"),
);

const role = Constants.Role.EMPLOYEE;
const base = "/agent";

function AllCallsRedirect() {
  return createElement(LegacyAllCallsRedirect, { base });
}

function LegacyTicketIdRedirect() {
  const { id } = useParams();
  return createElement(Navigate, {
    to: `${Constants.Paths.AGENT_TICKETS}/${id}`,
    replace: true,
  });
}

const agentTicketsRoutes = [
  {
    path: Constants.Paths.AGENT_TICKET_NEW,
    component: TicketCreate,
    protected: true,
    role,
    permissionKey: P.TICKETS_CREATE,
  },
  {
    path: Constants.Paths.AGENT_TICKETS,
    component: TicketList,
    protected: true,
    role,
    permissionKey: P.TICKETS_READ,
  },
  {
    path: `${Constants.Paths.AGENT_TICKETS}/:id`,
    component: TicketDetails,
    protected: true,
    role,
    permissionKey: P.TICKETS_READ,
  },
  { path: "/agent/all-calls/add-call", component: AllCallsRedirect, protected: true, role, permissionKey: P.TICKETS_READ },
  { path: "/agent/all-calls/:id", component: AllCallsRedirect, protected: true, role, permissionKey: P.TICKETS_READ },
  { path: "/agent/all-calls", component: AllCallsRedirect, protected: true, role, permissionKey: P.TICKETS_READ },

  // Legacy /technician/* → /agent/*
  {
    path: "/technician/tickets/new",
    component: () =>
      createElement(Navigate, {
        to: Constants.Paths.AGENT_TICKET_NEW,
        replace: true,
      }),
    protected: true,
    role,
    permissionKey: P.TICKETS_CREATE,
  },
  {
    path: "/technician/tickets",
    component: () =>
      createElement(Navigate, {
        to: Constants.Paths.AGENT_TICKETS,
        replace: true,
      }),
    protected: true,
    role,
    permissionKey: P.TICKETS_READ,
  },
  {
    path: "/technician/tickets/:id",
    component: LegacyTicketIdRedirect,
    protected: true,
    role,
    permissionKey: P.TICKETS_READ,
  },
  {
    path: "/technician/all-calls/add-call",
    component: AllCallsRedirect,
    protected: true,
    role,
    permissionKey: P.TICKETS_READ,
  },
  {
    path: "/technician/all-calls/:id",
    component: AllCallsRedirect,
    protected: true,
    role,
    permissionKey: P.TICKETS_READ,
  },
  {
    path: "/technician/all-calls",
    component: AllCallsRedirect,
    protected: true,
    role,
    permissionKey: P.TICKETS_READ,
  },
];

export default agentTicketsRoutes;
