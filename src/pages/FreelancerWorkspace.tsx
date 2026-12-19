import React, { useEffect, useMemo, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { AlertTriangle, CheckCircle2, ExternalLink, Plus, Trash2 } from "lucide-react";
import WorkspaceShell from "../components/WorkspaceShell";
import SafeImage from "../components/SafeImage";
import DisputeModal from "../components/DisputeModal";
import { useMarketplace } from "../context/MarketplaceContext";
import type { ProjectAgreement } from "../shared/types";
import { safeExternalHref } from "../utils/url";

function computeCompleteness(profile: {
  headline: string;
  bio: string;
  location: string;
  hourlyRate: number;
  githubHandle: string;
  websiteUrl: string;
  skills: unknown[];
  portfolio: unknown[];
}, avatarUrl = "") {
  let score = 20;
  if (profile.headline.trim()) score += 15;
  if (profile.bio.trim().length > 20) score += 15;
  if (profile.location.trim()) score += 10;
  if (profile.hourlyRate > 0) score += 10;
  if (profile.githubHandle.trim()) score += 10;
  if (profile.skills.length >= 3) score += 10;
  if (profile.portfolio.length >= 1) score += 10;
  if (profile.websiteUrl.trim()) score += 5;
  if (avatarUrl.trim()) score += 5;
  return Math.min(100, score);
}

export default function FreelancerWorkspace() {
  const location = useLocation();
  const {
    data,
    updateFreelancerProfile,
    addSkill,
    removeSkill,
    addPortfolioItem,
    removePortfolioItem,
    confirmAgreement,
    submitDelivery,
    connectPayoutAccount,
    syncPayoutAccounts,
    toggleBookmark,
    openDispute,
  } = useMarketplace();
  const [disputeTarget, setDisputeTarget] = useState<ProjectAgreement | null>(null);
  const [stripeOnboardingUrl, setStripeOnboardingUrl] = useState("");
  const [payoneerOnboardingUrl, setPayoneerOnboardingUrl] = useState("");

  const path = location.pathname;
  const profile = data?.freelancerProfile;
  const currentUser = data?.currentUser;

  const [headline, setHeadline] = useState(profile?.headline ?? "");
  const [bio, setBio] = useState(profile?.bio ?? "");
  const [loc, setLoc] = useState(profile?.location ?? "");
  const [hourlyRate, setHourlyRate] = useState(String(profile?.hourlyRate ?? 115));
  const [availability, setAvailability] = useState<"AVAILABLE" | "LIMITED" | "BOOKED">(
    profile?.availability ?? "AVAILABLE"
  );
  const [githubHandle, setGithubHandle] = useState(profile?.githubHandle ?? "");
  const [websiteUrl, setWebsiteUrl] = useState(profile?.websiteUrl ?? "");
  const [avatarUrl, setAvatarUrl] = useState(currentUser?.avatarUrl ?? "");

  const [skillName, setSkillName] = useState("");
  const [skillProf, setSkillProf] = useState<"INTERMEDIATE" | "ADVANCED" | "EXPERT">("ADVANCED");
  const [skillYears, setSkillYears] = useState("4");

  const [portTitle, setPortTitle] = useState("");
  const [portSummary, setPortSummary] = useState("");
  const [portRole, setPortRole] = useState("Lead Engineer");
  const [portDiscipline, setPortDiscipline] = useState("Full-Stack Engineering");
  const [portStack, setPortStack] = useState("TypeScript, React, Node.js");
  const [portRepo, setPortRepo] = useState("");
  const [portMetrics, setPortMetrics] = useState("");

  const [deliveryMessages, setDeliveryMessages] = useState<Record<string, string>>({});
  const [deliveryUrls, setDeliveryUrls] = useState<Record<string, string>>({});

  const [stripeCountry, setStripeCountry] = useState("DE");
  const [stripeCurrency, setStripeCurrency] = useState("USD");
  const [paypalEmail, setPaypalEmail] = useState(currentUser?.email ?? "");
  const [payoneerEmail, setPayoneerEmail] = useState(currentUser?.email ?? "");

  useEffect(() => {
    if (profile) {
      setHeadline(profile.headline ?? "");
      setBio(profile.bio ?? "");
      setLoc(profile.location ?? "");
      setHourlyRate(String(profile.hourlyRate ?? 95));
      setAvailability(profile.availability ?? "AVAILABLE");
      setGithubHandle(profile.githubHandle ?? "");
      setWebsiteUrl(profile.websiteUrl ?? "");
    }
    setAvatarUrl(currentUser?.avatarUrl ?? "");
  }, [profile, currentUser?.avatarUrl]);

  useEffect(() => {
    if (currentUser?.email) {
      setPaypalEmail((prev) => prev || currentUser.email);
      setPayoneerEmail((prev) => prev || currentUser.email);
    }
  }, [currentUser?.email]);

  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const navItems = [
    { label: "Overview", to: "/dashboard", active: path === "/dashboard" },
    { label: "Profile & Skills", to: "/dashboard/profile", active: path === "/dashboard/profile" },
    { label: "Portfolio", to: "/dashboard/portfolio", active: path === "/dashboard/portfolio" },
    { label: "Discover Jobs", to: "/dashboard/jobs", active: path === "/dashboard/jobs" },
    { label: "Applications", to: "/dashboard/applications", active: path === "/dashboard/applications" },
    { label: "Active Projects", to: "/dashboard/projects", active: path === "/dashboard/projects" },
    { label: "Payout Settings", to: "/settings/payouts", active: path === "/settings/payouts" },
  ];

  const activeNav = navItems.find((n) => n.active) ?? navItems[0];

  const completeness = useMemo(
    () =>
      profile
        ? computeCompleteness(profile, currentUser?.avatarUrl ?? "")
        : 0,
    [profile, currentUser?.avatarUrl]
  );

  const myApps = data?.applications ?? [];
  const myAgreements = data?.agreements ?? [];
  const totalGrossPipeline = myAgreements.reduce((sum, a) => sum + a.freelancerGrossAmount, 0);

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setNotice("");
    setError("");
    try {
      await updateFreelancerProfile({
        headline,
        bio,
        location: loc,
        hourlyRate: Number(hourlyRate) || 100,
        availability,
        githubHandle,
        websiteUrl,
        avatarUrl,
      });
      setNotice("Profile updated.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update profile");
    } finally {
      setBusy(false);
    }
  }

  async function handleAddSkill(e: React.FormEvent) {
    e.preventDefault();
    if (!skillName.trim()) return;
    setBusy(true);
    setError("");
    try {
      await addSkill({
        name: skillName,
        proficiency: skillProf,
        yearsExperience: Number(skillYears) || 3,
      });
      setSkillName("");
      setNotice("Skill added.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add skill");
    } finally {
      setBusy(false);
    }
  }

  async function handleAddPortfolio(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await addPortfolioItem({
        title: portTitle,
        summary: portSummary,
        role: portRole,
        discipline: portDiscipline,
        stack: portStack,
        repositoryUrl: portRepo,
        metrics: portMetrics,
      });
      setPortTitle("");
      setPortSummary("");
      setPortRepo("");
      setPortMetrics("");
      setNotice("Portfolio build published to /repositories.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not publish portfolio item");
    } finally {
      setBusy(false);
    }
  }

  async function handleDeliver(e: React.FormEvent, agreementId: string) {
    e.preventDefault();
    const message = deliveryMessages[agreementId] ?? "";
    const artifactUrl =
      deliveryUrls[agreementId] || "https://github.com/vellian-arch/zentrix";
    if (!message.trim()) return;
    setBusy(true);
    setError("");
    try {
      await submitDelivery(agreementId, { message, artifactUrl });
      setDeliveryMessages((prev) => ({ ...prev, [agreementId]: "" }));
      setNotice("Deliverable submitted for client review.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not submit deliverable");
    } finally {
      setBusy(false);
    }
  }

  return (
    <WorkspaceShell
      workspace="Freelancer"
      breadcrumb={activeNav.label}
      navItems={navItems}
    >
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
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* OVERVIEW */}
      {path === "/dashboard" && (
        <div className="space-y-8">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="font-display text-2xl font-bold text-[#1C2459]">
                Freelancer Command Center
              </h1>
              <p className="mt-1 text-sm text-[#59617F]">
                Track proposals, active milestone agreements, and payout readiness.
              </p>
            </div>
            <Link
              to="/dashboard/projects"
              className="rounded-lg bg-[#1C2459] px-4 py-2.5 text-xs font-semibold text-white"
            >
              Manage Active Projects
            </Link>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-[#DCE5F5] bg-white p-5">
              <p className="text-xs font-medium text-[#59617F]">Active Agreements</p>
              <p className="mt-2 font-mono text-3xl font-bold tabular-nums text-[#1C2459]">
                {myAgreements.length}
              </p>
              <p className="mt-1 text-xs text-[#59617F]">40/60 scheduled contracts</p>
            </div>
            <div className="rounded-xl border border-[#DCE5F5] bg-white p-5">
              <p className="text-xs font-medium text-[#59617F]">Applications</p>
              <p className="mt-2 font-mono text-3xl font-bold tabular-nums text-[#1C2459]">
                {myApps.length}
              </p>
              <p className="mt-1 text-xs text-[#59617F]">
                {myApps.filter((a) => a.status === "ACCEPTED").length} accepted
              </p>
            </div>
            <div className="rounded-xl border border-[#DCE5F5] bg-white p-5">
              <p className="text-xs font-medium text-[#59617F]">Contracted Pipeline</p>
              <p className="mt-2 font-mono text-3xl font-bold tabular-nums text-[#1C2459]">
                ${totalGrossPipeline.toLocaleString()}
              </p>
              <p className="mt-1 text-xs text-[#59617F]">Across active escrow agreements</p>
            </div>
            <div className="rounded-xl border border-[#DCE5F5] bg-white p-5">
              <p className="text-xs font-medium text-[#59617F]">Profile Completeness</p>
              <p className="mt-2 font-mono text-3xl font-bold tabular-nums text-[#6757C8]">
                {completeness}%
              </p>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[#F4F7FF]">
                <div
                  className="h-full rounded-full bg-[#6757C8]"
                  style={{ width: `${completeness}%` }}
                />
              </div>
            </div>
          </div>

          {/* Active Projects Snapshot */}
          <div className="rounded-xl border border-[#DCE5F5] bg-white p-6">
            <div className="flex items-center justify-between gap-4 border-b border-[#DCE5F5] pb-4">
              <h2 className="font-display text-lg font-bold text-[#1C2459]">
                Active Contracts & Delivery Status
              </h2>
              <Link
                to="/dashboard/projects"
                className="text-xs font-semibold text-[#6757C8] hover:underline"
              >
                Open delivery workspace →
              </Link>
            </div>
            <div className="divide-y divide-[#DCE5F5]">
              {myAgreements.length === 0 ? (
                <div className="py-8 text-center">
                  <p className="text-sm font-semibold text-[#1C2459]">
                    No active contracts yet
                  </p>
                  <p className="mt-1 text-xs text-[#59617F]">
                    Browse open engineering roles and submit a milestone proposal to start a contract.
                  </p>
                  <Link
                    to="/jobs"
                    className="mt-4 inline-flex rounded-lg bg-[#1C2459] px-4 py-2 text-xs font-semibold text-[#D8F04A]"
                  >
                    Browse Open Opportunities
                  </Link>
                </div>
              ) : (
                myAgreements.map((agr) => (
                  <div
                    key={agr.id}
                    className="flex flex-wrap items-center justify-between gap-4 py-4"
                  >
                    <div>
                      <p className="font-semibold text-[#1C2459]">{agr.jobTitle}</p>
                      <p className="mt-0.5 text-xs text-[#59617F]">
                        {agr.ownerName} · Delivery: {agr.deliveryStatus.replaceAll("_", " ")}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="font-mono text-sm font-semibold tabular-nums text-[#1C2459]">
                        ${agr.freelancerGrossAmount.toLocaleString()} payable after approval
                      </p>
                      <p className="text-xs text-[#59617F]">
                        {agr.installments[0]?.paidAt ? "ZENTRIX's 40% commission received" : "ZENTRIX commission awaiting client payment"}
                      </p>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* PROFILE & SKILLS */}
      {path === "/dashboard/profile" && profile && (
        <div className="grid gap-8 lg:grid-cols-[1.2fr_0.8fr]">
          <form
            onSubmit={saveProfile}
            className="space-y-4 rounded-xl border border-[#DCE5F5] bg-white p-6"
          >
            <div className="flex items-center gap-4 border-b border-[#DCE5F5] pb-4">
              {currentUser?.avatarUrl ? (
                <SafeImage
                  src={currentUser.avatarUrl}
                  alt={`${currentUser.firstName} ${currentUser.lastName}`}
                  className="h-14 w-14 rounded-full object-cover border border-[#DCE5F5]"
                />
              ) : (
                <div className="flex h-14 w-14 items-center justify-center rounded-full border border-[#DCE5F5] bg-[#1C2459] font-display text-base font-bold text-[#D8F04A]">
                  {currentUser?.firstName?.charAt(0)}
                  {currentUser?.lastName?.charAt(0)}
                </div>
              )}
              <div>
                <h1 className="font-display text-xl font-bold text-[#1C2459]">
                  {currentUser?.firstName} {currentUser?.lastName}
                </h1>
                <p className="text-xs text-[#59617F]">
                  Profile completeness: <span className="font-mono font-semibold tabular-nums">{completeness}%</span>
                </p>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#1C2459]">
                Profile Photo URL
              </label>
              <input
                type="url"
                value={avatarUrl}
                onChange={(e) => setAvatarUrl(e.target.value)}
                placeholder="https://example.com/your-photo.jpg"
                className="mt-1.5 h-10 w-full rounded-lg border border-[#DCE5F5] px-3 text-sm"
              />
              <p className="mt-1 text-[11px] text-[#59617F]">
                Use a public HTTPS image link. It will appear on your profile and proposals.
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#1C2459]">
                Professional Headline
              </label>
              <input
                type="text"
                value={headline}
                onChange={(e) => setHeadline(e.target.value)}
                className="mt-1.5 h-10 w-full rounded-lg border border-[#DCE5F5] px-3 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#1C2459]">
                Technical Bio
              </label>
              <textarea
                rows={4}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-[#DCE5F5] p-3 text-sm"
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label className="block text-xs font-semibold text-[#1C2459]">
                  Location
                </label>
                <input
                  type="text"
                  value={loc}
                  onChange={(e) => setLoc(e.target.value)}
                  className="mt-1.5 h-10 w-full rounded-lg border border-[#DCE5F5] px-3 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#1C2459]">
                  Hourly Rate (USD)
                </label>
                <input
                  type="number"
                  value={hourlyRate}
                  onChange={(e) => setHourlyRate(e.target.value)}
                  className="mt-1.5 h-10 w-full rounded-lg border border-[#DCE5F5] px-3 font-mono text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#1C2459]">
                  Availability
                </label>
                <select
                  value={availability}
                  onChange={(e) =>
                    setAvailability(e.target.value as "AVAILABLE" | "LIMITED" | "BOOKED")
                  }
                  className="mt-1.5 h-10 w-full rounded-lg border border-[#DCE5F5] bg-white px-3 text-sm"
                >
                  <option value="AVAILABLE">Available</option>
                  <option value="LIMITED">Limited</option>
                  <option value="BOOKED">Booked</option>
                </select>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-[#1C2459]">
                  GitHub Handle
                </label>
                <input
                  type="text"
                  value={githubHandle}
                  onChange={(e) => setGithubHandle(e.target.value)}
                  className="mt-1.5 h-10 w-full rounded-lg border border-[#DCE5F5] px-3 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#1C2459]">
                  Personal Website
                </label>
                <input
                  type="url"
                  value={websiteUrl}
                  onChange={(e) => setWebsiteUrl(e.target.value)}
                  className="mt-1.5 h-10 w-full rounded-lg border border-[#DCE5F5] px-3 text-sm"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bg-[#1C2459] px-5 py-2.5 text-sm font-semibold text-white"
            >
              Save Profile
            </button>
          </form>

          {/* Skills Manager */}
          <div className="h-fit rounded-xl border border-[#DCE5F5] bg-white p-6">
            <h2 className="font-display text-lg font-bold text-[#1C2459]">
              Verified Skills
            </h2>
            <div className="mt-4 divide-y divide-[#DCE5F5]">
              {profile.skills.map((sk) => (
                <div
                  key={sk.id}
                  className="flex items-center justify-between gap-2 py-2.5 text-sm"
                >
                  <div>
                    <p className="font-semibold text-[#1C2459]">
                      {sk.name}{" "}
                      {sk.verified && (
                        <span className="ml-1 text-xs font-normal text-[#16A34A]">
                          · Verified
                        </span>
                      )}
                    </p>
                    <p className="text-xs text-[#59617F] tabular-nums">
                      {sk.proficiency.toLowerCase()} · {sk.yearsExperience} yrs
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-label={`Remove ${sk.name}`}
                    onClick={() => void removeSkill(sk.id)}
                    className="rounded p-1.5 text-[#59617F] hover:text-[#DC2626]"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>

            <form onSubmit={handleAddSkill} className="mt-5 space-y-3 border-t border-[#DCE5F5] pt-4">
              <p className="text-xs font-semibold text-[#1C2459]">Add Technical Skill</p>
              <input
                type="text"
                required
                value={skillName}
                onChange={(e) => setSkillName(e.target.value)}
                placeholder="e.g., Kubernetes"
                className="h-9 w-full rounded-lg border border-[#DCE5F5] px-3 text-sm"
              />
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={skillProf}
                  onChange={(e) =>
                    setSkillProf(
                      e.target.value as "INTERMEDIATE" | "ADVANCED" | "EXPERT"
                    )
                  }
                  className="h-9 rounded-lg border border-[#DCE5F5] bg-white px-2 text-xs"
                >
                  <option value="INTERMEDIATE">Intermediate</option>
                  <option value="ADVANCED">Advanced</option>
                  <option value="EXPERT">Expert</option>
                </select>
                <input
                  type="number"
                  min={1}
                  max={25}
                  value={skillYears}
                  onChange={(e) => setSkillYears(e.target.value)}
                  placeholder="Years"
                  className="h-9 rounded-lg border border-[#DCE5F5] px-3 font-mono text-xs tabular-nums"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#6757C8] py-2 text-xs font-semibold text-white"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add Skill</span>
              </button>
            </form>
          </div>
        </div>
      )}

      {/* PORTFOLIO */}
      {path === "/dashboard/portfolio" && profile && (
        <div className="grid gap-8 lg:grid-cols-[0.9fr_1.1fr]">
          <form
            onSubmit={handleAddPortfolio}
            className="h-fit space-y-3.5 rounded-xl border border-[#DCE5F5] bg-white p-6"
          >
            <h1 className="font-display text-xl font-bold text-[#1C2459]">
              Publish Portfolio Project
            </h1>
            <p className="text-xs text-[#59617F]">
              Projects added here also appear in the public Developer Projects showcase.
            </p>
            <input
              type="text"
              required
              value={portTitle}
              onChange={(e) => setPortTitle(e.target.value)}
              placeholder="Project title"
              className="h-10 w-full rounded-lg border border-[#DCE5F5] px-3 text-sm"
            />
            <textarea
              rows={3}
              required
              value={portSummary}
              onChange={(e) => setPortSummary(e.target.value)}
              placeholder="Architecture & delivery summary..."
              className="w-full rounded-lg border border-[#DCE5F5] p-3 text-sm"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={portRole}
                onChange={(e) => setPortRole(e.target.value)}
                placeholder="Role"
                className="h-10 rounded-lg border border-[#DCE5F5] px-3 text-sm"
              />
              <input
                type="text"
                value={portDiscipline}
                onChange={(e) => setPortDiscipline(e.target.value)}
                placeholder="Discipline"
                className="h-10 rounded-lg border border-[#DCE5F5] px-3 text-sm"
              />
            </div>
            <input
              type="text"
              value={portStack}
              onChange={(e) => setPortStack(e.target.value)}
              placeholder="Comma-separated stack (TypeScript, React...)"
              className="h-10 w-full rounded-lg border border-[#DCE5F5] px-3 text-sm"
            />
            <input
              type="url"
              value={portRepo}
              onChange={(e) => setPortRepo(e.target.value)}
              placeholder="https://github.com/..."
              className="h-10 w-full rounded-lg border border-[#DCE5F5] px-3 text-sm"
            />
            <input
              type="text"
              value={portMetrics}
              onChange={(e) => setPortMetrics(e.target.value)}
              placeholder="Measured outcome (e.g., Cut p95 latency by 40%)"
              className="h-10 w-full rounded-lg border border-[#DCE5F5] px-3 text-sm"
            />
            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-lg bg-[#6757C8] py-2.5 text-sm font-semibold text-white"
            >
              Add to Portfolio
            </button>
          </form>

          <div className="space-y-4">
            {profile.portfolio.map((item) => (
              <div
                key={item.id}
                className="rounded-xl border border-[#DCE5F5] bg-white p-6"
              >
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <p className="text-xs font-semibold text-[#6757C8]">
                      {item.discipline} · {item.role}
                    </p>
                    <h2 className="mt-1 font-display text-lg font-bold text-[#1C2459]">
                      {item.title}
                    </h2>
                  </div>
                  <button
                    type="button"
                    aria-label={`Delete ${item.title}`}
                    onClick={() => void removePortfolioItem(item.id)}
                    className="rounded p-1.5 text-[#59617F] hover:text-[#DC2626]"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
                <p className="mt-2 text-sm text-[#59617F]">{item.summary}</p>
                <p className="mt-3 text-xs text-[#59617F]">{item.stack.join(" · ")}</p>
                {safeExternalHref(item.repositoryUrl) && (
                  <a
                    href={safeExternalHref(item.repositoryUrl)!}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-[#6757C8] hover:underline"
                  >
                    <span>Source repository</span>
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* DISCOVER JOBS */}
      {path === "/dashboard/jobs" && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h1 className="font-display text-2xl font-bold text-[#1C2459]">
              Recommended & Saved Opportunities
            </h1>
            <Link to="/jobs" className="text-xs font-semibold text-[#6757C8] hover:underline">
              Open full marketplace →
            </Link>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            {(data?.jobs ?? [])
              .filter((j) => j.status === "PUBLISHED")
              .map((job) => {
                const isSaved = data?.bookmarks.includes(job.id);
                return (
                  <div
                    key={job.id}
                    className="flex flex-col justify-between rounded-xl border border-[#DCE5F5] bg-white p-6"
                  >
                    <div>
                      <div className="flex items-center justify-between text-xs text-[#59617F]">
                        <span className="font-semibold text-[#1C2459]">
                          {job.organizationName || job.clientName}
                        </span>
                        <button
                          type="button"
                          onClick={() => void toggleBookmark(job.id)}
                          className="font-semibold text-[#6757C8]"
                        >
                          {isSaved ? "Saved" : "Save"}
                        </button>
                      </div>
                      <h2 className="mt-2 font-display text-lg font-bold text-[#1C2459]">
                        {job.title}
                      </h2>
                      <p className="mt-2 text-sm text-[#59617F]">{job.summary}</p>
                    </div>
                    <div className="mt-5 flex items-center justify-between border-t border-[#DCE5F5] pt-4">
                      <span className="font-mono text-xs font-semibold tabular-nums text-[#1C2459]">
                        ${job.minimumBudget.toLocaleString()} - ${job.maximumBudget.toLocaleString()}
                      </span>
                      <Link
                        to={`/jobs/${job.id}`}
                        className="rounded-lg bg-[#1C2459] px-3.5 py-2 text-xs font-semibold text-white"
                      >
                        Submit Proposal
                      </Link>
                    </div>
                  </div>
                );
              })}
          </div>
        </div>
      )}

      {/* APPLICATIONS */}
      {path === "/dashboard/applications" && (
        <div className="rounded-xl border border-[#DCE5F5] bg-white p-6">
          <h1 className="font-display text-xl font-bold text-[#1C2459]">
            Submitted Applications
          </h1>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[#DCE5F5] text-xs text-[#59617F]">
                  <th className="py-3 pr-4">Role</th>
                  <th className="py-3 pr-4">Client / Organization</th>
                  <th className="py-3 pr-4">Expected Payout</th>
                  <th className="py-3 pr-4">Timeline</th>
                  <th className="py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DCE5F5]">
                {myApps.map((app) => (
                  <tr key={app.id}>
                    <td className="py-3.5 pr-4 font-semibold text-[#1C2459]">
                      <Link to={`/jobs/${app.jobId}`} className="hover:text-[#6757C8]">
                        {app.jobTitle}
                      </Link>
                    </td>
                    <td className="py-3.5 pr-4 text-[#59617F]">{app.ownerName}</td>
                    <td className="py-3.5 pr-4 font-mono tabular-nums text-[#1C2459]">
                      ${app.proposedRate.toLocaleString()} {app.currency}
                    </td>
                    <td className="py-3.5 pr-4 font-mono tabular-nums text-[#59617F]">
                      {app.estimatedDays}d
                    </td>
                    <td className="py-3.5 text-xs font-semibold">
                      <span
                        className={
                          app.status === "ACCEPTED"
                            ? "text-[#16A34A]"
                            : app.status === "REJECTED"
                              ? "text-[#DC2626]"
                              : "text-[#6757C8]"
                        }
                      >
                        {app.status.replaceAll("_", " ")}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ACTIVE PROJECTS & DELIVERIES */}
      {path === "/dashboard/projects" && (
        <div className="space-y-6">
          <div>
            <h1 className="font-display text-2xl font-bold text-[#1C2459]">
              Active Projects & Deliverable Submissions
            </h1>
            <p className="mt-1 text-sm text-[#59617F]">
              Confirm agreement terms, track project funding status, and submit versioned deliverables.
            </p>
          </div>

          {myAgreements.map((agr) => {
            const upfront = agr.installments.find((i) => i.stage === "UPFRONT_40");
            const completion = agr.installments.find((i) => i.stage === "COMPLETION_60");
            return (
              <section
                key={agr.id}
                className="rounded-2xl border border-[#DCE5F5] bg-white p-6 sm:p-7"
              >
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#DCE5F5] pb-5">
                  <div>
                    <p className="text-xs font-semibold text-[#6757C8]">
                      {agr.ownerName} · {agr.status.replaceAll("_", " ")}
                    </p>
                    <h2 className="mt-1 font-display text-xl font-bold text-[#1C2459]">
                      {agr.jobTitle}
                    </h2>
                    <p className="mt-1 font-mono text-xs tabular-nums text-[#59617F]">
                      Deadline: {agr.agreedDeadline.slice(0, 10)} · Delivery:{" "}
                      {agr.deliveryStatus.replaceAll("_", " ")}
                    </p>
                  </div>

                  <div className="text-right">
                    <p className="font-mono text-lg font-bold tabular-nums text-[#1C2459]">
                      ${agr.freelancerGrossAmount.toLocaleString()} {agr.currency}
                    </p>
                    <p className="text-xs text-[#59617F] tabular-nums">
                      Your full 60% share · payable after client approval
                    </p>
                    {agr.status !== "DISPUTED" && agr.status !== "REFUNDED" && (
                      <button
                        type="button"
                        onClick={() => setDisputeTarget(agr)}
                        className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-[#D97706] hover:underline"
                      >
                        <AlertTriangle className="h-3.5 w-3.5" />
                        <span>Open Dispute</span>
                      </button>
                    )}
                  </div>
                </div>

                <div className="mt-5 grid gap-4 sm:grid-cols-2">
                  <div className="rounded-xl border border-[#DCE5F5] bg-[#F4F7FF]/60 p-4 text-xs">
                    <p className="font-semibold text-[#1C2459]">
                      ZENTRIX platform commission
                    </p>
                    <p className="mt-1 text-[#59617F]">
                      {upfront?.paidAt
                        ? `ZENTRIX's 40% commission received via ${upfront.provider} on ${upfront.paidAt.slice(0, 10)}. No freelancer payment is made at kickoff.`
                        : "Awaiting ZENTRIX commission payment"}
                    </p>
                  </div>
                  <div className="rounded-xl border border-[#DCE5F5] bg-[#F4F7FF]/60 p-4 text-xs">
                    <p className="font-semibold text-[#1C2459]">
                      Your 60% completion payment
                    </p>
                    <p className="mt-1 text-[#59617F]">
                      {agr.payoutStatus === "PENDING"
                        ? "Payout submitted to provider · awaiting verified confirmation"
                        : agr.payoutDispatchedAt
                          ? `Payout confirmed by provider · ${agr.payoutDestinationLabel}`
                          : completion?.paidAt
                            ? "Client's 60% completion payment received · payout is awaiting dispatch"
                            : "Awaiting client completion payment after delivery approval"}
                    </p>
                  </div>
                </div>

                {!agr.freelancerConfirmedAt && (
                  <div className="mt-5 flex items-center justify-between rounded-xl border border-[#DCE5F5] bg-[#EAF6FF] p-4">
                    <p className="text-xs font-medium text-[#1C2459]">
                      Confirm agreement scope and delivery deadline to activate checkout.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setError("");
                        void confirmAgreement(agr.id, "FREELANCER").catch((err) =>
                          setError(
                            err instanceof Error ? err.message : "Could not confirm agreement"
                          )
                        );
                      }}
                      className="rounded-lg bg-[#1C2459] px-4 py-2 text-xs font-semibold text-white"
                    >
                      Confirm Agreement
                    </button>
                  </div>
                )}

                {/* Submissions History */}
                {agr.submissions.length > 0 && (
                  <div className="mt-5 space-y-3 border-t border-[#DCE5F5] pt-5">
                    <p className="text-xs font-semibold uppercase tracking-wider text-[#59617F]">
                      Submission Log
                    </p>
                    {agr.submissions.map((sub) => (
                      <div
                        key={sub.id}
                        className="rounded-lg border border-[#DCE5F5] bg-[#F4F7FF]/50 p-4 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono font-semibold text-[#1C2459]">
                            Version v{sub.version} · {sub.status.replaceAll("_", " ")}
                          </span>
                          <span className="font-mono tabular-nums text-[#59617F]">
                            {sub.submittedAt.slice(0, 10)}
                          </span>
                        </div>
                        <p className="mt-2 text-sm text-[#1C2459]">{sub.message}</p>
                        {sub.reviewNotes && (
                          <p className="mt-2 text-xs font-medium text-[#6757C8]">
                            Client feedback: {sub.reviewNotes}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {/* Submit New Deliverable */}
                {agr.status === "ACTIVE" && agr.deliveryStatus !== "APPROVED" && (
                  <form
                    onSubmit={(e) => void handleDeliver(e, agr.id)}
                    className="mt-5 space-y-3 border-t border-[#DCE5F5] pt-5"
                  >
                    <p className="text-xs font-semibold text-[#1C2459]">
                      Submit Deliverable Version v{agr.submissions.length + 1}
                    </p>
                    <input
                      type="url"
                      value={deliveryUrls[agr.id] ?? ""}
                      onChange={(e) =>
                        setDeliveryUrls((prev) => ({
                          ...prev,
                          [agr.id]: e.target.value,
                        }))
                      }
                      placeholder="Repository release or artifact URL (https://...)"
                      className="h-10 w-full rounded-lg border border-[#DCE5F5] px-3 text-xs"
                    />
                    <textarea
                      rows={3}
                      required
                      value={deliveryMessages[agr.id] ?? ""}
                      onChange={(e) =>
                        setDeliveryMessages((prev) => ({
                          ...prev,
                          [agr.id]: e.target.value,
                        }))
                      }
                      placeholder="Summarize completed milestones, test results, and handoff notes..."
                      className="w-full rounded-lg border border-[#DCE5F5] p-3 text-sm"
                    />
                    <button
                      type="submit"
                      disabled={busy}
                      className="rounded-lg bg-[#6757C8] px-4 py-2 text-xs font-semibold text-white"
                    >
                      Submit Deliverable for Review
                    </button>
                  </form>
                )}
              </section>
            );
          })}
          {disputeTarget && (
            <DisputeModal
              agreement={disputeTarget}
              onClose={() => setDisputeTarget(null)}
              onSubmit={async (payload) => {
                await openDispute(disputeTarget.id, payload);
                setNotice("Dispute logged and routed to Admin Operations.");
              }}
            />
          )}
        </div>
      )}

      {/* PAYOUT SETTINGS */}
      {path === "/settings/payouts" && (
        <div className="space-y-6">
          <div>
            <h1 className="font-display text-2xl font-bold text-[#1C2459]">
              Freelancer Payout Destinations
            </h1>
            <p className="mt-1 text-sm text-[#59617F]">
              Your full 60% payout becomes eligible only after the client approves your completed delivery and the final 60% payment is received.
            </p>
          </div>

          <div className="grid gap-6 lg:grid-cols-3">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setError("");
                setNotice("");
                setStripeOnboardingUrl("");
                try {
                  const res = await connectPayoutAccount({
                    provider: "STRIPE",
                    country: stripeCountry,
                    currency: stripeCurrency,
                  });
                  if (res.onboardingUrl) {
                    setStripeOnboardingUrl(res.onboardingUrl);
                    setNotice(
                      "Stripe Express account initialized. Complete verification via the onboarding link below to enable live transfers."
                    );
                  } else {
                    setNotice("Stripe Connect payout account connected.");
                  }
                } catch (err) {
                  setError(
                    err instanceof Error ? err.message : "Could not connect Stripe account"
                  );
                }
              }}
              className="rounded-xl border border-[#DCE5F5] bg-white p-6 space-y-4"
            >
              <h2 className="font-display text-lg font-bold text-[#1C2459]">
                Stripe Connect
              </h2>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#1C2459]">
                    Country Code
                  </label>
                  <input
                    type="text"
                    maxLength={2}
                    value={stripeCountry}
                    onChange={(e) => setStripeCountry(e.target.value)}
                    className="mt-1.5 h-10 w-full rounded-lg border border-[#DCE5F5] px-3 font-mono text-sm uppercase"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#1C2459]">
                    Currency
                  </label>
                  <input
                    type="text"
                    maxLength={3}
                    value={stripeCurrency}
                    onChange={(e) => setStripeCurrency(e.target.value)}
                    className="mt-1.5 h-10 w-full rounded-lg border border-[#DCE5F5] px-3 font-mono text-sm uppercase"
                  />
                </div>
              </div>
              <button
                type="submit"
                className="rounded-lg bg-[#1C2459] px-4 py-2.5 text-xs font-semibold text-white"
              >
                Save Stripe Connect Destination
              </button>
              {safeExternalHref(stripeOnboardingUrl) && (
                <div className="rounded-lg border border-[#DCE5F5] bg-[#EAF6FF] p-3 text-xs">
                  <p className="font-semibold text-[#1C2459]">
                    Stripe Express Verification Required
                  </p>
                  <a
                    href={safeExternalHref(stripeOnboardingUrl)!}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-[#FF7138] px-3.5 py-2 font-bold text-[#1C2459]"
                  >
                    <span>Complete Stripe Connect Onboarding</span>
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                </div>
              )}
            </form>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setError("");
                setNotice("");
                try {
                  await connectPayoutAccount({
                    provider: "PAYPAL",
                    recipientEmail: paypalEmail,
                    currency: stripeCurrency,
                  });
                  setNotice("PayPal payout destination saved.");
                } catch (err) {
                  setError(
                    err instanceof Error ? err.message : "Could not connect PayPal email"
                  );
                }
              }}
              className="rounded-xl border border-[#DCE5F5] bg-white p-6 space-y-4"
            >
              <h2 className="font-display text-lg font-bold text-[#1C2459]">
                PayPal Payouts
              </h2>
              <div>
                <label className="block text-xs font-semibold text-[#1C2459]">
                  Verified PayPal Email
                </label>
                <input
                  type="email"
                  required
                  value={paypalEmail}
                  onChange={(e) => setPaypalEmail(e.target.value)}
                  className="mt-1.5 h-10 w-full rounded-lg border border-[#DCE5F5] px-3 text-sm"
                />
              </div>
              <button
                type="submit"
                className="rounded-lg bg-[#6757C8] px-4 py-2.5 text-xs font-semibold text-white"
              >
                Connect PayPal Email
              </button>
            </form>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setError("");
                setNotice("");
                setPayoneerOnboardingUrl("");
                try {
                  const res = await connectPayoutAccount({
                    provider: "PAYONEER",
                    recipientEmail: payoneerEmail,
                    country: stripeCountry,
                    currency: stripeCurrency,
                  });
                  if (res.onboardingUrl) {
                    setPayoneerOnboardingUrl(res.onboardingUrl);
                    setNotice(
                      "Payoneer payee initialized. Complete registration via the onboarding link below to enable automated transfers."
                    );
                  } else {
                    setNotice("Payoneer payout destination saved.");
                  }
                } catch (err) {
                  setError(
                    err instanceof Error ? err.message : "Could not connect Payoneer account"
                  );
                }
              }}
              className="rounded-xl border border-[#DCE5F5] bg-white p-6 space-y-4"
            >
              <h2 className="font-display text-lg font-bold text-[#1C2459]">
                Payoneer Global Payouts
              </h2>
              <div>
                <label className="block text-xs font-semibold text-[#1C2459]">
                  Payoneer Account Email
                </label>
                <input
                  type="email"
                  required
                  value={payoneerEmail}
                  onChange={(e) => setPayoneerEmail(e.target.value)}
                  className="mt-1.5 h-10 w-full rounded-lg border border-[#DCE5F5] px-3 text-sm"
                />
              </div>
              <button
                type="submit"
                className="rounded-lg bg-[#FF7138] px-4 py-2.5 text-xs font-bold text-[#1C2459] hover:bg-[#FF8452]"
              >
                Connect Payoneer Account
              </button>
              {safeExternalHref(payoneerOnboardingUrl) && (
                <div className="rounded-lg border border-[#DCE5F5] bg-[#EAF6FF] p-3 text-xs">
                  <p className="font-semibold text-[#1C2459]">
                    Payoneer Payee Verification Required
                  </p>
                  <a
                    href={safeExternalHref(payoneerOnboardingUrl)!}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-[#1C2459] px-3.5 py-2 font-bold text-[#D8F04A]"
                  >
                    <span>Complete Payoneer Onboarding</span>
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                </div>
              )}
            </form>
          </div>

          <div className="rounded-xl border border-[#DCE5F5] bg-white p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-display text-base font-bold text-[#1C2459]">
                Connected Payout Rails
              </h2>
              <button
                type="button"
                onClick={() => {
                  setError("");
                  void syncPayoutAccounts()
                    .then(() => setNotice("Payout account verification status synced."))
                    .catch((err) =>
                      setError(err instanceof Error ? err.message : "Could not sync payout status")
                    );
                }}
                className="rounded-lg border border-[#DCE5F5] px-3 py-1.5 text-xs font-semibold text-[#1C2459] hover:border-[#6757C8]"
              >
                Sync Payout Status
              </button>
            </div>
            <div className="mt-3 divide-y divide-[#DCE5F5]">
              {(data?.payoutAccounts ?? []).map((acc) => (
                <div
                  key={acc.id}
                  className="flex items-center justify-between py-3 text-sm"
                >
                  <div>
                    <p className="font-semibold text-[#1C2459]">{acc.recipientLabel}</p>
                    <p className="text-xs text-[#59617F]">
                      Connected {acc.connectedAt.slice(0, 10)}
                      {acc.stripeAccountId ? ` · ${acc.stripeAccountId}` : ""}
                      {acc.payoneerPayeeId ? ` · ${acc.payoneerPayeeId}` : ""}
                    </p>
                  </div>
                  <span
                    className={`text-xs font-semibold ${
                      acc.payoutsEnabled && acc.status === "ENABLED"
                        ? "text-[#16A34A]"
                        : "text-[#B83D0D]"
                    }`}
                  >
                    {acc.payoutsEnabled && acc.status === "ENABLED"
                      ? "Payouts Enabled"
                      : "Onboarding Pending"}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </WorkspaceShell>
  );
}
