// Protegge le pagine riservate.
import { Navigate, Outlet, useLocation } from "react-router";
import { useAuth } from "../lib/auth.jsx";
import { Loading } from "./ui.jsx";

export default function RequireAuth() {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) return <Loading />;

  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;

  if (!user.walletAddress && location.pathname !== "/wallet" && location.pathname !== "/profilo") {
    return <Navigate to="/wallet" replace state={{ from: location.pathname }} />;
  }

  return <Outlet />;
}
