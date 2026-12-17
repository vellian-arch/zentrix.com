import React, { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Shield } from "lucide-react";
import PublicShell from "../components/PublicShell";
import SafeImage from "../components/SafeImage";
import { useMarketplace } from "../context/MarketplaceContext";
import type { UserRole } from "../shared/types";

function workspaceForRole(role: UserRole) {
  if (role === "ADMIN") return "/admin";
  if (role === "COMPANY") return "/company";
  if (role === "INDIVIDUAL_CLIENT") return "/individual-client";
  return "/dashboard";
}

export function LoginPage() {
  const { login, switchRole } = useMarketplace();
  const navigate = useNavigate();
  const [email, setEmail] = useState("elena.vance@zentrix.dev");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const user = await login(email, undefined, password || undefined);
      navigate(workspaceForRole(user?.role || "FREELANCER"));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not sign in");
    } finally {
      setBusy(false);
    }
  }

  async function quickEnter(role: UserRole) {
    if (role === "ADMIN") {
      navigate("/admin");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await switchRole(role);
      navigate(workspaceForRole(role));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not switch workspace");
    } finally {
      setBusy(false);
    }
  }

  return (
    <PublicShell>
      <div className="mx-auto max-w-4xl px-5 py-14 sm:px-8">
        <div className="grid gap-8 lg:grid-cols-[1fr_1fr]">
          <div className="rounded-2xl border border-[#DCE5F5] bg-white p-7 sm:p-8">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#6757C8]">
              Account Sign In
            </p>
            <h1 className="mt-2 font-display text-2xl font-bold text-[#1C2459]">
              Welcome back to ZENTRIX
            </h1>
            <p className="mt-2 text-xs leading-5 text-[#59617F]">
              Sign in with your account credentials or select an instant workspace role on the right. Admin Operations requires passcode verification.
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
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="mt-1.5 h-11 w-full rounded-lg border border-[#DCE5F5] px-3.5 text-sm text-[#1C2459]"
                />
              </div>

              <div>
                <label
                  htmlFor="login-password"
                  className="block text-xs font-semibold text-[#1C2459]"
                >
                  Password <span className="font-normal text-[#59617F]">(or use Quick Workspace Access on the right)</span>
                </label>
                <input
                  id="login-password"
                  type="password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter account password"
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

              <div className="flex justify-between text-xs text-[#59617F]">
                <Link to="/forgot-password" className="hover:text-[#6757C8]">
                  Forgot password?
                </Link>
                <Link to="/verify-email" className="hover:text-[#6757C8]">
                  Verify email
                </Link>
              </div>
            </form>
          </div>

          <div className="rounded-2xl border border-[#DCE5F5] bg-[#EAF6FF]/70 p-7 sm:p-8">
            <h2 className="font-display text-lg font-bold text-[#1C2459]">
              Quick Workspace Access
            </h2>
            <p className="mt-1.5 text-xs leading-5 text-[#59617F]">
              Inspect each marketplace role immediately with live synced agreements, checkouts, and admin controls.
            </p>
            <div className="mt-5 space-y-3">
              <button
                type="button"
                onClick={() => void quickEnter("FREELANCER")}
                className="flex w-full items-center gap-3.5 rounded-xl border border-[#DCE5F5] bg-white p-4 text-left transition-colors hover:border-[#6757C8]"
              >
                <SafeImage
                  src="/src/assets/images/avatar_freelancer_lead_1797447804098.jpg"
                  alt="Elena Vance"
                  className="h-10 w-10 shrink-0 rounded-full border border-[#DCE5F5] object-cover"
                />
                <div>
                  <p className="text-sm font-bold text-[#1C2459]">
                    Elena Vance · Freelancer
                  </p>
                  <p className="text-xs text-[#59617F]">
                    Portfolio, applications, deliverables & Stripe payouts
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => void quickEnter("COMPANY")}
                className="flex w-full items-center gap-3.5 rounded-xl border border-[#DCE5F5] bg-white p-4 text-left transition-colors hover:border-[#6757C8]"
              >
                <SafeImage
                  src="/src/assets/images/avatar_marcus_lead_1797449893226.jpg"
                  alt="Marcus Lindqvist"
                  className="h-10 w-10 shrink-0 rounded-full border border-[#DCE5F5] object-cover"
                />
                <div>
                  <p className="text-sm font-bold text-[#1C2459]">
                    Nordkapp Systems · Company
                  </p>
                  <p className="text-xs text-[#59617F]">
                    Hiring pipeline, 40%/60% project checkout & review
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => void quickEnter("INDIVIDUAL_CLIENT")}
                className="flex w-full items-center gap-3.5 rounded-xl border border-[#DCE5F5] bg-white p-4 text-left transition-colors hover:border-[#6757C8]"
              >
                <SafeImage
                  src="/src/assets/images/avatar_priya_founder_1797449894635.jpg"
                  alt="Priya Nair"
                  className="h-10 w-10 shrink-0 rounded-full border border-[#DCE5F5] object-cover"
                />
                <div>
                  <p className="text-sm font-bold text-[#1C2459]">
                    Priya Nair · Individual Client
                  </p>
                  <p className="text-xs text-[#59617F]">
                    Post briefs, accept proposals & release milestones
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => void quickEnter("ADMIN")}
                className="flex w-full items-center gap-3.5 rounded-xl border border-[#6757C8]/40 bg-white p-4 text-left transition-colors hover:border-[#6757C8]"
              >
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#1C2459] text-[#D8F04A]">
                  <Shield className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-sm font-bold text-[#1C2459]">
                    Soren Keller · Admin Operations
                  </p>
                  <p className="text-xs text-[#59617F]">
                    Settlement ledger, payout retries, disputes & verifications
                  </p>
                </div>
              </button>
            </div>
          </div>
        </div>
      </div>
    </PublicShell>
  );
}

