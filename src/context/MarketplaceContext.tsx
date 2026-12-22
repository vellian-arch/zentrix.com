import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import type {
  ApplicationStatus,
  HackathonEvent,
  HackathonJudgingCriterion,
  JobListing,
  PaymentProvider,
  PlatformSettings,
  StoreState,
  UserAccount,
  UserRole,
} from "../shared/types";

function trackAnalyticsEvent(
  eventName: string,
  parameters: Record<string, string | number | boolean> = {}
): void {
  if (typeof window === "undefined") return;
  const analyticsWindow = window as Window & {
    gtag?: (...args: unknown[]) => void;
  };
  analyticsWindow.gtag?.("event", eventName, parameters);
}

interface BootstrapResponse extends StoreState {
  authenticated: boolean;
  currentUser: UserAccount | null;
  sessionToken?: string;
  adminConfigured: boolean;
  adminSetupAllowed: boolean;
  adminAuthenticated: boolean;
}

export interface CheckoutLaunchResult {
  mode: "SANDBOX" | "LIVE_CHECKOUT";
  checkoutUrl?: string;
  referenceId?: string;
}

interface MarketplaceContextValue {
  data: BootstrapResponse | null;
  loading: boolean;
  error: string;
  refresh: () => Promise<void>;
  login: (email: string, password: string) => Promise<UserAccount | null>;
  logout: () => Promise<void>;
  adminClaim: (passcode: string) => Promise<UserAccount | null>;
  adminLogin: (passcode: string) => Promise<UserAccount | null>;
  adminLogout: () => Promise<void>;
  register: (payload: {
    firstName: string;
    lastName: string;
    email: string;
    role: UserRole;
    organizationName?: string;
    password: string;
  }) => Promise<{ user: UserAccount | null; emailVerificationSent: boolean }>;
  markNotificationsRead: () => Promise<void>;
  toggleBookmark: (jobId: string) => Promise<void>;
  applyToJob: (
    jobId: string,
    payload: { proposedRate: number; estimatedDays: number; coverNote: string }
  ) => Promise<void>;
  createJob: (payload: Partial<JobListing>) => Promise<JobListing>;
  updateJobStatus: (jobId: string, status: JobListing["status"]) => Promise<void>;
  updateApplicationStatus: (appId: string, status: ApplicationStatus) => Promise<void>;
  confirmAgreement: (agreementId: string, party: "CLIENT" | "FREELANCER") => Promise<void>;
  payInstallment: (
    agreementId: string,
    stage: "UPFRONT_40" | "COMPLETION_60",
    provider: PaymentProvider
  ) => Promise<CheckoutLaunchResult>;
  confirmGatewayPayment: (payload: {
    provider: PaymentProvider;
    sessionId?: string;
    orderId?: string;
  }) => Promise<{ referenceId: string }>;
  submitDelivery: (
    agreementId: string,
    payload: { message: string; artifactUrl: string }
  ) => Promise<void>;
  reviewDelivery: (
    agreementId: string,
    payload: { decision: "APPROVED" | "REVISION_REQUESTED"; reviewNotes?: string }
  ) => Promise<void>;
  openDispute: (
    agreementId: string,
    payload: {
      reason: string;
      requestedAction: "REFUND" | "RELEASE_PAYOUT" | "PARTIAL_SPLIT";
      evidenceUrl?: string;
    }
  ) => Promise<void>;
  addDisputeMessage: (
    disputeId: string,
    payload: { message: string; evidenceUrl?: string }
  ) => Promise<void>;
  resolveDispute: (
    disputeId: string,
    payload: {
      decision: "RESOLVED_RELEASE" | "RESOLVED_REFUND" | "REJECTED";
      resolutionNotes?: string;
    }
  ) => Promise<void>;
  retryPayout: (agreementId: string) => Promise<void>;
  updatePlatformSettings: (patch: Partial<PlatformSettings>) => Promise<void>;
  forgotPassword: (email: string) => Promise<void>;
  resetPassword: (password: string, resetToken?: string) => Promise<void>;
  verifyEmail: (token?: string) => Promise<{ verified: boolean; emailSent: boolean }>;
  addCompanyReview: (
    companyId: string,
    payload: { rating: number; projectTitle: string; comment: string }
  ) => Promise<void>;
  starPortfolioItem: (itemId: string) => Promise<void>;
  setPortfolioVisibility: (itemId: string, publiclyVisible: boolean) => Promise<void>;
  setOrgVerification: (
    orgId: string,
    verificationStatus: "VERIFIED" | "PENDING" | "REVOKED"
  ) => Promise<void>;
  setSkillVerified: (skillId: string, verified: boolean) => Promise<void>;
  setUserStatus: (userId: string, status: "ACTIVE" | "SUSPENDED") => Promise<void>;
  updateFreelancerProfile: (payload: {
    headline: string;
    bio: string;
    location: string;
    hourlyRate: number;
    availability: "AVAILABLE" | "LIMITED" | "BOOKED";
    githubHandle: string;
    websiteUrl: string;
    avatarUrl: string;
  }) => Promise<void>;
  addSkill: (payload: {
    name: string;
    proficiency: "INTERMEDIATE" | "ADVANCED" | "EXPERT";
    yearsExperience: number;
  }) => Promise<void>;
  removeSkill: (skillId: string) => Promise<void>;
  addPortfolioItem: (payload: {
    title: string;
    summary: string;
    coverImageUrl?: string;
    role: string;
    discipline: string;
    stack: string;
    repositoryUrl?: string;
    liveUrl?: string;
    metrics?: string;
  }) => Promise<void>;
  removePortfolioItem: (itemId: string) => Promise<void>;
  connectPayoutAccount: (payload: {
    provider: PaymentProvider;
    country?: string;
    currency?: string;
    recipientEmail?: string;
  }) => Promise<{ onboardingUrl?: string }>;
  syncPayoutAccounts: () => Promise<void>;
  registerHackathon: (
    hackathonId: string,
    payload: { teamName: string; trackChoice: string }
  ) => Promise<void>;
  submitHackathonEntry: (hackathonId: string, repoUrl: string) => Promise<void>;
  createHackathon: (payload: {
    title: string;
    track: string;
    prizePool: number;
    format: "REMOTE" | "HYBRID";
    summary: string;
    deliverableRequirements?: string[];
    judgingCriteria?: HackathonJudgingCriterion[];
  }) => Promise<HackathonEvent>;
  fundHackathon: (
    hackathonId: string,
    provider: PaymentProvider
  ) => Promise<CheckoutLaunchResult>;
  judgeHackathon: (
    hackathonId: string,
    scores: Record<string, Record<string, number>>
  ) => Promise<void>;
  retryHackathonPayout: (hackathonId: string) => Promise<void>;
}

