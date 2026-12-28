import { createElement, lazy } from "react";
import { Navigate } from "react-router-dom";
import {
  RedirectToLoginHub,
  RedirectToOrgLogin,
  RedirectToPlatformLogin,
} from "@views/Auth/LegacyRedirect";

const OrgLogin = lazy(() => import("@views/Auth/OrgLogin"));
const PlatformLogin = lazy(() => import("@views/Auth/PlatformLogin"));
const LoginHub = lazy(() => import("@views/Auth/LoginHub"));
const SignupPage = lazy(() => import("@views/Auth/Signup"));

/**
 * Auth routes — public except logout (any authenticated role).
 * Canonical portals: /auth/platform | /auth/org | /auth/login hub
 */
const authRoutes = [
  { path: "/auth", component: RedirectToLoginHub, protected: false },
  { path: "/auth/login", component: LoginHub, protected: false },
  { path: "/auth/signup", component: SignupPage, protected: false },
  {
    path: "/signup",
    component: () => createElement(Navigate, { to: "/auth/signup", replace: true }),
    protected: false,
  },

  { path: "/auth/org", component: OrgLogin, protected: false },
  { path: "/auth/org/:orgSlug", component: OrgLogin, protected: false },
  { path: "/auth/platform", component: PlatformLogin, protected: false },

  // Legacy login URLs
  { path: "/auth/org-login", component: RedirectToOrgLogin, protected: false },
  {
    path: "/auth/org-login/:orgSlug",
    component: RedirectToOrgLogin,
    protected: false,
  },
  {
    path: "/auth/platform-login",
    component: RedirectToPlatformLogin,
    protected: false,
  },
  { path: "/auth/admin-login", component: RedirectToOrgLogin, protected: false },
  {
    path: "/auth/admin-login/:orgSlug",
    component: RedirectToOrgLogin,
    protected: false,
  },
  {
    path: "/auth/technician-login",
    component: RedirectToOrgLogin,
    protected: false,
  },
  {
    path: "/auth/technician-login/:orgSlug",
    component: RedirectToOrgLogin,
    protected: false,
  },
  {
    path: "/auth/login/:orgSlug",
    component: RedirectToOrgLogin,
    protected: false,
  },

  {
    path: "/auth/forgot-password",
    component: lazy(() => import("@views/Auth/ForgotPassword")),
    protected: false,
  },
  {
    path: "/reset-password",
    component: lazy(() => import("@views/Auth/ResetPassword")),
    protected: false,
  },
  {
    path: "/auth/change-password",
    component: lazy(() => import("@views/Auth/ChangePassword")),
    protected: false,
  },
  {
    path: "/auth/logout",
    component: lazy(() => import("@views/Auth/Logout")),
    // Public: clearing session must work without auth, and the page must
    // stay mounted after token wipe so the goodbye UI is visible.
    protected: false,
  },
];

export default authRoutes;
