import React from "react";
import { Navigate, Outlet } from "react-router-dom";
import { getDemoSession } from "./demoAuth";

// Adapt the `realSession` prop to your existing Supabase auth state.
export default function AuthGateExample({ realSession }) {
  const demoSession = getDemoSession();
  const session = realSession || demoSession;

  if (!session) {
    return <Navigate to="/login" replace />;
  }

  return <Outlet />;
}
