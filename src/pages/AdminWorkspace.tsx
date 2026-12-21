import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  KeyRound,
  Lock,
  RefreshCw,
  Search,
  ShieldCheck,
} from "lucide-react";
import WorkspaceShell from "../components/WorkspaceShell";
import HackathonEscrowPanel from "../components/HackathonEscrowPanel";
import { useMarketplace } from "../context/MarketplaceContext";
import { safeExternalHref } from "../utils/url";

export default function AdminWorkspace() {
  const {
    data,
    refresh,
    adminClaim,
    adminLogin,
    adminLogout,
    retryPayout,
    addDisputeMessage,
    resolveDispute,
    updatePlatformSettings,
    setOrgVerification,
    setPortfolioVisibility,
    setSkillVerified,
    setUserStatus,
    updateJobStatus,
  } = useMarketplace();

  const [tab, setTab] = useState<
    "ledger" | "hackathons" | "disputes" | "verifications" | "settings" | "users"
  >("ledger");
  const [passcodeInput, setPasscodeInput] = useState("");
  const [confirmPasscode, setConfirmPasscode] = useState("");
  const [authError, setAuthError] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const [ledgerSearch, setLedgerSearch] = useState("");
  const [userSearch, setUserSearch] = useState("");
  const [userRoleFilter, setUserRoleFilter] = useState<
    "ALL" | "FREELANCER" | "COMPANY" | "INDIVIDUAL_CLIENT" | "ADMIN"
  >("ALL");
  const [userStatusFilter, setUserStatusFilter] = useState<"ALL" | "ACTIVE" | "SUSPENDED">("ALL");
  const [ledgerFilter, setLedgerFilter] = useState<
    "ALL" | "ACTIVE" | "COMPLETED" | "HELD" | "DISPUTED" | "REFUNDED"
  >("ALL");
  const [webhookProviderFilter, setWebhookProviderFilter] = useState<
    "ALL" | "PAYPAL" | "PAYONEER"
  >("ALL");
  const [resolutionNotes, setResolutionNotes] = useState<Record<string, string>>({});
  const [caseMessages, setCaseMessages] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const agreements = useMemo(() => data?.agreements ?? [], [data?.agreements]);
  const disputes = useMemo(() => data?.disputes ?? [], [data?.disputes]);
  const webhooks = useMemo(() => data?.webhookEvents ?? [], [data?.webhookEvents]);
  const companies = data?.companies ?? [];
  const skills = data?.freelancerProfile.skills ?? [];
  const users = data?.users ?? [];
  const jobs = data?.jobs ?? [];
  const settings = data?.platformSettings;
  const onlineCutoff = Date.now() - 5 * 60_000;
  const onlineUsers = users.filter(
    (user) =>
      user.status !== "SUSPENDED" &&
      Boolean(user.lastSeenAt) &&
      Date.parse(user.lastSeenAt as string) >= onlineCutoff
  );
  const filteredUsers = useMemo(() => {
    const query = userSearch.trim().toLowerCase();
    return users
      .filter((user) => userRoleFilter === "ALL" || user.role === userRoleFilter)
      .filter((user) => userStatusFilter === "ALL" || (user.status ?? "ACTIVE") === userStatusFilter)
      .filter((user) => {
        if (!query) return true;
        return `${user.firstName} ${user.lastName} ${user.email}`.toLowerCase().includes(query);
      })
      .sort((left, right) => {
        const leftSeen = left.lastSeenAt ? Date.parse(left.lastSeenAt) : 0;
        const rightSeen = right.lastSeenAt ? Date.parse(right.lastSeenAt) : 0;
        return rightSeen - leftSeen;
      });
  }, [users, userSearch, userRoleFilter, userStatusFilter]);

  useEffect(() => {
    if (tab !== "users" || !data?.adminAuthenticated) return;
    void refresh();
    const intervalId = window.setInterval(() => void refresh(), 30_000);
    return () => window.clearInterval(intervalId);
  }, [tab, data?.adminAuthenticated, refresh]);

  const totalVolume = agreements.reduce((sum, a) => sum + a.totalAmount, 0);
  const totalCommission = agreements.reduce(
    (sum, a) => sum + a.platformCommissionAmount,
    0
  );
  const dispatchedTotal = agreements
    .filter((a) => a.payoutStatus === "DISPATCHED")
    .reduce((sum, a) => sum + a.freelancerNetPayout, 0);
  const heldPayouts = agreements.filter(
    (a) => a.payoutStatus === "HELD_NO_DESTINATION" || a.payoutStatus === "FAILED"
  );
  const heldTotal = heldPayouts.reduce((sum, a) => sum + a.freelancerNetPayout, 0);
  const openDisputes = disputes.filter(
    (d) => d.status === "OPEN" || d.status === "UNDER_REVIEW"
  );

  const safeDenom = Math.max(totalVolume, 1);
  const commissionPctBar = Math.min(100, Math.round((totalCommission / safeDenom) * 100));
  const dispatchedPctBar = Math.min(100, Math.round((dispatchedTotal / safeDenom) * 100));
  const heldPctBar = Math.min(100, Math.round((heldTotal / safeDenom) * 100));

  const filteredAgreements = useMemo(() => {
    const q = ledgerSearch.trim().toLowerCase();
    return agreements.filter((a) => {
      if (ledgerFilter === "HELD") {
        if (a.payoutStatus !== "HELD_NO_DESTINATION" && a.payoutStatus !== "FAILED") {
          return false;
        }
      } else if (ledgerFilter !== "ALL" && a.status !== ledgerFilter) {
        return false;
      }
      if (q) {
        const hay = `${a.jobTitle} ${a.ownerName} ${a.freelancerName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [agreements, ledgerSearch, ledgerFilter]);

  const filteredWebhooks = useMemo(() => {
    return webhooks.filter(
      (w) => webhookProviderFilter === "ALL" || w.provider === webhookProviderFilter
    );
  }, [webhooks, webhookProviderFilter]);

  const navItems = [
    {
      label: "Payments & Ledger",
      to: "#ledger",
      active: tab === "ledger",
      onClick: () => setTab("ledger"),
    },
    {
      label: "Hackathons (40% Escrow)",
      to: "#hackathons",
      active: tab === "hackathons",
      onClick: () => setTab("hackathons"),
    },
    {
      label: `Disputes (${openDisputes.length})`,
      to: "#disputes",
      active: tab === "disputes",
      onClick: () => setTab("disputes"),
    },
    {
      label: "Verifications & Moderation",
      to: "#verifications",
      active: tab === "verifications",
      onClick: () => setTab("verifications"),
    },
    {
      label: "User Management",
      to: "#users",
      active: tab === "users",
      onClick: () => setTab("users"),
    },
    {
      label: "Gateway Settings",
      to: "#settings",
      active: tab === "settings",
      onClick: () => setTab("settings"),
    },
  ];

  async function runAdminAction(
    action: () => Promise<void>,
    successMessage: string,
    fallbackError: string
  ) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await action();
      setNotice(successMessage);
    } catch (err) {
      setError(err instanceof Error ? err.message : fallbackError);
    } finally {
      setBusy(false);
    }
  }

  async function handleRetry(agreementId: string) {
    await runAdminAction(
      () => retryPayout(agreementId),
      "Held payout retried and dispatched to freelancer destination.",
      "Payout retry failed"
    );
  }

  async function handleAddCaseMessage(disputeId: string) {
    const text = (caseMessages[disputeId] ?? "").trim();
    if (!text) return;
    await runAdminAction(
      async () => {
        await addDisputeMessage(disputeId, { message: text });
        setCaseMessages((prev) => ({ ...prev, [disputeId]: "" }));
      },
      "Case note logged to dispute thread.",
      "Could not log case message"
    );
  }

  async function handleResolve(
    disputeId: string,
    decision: "RESOLVED_RELEASE" | "RESOLVED_REFUND" | "REJECTED"
  ) {
    await runAdminAction(
      () =>
        resolveDispute(disputeId, {
          decision,
          resolutionNotes: resolutionNotes[disputeId],
        }),
      `Dispute updated (${decision.replaceAll("_", " ")}).`,
      "Resolution failed"
    );
  }

  async function handleAdminSecuritySubmit(e: React.FormEvent) {
    e.preventDefault();
    setAuthError("");
    if (!data?.adminConfigured) {
      if (passcodeInput.trim().length < 8) {
        setAuthError("Admin passcode must be at least 8 characters.");
        return;
      }
      if (passcodeInput !== confirmPasscode) {
        setAuthError("Passcodes do not match.");
        return;
      }
    }
    setAuthBusy(true);
    try {
      if (data?.adminConfigured) {
        await adminLogin(passcodeInput.trim());
      } else {
        await adminClaim(passcodeInput.trim());
      }
      setPasscodeInput("");
      setConfirmPasscode("");
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setAuthBusy(false);
    }
  }

  if (data && !data.adminAuthenticated) {
    const configured = Boolean(data.adminConfigured);
    const setupAllowed = data.adminSetupAllowed !== false;
    return (
      <WorkspaceShell
        workspace="Admin"
        breadcrumb="Security Verification"
        navItems={[
          {
            label: "Security Gate",
            to: "#security",
            active: true,
          },
        ]}
      >
        <div className="mx-auto max-w-md py-10">
          <div className="rounded-2xl border border-[#DCE5F5] bg-white p-7 sm:p-8">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#1C2459] text-[#D8F04A]">
              <KeyRound className="h-5 w-5" />
            </div>
            <p className="mt-4 text-xs font-semibold uppercase tracking-[0.16em] text-[#5143AE]">
              Protected Operations Console
            </p>
            <h1 className="mt-1 font-display text-2xl font-bold text-[#1C2459]">
              {configured ? "Unlock Admin Operations" : setupAllowed ? "Initialize Admin Passcode" : "Admin Setup Required"}
            </h1>
            <p className="mt-2 text-xs leading-5 text-[#59617F]">
              {configured
                ? "Enter your ZENTRIX operator security passcode to access escrow settlements, held payout retries, hackathon judging, and dispute controls."
                : setupAllowed
                  ? "Set an operator security passcode (8+ characters) to protect Admin Operations, payout releases, and platform settings."
                  : "For security, first-time Admin setup is disabled on the production website. Set ZENTRIX_ADMIN_PASSCODE in Render Environment, then refresh this page."}
            </p>

            {(!configured && !setupAllowed) ? null : <form onSubmit={handleAdminSecuritySubmit} className="mt-6 space-y-4">
              <div>
                <label
                  htmlFor="admin-passcode"
                  className="block text-xs font-semibold text-[#1C2459]"
                >
                  Operator Passcode
                </label>
                <input
                  id="admin-passcode"
                  type="password"
                  required
                  minLength={configured ? 1 : 8}
                  value={passcodeInput}
                  onChange={(e) => setPasscodeInput(e.target.value)}
                  placeholder="Enter operator passcode"
                  className="mt-1.5 h-11 w-full rounded-lg border border-[#DCE5F5] px-3.5 text-sm text-[#1C2459]"
                />
              </div>

              {!configured && (
                <div>
                  <label
                    htmlFor="admin-passcode-confirm"
                    className="block text-xs font-semibold text-[#1C2459]"
                  >
                    Confirm Operator Passcode
                  </label>
                  <input
                    id="admin-passcode-confirm"
                    type="password"
                    required
                    minLength={8}
                    value={confirmPasscode}
                    onChange={(e) => setConfirmPasscode(e.target.value)}
                    placeholder="Re-enter operator passcode"
                    className="mt-1.5 h-11 w-full rounded-lg border border-[#DCE5F5] px-3.5 text-sm text-[#1C2459]"
                  />
                </div>
              )}

              {authError && (
                <p role="alert" className="text-xs font-semibold text-[#DC2626]">
                  {authError}
                </p>
              )}

              <button
                type="submit"
                disabled={authBusy}
                className="w-full rounded-lg bg-[#1C2459] py-3 text-sm font-bold text-[#D8F04A] transition-colors hover:bg-[#121940] disabled:opacity-60"
              >
                {authBusy
                  ? "Verifying..."
                  : configured
                    ? "Unlock Admin Operations"
                    : "Save Passcode & Unlock"}
              </button>
            </form>}
          </div>
        </div>
      </WorkspaceShell>
    );
  }

  return (
    <WorkspaceShell
      workspace="Admin"
      breadcrumb={
        tab === "ledger"
          ? "Payments & Ledger"
          : tab === "hackathons"
            ? "Hackathons (40% Escrow)"
            : tab === "disputes"
              ? "Disputes & Refunds"
              : tab === "verifications"
                ? "Verifications & Moderation"
                : tab === "users"
                  ? "User Management"
                  : "Gateway Settings"
      }
      navItems={navItems}
    >
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#1C2459]">
            ZENTRIX Operations & Financial Admin
          </h1>
          <p className="mt-1 text-sm text-[#59617F]">
            Oversee milestone settlements, hackathon 40% escrow payouts, retry held disbursements, resolve disputes, and verify organizations and talent.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap gap-1 rounded-lg border border-[#DCE5F5] bg-white p-1">
            {(
              [
                ["ledger", "Payments & Ledger"],
                ["hackathons", "Hackathons (40%)"],
                ["disputes", `Disputes (${openDisputes.length})`],
                ["verifications", "Verifications"],
                ["users", "Users"],
                ["settings", "Settings"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  tab === id
                    ? "bg-[#1C2459] text-[#D8F04A]"
                    : "text-[#59617F] hover:text-[#1C2459]"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => void adminLogout()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCE5F5] bg-white px-3 py-2 text-xs font-semibold text-[#1C2459] hover:border-[#DC2626] hover:text-[#DC2626]"
          >
            <Lock className="h-3.5 w-3.5" />
            <span>Lock Admin</span>
          </button>
        </div>
      </div>

      {tab !== "users" && (
        <>
      {/* KPI Row */}
      <div className="mb-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-[#DCE5F5] bg-white p-5">
          <p className="text-xs font-medium text-[#59617F]">Total Escrowed Volume</p>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-[#1C2459]">
            ${totalVolume.toLocaleString()}
          </p>
          <p className="mt-1 text-xs text-[#59617F]">
            Across {agreements.length} agreements
          </p>
        </div>
        <div className="rounded-xl border border-[#DCE5F5] bg-white p-5">
          <p className="text-xs font-medium text-[#59617F]">
            Platform Commission ({settings?.platformCommissionRate ?? 40}%)
          </p>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-[#6757C8]">
            ${totalCommission.toLocaleString()}
          </p>
          <p className="mt-1 text-xs text-[#59617F]">Contracted ZENTRIX share</p>
        </div>
        <div className="rounded-xl border border-[#DCE5F5] bg-white p-5">
          <p className="text-xs font-medium text-[#59617F]">Held Payout Retries</p>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-[#B83D0D]">
            {heldPayouts.length}
          </p>
          <p className="mt-1 text-xs text-[#59617F]">
            ${heldTotal.toLocaleString()} awaiting dispatch
          </p>
        </div>
        <div className="rounded-xl border border-[#DCE5F5] bg-white p-5">
          <p className="text-xs font-medium text-[#59617F]">Open Disputes</p>
          <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-[#DC2626]">
            {openDisputes.length}
          </p>
          <p className="mt-1 text-xs text-[#59617F]">Requiring admin review</p>
        </div>
      </div>

      {/* Settlement Breakdown Bar */}
      <div className="mb-8 rounded-xl border border-[#DCE5F5] bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
          <span className="font-semibold text-[#1C2459]">
            Escrow Allocation & Settlement Distribution
          </span>
          <div className="flex flex-wrap items-center gap-4 font-mono tabular-nums text-[#59617F]">
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-2 w-2 rounded-[2px] border border-[#1C2459]/25 bg-[#D8F04A]" />
              Dispatched: ${dispatchedTotal.toLocaleString()}
            </span>
            <span>·</span>
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-2 w-2 rounded-[2px] bg-[#FF7138]" />
              Held: ${heldTotal.toLocaleString()}
            </span>
            <span>·</span>
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-2 w-2 rounded-[2px] bg-[#6757C8]" />
              Commission: ${totalCommission.toLocaleString()}
            </span>
          </div>
        </div>
        <div className="mt-3 flex h-3 overflow-hidden rounded-full bg-[#F4F7FF]">
          <div
            style={{ width: `${dispatchedPctBar}%` }}
            className="bg-[#D8F04A]"
            title="Dispatched net payouts"
          />
          <div
            style={{ width: `${heldPctBar}%` }}
            className="bg-[#FF7138]"
            title="Held payouts"
          />
          <div
            style={{ width: `${commissionPctBar}%` }}
            className="bg-[#6757C8]"
            title="Platform commission"
          />
        </div>
      </div>
        </>
      )}

      {notice && (
        <div className="mb-6 flex items-center gap-2 rounded-xl border border-[#DCE5F5] bg-[#EAF6FF] px-4 py-3 text-xs font-semibold text-[#1C2459]">
          <CheckCircle2 className="h-4 w-4 text-[#16A34A]" />
          <span>{notice}</span>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="mb-6 flex items-center gap-2 rounded-xl border border-[#DC2626]/30 bg-red-50 px-4 py-3 text-xs font-semibold text-[#DC2626]"
        >
          <AlertTriangle className="h-4 w-4" />
          <span>{error}</span>
        </div>
      )}

      {tab === "users" && (
        <section className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-xl font-bold text-[#1C2459]">User Management</h2>
              <p className="mt-1 text-sm text-[#59617F]">
                Monitor registered accounts, recent sign-ins, and authenticated activity across ZENTRIX.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void refresh()}
              className="inline-flex items-center gap-2 rounded-lg border border-[#DCE5F5] bg-white px-3 py-2 text-xs font-semibold text-[#1C2459] hover:border-[#6757C8]"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh users
            </button>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
            {[
              { label: "Registered users", value: users.length },
              { label: "Online now", value: onlineUsers.length },
              { label: "Freelancers", value: users.filter((user) => user.role === "FREELANCER").length },
              { label: "Companies", value: users.filter((user) => user.role === "COMPANY").length },
              { label: "Individual clients", value: users.filter((user) => user.role === "INDIVIDUAL_CLIENT").length },
            ].map((metric) => (
              <div key={metric.label} className="rounded-xl border border-[#DCE5F5] bg-white p-4">
                <p className="text-xs font-medium text-[#59617F]">{metric.label}</p>
                <p className="mt-2 font-mono text-2xl font-bold tabular-nums text-[#1C2459]">
                  {metric.value}
                </p>
              </div>
            ))}
          </div>

          <div className="rounded-xl border border-[#DCE5F5] bg-white p-5">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
              <div className="flex min-w-0 flex-1 items-center gap-2 rounded-lg border border-[#DCE5F5] bg-[#F4F7FF] px-3">
                <Search className="h-3.5 w-3.5 shrink-0 text-[#59617F]" />
                <input
                  type="search"
                  value={userSearch}
                  onChange={(event) => setUserSearch(event.target.value)}
                  placeholder="Search name or email..."
                  className="h-10 w-full bg-transparent text-xs text-[#1C2459] outline-none"
                />
              </div>
              <select
                aria-label="Filter users by role"
                value={userRoleFilter}
                onChange={(event) => setUserRoleFilter(event.target.value as typeof userRoleFilter)}
                className="h-10 rounded-lg border border-[#DCE5F5] bg-white px-3 text-xs font-semibold text-[#1C2459]"
              >
                <option value="ALL">All account types</option>
                <option value="FREELANCER">Freelancers</option>
                <option value="COMPANY">Companies</option>
                <option value="INDIVIDUAL_CLIENT">Individual clients</option>
                <option value="ADMIN">Administrators</option>
              </select>
              <select
                aria-label="Filter users by account status"
                value={userStatusFilter}
                onChange={(event) => setUserStatusFilter(event.target.value as typeof userStatusFilter)}
                className="h-10 rounded-lg border border-[#DCE5F5] bg-white px-3 text-xs font-semibold text-[#1C2459]"
              >
                <option value="ALL">All statuses</option>
                <option value="ACTIVE">Active accounts</option>
                <option value="SUSPENDED">Suspended accounts</option>
              </select>
            </div>

            <p className="mt-3 text-xs text-[#59617F]">
              Online means the account sent an authenticated activity signal within the last 5 minutes. The list refreshes every 30 seconds while this tab is open.
            </p>

            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[900px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[#DCE5F5] text-[#59617F]">
                    <th className="px-3 py-3 font-semibold">Account</th>
                    <th className="px-3 py-3 font-semibold">Role</th>
                    <th className="px-3 py-3 font-semibold">Presence</th>
                    <th className="px-3 py-3 font-semibold">Registered</th>
                    <th className="px-3 py-3 font-semibold">Last sign-in</th>
                    <th className="px-3 py-3 font-semibold">Last activity</th>
                    <th className="px-3 py-3 font-semibold">Status</th>
                    <th className="px-3 py-3 text-right font-semibold">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredUsers.map((user) => {
                    const isOnline =
                      user.status !== "SUSPENDED" &&
                      Boolean(user.lastSeenAt) &&
                      Date.parse(user.lastSeenAt as string) >= onlineCutoff;
                    return (
                      <tr key={user.id} className="border-b border-[#EEF1F8] last:border-0">
                        <td className="px-3 py-3">
                          <p className="font-semibold text-[#1C2459]">
                            {user.firstName} {user.lastName}
                          </p>
                          <p className="mt-1 text-[#59617F]">{user.email}</p>
                        </td>
                        <td className="px-3 py-3 text-[#59617F]">
                          {user.role.replaceAll("_", " ")}
                        </td>
                        <td className="px-3 py-3">
                          <span className={`inline-flex items-center gap-1.5 font-semibold ${isOnline ? "text-[#15803D]" : "text-[#7B849D]"}`}>
                            <span className={`h-2 w-2 rounded-full ${isOnline ? "bg-[#16A34A]" : "bg-[#A8B0C2]"}`} />
                            {isOnline ? "Online" : "Offline"}
                          </span>
                        </td>
                        <td className="px-3 py-3 text-[#59617F]">
                          {user.createdAt ? new Date(user.createdAt).toLocaleDateString() : "Not recorded"}
                        </td>
                        <td className="px-3 py-3 text-[#59617F]">
                          {user.lastLoginAt ? new Date(user.lastLoginAt).toLocaleString() : "Not recorded"}
                        </td>
                        <td className="px-3 py-3 text-[#59617F]">
                          {user.lastSeenAt ? new Date(user.lastSeenAt).toLocaleString() : "Not recorded"}
                        </td>
                        <td className="px-3 py-3">
                          <span className={`font-semibold ${user.status === "SUSPENDED" ? "text-[#DC2626]" : "text-[#15803D]"}`}>
                            {user.status ?? "ACTIVE"}
                          </span>
                        </td>
                        <td className="px-3 py-3 text-right">
                          <button
                            type="button"
                            disabled={busy || user.role === "ADMIN"}
                            onClick={() => {
                              const nextStatus = user.status === "SUSPENDED" ? "ACTIVE" : "SUSPENDED";
                              void runAdminAction(
                                () => setUserStatus(user.id, nextStatus),
                                `${user.firstName} ${user.lastName} set to ${nextStatus}.`,
                                "Could not update account status"
                              );
                            }}
                            className="rounded-lg border border-[#DCE5F5] px-3 py-1.5 font-semibold text-[#1C2459] disabled:opacity-40"
                          >
                            {user.status === "SUSPENDED" ? "Reactivate" : "Suspend"}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                  {filteredUsers.length === 0 && (
                    <tr>
                      <td colSpan={8} className="px-3 py-10 text-center text-[#7B849D]">
                        No accounts match these filters.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <p className="mt-3 text-right text-xs text-[#59617F]">
              Showing {filteredUsers.length} of {users.length} registered accounts
            </p>
          </div>
        </section>
      )}

      {/* TAB 1: PAYMENTS, PAYOUT RETRIES & WEBHOOK LEDGER */}
      {tab === "ledger" && (
        <div className="space-y-8">
          <div className="rounded-xl border border-[#DCE5F5] bg-white p-6">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#DCE5F5] pb-4">
              <div>
                <h2 className="font-display text-lg font-bold text-[#1C2459]">
                  Agreement Settlement & Fee Reconciliation Ledger
                </h2>
                <p className="mt-1 text-xs text-[#59617F]">
                  Includes platform commission, reconciled processor fees, net freelancer payout, and held-payout retry controls.
                </p>
              </div>
              <span className="font-mono text-xs font-semibold text-[#1C2459]">
                Auto-Payouts: {settings?.automaticPayoutsEnabled ? "ENABLED" : "PAUSED"}
              </span>
            </div>

            <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex max-w-sm flex-1 items-center gap-2 rounded-lg border border-[#DCE5F5] bg-[#F4F7FF] px-3">
                <Search className="h-3.5 w-3.5 text-[#59617F]" />
                <input
                  type="search"
                  value={ledgerSearch}
                  onChange={(e) => setLedgerSearch(e.target.value)}
                  placeholder="Search project, client, or specialist..."
                  className="h-9 w-full bg-transparent text-xs text-[#1C2459] outline-none"
                />
              </div>
              <div className="flex flex-wrap gap-1 rounded-lg border border-[#DCE5F5] bg-[#F4F7FF] p-1">
                {(["ALL", "ACTIVE", "COMPLETED", "HELD", "DISPUTED", "REFUNDED"] as const).map(
                  (f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setLedgerFilter(f)}
                      className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
                        ledgerFilter === f
                          ? "bg-[#1C2459] text-white"
                          : "text-[#59617F] hover:text-[#1C2459]"
                      }`}
                    >
                      {f === "ALL"
                        ? "All"
                        : f.charAt(0) + f.slice(1).toLowerCase()}
                    </button>
                  )
                )}
              </div>
            </div>

            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#DCE5F5] text-[#59617F]">
                    <th className="py-3 pr-4">Project / Parties</th>
                    <th className="py-3 pr-4 text-right">Total</th>
                    <th className="py-3 pr-4 text-right">Platform Fee</th>
                    <th className="py-3 pr-4 text-right">Net Payout</th>
                    <th className="py-3 pr-4">Installments</th>
                    <th className="py-3 pr-4">Payout State</th>
                    <th className="py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DCE5F5]">
                  {filteredAgreements.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-[#59617F]">
                        No settlement records match your filter.
                      </td>
                    </tr>
                  ) : (
                    filteredAgreements.map((agr) => {
                      const up = agr.installments.find((i) => i.stage === "UPFRONT_40");
                      const comp = agr.installments.find(
                        (i) => i.stage === "COMPLETION_60"
                      );
                      return (
                        <tr key={agr.id} className="hover:bg-[#F4F7FF]/50">
                          <td className="py-4 pr-4">
                            <p className="font-semibold text-[#1C2459]">{agr.jobTitle}</p>
                            <p className="text-[#59617F]">
                              {agr.ownerName} → {agr.freelancerName}
                            </p>
                          </td>
                          <td className="py-4 pr-4 text-right font-mono font-semibold tabular-nums text-[#1C2459]">
                            ${agr.totalAmount.toLocaleString()}
                          </td>
                          <td className="py-4 pr-4 text-right font-mono tabular-nums text-[#59617F]">
                            ${agr.platformCommissionAmount.toLocaleString()}
                          </td>
                          <td className="py-4 pr-4 text-right font-mono font-semibold tabular-nums text-[#1C2459]">
                            ${agr.freelancerNetPayout.toLocaleString()}
                            <span className="block text-[11px] font-normal text-[#59617F]">
                              -${agr.reconciledFeeTotal} proc fee
                            </span>
                          </td>
                          <td className="py-4 pr-4 font-mono tabular-nums">
                            <p>40%: {up?.status ?? "PENDING"}</p>
                            <p>60%: {comp?.status ?? "PENDING"}</p>
                          </td>
                          <td className="py-4 pr-4 font-semibold">
                            <span
                              className={
                                agr.payoutStatus === "DISPATCHED"
                                  ? "text-[#16A34A]"
                                  : agr.payoutStatus === "HELD_NO_DESTINATION"
                                    ? "text-[#D97706]"
                                    : "text-[#59617F]"
                              }
                            >
                              {agr.payoutStatus.replaceAll("_", " ")}
                            </span>
                            {agr.payoutDestinationLabel && (
                              <p className="font-normal text-[#59617F]">
                                {agr.payoutDestinationLabel}
                              </p>
                            )}
                          </td>
                          <td className="py-4 text-right">
                            {agr.payoutStatus === "HELD_NO_DESTINATION" ||
                            agr.payoutStatus === "FAILED" ? (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleRetry(agr.id)}
                                className="inline-flex items-center gap-1.5 rounded-lg bg-[#FF7138] px-3 py-1.5 text-xs font-bold text-[#1C2459] hover:bg-[#FF8452] whitespace-nowrap"
                              >
                                <RefreshCw className="h-3 w-3" />
                                <span>Retry Payout</span>
                              </button>
                            ) : (
                              <span
                                className={
                                  agr.status === "REFUNDED"
                                    ? "font-semibold text-[#DC2626]"
                                    : agr.status === "DISPUTED"
                                      ? "font-semibold text-[#B83D0D]"
                                      : "text-[#59617F]"
                                }
                              >
                                {agr.status.replaceAll("_", " ")}
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Webhook Events */}
          <div className="rounded-xl border border-[#DCE5F5] bg-white p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-display text-lg font-bold text-[#1C2459]">
                Provider Webhook & Settlement Events
              </h2>
              <div className="flex gap-1 rounded-lg border border-[#DCE5F5] bg-[#F4F7FF] p-1">
                {(["ALL", "PAYPAL", "PAYONEER"] as const).map((prov) => (
                  <button
                    key={prov}
                    type="button"
                    onClick={() => setWebhookProviderFilter(prov)}
                    className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${
                      webhookProviderFilter === prov
                        ? "bg-[#1C2459] text-white"
                        : "text-[#59617F] hover:text-[#1C2459]"
                    }`}
                  >
                    {prov === "ALL" ? "All Providers" : prov}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#DCE5F5] text-[#59617F]">
                    <th className="py-2.5 pr-4">Provider</th>
                    <th className="py-2.5 pr-4">Event Type</th>
                    <th className="py-2.5 pr-4">Reference</th>
                    <th className="py-2.5 pr-4 text-right">Amount</th>
                    <th className="py-2.5 pr-4">Status</th>
                    <th className="py-2.5 text-right">Timestamp</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DCE5F5] font-mono">
                  {filteredWebhooks.map((ev) => (
                    <tr key={ev.id}>
                      <td className="py-3 pr-4 font-semibold text-[#1C2459]">
                        {ev.provider}
                      </td>
                      <td className="py-3 pr-4 text-[#1C2459]">{ev.eventType}</td>
                      <td className="py-3 pr-4 text-[#59617F]">{ev.referenceId}</td>
                      <td className="py-3 pr-4 text-right tabular-nums text-[#1C2459]">
                        ${ev.amount.toLocaleString()} {ev.currency}
                      </td>
                      <td className="py-3 pr-4">
                        <span
                          className={
                            ev.status === "PROCESSED"
                              ? "text-[#16A34A]"
                              : "text-[#D97706]"
                          }
                        >
                          {ev.status}
                        </span>
                      </td>
                      <td className="py-3 text-right tabular-nums text-[#59617F]">
                        {ev.receivedAt.slice(0, 19).replace("T", " ")}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: DISPUTES & REFUNDS */}
      {tab === "disputes" && (
        <div className="space-y-4">
          {disputes.length === 0 ? (
            <div className="rounded-xl border border-[#DCE5F5] bg-white p-10 text-center">
              <p className="text-sm font-semibold text-[#1C2459]">
                No disputes recorded
              </p>
            </div>
          ) : (
            disputes.map((disp) => {
              const isOpen = disp.status === "OPEN" || disp.status === "UNDER_REVIEW";
              return (
                <div
                  key={disp.id}
                  className="rounded-2xl border border-[#DCE5F5] bg-white p-6"
                >
                  <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#DCE5F5] pb-4">
                    <div>
                      <p className="text-xs font-semibold text-[#6757C8]">
                        Opened by {disp.openedByName} ({disp.openedByRole.toLowerCase()}) · Requested:{" "}
                        {disp.requestedAction.replaceAll("_", " ")}
                      </p>
                      <h2 className="mt-1 font-display text-lg font-bold text-[#1C2459]">
                        {disp.jobTitle}
                      </h2>
                    </div>
                    <div className="text-right">
                      <p className="font-mono text-base font-bold tabular-nums text-[#1C2459]">
                        ${disp.amountInDispute.toLocaleString()} {disp.currency}
                      </p>
                      <p
                        className={`text-xs font-semibold ${
                          isOpen ? "text-[#DC2626]" : "text-[#16A34A]"
                        }`}
                      >
                        {disp.status.replaceAll("_", " ")}
                      </p>
                    </div>
                  </div>

                  <p className="mt-3 text-sm text-[#1C2459]">{disp.reason}</p>

                  <div className="mt-4 space-y-2">
                    {disp.messages.map((m) => (
                      <div
                        key={m.id}
                        className="rounded-lg border border-[#DCE5F5] bg-[#F4F7FF]/60 p-3 text-xs"
                      >
                        <span className="font-semibold text-[#1C2459]">
                          {m.senderName}:
                        </span>{" "}
                        <span className="text-[#59617F]">{m.message}</span>
                        {safeExternalHref(m.evidenceUrl) && (
                          <a
                            href={safeExternalHref(m.evidenceUrl)!}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="ml-2 font-semibold text-[#6757C8] hover:underline"
                          >
                            View evidence →
                          </a>
                        )}
                      </div>
                    ))}
                  </div>

                  {isOpen ? (
                    <div className="mt-4 space-y-3 border-t border-[#DCE5F5] pt-4">
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={caseMessages[disp.id] ?? ""}
                          onChange={(e) =>
                            setCaseMessages((prev) => ({
                              ...prev,
                              [disp.id]: e.target.value,
                            }))
                          }
                          placeholder="Add operations audit note or request clarification..."
                          className="h-9 flex-1 rounded-lg border border-[#DCE5F5] px-3 text-xs"
                        />
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleAddCaseMessage(disp.id)}
                          className="h-9 rounded-lg border border-[#DCE5F5] bg-[#F4F7FF] px-3.5 text-xs font-semibold text-[#1C2459] hover:border-[#6757C8] whitespace-nowrap"
                        >
                          Post Note
                        </button>
                      </div>

                      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                        <input
                          type="text"
                          value={resolutionNotes[disp.id] ?? ""}
                          onChange={(e) =>
                            setResolutionNotes((prev) => ({
                              ...prev,
                              [disp.id]: e.target.value,
                            }))
                          }
                          placeholder="Final settlement resolution note..."
                          className="h-9 flex-1 rounded-lg border border-[#DCE5F5] px-3 text-xs"
                        />
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleResolve(disp.id, "RESOLVED_RELEASE")}
                            className="h-9 rounded-lg bg-[#16A34A] px-3.5 text-xs font-semibold text-white whitespace-nowrap"
                          >
                            Release Payout
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleResolve(disp.id, "RESOLVED_REFUND")}
                            className="h-9 rounded-lg bg-[#DC2626] px-3.5 text-xs font-semibold text-white whitespace-nowrap"
                          >
                            Refund Client
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleResolve(disp.id, "REJECTED")}
                            className="h-9 rounded-lg border border-[#DCE5F5] bg-white px-3.5 text-xs font-semibold text-[#1C2459] whitespace-nowrap"
                          >
                            Dismiss
                          </button>
                        </div>
                      </div>
                    </div>
                  ) : (
                    disp.resolutionNotes && (
                      <p className="mt-4 text-xs font-medium text-[#59617F]">
                        Resolution: {disp.resolutionNotes}
                      </p>
                    )
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* TAB 3: VERIFICATIONS & MODERATION */}
      {tab === "verifications" && (
        <div className="grid gap-6 lg:grid-cols-2">
          {/* Organization Verification */}
          <div className="rounded-xl border border-[#DCE5F5] bg-white p-6">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-[#6757C8]" />
              <h2 className="font-display text-lg font-bold text-[#1C2459]">
                Organization Verification Queue
              </h2>
            </div>
            <div className="mt-4 divide-y divide-[#DCE5F5]">
              {companies.map((org) => (
                <div
                  key={org.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-3.5 text-xs"
                >
                  <div>
                    <p className="text-sm font-semibold text-[#1C2459]">{org.name}</p>
                    <p className="text-[#59617F]">
                      {org.industry} ·{" "}
                      <span
                        className={`font-semibold ${
                          org.verificationStatus === "VERIFIED"
                            ? "text-[#16A34A]"
                            : org.verificationStatus === "REVOKED"
                              ? "text-[#DC2626]"
                              : "text-[#B83D0D]"
                        }`}
                      >
                        {org.verificationStatus}
                      </span>
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        void runAdminAction(
                          () => setOrgVerification(org.id, "VERIFIED"),
                          `${org.name} marked VERIFIED.`,
                          "Could not verify organization"
                        )
                      }
                      disabled={busy || org.verificationStatus === "VERIFIED"}
                      className="rounded-lg bg-[#16A34A] px-3 py-1.5 font-semibold text-white disabled:opacity-40"
                    >
                      Verify
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void runAdminAction(
                          () => setOrgVerification(org.id, "REVOKED"),
                          `${org.name} verification revoked.`,
                          "Could not update organization verification"
                        )
                      }
                      disabled={busy || org.verificationStatus === "REVOKED"}
                      className="rounded-lg border border-[#DCE5F5] px-3 py-1.5 font-semibold text-[#1C2459] disabled:opacity-40"
                    >
                      Revoke
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Freelancer Skill Verification */}
          <div className="rounded-xl border border-[#DCE5F5] bg-white p-6">
            <h2 className="font-display text-lg font-bold text-[#1C2459]">
              Freelancer Skill Verification
            </h2>
            <div className="mt-4 divide-y divide-[#DCE5F5]">
              {skills.map((sk) => (
                <div
                  key={sk.id}
                  className="flex items-center justify-between gap-3 py-3 text-xs"
                >
                  <div>
                    <p className="text-sm font-semibold text-[#1C2459]">{sk.name}</p>
                    <p className="text-[#59617F]">
                      {sk.proficiency} · {sk.yearsExperience} yrs
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void runAdminAction(
                        () => setSkillVerified(sk.id, !sk.verified),
                        `${sk.name} ${sk.verified ? "unverified" : "verified"}.`,
                        "Could not update skill verification"
                      )
                    }
                    className={`rounded-lg px-3 py-1.5 font-semibold whitespace-nowrap disabled:opacity-40 ${
                      sk.verified
                        ? "border border-[#DCE5F5] text-[#16A34A]"
                        : "bg-[#1C2459] text-[#D8F04A]"
                    }`}
                  >
                    {sk.verified ? "Verified (Revoke)" : "Verify Skill"}
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Job Moderation */}
          <div className="rounded-xl border border-[#DCE5F5] bg-white p-6">
            <h2 className="font-display text-lg font-bold text-[#1C2459]">
              Job Listing Moderation
            </h2>
            <div className="mt-4 divide-y divide-[#DCE5F5]">
              {jobs.map((j) => (
                <div
                  key={j.id}
                  className="flex items-center justify-between gap-3 py-3 text-xs"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-[#1C2459]">
                      {j.title}
                    </p>
                    <p className="text-[#59617F]">
                      {j.organizationName || j.clientName}
                    </p>
                  </div>
                  <select
                    aria-label={`Moderate ${j.title}`}
                    disabled={busy}
                    value={j.status}
                    onChange={(e) => {
                      const nextStatus = e.target.value as
                        | "PUBLISHED"
                        | "PAUSED"
                        | "CLOSED";
                      void runAdminAction(
                        () => updateJobStatus(j.id, nextStatus),
                        `${j.title} marked ${nextStatus}.`,
                        "Could not update job status"
                      );
                    }}
                    className="h-8 rounded-lg border border-[#DCE5F5] bg-white px-2 text-xs font-semibold disabled:opacity-50"
                  >
                    <option value="PUBLISHED">Published</option>
                    <option value="PAUSED">Paused</option>
                    <option value="CLOSED">Closed</option>
                  </select>
                </div>
              ))}
            </div>
          </div>

          {/* Portfolio Moderation */}
          <div className="rounded-xl border border-[#DCE5F5] bg-white p-6">
            <h2 className="font-display text-lg font-bold text-[#1C2459]">
              Public Portfolio Moderation
            </h2>
            <p className="mt-2 text-xs leading-5 text-[#59617F]">
              Hide test or unsuitable portfolio entries from public discovery without deleting them. Owners and administrators retain access.
            </p>
            <div className="mt-4 divide-y divide-[#DCE5F5]">
              {(data?.publicPortfolio ?? []).map((item) => {
                const isPublic = item.publiclyVisible !== false;
                return (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-3 py-3 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-[#1C2459]">
                        {item.title}
                      </p>
                      <p className="truncate text-[#59617F]">
                        {item.authorName} · {isPublic ? "Public" : "Hidden"}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void runAdminAction(
                          () => setPortfolioVisibility(item.id, !isPublic),
                          `${item.title} ${isPublic ? "hidden from" : "restored to"} public discovery.`,
                          "Could not update portfolio visibility"
                        )
                      }
                      className="shrink-0 rounded-lg border border-[#DCE5F5] px-3 py-1.5 font-semibold text-[#1C2459] disabled:opacity-50"
                    >
                      {isPublic ? "Hide" : "Publish"}
                    </button>
                  </div>
                );
              })}
              {(data?.publicPortfolio ?? []).length === 0 && (
                <p className="py-4 text-xs text-[#59617F]">No portfolio entries to moderate.</p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: GATEWAY & PAYOUT SETTINGS */}
      {tab === "settings" && settings && (
        <div className="max-w-3xl space-y-5 rounded-2xl border border-[#DCE5F5] bg-white p-7">
          <h2 className="font-display text-xl font-bold text-[#1C2459]">
            Payment Gateway & Payout Automation Controls
          </h2>
          <p className="text-sm text-[#59617F]">
            Configure automatic payout dispatch after 60% completion approval, manage PayPal collections and Payoneer payouts, and govern platform commission rates.
          </p>

          <div className="flex items-center justify-between rounded-xl border border-[#DCE5F5] bg-[#F4F7FF]/60 p-4">
            <div>
              <p className="text-sm font-semibold text-[#1C2459]">
                Automatic Freelancer Payout Dispatch
              </p>
              <p className="text-xs text-[#59617F]">
                When disabled, completed installments hold in escrow until manually retried.
              </p>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void runAdminAction(
                  () =>
                    updatePlatformSettings({
                      automaticPayoutsEnabled: !settings.automaticPayoutsEnabled,
                    }),
                  `Automatic payouts ${
                    !settings.automaticPayoutsEnabled ? "enabled" : "paused"
                  }.`,
                  "Could not update payout automation setting"
                )
              }
              className={`rounded-lg px-4 py-2 text-xs font-semibold whitespace-nowrap disabled:opacity-50 ${
                settings.automaticPayoutsEnabled
                  ? "bg-[#16A34A] text-white"
                  : "bg-[#1C2459] text-white"
              }`}
            >
              {settings.automaticPayoutsEnabled ? "Enabled" : "Disabled"}
            </button>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div className="rounded-xl border border-[#DCE5F5] p-4">
              <p className="text-xs font-semibold text-[#59617F]">PayPal Gateway Mode</p>
              <select
                aria-label="PayPal Gateway Mode"
                disabled={busy}
                value={settings.paypalMode}
                onChange={(e) => {
                  const mode = e.target.value as "SANDBOX" | "LIVE";
                  void runAdminAction(
                    () => updatePlatformSettings({ paypalMode: mode }),
                    `PayPal gateway switched to ${mode}.`,
                    "Could not update PayPal mode"
                  );
                }}
                className="mt-2 h-10 w-full rounded-lg border border-[#DCE5F5] bg-white px-3 text-sm font-semibold disabled:opacity-50"
              >
                <option value="SANDBOX">Sandbox</option>
                <option value="LIVE">Live Production</option>
              </select>
            </div>

            <div className="rounded-xl border border-[#DCE5F5] p-4">
              <p className="text-xs font-semibold text-[#59617F]">Payoneer Gateway Mode</p>
              <select
                aria-label="Payoneer Gateway Mode"
                disabled={busy}
                value={settings.payoneerMode ?? "LIVE"}
                onChange={(e) => {
                  const mode = e.target.value as "SANDBOX" | "LIVE";
                  void runAdminAction(
                    () => updatePlatformSettings({ payoneerMode: mode }),
                    `Payoneer gateway switched to ${mode}.`,
                    "Could not update Payoneer mode"
                  );
                }}
                className="mt-2 h-10 w-full rounded-lg border border-[#DCE5F5] bg-white px-3 text-sm font-semibold disabled:opacity-50"
              >
                <option value="SANDBOX">Sandbox</option>
                <option value="LIVE">Live Production</option>
              </select>
            </div>

            <div className="rounded-xl border border-[#DCE5F5] p-4">
              <p className="text-xs font-semibold text-[#59617F]">
                Platform Commission Rate
              </p>
              <select
                aria-label="Platform Commission Rate"
                disabled={busy}
                value={settings.platformCommissionRate}
                onChange={(e) => {
                  const rate = Number(e.target.value);
                  void runAdminAction(
                    () =>
                      updatePlatformSettings({
                        platformCommissionRate: rate,
                      }),
                    `Platform commission updated to ${rate}%.`,
                    "Could not update commission rate"
                  );
                }}
                className="mt-2 h-10 w-full rounded-lg border border-[#DCE5F5] bg-white px-3 font-mono text-sm font-semibold tabular-nums disabled:opacity-50"
              >
                <option value={20}>20% / 80% Split</option>
                <option value={30}>30% / 70% Split</option>
                <option value={40}>40% / 60% Split</option>
              </select>
            </div>
          </div>

          <div className="rounded-xl border border-[#DCE5F5] bg-[#F4F7FF]/70 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display text-base font-bold text-[#1C2459]">
                Live Gateway &amp; Webhook Configuration
              </h3>
              <span className="font-mono text-xs font-semibold text-[#5143AE]">
                Secrets managed via AI Studio Secrets
              </span>
            </div>

            <div className="grid gap-3 md:grid-cols-2 text-xs">
              <div className="rounded-lg border border-[#DCE5F5] bg-white p-3.5">
                <p className="font-semibold text-[#1C2459]">PayPal Customer Checkout API</p>
                <p
                  className={`mt-1 font-mono font-semibold ${
                    data?.gatewayStatus?.paypalConfigured
                      ? "text-[#16A34A]"
                      : "text-[#B83D0D]"
                  }`}
                >
                  {data?.gatewayStatus?.paypalConfigured
                    ? `CONFIGURED (${data.gatewayStatus.paypalEnvironment.toUpperCase()})`
                    : settings.paypalMode === "LIVE"
                      ? "AWAITING PAYPAL SECRETS (LIVE)"
                      : "SANDBOX MODE"}
                </p>
                <p className="mt-1 font-mono text-[11px] text-[#59617F]">
                  Webhook:{" "}
                  {data?.gatewayStatus?.paypalWebhookConfigured
                    ? "Verified (PAYPAL_WEBHOOK_ID)"
                    : "Awaiting PAYPAL_WEBHOOK_ID"}
                </p>
              </div>

              <div className="rounded-lg border border-[#DCE5F5] bg-white p-3.5">
                <p className="font-semibold text-[#1C2459]">Payoneer Global Payments API</p>
                <p
                  className={`mt-1 font-mono font-semibold ${
                    data?.gatewayStatus?.payoneerConfigured
                      ? "text-[#16A34A]"
                      : "text-[#B83D0D]"
                  }`}
                >
                  {data?.gatewayStatus?.payoneerConfigured
                    ? `CONFIGURED (${data.gatewayStatus.payoneerEnvironment.toUpperCase()})`
                    : (settings.payoneerMode ?? "LIVE") === "LIVE"
                      ? "AWAITING PAYONEER SECRETS (LIVE)"
                      : "SANDBOX MODE"}
                </p>
                <p className="mt-1 font-mono text-[11px] text-[#59617F]">
                  Webhook:{" "}
                  {data?.gatewayStatus?.payoneerWebhookConfigured
                    ? "Verified (PAYONEER_WEBHOOK_SECRET)"
                    : "Awaiting PAYONEER_WEBHOOK_SECRET"}
                </p>
              </div>
            </div>

            <div className="space-y-2 rounded-lg border border-[#DCE5F5] bg-white p-3.5 text-xs">
              <p className="font-semibold text-[#1C2459]">Webhook Endpoint URLs</p>
              <p className="break-all font-mono text-[11px] text-[#59617F]">
                PayPal:{" "}
                <span className="text-[#1C2459]">
                  {typeof window !== "undefined" ? window.location.origin : ""}/api/webhooks/paypal
                </span>
              </p>
              <p className="break-all font-mono text-[11px] text-[#59617F]">
                Payoneer:{" "}
                <span className="text-[#1C2459]">
                  {typeof window !== "undefined" ? window.location.origin : ""}/api/webhooks/payoneer
                </span>
              </p>
              <p className="pt-1 text-[11px] text-[#59617F]">
                Required Secrets: <span className="font-mono">PAYPAL_CLIENT_ID</span>,{" "}
                <span className="font-mono">PAYPAL_CLIENT_SECRET</span>,{" "}
                <span className="font-mono">PAYPAL_WEBHOOK_ID</span>,{" "}
                <span className="font-mono">PAYONEER_CLIENT_ID</span>,{" "}
                <span className="font-mono">PAYONEER_CLIENT_SECRET</span>,{" "}
                <span className="font-mono">PAYONEER_PROGRAM_ID</span>,{" "}
                <span className="font-mono">PAYONEER_WEBHOOK_SECRET</span>.
              </p>
            </div>
          </div>
        </div>
      )}

      {tab === "hackathons" && (
        <HackathonEscrowPanel
          mode="ADMIN"
          onNotice={(msg) => {
            setError("");
            setNotice(msg);
          }}
          onError={(msg) => {
            setNotice("");
            setError(msg);
          }}
        />
      )}
    </WorkspaceShell>
  );
}
