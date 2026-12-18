import { useEffect } from "react";
import { useDispatch, useSelector } from "react-redux";
import { useLocation, useNavigate } from "react-router-dom";
import { refreshSession } from "@redux/features/auth/slice";
import { baseApi } from "@redux/api/baseApi";
import {
  homePathForRole,
  portalPathPrefixForRole,
} from "@helpers/permissions";

/** Keeps Redux user/plan/features in sync with the server on app load. */
export default function SessionBootstrap({ children }) {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const location = useLocation();
  const token = useSelector((state) => state.auth.token);
  const user = useSelector((state) => state.auth.user);

  const onAuthPage = location.pathname.startsWith("/auth");

  useEffect(() => {
    if (token && !onAuthPage && user?.role === "ORG_ADMIN" && user.isSystemAdmin &&
        user.billingOnly && location.pathname !== "/super-admin/billing") {
      navigate("/super-admin/billing", { replace: true });
    }
  }, [token, onAuthPage, user?.role, user?.isSystemAdmin, user?.billingOnly, location.pathname, navigate]);

  useEffect(() => {
    // Skip /auth/me on login screens — avoids stale-token races wiping a fresh login
    if (token && !onAuthPage) {
      dispatch(refreshSession());
    }
  }, [dispatch, token, onAuthPage]);

  // Billing webhooks can apply a scheduled plan change while this tab is
  // idle. Refresh the plan features and cached limits when the user returns.
  useEffect(() => {
    if (!token || onAuthPage) return undefined;
    const refreshPlan = () => {
      dispatch(refreshSession());
      dispatch(baseApi.util.invalidateTags(["OrgPlan"]));
    };
    window.addEventListener("focus", refreshPlan);
    return () => window.removeEventListener("focus", refreshPlan);
  }, [dispatch, token, onAuthPage]);

  // If DB role was repaired, move off the wrong portal (e.g. agent → org admin)
  useEffect(() => {
    if (!token || !user?.role) return;
    const expected = portalPathPrefixForRole(user.role);
    if (!expected) return;
    const onPortalPath =
      location.pathname.startsWith("/platform") ||
      location.pathname.startsWith("/super-admin") ||
      location.pathname.startsWith("/agent") ||
      location.pathname.startsWith("/technician");
    if (!onPortalPath) return;
    if (
      location.pathname.startsWith(expected) ||
      (user.role === "EMPLOYEE" &&
        location.pathname.startsWith("/technician"))
    ) {
      return;
    }
    navigate(homePathForRole(user.role), { replace: true });
  }, [token, user?.role, location.pathname, navigate]);

  return children;
}
