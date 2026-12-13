import { Navigate, Outlet } from "react-router-dom";
import { useAuth } from "./AuthProvider.jsx";

export default function ProtectedRoute() {
  const { user, loading } = useAuth();

  if (loading) return <div className="screen-center">Loading...</div>;
  if (!user) return <Navigate to="/" replace />;

  return <Outlet />;
}
