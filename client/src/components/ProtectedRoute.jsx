import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { Loading } from "./UI";
export function ProtectedRoute({ role }) {
  const { user, loading } = useAuth();
  const { pathname } = useLocation();
  if (loading) return <Loading />;
  if (!user)
    return (
      <Navigate
        to={pathname === "/checkout" ? "/login?next=%2Fcheckout" : "/login"}
        replace
      />
    );
  if (role && user.role !== role) return <Navigate to="/account" replace />;
  return <Outlet key={`${user.id}:${user.role}`} />;
}
