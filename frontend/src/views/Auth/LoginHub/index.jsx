import { Navigate } from "react-router-dom";
import Constants from "@constants";

export default function LoginHub() {
  return <Navigate to={Constants.AuthPaths.ORG_LOGIN} replace />;
}
