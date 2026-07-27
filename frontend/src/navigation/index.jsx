import { Navigate, Outlet, Routes, Route, useLocation } from "react-router-dom";
import { useSelector } from "react-redux";
import Constants from "@constants";
import {
  hasPermission,
  hasPlanFeature,
  homePathForRole,
  portalPathPrefixForRole,
} from "@helpers/permissions";
import {
  publicRoutes,
  authRoutes,
  platformRoutes,
  orgAdminRoutes,
  employeeRoutes,
  sharedAuthProtectedRoutes,
} from "./routes";
import NoMatch from "@views/NoMatch";

const LOGIN_PATHS = {
  [Constants.Role.PLATFORM_SUPER_ADMIN]: Constants.AuthPaths.PLATFORM_LOGIN,
  [Constants.Role.ORG_ADMIN]: Constants.AuthPaths.ORG_LOGIN,
  [Constants.Role.EMPLOYEE]: Constants.AuthPaths.ORG_LOGIN,
};

/** Role required by URL portal prefix */
function roleForPathname(pathname) {
  if (pathname.startsWith("/platform")) {
    return Constants.Role.PLATFORM_SUPER_ADMIN;
  }
  if (pathname.startsWith("/super-admin")) {
    return Constants.Role.ORG_ADMIN;
  }
  if (pathname.startsWith("/agent") || pathname.startsWith("/technician")) {
    return Constants.Role.EMPLOYEE;
  }
  return null;
}

function Navigation() {
  return (
    <Routes>
      {/* Public */}
      {publicRoutes.map((page) => (
        <Route
          key={page.path}
          path={page.path}
          element={<page.component />}
        />
      ))}

      {/* Auth (mostly public; logout is authenticated) */}
      {authRoutes.map((page) =>
        page.protected ? (
          <Route
            key={page.path}
            path={page.path}
            element={
              <RequireAuth>
                <page.component />
              </RequireAuth>
            }
          />
        ) : (
          <Route
            key={page.path}
            path={page.path}
            element={<page.component />}
          />
        ),
      )}

      {/* Shared authenticated (any role) */}
      {sharedAuthProtectedRoutes.map((page) => (
        <Route
          key={page.path}
          path={page.path}
          element={
            <RequireAuth>
              <page.component />
            </RequireAuth>
          }
        />
      ))}

      {/* Platform Super Admin — /platform/* */}
      <Route
        element={
          <PortalGuard role={Constants.Role.PLATFORM_SUPER_ADMIN} />
        }
      >
        {platformRoutes.map((page) => (
          <Route
            key={page.path}
            path={page.path}
            element={
              <PermissionGate page={page}>
                <page.component />
              </PermissionGate>
            }
          />
        ))}
      </Route>

      {/* Org Admin — /super-admin/* */}
      <Route element={<PortalGuard role={Constants.Role.ORG_ADMIN} />}>
        {orgAdminRoutes.map((page) => (
          <Route
            key={page.path}
            path={page.path}
            element={
              <PermissionGate page={page}>
                <page.component />
              </PermissionGate>
            }
          />
        ))}
      </Route>

      {/* Employee — /agent/* (+ legacy /technician/*) */}
      <Route element={<PortalGuard role={Constants.Role.EMPLOYEE} />}>
        {employeeRoutes.map((page) => (
          <Route
            key={page.path}
            path={page.path}
            element={
              <PermissionGate page={page}>
                <page.component />
              </PermissionGate>
            }
          />
        ))}
      </Route>

      <Route path="*" element={<NoMatch />} />
    </Routes>
  );
}

export default Navigation;

/** Must be logged in (any portal role). */
function RequireAuth({ children }) {
  const { token, user } = useSelector((state) => state.auth);
  const loginPath =
    (user?.role && LOGIN_PATHS[user.role]) || Constants.AuthPaths.LOGIN_HUB;

  if (!token) {
    return <Navigate to={loginPath} replace />;
  }
  return children;
}

/**
 * Portal shell: auth + exact role match.
 * Wrong role is sent to that user's own portal home — never into another portal.
 */
function PortalGuard({ role: requiredRole }) {
  const { token, user } = useSelector((state) => state.auth);
  const location = useLocation();
  const userRole = user?.role;

  const loginPath =
    LOGIN_PATHS[requiredRole] ||
    (userRole && LOGIN_PATHS[userRole]) ||
    Constants.AuthPaths.LOGIN_HUB;
  const homePath = homePathForRole(userRole) || loginPath;

  if (!token) {
    return <Navigate to={loginPath} replace />;
  }

  if (userRole !== requiredRole) {
    return <Navigate to={homePath} replace />;
  }

  // Extra safety: URL prefix must match this role's portal
  const pathRole = roleForPathname(location.pathname);
  if (pathRole && pathRole !== userRole) {
    return <Navigate to={homePath} replace />;
  }

  const expectedPrefix = portalPathPrefixForRole(userRole);
  if (
    expectedPrefix &&
    (location.pathname.startsWith("/platform") ||
      location.pathname.startsWith("/super-admin") ||
      location.pathname.startsWith("/agent") ||
      location.pathname.startsWith("/technician")) &&
    !location.pathname.startsWith(expectedPrefix) &&
    !(
      userRole === Constants.Role.EMPLOYEE &&
      location.pathname.startsWith("/technician")
    )
  ) {
    return <Navigate to={homePath} replace />;
  }

  return <Outlet />;
}

/** Org permission / plan / system-admin gates (after portal role is confirmed). */
function PermissionGate({ page, children }) {
  const { user } = useSelector((state) => state.auth);
  const homePath = homePathForRole(user?.role) || Constants.AuthPaths.LOGIN_HUB;

  if (
    page.systemAdminOnly &&
    !(user?.role === Constants.Role.ORG_ADMIN && user?.isSystemAdmin)
  ) {
    return <Navigate to={homePath} replace />;
  }

  if (page.permissionKey && !hasPermission(user, page.permissionKey)) {
    return <Navigate to={homePath} replace />;
  }

  if (page.featureKey && !hasPlanFeature(user, page.featureKey)) {
    return <Navigate to={homePath} replace />;
  }

  return children;
}