const MarketplaceContext = createContext<MarketplaceContextValue | null>(null);

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function apiJson<T>(
  url: string,
  init?: RequestInit,
  token?: string | null
): Promise<T> {
  const retryDelays = [350, 850];
  let lastError: unknown;

  for (let attempt = 0; attempt <= retryDelays.length; attempt += 1) {
    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        "X-Requested-With": "XMLHttpRequest",
        ...((init?.headers as Record<string, string> | undefined) ?? {}),
      };
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }
      const res = await fetch(url, {
        ...init,
        credentials: "same-origin",
        headers,
      });

      if ((res.status === 502 || res.status === 503 || res.status === 504) && attempt < retryDelays.length) {
        await sleep(retryDelays[attempt]);
        continue;
      }

      const raw = await res.text();
      let json: Record<string, unknown> = {};
      if (raw) {
        try {
          json = JSON.parse(raw) as Record<string, unknown>;
        } catch {
          if (!res.ok) {
            throw new Error(`Server returned HTTP ${res.status}`);
          }
        }
      }

      if (!res.ok) {
        const msg = typeof json.message === "string" ? json.message : `Request failed (${res.status})`;
        throw new Error(msg);
      }
      return json as T;
    } catch (err) {
      lastError = err;
      const isNetworkDrop = err instanceof TypeError;
      if (isNetworkDrop && attempt < retryDelays.length) {
        await sleep(retryDelays[attempt]);
        continue;
      }
      throw err instanceof Error ? err : new Error("Network request failed");
    }
  }

  throw lastError instanceof Error ? lastError : new Error("Network request failed");
}

