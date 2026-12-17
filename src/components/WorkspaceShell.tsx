import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, Bell, Briefcase, Building2, Shield, UserCheck } from "lucide-react";
import SafeImage from "./SafeImage";
import { useMarketplace } from "../context/MarketplaceContext";
import type { UserRole } from "../shared/types";

interface NavItem {
  label: string;
  to: string;
  active?: boolean;
  onClick?: () => void;
}

interface WorkspaceShellProps {
  workspace: "Freelancer" | "Company" | "Individual Client" | "Admin";
  breadcrumb: string;
  navItems: NavItem[];
  children: React.ReactNode;
}

export default function WorkspaceShell({
  workspace,
  breadcrumb,
  navItems,
  children,
}: WorkspaceShellProps) {
  const { data, switchRole, markNotificationsRead } = useMarketplace();
  const navigate = useNavigate();
  const [notifOpen, setNotifOpen] = useState(false);
  const [switchingRole, setSwitchingRole] = useState(false);
  const [switchError, setSwitchError] = useState("");

  const currentUser = data?.currentUser;
  const notifications = data?.notifications ?? [];
  const unreadCount = notifications.filter((n) => !n.read).length;

  async function handleRoleChange(role: UserRole) {
    if (switchingRole) return;
    if (role === "ADMIN") {
      setSwitchError("");
      navigate("/admin");
      return;
    }
    setSwitchingRole(true);
    setSwitchError("");
    try {
      await switchRole(role);
      if (role === "COMPANY") navigate("/company");
      else if (role === "INDIVIDUAL_CLIENT") navigate("/individual-client");
      else navigate("/dashboard");
    } catch (err) {
      setSwitchError(
        err instanceof Error
          ? err.message
          : "Unable to switch workspace right now. Please try again."
      );
    } finally {
      setSwitchingRole(false);
    }
  }

  async function handleMarkNotificationsRead() {
    try {
      await markNotificationsRead();
    } catch {
      // Ignore transient network hiccup when marking notifications read
    }
  }

  return (
    <div className="flex min-h-screen bg-[#F4F7FF] text-[#1C2459]">
      <aside className="hidden w-64 shrink-0 flex-col border-r border-[#DCE5F5] bg-white lg:flex">
        <div className="flex h-[68px] items-center justify-between border-b border-[#DCE5F5] px-6">
          <Link
            to="/"
            className="font-display text-xl font-extrabold tracking-tight text-[#1C2459]"
          >
            ZENTRIX<span className="text-[#FF7138]">.</span>
          </Link>
        </div>

        <div className="flex-1 overflow-y-auto px-4 py-6">
          <p className="px-3 text-xs font-semibold text-[#59617F]">
            {workspace} Workspace
          </p>
          <nav className="mt-3 flex flex-col gap-1" aria-label={`${workspace} sidebar`}>
            {navItems.map((item) =>
              item.onClick ? (
                <button
                  key={item.label}
                  type="button"
                  onClick={item.onClick}
                  className={`rounded-lg px-3 py-2.5 text-left text-sm font-medium transition-colors whitespace-nowrap ${
                    item.active
                      ? "bg-[#EAF6FF] text-[#1C2459] font-semibold"
                      : "text-[#59617F] hover:bg-[#F4F7FF] hover:text-[#1C2459]"
                  }`}
                >
                  {item.label}
                </button>
              ) : (
                <Link
                  key={item.label}
                  to={item.to}
                  className={`rounded-lg px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                    item.active
                      ? "bg-[#EAF6FF] text-[#1C2459] font-semibold"
                      : "text-[#59617F] hover:bg-[#F4F7FF] hover:text-[#1C2459]"
                  }`}
                >
                  {item.label}
                </Link>
              )
            )}
          </nav>

          <div className="mt-8 border-t border-[#DCE5F5] pt-6">
            <p className="px-3 text-xs font-semibold text-[#59617F]">
              Switch Perspective
            </p>
            <div className="mt-3 flex flex-col gap-1.5">
              <button
                type="button"
                onClick={() => void handleRoleChange("FREELANCER")}
                className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium transition-colors ${
                  currentUser?.role === "FREELANCER"
                    ? "bg-[#1C2459] text-white"
                    : "text-[#59617F] hover:bg-[#F4F7FF] hover:text-[#1C2459]"
                }`}
              >
                <Briefcase className="h-3.5 w-3.5 shrink-0" />
                <span>Freelancer (Elena Vance)</span>
              </button>
              <button
                type="button"
                onClick={() => void handleRoleChange("COMPANY")}
                className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium transition-colors ${
                  currentUser?.role === "COMPANY"
                    ? "bg-[#1C2459] text-white"
                    : "text-[#59617F] hover:bg-[#F4F7FF] hover:text-[#1C2459]"
                }`}
              >
                <Building2 className="h-3.5 w-3.5 shrink-0" />
                <span>Company (Nordkapp)</span>
              </button>
              <button
                type="button"
                onClick={() => void handleRoleChange("INDIVIDUAL_CLIENT")}
                className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium transition-colors ${
                  currentUser?.role === "INDIVIDUAL_CLIENT"
                    ? "bg-[#1C2459] text-white"
                    : "text-[#59617F] hover:bg-[#F4F7FF] hover:text-[#1C2459]"
                }`}
              >
                <UserCheck className="h-3.5 w-3.5 shrink-0" />
                <span>Client (Priya Nair)</span>
              </button>
              <button
                type="button"
                onClick={() => void handleRoleChange("ADMIN")}
                className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium transition-colors ${
                  currentUser?.role === "ADMIN"
                    ? "bg-[#1C2459] text-[#D8F04A] font-semibold"
                    : "text-[#59617F] hover:bg-[#F4F7FF] hover:text-[#1C2459]"
                }`}
              >
                <Shield className="h-3.5 w-3.5 shrink-0" />
                <span>Admin Operations</span>
              </button>
            </div>
          </div>
        </div>

        <div className="border-t border-[#DCE5F5] p-4">
          <Link
            to="/"
            className="flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-[#59617F] hover:bg-[#F4F7FF] hover:text-[#1C2459]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to marketplace</span>
          </Link>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 border-b border-[#DCE5F5] bg-white">
          <div className="zentrix-spectrum-bar w-full" aria-hidden="true" />
          <div className="flex h-[65px] items-center justify-between gap-4 px-5 sm:px-8">
          <div className="flex min-w-0 items-center gap-4">
            <Link
              to="/"
              className="font-display text-lg font-extrabold tracking-tight text-[#1C2459] lg:hidden"
            >
              ZENTRIX<span className="text-[#FF7138]">.</span>
            </Link>
            <span className="truncate text-sm font-medium text-[#59617F]">
              {workspace} / <span className="text-[#1C2459]">{breadcrumb}</span>
            </span>
          </div>

          <div className="relative flex items-center gap-3 shrink-0">
            <button
              type="button"
              aria-label="Toggle notifications"
              onClick={() => setNotifOpen((p) => !p)}
              className={`relative inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors ${
                unreadCount > 0
                  ? "border-[#FF7138] bg-[#FF7138]/12 text-[#1C2459]"
                  : "border-[#DCE5F5] bg-white text-[#1C2459] hover:border-[#6757C8]"
              }`}
            >
              <Bell className={`h-3.5 w-3.5 ${unreadCount > 0 ? "text-[#B83D0D]" : ""}`} />
              <span className="font-mono tabular-nums">{unreadCount}</span>
            </button>

            <div className="hidden items-center gap-2 sm:flex">
              {currentUser?.avatarUrl && (
                <SafeImage
                  src={currentUser.avatarUrl}
                  alt={`${currentUser.firstName} ${currentUser.lastName}`}
                  className="h-7 w-7 rounded-full border border-[#DCE5F5] object-cover"
                />
              )}
              <span className="text-xs font-medium text-[#59617F]">
                {currentUser
                  ? `${currentUser.firstName} ${currentUser.lastName}`
                  : "Guest"}
              </span>
            </div>
            <Link
              to="/jobs"
              className="rounded-lg border border-[#DCE5F5] bg-white px-3.5 py-2 text-xs font-semibold text-[#1C2459] transition-colors hover:border-[#FF7138] whitespace-nowrap shrink-0"
            >
              Browse Jobs
            </Link>

            {notifOpen && (
              <div className="absolute right-0 top-12 z-50 w-80 rounded-xl border border-[#DCE5F5] bg-white p-4 shadow-lg">
                <div className="flex items-center justify-between border-b border-[#DCE5F5] pb-2.5">
                  <p className="text-xs font-bold text-[#1C2459]">
                    Activity Notifications
                  </p>
                  <button
                    type="button"
                    onClick={() => void handleMarkNotificationsRead()}
                    className="text-xs font-semibold text-[#6757C8] hover:underline"
                  >
                    Mark all read
                  </button>
                </div>
                <div className="mt-2 max-h-64 space-y-2 overflow-y-auto">
                  {notifications.length === 0 ? (
                    <p className="py-4 text-center text-xs text-[#59617F]">
                      No notifications yet.
                    </p>
                  ) : (
                    notifications.slice(0, 6).map((n) => (
                      <div
                        key={n.id}
                        className={`rounded-lg border p-2.5 text-xs ${
                          n.read
                            ? "border-[#DCE5F5] bg-white"
                            : "border-[#FF7138]/40 bg-[#EAF6FF]/75"
                        }`}
                      >
                        <p className="font-semibold text-[#1C2459]">{n.title}</p>
                        <p className="mt-0.5 text-[#59617F]">{n.body}</p>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>
          </div>
        </header>

        <div className="flex gap-2 overflow-x-auto border-b border-[#DCE5F5] bg-white px-5 py-2.5 lg:hidden">
          {navItems.map((item) =>
            item.onClick ? (
              <button
                key={item.label}
                type="button"
                onClick={item.onClick}
                className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 ${
                  item.active
                    ? "bg-[#1C2459] text-white"
                    : "bg-[#F4F7FF] text-[#59617F]"
                }`}
              >
                {item.label}
              </button>
            ) : (
              <Link
                key={item.label}
                to={item.to}
                className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 ${
                  item.active
                    ? "bg-[#1C2459] text-white"
                    : "bg-[#F4F7FF] text-[#59617F]"
                }`}
              >
                {item.label}
              </Link>
            )
          )}
        </div>

        <main className="mx-auto w-full max-w-[1200px] flex-1 px-5 py-8 sm:px-8">
          {switchError && (
            <div
              role="alert"
              className="mb-5 flex items-center justify-between gap-3 rounded-xl border border-[#DC2626]/30 bg-red-50 px-4 py-3 text-xs font-semibold text-[#DC2626]"
            >
              <span>{switchError}</span>
              <button
                type="button"
                onClick={() => setSwitchError("")}
                className="underline"
              >
                Dismiss
              </button>
            </div>
          )}
          {children}
        </main>
      </div>
    </div>
  );
}
