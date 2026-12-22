import { Navigate, Outlet } from "react-router-dom";
import { useAuth, Role } from "../context/AuthContext";

export function ProtectedRoute({ allow }: { allow?: Role[] }) {
  const { user } = useAuth();
  if (!user) return <Navigate to="/admin/login" replace />;
  if (allow && !allow.includes(user.role)) return <Navigate to="/admin" replace />;
  return <Outlet />;
}
