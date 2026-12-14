import { Navigate, Outlet } from "react-router-dom";
import { useAuth } from "./AuthProvider.jsx";
import { useModuleAccessRows } from "./useModuleAccess.js";
import { canAccessModule } from "../domain/roleSettings.js";

export default function RoleRoute({ module }) {
  const { profile } = useAuth();
  const rows = useModuleAccessRows(Boolean(profile));
  if (rows === null) return <div className="empty-state">Loading…</div>;
  return canAccessModule(profile?.role, module, rows) ? <Outlet /> : <Navigate to="/dashboard" replace />;
}
