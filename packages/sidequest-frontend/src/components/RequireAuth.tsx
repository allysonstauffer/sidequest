import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../auth/useAuth";

export default function RequireAuth() {
  const { session, loading, mfaStatus } = useAuth();
  const location = useLocation();
  const from = `${location.pathname}${location.search}${location.hash}`;

  if (loading || (session && mfaStatus === "checking")) {
    return <p>Loading…</p>;
  }

  if (!session) {
    return <Navigate to="/login" state={{ from }} replace />;
  }

  if (mfaStatus === "required" || mfaStatus === "error") {
    return <Navigate to="/login" state={{ from }} replace />;
  }

  return <Outlet />;
}
