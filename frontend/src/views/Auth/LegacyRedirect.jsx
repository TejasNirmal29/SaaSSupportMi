import { Navigate, useLocation, useParams } from "react-router-dom";
import Constants from "@constants";

/** Legacy org login URLs → /auth/org/{slug} (path slug, not a form “code”). */
export function RedirectToOrgLogin() {
  const { orgSlug } = useParams();
  const location = useLocation();
  const params = new URLSearchParams(location.search);
  const slug = (orgSlug || params.get("org") || "").toLowerCase();

  if (slug) {
    return <Navigate to={Constants.orgLoginPath(slug)} replace />;
  }
  return <Navigate to={Constants.AuthPaths.ORG_LOGIN} replace />;
}

export function RedirectToPlatformLogin() {
  return <Navigate to={Constants.AuthPaths.PLATFORM_LOGIN} replace />;
}

export function RedirectToLoginHub() {
  return <Navigate to={Constants.AuthPaths.LOGIN_HUB} replace />;
}
