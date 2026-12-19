import React, { useState } from "react";
import { AlertTriangle, CheckCircle2, CreditCard, FileCheck2 } from "lucide-react";
import WorkspaceShell from "../components/WorkspaceShell";
import SafeImage from "../components/SafeImage";
import CheckoutModal from "../components/CheckoutModal";
import DisputeModal from "../components/DisputeModal";
import HackathonEscrowPanel from "../components/HackathonEscrowPanel";
import { useMarketplace } from "../context/MarketplaceContext";
import type { ApplicationStatus, ProjectAgreement } from "../shared/types";
import { safeExternalHref } from "../utils/url";

export default function CompanyWorkspace() {
  const {
    data,
    createJob,
    updateJobStatus,
    updateApplicationStatus,
    confirmAgreement,
    payInstallment,
    reviewDelivery,
    openDispute,
  } = useMarketplace();

  const [tab, setTab] = useState<
    "overview" | "publish" | "applicants" | "checkout" | "hackathons"
  >("checkout");
  const [checkoutTarget, setCheckoutTarget] = useState<{
    agreement: ProjectAgreement;
    stage: "UPFRONT_40" | "COMPLETION_60";
  } | null>(null);
  const [disputeTarget, setDisputeTarget] = useState<ProjectAgreement | null>(null);
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const [title, setTitle] = useState("");
  const [summary, setSummary] = useState("");
  const [discipline, setDiscipline] = useState("Backend & API Architecture");
  const [minBudget, setMinBudget] = useState("5500");
  const [maxBudget, setMaxBudget] = useState("8500");
  const [skillsText, setSkillsText] = useState("TypeScript, NestJS, PostgreSQL");
  const [deadlineDays, setDeadlineDays] = useState("21");

  const myOrgId = data?.currentUser?.organizationId;
  const myOrganization = (data?.companies ?? []).find(
    (organization) => organization.id === myOrgId
  );
  const myOrganizationVerified = Boolean(
    myOrganization?.verified && myOrganization.verificationStatus === "VERIFIED"
  );
  const companyJobs = (data?.jobs ?? []).filter(
    (j) => j.ownerType === "COMPANY" && Boolean(myOrgId && j.organizationId === myOrgId)
  );
  const companyApps = (data?.applications ?? []).filter((a) => a.ownerType === "COMPANY");
  const companyAgreements = (data?.agreements ?? []).filter((a) => a.ownerType === "COMPANY");

  const navItems = [
    {
      label: "Projects & Checkout",
      to: "#checkout",
      active: tab === "checkout",
      onClick: () => setTab("checkout"),
    },
    {
      label: "Sponsored Hackathons",
      to: "#hackathons",
      active: tab === "hackathons",
      onClick: () => setTab("hackathons"),
    },
    {
      label: "Applicants",
      to: "#applicants",
      active: tab === "applicants",
      onClick: () => setTab("applicants"),
    },
    {
      label: "Publish Role",
      to: "#publish",
      active: tab === "publish",
      onClick: () => setTab("publish"),
    },
    {
      label: "Hiring Overview",
      to: "#overview",
      active: tab === "overview",
      onClick: () => setTab("overview"),
    },
  ];

  async function handleCreateJob(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setNotice("");
    setError("");
    try {
      await createJob({
        title,
        summary,
        description: summary,
        discipline,
        minimumBudget: Number(minBudget) || 5000,
        maximumBudget: Number(maxBudget) || 8000,
        requiredSkills: skillsText
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
        deadlineDays: Number(deadlineDays) || 21,
      });
      setTitle("");
      setSummary("");
      setNotice(
        myOrganizationVerified
          ? "New opportunity published to the live marketplace."
          : "Your role was saved. It will become publicly visible after ZENTRIX verifies your organization."
      );
      setTab("overview");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not publish role");
    } finally {
      setBusy(false);
    }
  }

  return (
    <WorkspaceShell
      workspace="Company"
      breadcrumb={
        tab === "checkout"
          ? "Projects & Checkout"
          : tab === "hackathons"
            ? "Sponsored Hackathons"
            : tab === "applicants"
              ? "Applicants"
              : tab === "publish"
                ? "Publish Role"
                : "Hiring Overview"
      }
      navItems={navItems}
    >
      <div className="mb-6 grid items-center gap-6 rounded-2xl border border-[#DCE5F5] bg-white p-6 lg:grid-cols-[1.35fr_0.65fr]">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#6757C8]">
            Organization Console
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold text-[#1C2459]">
            {data?.currentUser?.organizationName || "Organization"} Hiring & Checkout
          </h1>
          <p className="mt-1.5 text-sm text-[#59617F]">
            Manage open briefs, shortlist candidates, approve deliverables, and manage project funding milestones.
          </p>
        </div>
        <div className="overflow-hidden rounded-xl border border-[#DCE5F5] bg-[#1C2459]">
          <SafeImage
            src="/src/assets/images/bento_company_studio_1797449892426.jpg"
            alt="Engineering team reviewing system architecture"
            className="h-28 w-full object-cover"
            fallbackTitle="Organization Studio"
          />
        </div>
      </div>

      {!myOrganizationVerified && (
        <div className="mb-6 rounded-xl border border-[#DCE5F5] bg-white px-4 py-3 text-xs leading-5 text-[#59617F]">
          Your organization is awaiting ZENTRIX verification. You can prepare roles and projects, but public job listings and sponsored hackathons will remain hidden until verification is approved.
        </div>
      )}

      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <span className="text-xs font-medium text-[#59617F]">
          {companyAgreements.length} agreements · {companyJobs.length} roles
        </span>

        <div className="flex flex-wrap gap-1 rounded-lg border border-[#DCE5F5] bg-white p-1">
          {(
            [
              ["checkout", "Projects & Checkout"],
              ["hackathons", "Sponsored Hackathons"],
              ["applicants", `Applicants (${companyApps.length})`],
              ["publish", "Publish Role"],
              ["overview", "Overview"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                tab === id
                  ? "bg-[#1C2459] text-white"
                  : "text-[#59617F] hover:text-[#1C2459]"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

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

      {tab === "checkout" && (
        <div className="space-y-6">
          {companyAgreements.length === 0 ? (
            <div className="rounded-xl border border-[#DCE5F5] bg-white p-10 text-center">
              <p className="text-sm font-semibold text-[#1C2459]">
                No accepted company agreements yet
              </p>
              <p className="mt-1 text-xs text-[#59617F]">
                Accept a proposal in the Applicants tab to initialize a project funding agreement.
              </p>
            </div>
          ) : (
            companyAgreements.map((agr) => {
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
                        {agr.ownerName} · Freelancer: {agr.freelancerName} ·{" "}
                        {agr.status.replaceAll("_", " ")}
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
                      <p className="font-mono text-xl font-bold tabular-nums text-[#1C2459]">
                        ${agr.totalAmount.toLocaleString()} {agr.currency}
                      </p>
                      <p className="text-xs text-[#59617F] tabular-nums">
                        Escrowed contract total · Automated settlement
                      </p>
                      {agr.status !== "DISPUTED" && agr.status !== "REFUNDED" && (
                        <button
                          type="button"
                          onClick={() => setDisputeTarget(agr)}
                          className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-[#D97706] hover:underline"
                        >
                          <AlertTriangle className="h-3.5 w-3.5" />
                          <span>Dispute / Refund</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {!agr.clientConfirmedAt && (
                    <div className="mt-5 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#DCE5F5] bg-[#EAF6FF] p-4">
                      <p className="text-xs font-medium text-[#1C2459]">
                        Confirm this agreement as {agr.ownerName} to enable upfront milestone checkout.
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setError("");
                          void confirmAgreement(agr.id, "CLIENT").catch((err) =>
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

                  <div className="mt-5 grid gap-4 md:grid-cols-2">
                    <div className="rounded-xl border border-[#DCE5F5] bg-[#F4F7FF]/60 p-5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-[#59617F]">
                          40% upfront payment to ZENTRIX
                        </span>
                        <span className="font-mono text-base font-bold tabular-nums text-[#1C2459]">
                          ${agr.upfrontAmount.toLocaleString()}
                        </span>
                      </div>

                      {upfront?.paidAt ? (
                        <p className="mt-3 text-xs font-semibold text-[#16A34A]">
                          {upfront.status} via {upfront.provider} ({upfront.transactionRef || "verified"})
                        </p>
                      ) : (
                        <div className="mt-4">
                          <button
                            type="button"
                            disabled={busy || agr.status !== "ACTIVE"}
                            onClick={() =>
                              setCheckoutTarget({ agreement: agr, stage: "UPFRONT_40" })
                            }
                            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#1C2459] px-4 text-xs font-semibold text-white disabled:opacity-50"
                          >
                            <CreditCard className="h-3.5 w-3.5" />
                            <span>Open kickoff checkout</span>
                          </button>
                        </div>
                      )}
                    </div>

                    <div className="rounded-xl border border-[#DCE5F5] bg-[#F4F7FF]/60 p-5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-[#59617F]">
                          60% completion payment after approved delivery
                        </span>
                        <span className="font-mono text-base font-bold tabular-nums text-[#1C2459]">
                          ${agr.completionAmount.toLocaleString()}
                        </span>
                      </div>

                      {agr.payoutDispatchedAt ? (
                        <p className="mt-3 text-xs font-semibold text-[#16A34A]">
                          Paid & Dispatched to {agr.payoutDestinationLabel}
                        </p>
                      ) : completion?.paidAt ? (
                        <p className="mt-3 text-xs font-semibold text-[#D97706]">
                          {completion.status} via {completion.provider} · Payout {agr.payoutStatus.replaceAll("_", " ")}
                        </p>
                      ) : (
                        <div className="mt-4 flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            disabled={busy || agr.deliveryStatus !== "APPROVED" || agr.status !== "ACTIVE"}
                            onClick={() =>
                              setCheckoutTarget({ agreement: agr, stage: "COMPLETION_60" })
                            }
                            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#6757C8] px-4 text-xs font-semibold text-white disabled:opacity-45"
                          >
                            <CreditCard className="h-3.5 w-3.5" />
                            <span>Open completion checkout</span>
                          </button>
                          {agr.deliveryStatus !== "APPROVED" && (
                            <span className="text-xs text-[#59617F]">
                              Approve deliverable below first
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="mt-5 border-t border-[#DCE5F5] pt-5">
                    <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#1C2459]">
                      <FileCheck2 className="h-4 w-4 text-[#6757C8]" />
                      <span>Deliverable Inspection ({agr.submissions.length})</span>
                    </div>

                    {agr.submissions.length === 0 ? (
                      <p className="mt-2 text-xs text-[#59617F]">
                        No deliverable versions submitted yet by {agr.freelancerName}.
                      </p>
                    ) : (
                      <div className="mt-3 space-y-3">
                        {agr.submissions.map((sub) => (
                          <div
                            key={sub.id}
                            className="rounded-xl border border-[#DCE5F5] bg-[#EAF6FF]/40 p-4"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                              <span className="font-mono font-semibold text-[#1C2459]">
                                v{sub.version} · {sub.status.replaceAll("_", " ")}
                              </span>
                              {safeExternalHref(sub.artifactUrl) && (
                                <a
                                  href={safeExternalHref(sub.artifactUrl)!}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="font-semibold text-[#6757C8] hover:underline"
                                >
                                  Inspect Artifact →
                                </a>
                              )}
                            </div>
                            <p className="mt-2 text-sm text-[#1C2459]">{sub.message}</p>

                            {sub.status === "SUBMITTED" && (
                              <div className="mt-3 flex flex-col gap-2 border-t border-[#DCE5F5] pt-3 sm:flex-row sm:items-center">
                                <input
                                  type="text"
                                  value={reviewNotes[agr.id] ?? ""}
                                  onChange={(e) =>
                                    setReviewNotes((prev) => ({
                                      ...prev,
                                      [agr.id]: e.target.value,
                                    }))
                                  }
                                  placeholder="Optional review feedback..."
                                  className="h-9 flex-1 rounded-lg border border-[#DCE5F5] bg-white px-3 text-xs"
                                />
                                <div className="flex gap-2">
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => {
                                      setError("");
                                      void reviewDelivery(agr.id, {
                                        decision: "APPROVED",
                                        reviewNotes: reviewNotes[agr.id],
                                      }).catch((err) =>
                                        setError(
                                          err instanceof Error ? err.message : "Could not approve delivery"
                                        )
                                      );
                                    }}
                                    className="h-9 rounded-lg bg-[#16A34A] px-3.5 text-xs font-semibold text-white"
                                  >
                                    Approve Delivery
                                  </button>
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => {
                                      setError("");
                                      void reviewDelivery(agr.id, {
                                        decision: "REVISION_REQUESTED",
                                        reviewNotes: reviewNotes[agr.id],
                                      }).catch((err) =>
                                        setError(
                                          err instanceof Error ? err.message : "Could not request revision"
                                        )
                                      );
                                    }}
                                    className="h-9 rounded-lg border border-[#DCE5F5] bg-white px-3.5 text-xs font-semibold text-[#1C2459]"
                                  >
                                    Request Revision
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </section>
              );
            })
          )}
        </div>
      )}

      {tab === "applicants" && (
        <div className="space-y-4">
          {companyApps.map((app) => (
            <div
              key={app.id}
              className="rounded-xl border border-[#DCE5F5] bg-white p-6"
            >
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <p className="text-xs font-semibold text-[#6757C8]">{app.jobTitle}</p>
                  <h2 className="mt-1 font-display text-lg font-bold text-[#1C2459]">
                    {app.freelancerName}
                  </h2>
                  <p className="text-xs text-[#59617F]">{app.freelancerHeadline}</p>
                </div>

                <div className="text-right">
                  <p className="font-mono text-base font-bold tabular-nums text-[#1C2459]">
                    ${app.proposedRate.toLocaleString()} {app.currency}
                  </p>
                  <p className="text-xs text-[#59617F]">Project price</p>
                  <p className="text-xs text-[#59617F] tabular-nums">
                    {app.estimatedDays} days · Status: {app.status}
                  </p>
                </div>
              </div>

              <p className="mt-3 text-sm leading-6 text-[#59617F]">{app.coverNote}</p>

              <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-[#DCE5F5] pt-4">
                {(
                  [
                    ["SHORTLISTED", "Shortlist"],
                    ["INTERVIEW", "Interview"],
                    ["ACCEPTED", "Accept & Create Agreement"],
                    ["REJECTED", "Reject"],
                  ] as [ApplicationStatus, string][]
                ).map(([nextStatus, label]) => (
                  <button
                    key={nextStatus}
                    type="button"
                    disabled={app.status === nextStatus}
                    onClick={() => {
                      setError("");
                      void updateApplicationStatus(app.id, nextStatus)
                        .then(() => {
                          if (nextStatus === "ACCEPTED") {
                            setNotice("Proposal accepted and 40/60 agreement initialized.");
                            setTab("checkout");
                          }
                        })
                        .catch((err) =>
                          setError(
                            err instanceof Error ? err.message : "Could not update applicant status"
                          )
                        );
                    }}
                    className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
                      nextStatus === "ACCEPTED"
                        ? "bg-[#1C2459] text-white disabled:opacity-45"
                        : "border border-[#DCE5F5] bg-white text-[#1C2459] hover:border-[#6757C8] disabled:opacity-45"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === "publish" && (
        <form
          onSubmit={handleCreateJob}
          className="max-w-2xl space-y-4 rounded-2xl border border-[#DCE5F5] bg-white p-7"
        >
          <h2 className="font-display text-xl font-bold text-[#1C2459]">
            Publish Company Opportunity
          </h2>
          <div>
            <label className="block text-xs font-semibold text-[#1C2459]">
              Role Title
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Distributed Rate-Limiter & Edge Proxy"
              className="mt-1.5 h-10 w-full rounded-lg border border-[#DCE5F5] px-3 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#1C2459]">
              Scope Summary
            </label>
            <textarea
              rows={4}
              required
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              placeholder="Describe deliverables, architecture context, and acceptance criteria..."
              className="mt-1.5 w-full rounded-lg border border-[#DCE5F5] p-3 text-sm"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-semibold text-[#1C2459]">
                Min Budget (USD)
              </label>
              <input
                type="number"
                value={minBudget}
                onChange={(e) => setMinBudget(e.target.value)}
                className="mt-1.5 h-10 w-full rounded-lg border border-[#DCE5F5] px-3 font-mono text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#1C2459]">
                Max Budget (USD)
              </label>
              <input
                type="number"
                value={maxBudget}
                onChange={(e) => setMaxBudget(e.target.value)}
                className="mt-1.5 h-10 w-full rounded-lg border border-[#DCE5F5] px-3 font-mono text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#1C2459]">
                Target Days
              </label>
              <input
                type="number"
                value={deadlineDays}
                onChange={(e) => setDeadlineDays(e.target.value)}
                className="mt-1.5 h-10 w-full rounded-lg border border-[#DCE5F5] px-3 font-mono text-sm tabular-nums"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-[#1C2459]">
                Discipline
              </label>
              <input
                type="text"
                value={discipline}
                onChange={(e) => setDiscipline(e.target.value)}
                className="mt-1.5 h-10 w-full rounded-lg border border-[#DCE5F5] px-3 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#1C2459]">
                Required Skills
              </label>
              <input
                type="text"
                value={skillsText}
                onChange={(e) => setSkillsText(e.target.value)}
                className="mt-1.5 h-10 w-full rounded-lg border border-[#DCE5F5] px-3 text-sm"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={busy}
            className="rounded-lg bg-[#6757C8] px-5 py-2.5 text-sm font-semibold text-white"
          >
            Publish Role
          </button>
        </form>
      )}

      {tab === "overview" && (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-[#DCE5F5] bg-white p-5">
              <p className="text-xs text-[#59617F]">Company Briefs</p>
              <p className="mt-2 font-mono text-3xl font-bold tabular-nums text-[#1C2459]">
                {companyJobs.length}
              </p>
            </div>
            <div className="rounded-xl border border-[#DCE5F5] bg-white p-5">
              <p className="text-xs text-[#59617F]">Applicant Proposals</p>
              <p className="mt-2 font-mono text-3xl font-bold tabular-nums text-[#1C2459]">
                {companyApps.length}
              </p>
            </div>
            <div className="rounded-xl border border-[#DCE5F5] bg-white p-5">
              <p className="text-xs text-[#59617F]">Active Contracts</p>
              <p className="mt-2 font-mono text-3xl font-bold tabular-nums text-[#1C2459]">
                {companyAgreements.length}
              </p>
            </div>
            <div className="rounded-xl border border-[#DCE5F5] bg-white p-5">
              <p className="text-xs text-[#59617F]">Contract Volume</p>
              <p className="mt-2 font-mono text-3xl font-bold tabular-nums text-[#6757C8]">
                $
                {companyAgreements
                  .reduce((sum, a) => sum + a.totalAmount, 0)
                  .toLocaleString()}
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-[#DCE5F5] bg-white p-6">
            <h2 className="font-display text-lg font-bold text-[#1C2459]">
              Posted Roles & Status Controls
            </h2>
            <div className="mt-4 divide-y divide-[#DCE5F5]">
              {companyJobs.map((job) => (
                <div
                  key={job.id}
                  className="flex flex-wrap items-center justify-between gap-4 py-4"
                >
                  <div>
                    <p className="font-semibold text-[#1C2459]">{job.title}</p>
                    <p className="text-xs text-[#59617F] tabular-nums">
                      ${job.minimumBudget.toLocaleString()} - ${job.maximumBudget.toLocaleString()} · {job.applicationsCount} applicants
                    </p>
                  </div>
                  <select
                    aria-label={`Status for ${job.title}`}
                    value={job.status}
                    onChange={(e) => {
                      setError("");
                      void updateJobStatus(
                        job.id,
                        e.target.value as "PUBLISHED" | "PAUSED" | "CLOSED"
                      ).catch((err) =>
                        setError(
                          err instanceof Error ? err.message : "Could not update job status"
                        )
                      );
                    }}
                    className="h-9 rounded-lg border border-[#DCE5F5] bg-white px-3 text-xs font-semibold"
                  >
                    <option value="PUBLISHED">Published</option>
                    <option value="PAUSED">Paused</option>
                    <option value="CLOSED">Closed</option>
                  </select>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === "hackathons" && (
        <HackathonEscrowPanel
          mode="COMPANY"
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

      {checkoutTarget && (
        <CheckoutModal
          agreement={checkoutTarget.agreement}
          stage={checkoutTarget.stage}
          onClose={() => setCheckoutTarget(null)}
          onConfirmPay={async (provider) => {
            const res = await payInstallment(
              checkoutTarget.agreement.id,
              checkoutTarget.stage,
              provider
            );
            if (res.mode !== "LIVE_CHECKOUT") {
              setNotice(
                `${checkoutTarget.stage === "UPFRONT_40" ? "Kickoff" : "Completion"} checkout authorized via ${provider}.`
              );
            }
            return res;
          }}
        />
      )}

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
    </WorkspaceShell>
  );
}
