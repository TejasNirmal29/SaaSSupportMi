import { useEffect } from "react";
import { useDispatch, useSelector, useStore } from "react-redux";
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
  const store = useStore();
  const navigate = useNavigate();
  const location = useLocation();
  const token = useSelector((state) => state.auth.token);
  const user = useSelector((state) => state.auth.user);

  const onAuthPage = location.pathname.startsWith("/auth");

  useEffect(() => {
    const recoveryAllowed = /^\/super-admin\/(?:billing|agents|teams|users|branches)(?:\/|$)/.test(location.pathname);
    if (token && !onAuthPage && user?.role === "ORG_ADMIN" && user.isSystemAdmin &&
        user.billingOnly && !recoveryAllowed) {
      navigate("/super-admin/billing", { replace: true });
    }
  }, [token, onAuthPage, user?.role, user?.isSystemAdmin, user?.billingOnly, location.pathname, navigate]);

  useEffect(() => {
    // Skip /auth/me on login screens — avoids stale-token races wiping a fresh login
    if (token && !onAuthPage) {
      dispatch(refreshSession());
    }
  }, [dispatch, token, onAuthPage]);

  // Billing changes can affect other users while their tabs remain open.
  useEffect(() => {
    if (!token || onAuthPage) return undefined;
    let refreshing = false;
    let disposed = false;
    const planSnapshot = (sessionUser) => JSON.stringify([
      sessionUser?.planCode, sessionUser?.features, sessionUser?.billingOnly,
    ]);
    const refreshPlan = async () => {
      if (refreshing || document.visibilityState === "hidden") return;
      refreshing = true;
      const before = planSnapshot(store.getState().auth.user);
      try {
        const result = await dispatch(refreshSession());
        if (!disposed && refreshSession.fulfilled.match(result) &&
            before !== planSnapshot(store.getState().auth.user)) {
          dispatch(baseApi.util.invalidateTags(["OrgPlan", "OrgBilling", "ReportCapabilities"]));
        }
      } finally {
        refreshing = false;
      }
    };
    window.addEventListener("focus", refreshPlan);
    document.addEventListener("visibilitychange", refreshPlan);
    const interval = window.setInterval(refreshPlan, 60_000);
    return () => {
      disposed = true;
      window.clearInterval(interval);
      window.removeEventListener("focus", refreshPlan);
      document.removeEventListener("visibilitychange", refreshPlan);
    };
  }, [dispatch, store, token, onAuthPage]);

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
