import React, { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { ArrowRight, Briefcase, Building2, CheckCircle2, Shield, UserCheck } from "lucide-react";
import PublicShell from "../components/PublicShell";
import { workspaceForRole } from "../components/ProtectedRoute";
import { useMarketplace } from "../context/MarketplaceContext";
import type { UserRole } from "../shared/types";

function isWeakPassword(password: string): boolean {
  const normalized = password.toLowerCase();
  const commonPasswords = new Set([
    "12345678", "123456789", "1234567890", "87654321",
    "password", "password1", "password123", "qwerty123",
    "qwertyui", "abcdefgh", "abcdefg1", "11111111",
    "00000000", "admin123", "letmein1", "welcome1",
  ]);
  return commonPasswords.has(normalized) ||
    /^(.)\\1{7,}$/.test(normalized) ||
    /^(?:0123456789|1234567890|12345678|23456789|34567890|87654321|98765432)$/.test(normalized) ||
    /^(?:qwertyuiop|asdfghjk|zxcvbnm)/.test(normalized);
}

function sanitizeNextPath(raw: string | null): string | null {
  if (!raw || typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.startsWith("/\\")) {
    return null;
  }
  return trimmed;
}

function isNextPathAllowedForRole(nextPath: string, role: UserRole): boolean {
  if (nextPath.startsWith("/dashboard") || nextPath.startsWith("/settings/payouts")) {
    return role === "FREELANCER";
  }
  if (nextPath.startsWith("/company")) {
    return role === "COMPANY";
  }
  if (nextPath.startsWith("/individual-client")) {
    return role === "INDIVIDUAL_CLIENT";
  }
  if (nextPath.startsWith("/admin")) {
    return role === "ADMIN";
  }
  return true;
}

export function LoginPage() {
  const { data, login, logout, adminLogout } = useMarketplace();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const nextParam = sanitizeNextPath(searchParams.get("next"));

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const activeUser = data?.authenticated ? data.currentUser : null;

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const user = await login(email.trim(), password);
      if (user?.emailVerified !== true) {
        navigate("/verify-email");
        return;
      }
      const role = user?.role || "FREELANCER";
      if (nextParam && isNextPathAllowedForRole(nextParam, role)) {
        navigate(nextParam);
      } else {
        navigate(workspaceForRole(role));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not sign in");
    } finally {
      setBusy(false);
    }
  }

  async function handleSwitchAccount() {
    if (activeUser?.role === "ADMIN") {
      await adminLogout();
    } else {
      await logout();
    }
  }

  return (
    <PublicShell>
      <div className="mx-auto max-w-4xl px-5 py-14 sm:px-8">
        {activeUser && (
          <div className="mb-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#DCE5F5] bg-[#EAF6FF] p-5">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#5143AE]">
                Active Session
              </p>
              <p className="mt-1 text-sm font-bold text-[#1C2459]">
                Signed in as {activeUser.firstName} {activeUser.lastName} ({activeUser.email})
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <Link
                to={workspaceForRole(activeUser.role)}
                className="rounded-lg bg-[#1C2459] px-4 py-2 text-xs font-semibold text-[#D8F04A]"
              >
                Continue to Workspace
              </Link>
              <button
                type="button"
                onClick={() => void handleSwitchAccount()}
                className="rounded-lg border border-[#DCE5F5] bg-white px-4 py-2 text-xs font-semibold text-[#1C2459] hover:border-[#FF7138]"
              >
                Sign out
              </button>
            </div>
          </div>
        )}

        <div className="grid gap-8 lg:grid-cols-[1.05fr_0.95fr]">
          <div className="rounded-2xl border border-[#DCE5F5] bg-white p-7 sm:p-8">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#6757C8]">
              Account Sign In
            </p>
            <h1 className="mt-2 font-display text-2xl font-bold text-[#1C2459]">
              Welcome back to ZENTRIX
            </h1>
            <p className="mt-2 text-xs leading-5 text-[#59617F]">
              Sign in with your registered email and password to manage contracts, proposals, deliveries, and payments.
            </p>

            <form onSubmit={handleLogin} className="mt-6 space-y-4">
              <div>
                <label
                  htmlFor="login-email"
                  className="block text-xs font-semibold text-[#1C2459]"
                >
                  Email address
                </label>
                <input
                  id="login-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@company.com"
                  className="mt-1.5 h-11 w-full rounded-lg border border-[#DCE5F5] px-3.5 text-sm text-[#1C2459]"
                />
              </div>

              <div>
                <label
                  htmlFor="login-password"
                  className="block text-xs font-semibold text-[#1C2459]"
                >
                  Password
                </label>
                <input
                  id="login-password"
                  type="password"
                  required
                  autoComplete="current-password"
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="mt-1.5 h-11 w-full rounded-lg border border-[#DCE5F5] px-3.5 text-sm text-[#1C2459]"
                />
              </div>

              {error && (
                <p className="text-xs font-medium text-[#DC2626]" role="alert">
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-lg bg-[#1C2459] py-3 text-sm font-semibold text-white transition-colors hover:bg-[#121940] disabled:opacity-60"
              >
                {busy ? "Signing in..." : "Sign in"}
              </button>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs text-[#59617F]">
                <Link to="/forgot-password" className="hover:text-[#6757C8]">
                  Forgot password?
                </Link>
                <Link
                  to={nextParam ? `/register?next=${encodeURIComponent(nextParam)}` : "/register"}
                  className="font-semibold text-[#6757C8] hover:underline"
                >
                  New to ZENTRIX? Create an account →
                </Link>
              </div>
            </form>
          </div>

          <div className="flex flex-col justify-between rounded-2xl border border-[#DCE5F5] bg-[#EAF6FF]/70 p-7 sm:p-8">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#5143AE]">
                Get Started
              </p>
              <h2 className="mt-2 font-display text-xl font-bold text-[#1C2459]">
                Choose how you work on ZENTRIX
              </h2>
              <p className="mt-2 text-xs leading-5 text-[#59617F]">
                Create your own verified account in seconds. Every workspace syncs live with 40/60 escrow agreements and automated payouts.
              </p>

              <div className="mt-5 space-y-3">
                <Link
                  to="/register?role=FREELANCER"
                  className="flex items-start gap-3.5 rounded-xl border border-[#DCE5F5] bg-white p-4 transition-colors hover:border-[#6757C8]"
                >
                  <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#1C2459] text-[#D8F04A]">
                    <Briefcase className="h-4 w-4" />
                  </div>
                  <div>
                    <p className="text-sm font-bold text-[#1C2459]">Freelancer Account</p>
                    <p className="text-xs text-[#59617F]">
                      Build your engineering portfolio, apply to scoped briefs, and connect a Payoneer payout account.
                    </p>
                  </div>
                </Link>

                <Link
                  to="/register?role=COMPANY"
                  className="flex items-start gap-3.5 rounded-xl border border-[#DCE5F5] bg-white p-4 transition-colors hover:border-[#6757C8]"
                >
                  <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#6757C8] text-white">
                    <Building2 className="h-4 w-4" />
                  </div>
                  <div>
                    <p className="text-sm font-bold text-[#1C2459]">Company Organization</p>
                    <p className="text-xs text-[#59617F]">
                      Publish roles, sponsor hackathons, review deliverables, and execute milestone checkouts.
                    </p>
                  </div>
                </Link>

                <Link
                  to="/register?role=INDIVIDUAL_CLIENT"
                  className="flex items-start gap-3.5 rounded-xl border border-[#DCE5F5] bg-white p-4 transition-colors hover:border-[#6757C8]"
                >
                  <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#FF7138] text-[#1C2459]">
                    <UserCheck className="h-4 w-4" />
                  </div>
                  <div>
                    <p className="text-sm font-bold text-[#1C2459]">Individual Client</p>
                    <p className="text-xs text-[#59617F]">
                      Post scoped founder briefs, review proposals, and approve 40%/60% milestones.
                    </p>
                  </div>
                </Link>
              </div>
            </div>

            <div className="mt-6 flex items-center justify-between border-t border-[#DCE5F5] pt-4 text-xs">
              <Link
                to="/admin"
                className="inline-flex items-center gap-1.5 font-medium text-[#59617F] hover:text-[#1C2459]"
              >
                <Shield className="h-3.5 w-3.5" />
                <span>Admin Operations Gate</span>
              </Link>
              <Link
                to="/register"
                className="inline-flex items-center gap-1 font-bold text-[#1C2459] hover:text-[#6757C8]"
              >
                <span>Register now</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
        </div>
      </div>
    </PublicShell>
  );
}

export function RegisterPage() {
  const { data, register, logout, adminLogout } = useMarketplace();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const nextParam = sanitizeNextPath(searchParams.get("next"));
  const initialRoleParam = searchParams.get("role");
  const initialRole: UserRole =
    initialRoleParam === "COMPANY" || initialRoleParam === "INDIVIDUAL_CLIENT"
      ? initialRoleParam
      : "FREELANCER";

  const [role, setRole] = useState<UserRole>(initialRole);
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [organizationName, setOrganizationName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (
      initialRoleParam === "FREELANCER" ||
      initialRoleParam === "COMPANY" ||
      initialRoleParam === "INDIVIDUAL_CLIENT"
    ) {
      setRole(initialRoleParam);
    }
  }, [initialRoleParam]);

  const activeUser = data?.authenticated ? data.currentUser : null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");

    const cleanFirst = firstName.trim();
    const cleanLast = lastName.trim();
    const cleanEmail = email.trim();
    const cleanOrg = organizationName.trim();

    if (!cleanFirst || !cleanLast) {
      setError("First name and last name are required.");
      return;
    }
    if (role === "COMPANY" && !cleanOrg) {
      setError("Organization name is required for company accounts.");
      return;
    }
    if (!cleanEmail) {
      setError("Valid email address is required.");
      return;
    }
    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    if (isWeakPassword(password)) {
      setError("Choose a stronger password. Avoid common passwords, repeated characters, and simple keyboard or number sequences.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setBusy(true);
    try {
      const registration = await register({
        firstName: cleanFirst,
        lastName: cleanLast,
        email: cleanEmail,
        role,
        organizationName: role === "COMPANY" ? cleanOrg : undefined,
        password,
      });
      const user = registration.user;
      if (user?.emailVerified !== true) {
        navigate(
          registration.emailVerificationSent
            ? "/verify-email"
            : "/verify-email?delivery=unavailable"
        );
        return;
      }
      const resolvedRole = user?.role || role;
      if (nextParam && isNextPathAllowedForRole(nextParam, resolvedRole)) {
        navigate(nextParam);
      } else {
        navigate(workspaceForRole(resolvedRole));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create account");
    } finally {
      setBusy(false);
    }
  }

  return (
    <PublicShell>
      <div className="mx-auto max-w-xl px-5 py-14 sm:px-8">
        {activeUser && (
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#DCE5F5] bg-[#EAF6FF] p-4 text-xs">
            <span className="font-semibold text-[#1C2459]">
              Currently signed in as {activeUser.email}.
            </span>
            <div className="flex items-center gap-3">
              <Link
                to={workspaceForRole(activeUser.role)}
                className="font-bold text-[#6757C8] hover:underline"
              >
                Open Workspace
              </Link>
              <button
                type="button"
                onClick={() =>
                  void (activeUser.role === "ADMIN" ? adminLogout() : logout())
                }
                className="font-semibold text-[#B83D0D] hover:underline"
              >
                Sign out
              </button>
            </div>
          </div>
        )}

        <div className="rounded-2xl border border-[#DCE5F5] bg-white p-7 sm:p-9">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#6757C8]">
            Create Account
          </p>
          <h1 className="mt-2 font-display text-2xl font-bold text-[#1C2459]">
            Join the ZENTRIX network
          </h1>
          <p className="mt-1.5 text-xs text-[#59617F]">
            Register as a freelancer, company organization, or individual client.
          </p>

          <div className="mt-6 grid grid-cols-3 gap-1 rounded-lg border border-[#DCE5F5] bg-[#F4F7FF] p-1">
            {(
              [
                ["FREELANCER", "Freelancer"],
                ["COMPANY", "Company"],
                ["INDIVIDUAL_CLIENT", "Client"],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => {
                  setRole(val);
                  setError("");
                }}
                className={`rounded-md py-2 text-xs font-semibold transition-colors ${
                  role === val
                    ? "bg-[#1C2459] text-white"
                    : "text-[#59617F] hover:text-[#1C2459]"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#1C2459]">
                  First name
                </label>
                <input
                  type="text"
                  required
                  autoComplete="given-name"
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  className="mt-1.5 h-10 w-full rounded-lg border border-[#DCE5F5] px-3 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#1C2459]">
                  Last name
                </label>
                <input
                  type="text"
                  required
                  autoComplete="family-name"
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  className="mt-1.5 h-10 w-full rounded-lg border border-[#DCE5F5] px-3 text-sm"
                />
              </div>
            </div>

            {role === "COMPANY" && (
              <div>
                <label className="block text-xs font-semibold text-[#1C2459]">
                  Organization name
                </label>
                <input
                  type="text"
                  required
                  autoComplete="organization"
                  value={organizationName}
                  onChange={(e) => setOrganizationName(e.target.value)}
                  placeholder="e.g., Meridian Cloud Labs"
                  className="mt-1.5 h-10 w-full rounded-lg border border-[#DCE5F5] px-3 text-sm"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-[#1C2459]">
                Work email
              </label>
              <input
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@domain.com"
                className="mt-1.5 h-10 w-full rounded-lg border border-[#DCE5F5] px-3 text-sm"
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-[#1C2459]">
                  Password
                </label>
                <input
                  type="password"
                  minLength={8}
                  required
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="At least 8 characters"
                  className="mt-1.5 h-10 w-full rounded-lg border border-[#DCE5F5] px-3 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#1C2459]">
                  Confirm password
                </label>
                <input
                  type="password"
                  minLength={8}
                  required
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter password"
                  className="mt-1.5 h-10 w-full rounded-lg border border-[#DCE5F5] px-3 text-sm"
                />
              </div>
            </div>

            {error && (
              <p className="text-xs font-medium text-[#DC2626]" role="alert">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-lg bg-[#6757C8] py-3 text-sm font-semibold text-white transition-colors hover:bg-[#5143AE] disabled:opacity-60"
            >
              {busy ? "Creating account..." : "Create ZENTRIX account"}
            </button>

            <div className="flex items-center justify-between pt-2 text-xs text-[#59617F]">
              <span>Already have an account?</span>
              <Link
                to={nextParam ? `/login?next=${encodeURIComponent(nextParam)}` : "/login"}
                className="font-semibold text-[#1C2459] hover:text-[#6757C8] hover:underline"
              >
                Sign in instead →
              </Link>
            </div>
          </form>
        </div>
      </div>
    </PublicShell>
  );
}

export function ForgotPasswordPage() {
  const { forgotPassword } = useMarketplace();
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await forgotPassword(email);
      setSent(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send reset request");
    } finally {
      setBusy(false);
    }
  }

  return (
    <PublicShell>
      <div className="mx-auto max-w-md px-5 py-16">
        <div className="rounded-2xl border border-[#DCE5F5] bg-white p-7">
          <h1 className="font-display text-2xl font-bold text-[#1C2459]">
            Reset your password
          </h1>
          {sent ? (
            <div className="mt-4 space-y-4">
              <p className="text-sm text-[#59617F]">
                If an eligible account exists for{" "}
                <span className="font-semibold text-[#1C2459]">{email}</span>, a secure password reset link has been sent. Check your inbox and follow the link within 15 minutes.
              </p>
              <div className="flex flex-wrap gap-3">
                <Link
                  to="/reset-password"
                  className="inline-flex rounded-lg bg-[#1C2459] px-4 py-2 text-xs font-semibold text-white"
                >
                  Continue to reset password
                </Link>
                <Link
                  to="/login"
                  className="inline-flex rounded-lg border border-[#DCE5F5] px-4 py-2 text-xs font-semibold text-[#1C2459]"
                >
                  Back to Sign in
                </Link>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="mt-5 space-y-4">
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Work email address"
                className="h-10 w-full rounded-lg border border-[#DCE5F5] px-3 text-sm"
              />
              {error && <p className="text-xs text-[#DC2626]">{error}</p>}
              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-lg bg-[#6757C8] py-2.5 text-sm font-semibold text-white disabled:opacity-60"
              >
                {busy ? "Submitting request..." : "Send reset link"}
              </button>
              <div className="text-center text-xs text-[#59617F]">
                <Link to="/login" className="hover:text-[#1C2459] hover:underline">
                  Back to Sign in
                </Link>
              </div>
            </form>
          )}
        </div>
      </div>
    </PublicShell>
  );
}

export function ResetPasswordPage() {
  const { data, resetPassword } = useMarketplace();
  const [searchParams] = useSearchParams();
  const [resetToken, setResetToken] = useState(searchParams.get("token") ?? "");
  const [password, setPassword] = useState("");
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const hasActiveSession = Boolean(
    data?.authenticated && data.currentUser && data.currentUser.role !== "ADMIN"
  );

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    if (isWeakPassword(password)) {
      setError("Choose a stronger password. Avoid common passwords, repeated characters, and simple keyboard or number sequences.");
      return;
    }
    setBusy(true);
    try {
      await resetPassword(password, resetToken.trim() || undefined);
      setDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update password");
    } finally {
      setBusy(false);
    }
  }

  return (
    <PublicShell>
      <div className="mx-auto max-w-md px-5 py-16">
        <div className="rounded-2xl border border-[#DCE5F5] bg-white p-7">
          <h1 className="font-display text-2xl font-bold text-[#1C2459]">
            Choose a new password
          </h1>
          {done ? (
            <div className="mt-4 space-y-4">
              <p className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#16A34A]">
                <CheckCircle2 className="h-4 w-4" />
                <span>Password updated successfully.</span>
              </p>
              <div>
                <Link
                  to={hasActiveSession ? workspaceForRole(data?.currentUser?.role) : "/login"}
                  className="inline-flex rounded-lg bg-[#1C2459] px-4 py-2 text-xs font-semibold text-white"
                >
                  {hasActiveSession ? "Back to Workspace" : "Sign in"}
                </Link>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="mt-5 space-y-4">
              {!hasActiveSession && (
                <div>
                  <label className="block text-xs font-semibold text-[#1C2459]">
                    Reset Token
                  </label>
                  <input
                    type="text"
                    required
                    value={resetToken}
                    onChange={(e) => setResetToken(e.target.value)}
                    placeholder="Paste password reset token"
                    className="mt-1.5 h-10 w-full rounded-lg border border-[#DCE5F5] px-3 font-mono text-xs"
                  />
                </div>
              )}
              <div>
                <label className="block text-xs font-semibold text-[#1C2459]">
                  New password
                </label>
                <input
                  type="password"
                  minLength={8}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="New password (8+ characters)"
                  className="mt-1.5 h-10 w-full rounded-lg border border-[#DCE5F5] px-3 text-sm"
                />
              </div>
              {error && <p className="text-xs text-[#DC2626]">{error}</p>}
              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-lg bg-[#1C2459] py-2.5 text-sm font-semibold text-white disabled:opacity-60"
              >
                {busy ? "Updating..." : "Update password"}
              </button>
            </form>
          )}
        </div>
      </div>
    </PublicShell>
  );
}

export function VerifyEmailPage() {
  const { data, verifyEmail } = useMarketplace();
  const [searchParams] = useSearchParams();
  const verificationToken = searchParams.get("token") ?? "";
  const emailDeliveryUnavailable = searchParams.get("delivery") === "unavailable";
  const [busy, setBusy] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [emailSent, setEmailSent] = useState(false);
  const [error, setError] = useState("");
  const activeUser = data?.authenticated ? data.currentUser : null;
  const verified = confirmed || Boolean(activeUser?.emailVerified);

  async function handleVerify() {
    setBusy(true);
    setError("");
    try {
      const result = await verifyEmail(verificationToken || undefined);
      setConfirmed(result.verified);
      setEmailSent(result.emailSent);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not verify email");
    } finally {
      setBusy(false);
    }
  }

  async function handleResend() {
    setBusy(true);
    setError("");
    try {
      const result = await verifyEmail();
      setConfirmed(result.verified);
      setEmailSent(result.emailSent);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not resend verification email");
    } finally {
      setBusy(false);
    }
  }

  return (
    <PublicShell>
      <div className="mx-auto max-w-md px-5 py-16">
        <div className="rounded-2xl border border-[#DCE5F5] bg-white p-7">
          <h1 className="font-display text-2xl font-bold text-[#1C2459]">
            Email Verification
          </h1>
          {!activeUser && !verificationToken ? (
            <div className="mt-3 space-y-4">
              <p className="text-sm text-[#59617F]">
                Sign in to your account to view or confirm your email verification status.
              </p>
              <Link
                to="/login?next=/verify-email"
                className="inline-flex rounded-lg bg-[#1C2459] px-4 py-2.5 text-xs font-semibold text-white"
              >
                Sign in
              </Link>
            </div>
          ) : (
            <>
              <p className="mt-2 text-sm text-[#59617F]">
                {verified
                  ? `Your email (${activeUser?.email ?? "address"}) is verified and ready for ZENTRIX features.`
                  : emailSent
                    ? "A fresh verification link has been sent. Check your inbox and follow it within 30 minutes."
                    : verificationToken
                      ? "Use the button below to verify the email address associated with this secure link."
                      : emailDeliveryUnavailable
                        ? "Your account was created, but the verification email could not be sent. Check your email configuration or try resending the link."
                        : `We need to verify ${activeUser?.email ?? "your email address"} before you can use marketplace features. Check your inbox for the verification link.`}
              </p>
              {error && <p className="mt-3 text-xs text-[#DC2626]">{error}</p>}
              {error && verificationToken && (
                <div className="mt-3">
                  {activeUser ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleResend()}
                      className="text-xs font-semibold text-[#5143AE] underline disabled:opacity-60"
                    >
                      Request a fresh verification link
                    </button>
                  ) : (
                    <Link
                      to="/login?next=/verify-email"
                      className="text-xs font-semibold text-[#5143AE] underline"
                    >
                      Sign in to request a fresh verification link
                    </Link>
                  )}
                </div>
              )}
              <div className="mt-5">
                {verified && activeUser ? (
                  <Link
                    to={workspaceForRole(activeUser.role)}
                    className="inline-flex rounded-lg bg-[#1C2459] px-4 py-2.5 text-xs font-semibold text-white"
                  >
                    Continue to workspace
                  </Link>
                ) : (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleVerify()}
                    className="rounded-lg bg-[#6757C8] px-4 py-2.5 text-xs font-semibold text-white disabled:opacity-60"
                  >
                    {busy
                      ? "Verifying..."
                      : verificationToken
                        ? "Verify Email Address"
                        : "Resend Verification Email"}
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </PublicShell>
  );
}
