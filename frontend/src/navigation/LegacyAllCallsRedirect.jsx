import { Navigate, useLocation, useParams } from "react-router-dom";

/** Redirect legacy /all-calls paths to canonical /tickets paths. */
export function LegacyAllCallsRedirect({ base }) {
  const location = useLocation();
  const { id } = useParams();
  const path = location.pathname;

  let to = `${base}/tickets`;
  if (path.endsWith("/add-call") || path.endsWith("/new")) {
    to = `${base}/tickets/new`;
  } else if (id && path.endsWith("/edit")) {
    to = `${base}/tickets/${id}/edit`;
  } else if (id) {
    to = `${base}/tickets/${id}`;
  }

  return <Navigate to={`${to}${location.search}`} replace />;
}
