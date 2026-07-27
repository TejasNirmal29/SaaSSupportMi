import { createElement, lazy } from "react";
import { Navigate } from "react-router-dom";
import Constants from "@constants";

const platformRoutes = [
  {
    path: Constants.Paths.PLATFORM_HOME,
    component: lazy(() => import("@views/Platform/Home")),
    protected: true,
    role: Constants.Role.PLATFORM_SUPER_ADMIN,
  },
  {
    path: Constants.Paths.PLATFORM_DASHBOARD,
    component: lazy(() => import("@views/Platform/Dashboard")),
    protected: true,
    role: Constants.Role.PLATFORM_SUPER_ADMIN,
  },
  {
    path: Constants.Paths.PLATFORM_COMPANIES,
    component: lazy(() => import("@views/Platform/Organizations")),
    protected: true,
    role: Constants.Role.PLATFORM_SUPER_ADMIN,
  },
  {
    path: Constants.Paths.PLATFORM_ORG_NEW,
    component: lazy(() => import("@views/Platform/CreateOrganization")),
    protected: true,
    role: Constants.Role.PLATFORM_SUPER_ADMIN,
  },
  {
    path: `${Constants.Paths.PLATFORM_ORG_DETAIL}/:id`,
    component: lazy(() => import("@views/Platform/Organizations/View")),
    protected: true,
    role: Constants.Role.PLATFORM_SUPER_ADMIN,
  },
  {
    path: Constants.Paths.PLATFORM_PLANS,
    component: lazy(() => import("@views/Platform/Plans")),
    protected: true,
    role: Constants.Role.PLATFORM_SUPER_ADMIN,
  },
  {
    path: Constants.Paths.PLATFORM_SETTINGS,
    component: lazy(() => import("@views/Platform/Settings")),
    protected: true,
    role: Constants.Role.PLATFORM_SUPER_ADMIN,
  },
  {
    path: Constants.Paths.PLATFORM_ADMINS,
    component: lazy(() => import("@views/Platform/Admins")),
    protected: true,
    role: Constants.Role.PLATFORM_SUPER_ADMIN,
  },
  {
    path: Constants.Paths.PLATFORM_AUDIT,
    component: lazy(() => import("@views/Platform/AuditTrail")),
    protected: true,
    role: Constants.Role.PLATFORM_SUPER_ADMIN,
  },
  {
    path: `${Constants.Paths.PLATFORM_AUDIT}/:id`,
    component: lazy(() => import("@views/Platform/AuditTrail/View")),
    protected: true,
    role: Constants.Role.PLATFORM_SUPER_ADMIN,
  },
  {
    path: "/platform/organizations",
    component: () =>
      createElement(Navigate, {
        to: Constants.Paths.PLATFORM_COMPANIES,
        replace: true,
      }),
    protected: true,
    role: Constants.Role.PLATFORM_SUPER_ADMIN,
  },
  {
    path: "/platform/organizations/new",
    component: () =>
      createElement(Navigate, {
        to: Constants.Paths.PLATFORM_ORG_NEW,
        replace: true,
      }),
    protected: true,
    role: Constants.Role.PLATFORM_SUPER_ADMIN,
  },
  {
    path: "/platform",
    component: () =>
      createElement(Navigate, {
        to: Constants.Paths.PLATFORM_HOME,
        replace: true,
      }),
    protected: true,
    role: Constants.Role.PLATFORM_SUPER_ADMIN,
  },
];

export default platformRoutes;
