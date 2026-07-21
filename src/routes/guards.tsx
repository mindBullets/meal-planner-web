import { Navigate, Outlet } from "react-router-dom";
import { useAuth } from "../lib/AuthContext";
import { useKitchen } from "../lib/KitchenContext";

export function Splash() {
  return <div className="center muted">Loading…</div>;
}

/** Requires a signed-in session (used for onboarding, which has no kitchen yet). */
export function RequireAuth() {
  const { session, loading } = useAuth();
  if (loading) return <Splash />;
  if (!session) return <Navigate to="/login" replace />;
  return <Outlet />;
}

/** Requires a session AND at least one kitchen; otherwise routes to login/onboarding. */
export function RequireKitchen() {
  const { session, loading: authLoading } = useAuth();
  const { loading: kitchenLoading, memberships } = useKitchen();
  if (authLoading || (session && kitchenLoading)) return <Splash />;
  if (!session) return <Navigate to="/login" replace />;
  if (memberships.length === 0) return <Navigate to="/onboarding" replace />;
  return <Outlet />;
}
