import React from "react";
import { Navigate, Outlet } from "react-router-dom";
import { getOfflineSession } from "./offlineAuthService";

export default function OfflineProtectedRoute({ onlineSession }) {
  const offlineSession = getOfflineSession();
  const hasAccess = Boolean(onlineSession || offlineSession);

  if (!hasAccess) {
    return <Navigate to="/login" replace />;
  }

  return <Outlet />;
}
