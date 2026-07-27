import { lazy, createElement } from "react";

import { Navigate, useParams } from "react-router-dom";

import Constants from "@constants";

import { P } from "@helpers/permissions";

const AgentsList = lazy(() => import("@views/SuperAdmin/Agents"));

const AgentDetail = lazy(
  () => import("@views/SuperAdmin/Agents/UserDetail"),
);

const AgentEdit = lazy(
  () => import("@views/SuperAdmin/Agents/EditUser"),
);

const AgentCreate = lazy(
  () => import("@views/SuperAdmin/Agents/CreateUser"),
);

const role = Constants.Role.ORG_ADMIN;

const base = Constants.Paths.ADMIN_AGENTS;

function LegacyAgentIdRedirect() {
  const { id } = useParams();
  return createElement(Navigate, { to: `${base}/${id}`, replace: true });
}

function LegacyAgentEditRedirect() {
  const { id } = useParams();
  return createElement(Navigate, {
    to: `${base}/edit/${id}`,
    replace: true,
  });
}

const superAdminAgentRoutes = [
  {
    path: base,
    component: AgentsList,
    protected: true,
    role,
    permissionKey: P.AGENTS_READ,
  },
  {
    path: `${base}/create`,
    component: AgentCreate,
    protected: true,
    role,
    permissionKey: P.AGENTS_WRITE,
  },
  {
    path: `${base}/edit/:id`,
    component: AgentEdit,
    protected: true,
    role,
    permissionKey: P.AGENTS_WRITE,
  },
  {
    path: `${base}/:id`,
    component: AgentDetail,
    protected: true,
    role,
    permissionKey: P.AGENTS_READ,
  },

  // Legacy /super-admin/technicians/* → /super-admin/agents/*
  {
    path: "/super-admin/technicians",
    component: () => createElement(Navigate, { to: base, replace: true }),
    protected: true,
    role,
    permissionKey: P.AGENTS_READ,
  },
  {
    path: "/super-admin/technicians/create",
    component: () =>
      createElement(Navigate, { to: `${base}/create`, replace: true }),
    protected: true,
    role,
    permissionKey: P.AGENTS_WRITE,
  },
  {
    path: "/super-admin/technicians/edit/:id",
    component: LegacyAgentEditRedirect,
    protected: true,
    role,
    permissionKey: P.AGENTS_WRITE,
  },
  {
    path: "/super-admin/technicians/:id",
    component: LegacyAgentIdRedirect,
    protected: true,
    role,
    permissionKey: P.AGENTS_READ,
  },
];

export default superAdminAgentRoutes;
