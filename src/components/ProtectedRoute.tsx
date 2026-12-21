import React from "react";
import { Navigate, useLocation } from "react-router-dom";
import { useMarketplace } from "../context/MarketplaceContext";
import type { UserRole } from "../shared/types";

export function workspaceForRole(role?: UserRole | null) {
  if (role === "ADMIN") return "/admin";
  if (role === "COMPANY") return "/company";
  if (role === "INDIVIDUAL_CLIENT") return "/individual-client";
  return "/dashboard";
}

export default function ProtectedRoute({
  allowedRoles,
  children,
}: {
  allowedRoles?: UserRole[];
  children: React.ReactNode;
}) {
  const { data, loading } = useMarketplace();
  const location = useLocation();

  if (loading && !data) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F4F7FF] text-[#1C2459]">
        <div className="rounded-xl border border-[#DCE5F5] bg-white px-6 py-4 text-sm font-medium text-[#59617F]">
          Loading ZENTRIX workspace...
        </div>
      </div>
    );
  }

  const user = data?.currentUser;
  if (!data?.authenticated || !user) {
    const next = `${location.pathname}${location.search}`;
    return <Navigate to={`/login?next=${encodeURIComponent(next)}`} replace />;
  }

  if (user.role === "ADMIN" && !allowedRoles?.includes("ADMIN")) {
    return <Navigate to="/admin" replace />;
  }

  if (user.role !== "ADMIN" && user.emailVerified !== true) {
    return <Navigate to="/verify-email" replace />;
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return <Navigate to={workspaceForRole(user.role)} replace />;
  }

  return <>{children}</>;
}
