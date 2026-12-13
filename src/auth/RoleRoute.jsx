import { Navigate, Outlet } from "react-router-dom";
import { useAuth } from "./AuthProvider.jsx";
import { hasRouteAccess } from "../domain/accessControl.js";

export default function RoleRoute({ roles }) {
  const { profile } = useAuth();
  return hasRouteAccess(profile?.role, roles) ? <Outlet /> : <Navigate to="/dashboard" replace />;
}