export function RegisterPage() {
  const { register } = useMarketplace();
  const navigate = useNavigate();

  const [role, setRole] = useState<UserRole>("FREELANCER");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [organizationName, setOrganizationName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const user = await register({
        firstName,
        lastName,
        email,
        role,
        organizationName: role === "COMPANY" ? organizationName : undefined,
        password: password || undefined,
      });
      navigate(workspaceForRole(user?.role || role));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create account");
    } finally {
      setBusy(false);
    }
  }

  return (
    <PublicShell>
      <div className="mx-auto max-w-xl px-5 py-14 sm:px-8">
        <div className="rounded-2xl border border-[#DCE5F5] bg-white p-7 sm:p-9">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#6757C8]">
            Create Account
          </p>
          <h1 className="mt-2 font-display text-2xl font-bold text-[#1C2459]">
            Join the ZENTRIX network
          </h1>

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
                onClick={() => setRole(val)}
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
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-1.5 h-10 w-full rounded-lg border border-[#DCE5F5] px-3 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#1C2459]">
                Password
              </label>
              <input
                type="password"
                minLength={8}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 8 characters"
                className="mt-1.5 h-10 w-full rounded-lg border border-[#DCE5F5] px-3 text-sm"
              />
            </div>

            {error && <p className="text-xs text-[#DC2626]">{error}</p>}

            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-lg bg-[#6757C8] py-3 text-sm font-semibold text-white transition-colors hover:bg-[#5143AE]"
            >
              {busy ? "Creating account..." : "Create ZENTRIX account"}
            </button>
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
                If an account exists for <span className="font-semibold text-[#1C2459]">{email}</span>, a reset token has been issued.
              </p>
              <Link
                to="/reset-password"
                className="inline-flex rounded-lg bg-[#1C2459] px-4 py-2 text-xs font-semibold text-white"
              >
                Continue to reset password
              </Link>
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
                {busy ? "Issuing token..." : "Send reset link"}
              </button>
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
    data?.currentUser && data.currentUser.role !== "ADMIN"
  );

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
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
              <p className="text-sm font-semibold text-[#16A34A]">
                Password updated successfully.
              </p>
              <Link
                to="/login"
                className="inline-flex rounded-lg bg-[#1C2459] px-4 py-2 text-xs font-semibold text-white"
              >
                Sign in
              </Link>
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
              <input
                type="password"
                minLength={8}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="New password (8+ characters)"
                className="h-10 w-full rounded-lg border border-[#DCE5F5] px-3 text-sm"
              />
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
  const [busy, setBusy] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const verified = confirmed || Boolean(data?.currentUser?.emailVerified);

  async function handleVerify() {
    setBusy(true);
    try {
      await verifyEmail();
      setConfirmed(true);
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
          <p className="mt-2 text-sm text-[#59617F]">
            {verified
              ? `Your email (${data?.currentUser?.email ?? "account"}) is verified and ready for contracts and payouts.`
              : "Confirm your email address to unlock agreement confirmation and payout rails."}
          </p>
          <div className="mt-5">
            {verified ? (
              <Link
                to="/login"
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
                {busy ? "Verifying..." : "Verify Email Now"}
              </button>
            )}
          </div>
        </div>
      </div>
    </PublicShell>
  );
}
