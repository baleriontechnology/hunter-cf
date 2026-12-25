import { Navigate, useLocation } from "react-router-dom";
import type { ReactNode } from "react";
import type { Permission } from "@company/shared";
import { useAuth } from "./AuthContext";
import { Panel } from "./components/ui";

export function RequireAuth({ children }: { children: ReactNode }) {
  const { phase } = useAuth();
  const location = useLocation();
  if (phase === "loading") {
    return (
      <div className="auth-layout">
        <div className="skeleton" style={{ width: "100%", maxWidth: 440 }} />
      </div>
    );
  }
  if (phase === "guest") return <Navigate to="/admin/login" state={{ from: location }} replace />;
  if (phase === "pending") return <Navigate to="/admin/2fa/verify" replace />;
  if (phase === "enroll") return <Navigate to="/admin/2fa/enroll" replace />;
  return children;
}

export function PermissionGate({
  permission,
  children,
}: {
  permission: Permission;
  children: ReactNode;
}) {
  const { can } = useAuth();
  if (!can(permission)) {
    return (
      <div className="page">
        <Panel>
          <h1 className="page-title">Access restricted</h1>
          <p className="page-subtitle">Your role does not include this area.</p>
        </Panel>
      </div>
    );
  }
  return children;
}