export function MarketplaceProvider({ children }: { children: React.ReactNode }) {
  const [data, setData] = useState<BootstrapResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const tokenRef = useRef<string | null>(null);

  const authedJson = useCallback(
    <T,>(url: string, init?: RequestInit) => apiJson<T>(url, init, tokenRef.current),
    []
  );

  const refresh = useCallback(async () => {
    try {
      const payload = await apiJson<BootstrapResponse>(
        "/api/marketplace/bootstrap",
        undefined,
        tokenRef.current
      );
      if (payload.authenticated && payload.sessionToken) {
        tokenRef.current = payload.sessionToken;
      } else if (!payload.authenticated) {
        tokenRef.current = null;
      }
      setData(payload);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load marketplace");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    if (!data?.authenticated || typeof window === "undefined") return;
    const sendPresence = () => {
      void apiJson("/api/auth/presence", { method: "POST" }, tokenRef.current).catch(() => {});
    };
    sendPresence();
    const intervalId = window.setInterval(sendPresence, 60_000);
    return () => window.clearInterval(intervalId);
  }, [data?.authenticated]);

  useEffect(() => {
    if (!data || !tokenRef.current || typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const paymentState = params.get("payment");
    const provider = params.get("provider");
    const paypalToken = params.get("token");
    const connectState = params.get("connect");

    if (
      paymentState === "success" &&
      provider === "PAYPAL"
    ) {
      const clearUrl = () => {
        window.history.replaceState(
          {},
          "",
          `${window.location.pathname}${window.location.hash}`
        );
      };
      if (provider === "PAYPAL" && paypalToken) {
        clearUrl();
        void authedJson("/api/payments/confirm", {
          method: "POST",
          body: JSON.stringify({ provider: "PAYPAL", orderId: paypalToken }),
        })
          .then(() => refresh())
          .catch(() => {});
      }
    } else if (connectState === "success") {
      window.history.replaceState(
        {},
        "",
        `${window.location.pathname}${window.location.hash}`
      );
      void authedJson("/api/payout-accounts/sync", { method: "POST" })
        .then(() => refresh())
        .catch(() => {});
    }
  }, [data, authedJson, refresh]);

  const login = async (email: string, password: string) => {
    const res = await apiJson<{ user: UserAccount; token: string }>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    });
    tokenRef.current = res.token ?? null;
    await refresh();
    trackAnalyticsEvent("login", { method: "email", user_role: res.user.role });
    return res.user;
  };

  const logout = async () => {
    try {
      await authedJson("/api/auth/logout", { method: "POST" });
    } catch {
      // Clear local session regardless of transient server error
    } finally {
      tokenRef.current = null;
      await refresh();
    }
  };

  const adminClaim = async (passcode: string) => {
    const res = await apiJson<{ user: UserAccount; token: string }>(
      "/api/auth/admin-claim",
      {
        method: "POST",
        body: JSON.stringify({ passcode }),
      }
    );
    tokenRef.current = res.token;
    await refresh();
    return res.user;
  };

  const adminLogin = async (passcode: string) => {
    const res = await apiJson<{ user: UserAccount; token: string }>(
      "/api/auth/admin-login",
      {
        method: "POST",
        body: JSON.stringify({ passcode }),
      }
    );
    tokenRef.current = res.token;
    await refresh();
    return res.user;
  };

  const adminLogout = async () => {
    try {
      await authedJson("/api/auth/admin-logout", { method: "POST" });
    } catch {
      // Clear local session regardless of transient server error
    } finally {
      tokenRef.current = null;
      await refresh();
    }
  };

  const register = async (payload: {
    firstName: string;
    lastName: string;
    email: string;
    role: UserRole;
    organizationName?: string;
    password: string;
  }) => {
    const res = await apiJson<{
      user: UserAccount;
      token: string;
      verificationEmailSent?: boolean;
    }>("/api/auth/register", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    tokenRef.current = res.token ?? null;
    await refresh();
    trackAnalyticsEvent("sign_up", { method: "email", user_role: res.user.role });
    return {
      user: res.user,
      emailVerificationSent: res.verificationEmailSent === true,
    };
  };

  const markNotificationsRead = async () => {
    await authedJson("/api/notifications/mark-read", { method: "POST" });
    await refresh();
  };

  const toggleBookmark = async (jobId: string) => {
    await authedJson("/api/bookmarks/toggle", {
      method: "POST",
      body: JSON.stringify({ jobId }),
    });
    await refresh();
  };

  const applyToJob = async (
    jobId: string,
    payload: { proposedRate: number; estimatedDays: number; coverNote: string }
  ) => {
    await authedJson(`/api/jobs/${encodeURIComponent(jobId)}/apply`, {
      method: "POST",
      body: JSON.stringify(payload),
    });
    trackAnalyticsEvent("application_submitted", { user_role: "FREELANCER" });
    await refresh();
  };

  const createJob = async (payload: Partial<JobListing>) => {
    const res = await authedJson<{ job: JobListing }>("/api/jobs", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    trackAnalyticsEvent("project_published", {
      user_role: res.job.ownerType === "COMPANY" ? "COMPANY" : "INDIVIDUAL_CLIENT",
      discipline: res.job.discipline,
    });
    await refresh();
    return res.job;
  };

  const updateJobStatus = async (jobId: string, status: JobListing["status"]) => {
    await authedJson(`/api/jobs/${encodeURIComponent(jobId)}/status`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    });
    await refresh();
  };

  const updateApplicationStatus = async (appId: string, status: ApplicationStatus) => {
    await authedJson(`/api/applications/${encodeURIComponent(appId)}/status`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    });
    if (status === "ACCEPTED") {
      trackAnalyticsEvent("freelancer_hired", { user_role: data?.currentUser?.role ?? "UNKNOWN" });
    }
    await refresh();
  };

  const confirmAgreement = async (agreementId: string, party: "CLIENT" | "FREELANCER") => {
    await authedJson(`/api/agreements/${encodeURIComponent(agreementId)}/confirm`, {
      method: "POST",
      body: JSON.stringify({ party }),
    });
    await refresh();
  };

  const payInstallment = async (
    agreementId: string,
    stage: "UPFRONT_40" | "COMPLETION_60",
    provider: PaymentProvider
  ): Promise<CheckoutLaunchResult> => {
    const returnPath =
      typeof window !== "undefined" ? window.location.pathname : "/company";
    const res = await authedJson<CheckoutLaunchResult>(
      `/api/agreements/${encodeURIComponent(agreementId)}/checkout`,
      {
        method: "POST",
        body: JSON.stringify({ stage, provider, returnPath }),
      }
    );
    await refresh();
    return {
      mode: res.mode || "SANDBOX",
      checkoutUrl: res.checkoutUrl,
      referenceId: res.referenceId,
    };
  };

  const confirmGatewayPayment = async (payload: {
    provider: PaymentProvider;
    sessionId?: string;
    orderId?: string;
  }): Promise<{ referenceId: string }> => {
    const res = await authedJson<{ referenceId: string }>("/api/payments/confirm", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    await refresh();
    return { referenceId: res.referenceId };
  };

  const submitDelivery = async (
    agreementId: string,
    payload: { message: string; artifactUrl: string }
  ) => {
    await authedJson(`/api/agreements/${encodeURIComponent(agreementId)}/deliver`, {
      method: "POST",
      body: JSON.stringify(payload),
    });
    await refresh();
  };

  const reviewDelivery = async (
    agreementId: string,
    payload: { decision: "APPROVED" | "REVISION_REQUESTED"; reviewNotes?: string }
  ) => {
    await authedJson(`/api/agreements/${encodeURIComponent(agreementId)}/review`, {
      method: "POST",
      body: JSON.stringify(payload),
    });
    await refresh();
  };

  const openDispute = async (
    agreementId: string,
    payload: {
      reason: string;
      requestedAction: "REFUND" | "RELEASE_PAYOUT" | "PARTIAL_SPLIT";
      evidenceUrl?: string;
    }
  ) => {
    await authedJson(`/api/agreements/${encodeURIComponent(agreementId)}/disputes`, {
      method: "POST",
      body: JSON.stringify(payload),
    });
    await refresh();
  };

  const addDisputeMessage = async (
    disputeId: string,
    payload: { message: string; evidenceUrl?: string }
  ) => {
    await authedJson(`/api/admin/disputes/${encodeURIComponent(disputeId)}/message`, {
      method: "POST",
      body: JSON.stringify(payload),
    });
    await refresh();
  };

  const resolveDispute = async (
    disputeId: string,
    payload: {
      decision: "RESOLVED_RELEASE" | "RESOLVED_REFUND" | "REJECTED";
      resolutionNotes?: string;
    }
  ) => {
    await authedJson(`/api/admin/disputes/${encodeURIComponent(disputeId)}/resolve`, {
      method: "POST",
      body: JSON.stringify(payload),
    });
    await refresh();
  };

  const retryPayout = async (agreementId: string) => {
    await authedJson(`/api/admin/agreements/${encodeURIComponent(agreementId)}/retry-payout`, {
      method: "POST",
    });
    await refresh();
  };

  const updatePlatformSettings = async (patch: Partial<PlatformSettings>) => {
    await authedJson("/api/admin/settings", {
      method: "PATCH",
      body: JSON.stringify(patch),
    });
    await refresh();
  };

  const forgotPassword = async (email: string) => {
    await authedJson("/api/auth/forgot-password", {
      method: "POST",
      body: JSON.stringify({ email }),
    });
    await refresh();
  };

  const resetPassword = async (password: string, resetToken?: string) => {
    await authedJson("/api/auth/reset-password", {
      method: "POST",
      body: JSON.stringify({ password, resetToken }),
    });
    await refresh();
  };

  const verifyEmail = async (token?: string) => {
    const result = await authedJson<{
      token?: string;
      user?: UserAccount;
      verificationEmailSent?: boolean;
    }>("/api/auth/verify-email", {
      method: "POST",
      body: JSON.stringify({ token }),
    });
    if (result.token) tokenRef.current = result.token;
    await refresh();
    return {
      verified: result.user?.emailVerified === true,
      emailSent: result.verificationEmailSent === true,
    };
  };

  const addCompanyReview = async (
    companyId: string,
    payload: { rating: number; projectTitle: string; comment: string }
  ) => {
    await authedJson(`/api/companies/${encodeURIComponent(companyId)}/reviews`, {
      method: "POST",
      body: JSON.stringify(payload),
    });
    await refresh();
  };

  const starPortfolioItem = async (itemId: string) => {
    await authedJson(`/api/portfolio/${encodeURIComponent(itemId)}/star`, {
      method: "POST",
    });
    await refresh();
  };

  const setPortfolioVisibility = async (itemId: string, publiclyVisible: boolean) => {
    await authedJson(`/api/admin/portfolio/${encodeURIComponent(itemId)}/visibility`, {
      method: "PATCH",
      body: JSON.stringify({ publiclyVisible }),
    });
    await refresh();
  };

  const setOrgVerification = async (
    orgId: string,
    verificationStatus: "VERIFIED" | "PENDING" | "REVOKED"
  ) => {
    await authedJson(`/api/admin/organizations/${encodeURIComponent(orgId)}/verification`, {
      method: "PATCH",
      body: JSON.stringify({ verificationStatus }),
    });
    await refresh();
  };

  const setSkillVerified = async (skillId: string, verified: boolean) => {
    await authedJson(`/api/admin/skills/${encodeURIComponent(skillId)}/verify`, {
      method: "PATCH",
      body: JSON.stringify({ verified }),
    });
    await refresh();
  };

  const setUserStatus = async (userId: string, status: "ACTIVE" | "SUSPENDED") => {
    await authedJson(`/api/admin/users/${encodeURIComponent(userId)}/status`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    });
    await refresh();
  };

  const updateFreelancerProfile = async (payload: {
    headline: string;
    bio: string;
    location: string;
    hourlyRate: number;
    availability: "AVAILABLE" | "LIMITED" | "BOOKED";
    githubHandle: string;
    websiteUrl: string;
    avatarUrl: string;
  }) => {
    await authedJson("/api/freelancer/profile", {
      method: "PUT",
      body: JSON.stringify(payload),
    });
    await refresh();
  };

  const addSkill = async (payload: {
    name: string;
    proficiency: "INTERMEDIATE" | "ADVANCED" | "EXPERT";
    yearsExperience: number;
  }) => {
    await authedJson("/api/freelancer/skills", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    await refresh();
  };

  const removeSkill = async (skillId: string) => {
    await authedJson(`/api/freelancer/skills/${encodeURIComponent(skillId)}`, {
      method: "DELETE",
    });
    await refresh();
  };

  const addPortfolioItem = async (payload: {
    title: string;
    summary: string;
    coverImageUrl?: string;
    role: string;
    discipline: string;
    stack: string;
    repositoryUrl?: string;
    liveUrl?: string;
    metrics?: string;
  }) => {
    await authedJson("/api/freelancer/portfolio", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    await refresh();
  };

  const removePortfolioItem = async (itemId: string) => {
    await authedJson(`/api/freelancer/portfolio/${encodeURIComponent(itemId)}`, {
      method: "DELETE",
    });
    await refresh();
  };

  const connectPayoutAccount = async (payload: {
    provider: PaymentProvider;
    country?: string;
    currency?: string;
    recipientEmail?: string;
  }): Promise<{ onboardingUrl?: string }> => {
    const res = await authedJson<{ onboardingUrl?: string }>("/api/payout-accounts", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    await refresh();
    return { onboardingUrl: res.onboardingUrl };
  };

  const syncPayoutAccounts = async () => {
    await authedJson("/api/payout-accounts/sync", { method: "POST" });
    await refresh();
  };

  const registerHackathon = async (
    hackathonId: string,
    payload: { teamName: string; trackChoice: string }
  ) => {
    await authedJson(`/api/hackathons/${encodeURIComponent(hackathonId)}/register`, {
      method: "POST",
      body: JSON.stringify(payload),
    });
    await refresh();
  };

  const submitHackathonEntry = async (hackathonId: string, repoUrl: string) => {
    await authedJson(`/api/hackathons/${encodeURIComponent(hackathonId)}/submit`, {
      method: "POST",
      body: JSON.stringify({ repoUrl }),
    });
    await refresh();
  };

  const createHackathon = async (payload: {
    title: string;
    track: string;
    prizePool: number;
    format: "REMOTE" | "HYBRID";
    summary: string;
    deliverableRequirements?: string[];
    judgingCriteria?: HackathonJudgingCriterion[];
  }) => {
    const res = await authedJson<{ hackathon: HackathonEvent }>("/api/hackathons", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    await refresh();
    return res.hackathon;
  };

  const fundHackathon = async (
    hackathonId: string,
    provider: PaymentProvider
  ): Promise<CheckoutLaunchResult> => {
    const returnPath =
      typeof window !== "undefined" ? window.location.pathname : "/company";
    const res = await authedJson<CheckoutLaunchResult>(
      `/api/hackathons/${encodeURIComponent(hackathonId)}/fund`,
      {
        method: "POST",
        body: JSON.stringify({ provider, returnPath }),
      }
    );
    await refresh();
    return {
      mode: res.mode || "SANDBOX",
      checkoutUrl: res.checkoutUrl,
      referenceId: res.referenceId,
    };
  };

  const judgeHackathon = async (
    hackathonId: string,
    scores: Record<string, Record<string, number>>
  ) => {
    await authedJson(`/api/hackathons/${encodeURIComponent(hackathonId)}/judge`, {
      method: "POST",
      body: JSON.stringify({ scores }),
    });
    await refresh();
  };

  const retryHackathonPayout = async (hackathonId: string) => {
    await authedJson(
      `/api/admin/hackathons/${encodeURIComponent(hackathonId)}/retry-payout`,
      { method: "POST" }
    );
    await refresh();
  };

  return (
    <MarketplaceContext.Provider
      value={{
        data,
        loading,
        error,
        refresh,
        login,
        logout,
        adminClaim,
        adminLogin,
        adminLogout,
        register,
        markNotificationsRead,
        toggleBookmark,
        applyToJob,
        createJob,
        updateJobStatus,
        updateApplicationStatus,
        confirmAgreement,
        payInstallment,
        confirmGatewayPayment,
        submitDelivery,
        reviewDelivery,
        openDispute,
        addDisputeMessage,
        resolveDispute,
        retryPayout,
        updatePlatformSettings,
        forgotPassword,
        resetPassword,
        verifyEmail,
        addCompanyReview,
        starPortfolioItem,
        setPortfolioVisibility,
        setOrgVerification,
        setSkillVerified,
        setUserStatus,
        updateFreelancerProfile,
        addSkill,
        removeSkill,
        addPortfolioItem,
        removePortfolioItem,
        connectPayoutAccount,
        syncPayoutAccounts,
        registerHackathon,
        submitHackathonEntry,
        createHackathon,
        fundHackathon,
        judgeHackathon,
        retryHackathonPayout,
      }}
    >
      {children}
    </MarketplaceContext.Provider>
  );
}

export function useMarketplace() {
  const ctx = useContext(MarketplaceContext);
  if (!ctx) {
    throw new Error("useMarketplace must be used inside MarketplaceProvider");
  }
  return ctx;
}
