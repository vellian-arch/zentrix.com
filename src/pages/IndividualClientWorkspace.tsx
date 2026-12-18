import React, { useState } from "react";
import { AlertTriangle, CheckCircle2, CreditCard } from "lucide-react";
import WorkspaceShell from "../components/WorkspaceShell";
import SafeImage from "../components/SafeImage";
import CheckoutModal from "../components/CheckoutModal";
import DisputeModal from "../components/DisputeModal";
import { useMarketplace } from "../context/MarketplaceContext";
import { safeExternalHref } from "../utils/url";
import type { ApplicationStatus, ProjectAgreement, PublicFreelancerProfile } from "../shared/types";
import { safeExternalHref } from "../utils/url";

function FreelancerProposalProfile({
  profile,
}: {
  profile?: PublicFreelancerProfile;
}) {
  if (!profile) {
    return (
      <p className="mt-4 rounded-lg bg-[#F4F7FF] px-4 py-3 text-xs text-[#59617F]">
        The freelancer has not added a public profile preview yet.
      </p>
    );
  }

  const websiteHref = safeExternalHref(profile.websiteUrl);
  const portfolio = profile.portfolio ?? [];
  const skills = profile.skills ?? [];

  return (
    <details className="mt-4 rounded-xl border border-[#DCE5F5] bg-[#F8FAFF]">
      <summary className="cursor-pointer px-4 py-3 text-xs font-semibold text-[#1C2459]">
        View freelancer profile, skills & portfolio
      </summary>
      <div className="space-y-4 border-t border-[#DCE5F5] p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-sm font-semibold text-[#1C2459]">{profile.headline || "Independent Specialist"}</p>
            {profile.location && <p className="mt-1 text-xs text-[#59617F]">{profile.location}</p>}
          </div>
          <div className="flex flex-wrap gap-2 text-[11px] font-semibold">
            <span className="rounded-full bg-white px-2.5 py-1 text-[#59617F]">
              {profile.availability === "AVAILABLE" ? "Available" : profile.availability === "LIMITED" ? "Limited availability" : "Currently booked"}
            </span>
            {profile.identityVerified && (
              <span className="rounded-full bg-[#E8F7EE] px-2.5 py-1 text-[#167A3D]">Identity verified</span>
            )}
          </div>
        </div>

        {profile.bio && (
          <div>
            <h3 className="text-xs font-semibold text-[#1C2459]">About</h3>
            <p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-[#59617F]">{profile.bio}</p>
          </div>
        )}

        <div>
          <h3 className="text-xs font-semibold text-[#1C2459]">Skills & experience</h3>
          {skills.length === 0 ? (
            <p className="mt-1 text-xs text-[#59617F]">No skills listed yet.</p>
          ) : (
            <div className="mt-2 flex flex-wrap gap-2">
              {skills.map((skill) => (
                <span key={skill.id} className="rounded-lg border border-[#DCE5F5] bg-white px-2.5 py-1.5 text-xs text-[#1C2459]">
                  {skill.name} · {skill.proficiency.toLowerCase()} · {skill.yearsExperience} yrs
                  {skill.verified ? " · Verified" : ""}
                </span>
              ))}
            </div>
          )}
        </div>

        <div>
          <h3 className="text-xs font-semibold text-[#1C2459]">Portfolio & previous work</h3>
          {portfolio.length === 0 ? (
            <p className="mt-1 text-xs text-[#59617F]">No portfolio projects published yet.</p>
          ) : (
            <div className="mt-2 grid gap-3 lg:grid-cols-2">
              {portfolio.map((item) => {
                const repositoryHref = safeExternalHref(item.repositoryUrl);
                const liveHref = safeExternalHref(item.liveUrl);
                return (
                  <article key={item.id} className="rounded-lg border border-[#DCE5F5] bg-white p-3.5">
                    <p className="font-semibold text-sm text-[#1C2459]">{item.title}</p>
                    <p className="mt-1 text-xs text-[#6757C8]">{item.role} · {item.discipline}</p>
                    <p className="mt-2 text-xs leading-5 text-[#59617F]">{item.summary}</p>
                    {item.stack?.length > 0 && (
                      <p className="mt-2 text-[11px] text-[#59617F]">Stack: {item.stack.join(", ")}</p>
                    )}
                    {item.metrics && <p className="mt-1 text-[11px] font-medium text-[#1C2459]">Results: {item.metrics}</p>}
                    {(repositoryHref || liveHref) && (
                      <div className="mt-3 flex flex-wrap gap-3 text-xs font-semibold">
                        {repositoryHref && <a href={repositoryHref} target="_blank" rel="noopener noreferrer" className="text-[#6757C8] hover:underline">Repository</a>}
                        {liveHref && <a href={liveHref} target="_blank" rel="noopener noreferrer" className="text-[#6757C8] hover:underline">Live project</a>}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </div>

        <div className="flex flex-wrap gap-3 text-xs font-semibold">
          {profile.githubHandle && <span className="text-[#59617F]">GitHub: {profile.githubHandle}</span>}
          {websiteHref && <a href={websiteHref} target="_blank" rel="noopener noreferrer" className="text-[#6757C8] hover:underline">Personal website</a>}
        </div>
      </div>
    </details>
  );
}

export default function IndividualClientWorkspace() {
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

  const [tab, setTab] = useState<"projects" | "proposals" | "post">("projects");
  const [checkoutTarget, setCheckoutTarget] = useState<{
    agreement: ProjectAgreement;
    stage: "UPFRONT_40" | "COMPLETION_60";
  } | null>(null);
  const [disputeTarget, setDisputeTarget] = useState<ProjectAgreement | null>(null);
  const [title, setTitle] = useState("");
  const [summary, setSummary] = useState("");
  const [description, setDescription] = useState("");
  const [minBudget, setMinBudget] = useState("3500");
  const [maxBudget, setMaxBudget] = useState("5000");
  const [discipline, setDiscipline] = useState("Software Engineering");
  const [skillsText, setSkillsText] = useState("TypeScript, React");
  const [deadlineDays, setDeadlineDays] = useState("21");
  const [workArrangement, setWorkArrangement] = useState<"REMOTE" | "HYBRID" | "ONSITE">("REMOTE");
  const [experienceLevel, setExperienceLevel] = useState<"MID" | "SENIOR" | "STAFF">("MID");
  const [location, setLocation] = useState("Remote");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const myUserId = data?.currentUser?.id;
  const clientJobs = (data?.jobs ?? []).filter(
    (j) => j.ownerType === "INDIVIDUAL_CLIENT" && Boolean(myUserId && j.clientUserId === myUserId)
  );
  const clientJobIds = new Set(clientJobs.map((job) => job.id));
  const clientApps = (data?.applications ?? []).filter(
    (a) =>
      a.ownerType === "INDIVIDUAL_CLIENT" &&
      clientJobIds.has(a.jobId)
  );
  const clientAgreements = (data?.agreements ?? []).filter(
    (a) => a.ownerType === "INDIVIDUAL_CLIENT"
  );

  const clientFreelancerProfiles = data?.publicFreelancerProfiles ?? {};

  const navItems = [
    {
      label: "Projects & Checkout",
      to: "#projects",
      active: tab === "projects",
      onClick: () => setTab("projects"),
    },
    {
      label: "Proposals",
      to: "#proposals",
      active: tab === "proposals",
      onClick: () => setTab("proposals"),
    },
    {
      label: "Post Brief",
      to: "#post",
      active: tab === "post",
      onClick: () => setTab("post"),
    },
  ];

  async function handlePost(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setNotice("");
    setError("");
    try {
      const minimum = Number(minBudget);
      const maximum = Number(maxBudget);
      if (!Number.isFinite(minimum) || !Number.isFinite(maximum) || minimum < 100 || maximum < minimum) {
        throw new Error("Enter a valid budget range. The maximum must be at least the minimum.");
      }
      const requiredSkills = skillsText.split(",").map((skill) => skill.trim()).filter(Boolean).slice(0, 12);
      await createJob({
        title,
        summary,
        description: description.trim() || summary,
        discipline,
        minimumBudget: minimum,
        maximumBudget: maximum,
        employmentType: "FREELANCE",
        workArrangement,
        experienceLevel,
        location,
        deadlineDays: Number(deadlineDays),
        requiredSkills,
        salaryPeriod: "FIXED_PROJECT",
      });
      setTitle("");
      setSummary("");
      setDescription("");
      setNotice("Project brief posted to ZENTRIX marketplace.");
      setTab("proposals");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not publish brief");
    } finally {
      setBusy(false);
    }
  }

  return (
    <WorkspaceShell
      workspace="Individual Client"
      breadcrumb={
        tab === "projects"
          ? "Projects & Checkout"
          : tab === "proposals"
            ? "Proposals"
            : "Post Brief"
      }
      navItems={navItems}
    >
      <div className="mb-6 grid items-center gap-6 rounded-2xl border border-[#DCE5F5] bg-white p-6 lg:grid-cols-[1.35fr_0.65fr]">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#6757C8]">
            Founder & Client Console
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold text-[#1C2459]">
            Client Project Workspace
          </h1>
          <p className="mt-1.5 text-sm text-[#59617F]">
            Manage technical projects with clear kickoff and completion payment milestones.
          </p>
        </div>
        <div className="overflow-hidden rounded-xl border border-[#DCE5F5] bg-[#1C2459]">
          <SafeImage
            src="/src/assets/images/bento_client_founder_1797449893114.jpg"
            alt="Founder reviewing technical milestones in studio lounge"
            className="h-28 w-full object-cover"
            fallbackTitle="Client Workspace"
          />
        </div>
      </div>

      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <span className="text-xs font-medium text-[#59617F]">
          {clientAgreements.length} agreements · {clientApps.length} proposals · {clientJobs.length} briefs
        </span>

        <div className="flex gap-1 rounded-lg border border-[#DCE5F5] bg-white p-1">
          {(
            [
              ["projects", `Agreements (${clientAgreements.length})`],
              ["proposals", `Proposals (${clientApps.length})`],
              ["post", "Post Brief"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors ${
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
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {tab === "projects" && (
        <div className="space-y-6">
          {clientAgreements.length === 0 ? (
            <div className="rounded-xl border border-[#DCE5F5] bg-white p-10 text-center">
              <p className="text-sm font-semibold text-[#1C2459]">
                No client agreements yet
              </p>
              <p className="mt-1 text-xs text-[#59617F]">
                Post a project brief and accept a freelancer proposal to initialize a project payment agreement.
              </p>
              <button
                type="button"
                onClick={() => setTab("post")}
                className="mt-4 rounded-lg bg-[#1C2459] px-4 py-2 text-xs font-semibold text-[#D8F04A]"
              >
                Post a Brief
              </button>
            </div>
          ) : (
            clientAgreements.map((agr) => {
            const upfront = agr.installments.find((i) => i.stage === "UPFRONT_40");
            const completion = agr.installments.find((i) => i.stage === "COMPLETION_60");
            return (
              <section
                key={agr.id}
                className="rounded-2xl border border-[#DCE5F5] bg-white p-6"
              >
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#DCE5F5] pb-4">
                  <div>
                    <p className="text-xs font-semibold text-[#6757C8]">
                      Freelancer: {agr.freelancerName} · {agr.status.replaceAll("_", " ")}
                    </p>
                    <h2 className="mt-1 font-display text-xl font-bold text-[#1C2459]">
                      {agr.jobTitle}
                    </h2>
                  </div>
                  <div className="text-right">
                    <p className="font-mono text-lg font-bold tabular-nums text-[#1C2459]">
                      ${agr.totalAmount.toLocaleString()} {agr.currency}
                    </p>
                    {agr.status !== "DISPUTED" && agr.status !== "REFUNDED" && (
                      <button
                        type="button"
                        onClick={() => setDisputeTarget(agr)}
                        className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-[#D97706] hover:underline"
                      >
                        <AlertTriangle className="h-3.5 w-3.5" />
                        <span>Dispute / Refund</span>
                      </button>
                    )}
                  </div>
                </div>

                {!agr.clientConfirmedAt && (
                  <div className="mt-4 flex items-center justify-between rounded-xl border border-[#DCE5F5] bg-[#EAF6FF] p-4">
                    <p className="text-xs font-medium text-[#1C2459]">
                      Confirm agreement terms before funding kickoff.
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
                  <div className="rounded-xl border border-[#DCE5F5] bg-[#F4F7FF]/60 p-4">
                    <p className="text-xs font-semibold text-[#1C2459]">
                      Kickoff payment (${agr.upfrontAmount.toLocaleString()})
                    </p>
                    {upfront?.paidAt ? (
                      <p className="mt-2 text-xs font-semibold text-[#16A34A]">
                        {upfront.status} via {upfront.provider} ({upfront.transactionRef || "verified"})
                      </p>
                    ) : (
                      <button
                        type="button"
                        disabled={busy || agr.status !== "ACTIVE"}
                        onClick={() =>
                          setCheckoutTarget({ agreement: agr, stage: "UPFRONT_40" })
                        }
                        className="mt-3 inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#1C2459] px-3.5 text-xs font-semibold text-white disabled:opacity-45"
                      >
                        <CreditCard className="h-3.5 w-3.5" />
                        <span>Open kickoff checkout</span>
                      </button>
                    )}
                  </div>

                  <div className="rounded-xl border border-[#DCE5F5] bg-[#F4F7FF]/60 p-4">
                    <p className="text-xs font-semibold text-[#1C2459]">
                      Completion payment (${agr.completionAmount.toLocaleString()})
                    </p>
                    {completion?.paidAt ? (
                      <p className="mt-2 text-xs font-semibold text-[#16A34A]">
                        Completed & Payout Dispatched
                      </p>
                    ) : (
                      <button
                        type="button"
                        disabled={busy || agr.deliveryStatus !== "APPROVED" || agr.status !== "ACTIVE"}
                        onClick={() =>
                          setCheckoutTarget({ agreement: agr, stage: "COMPLETION_60" })
                        }
                        className="mt-3 inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#6757C8] px-3.5 text-xs font-semibold text-white disabled:opacity-45"
                      >
                        <CreditCard className="h-3.5 w-3.5" />
                        <span>Open completion checkout</span>
                      </button>
                    )}
                  </div>
                </div>

                {agr.submissions.length > 0 && (
                  <div className="mt-5 space-y-2 border-t border-[#DCE5F5] pt-4">
                    {agr.submissions.map((sub) => (
                      <div
                        key={sub.id}
                        className="rounded-lg border border-[#DCE5F5] bg-[#EAF6FF]/40 p-4 text-xs"
                      >
                        <p className="font-mono font-semibold text-[#1C2459]">
                          v{sub.version} · {sub.status}
                        </p>
                        <p className="mt-1.5 text-sm text-[#1C2459]">{sub.message}</p>
                        {sub.status === "SUBMITTED" && (
                          <div className="mt-3 flex gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setError("");
                                void reviewDelivery(agr.id, { decision: "APPROVED" }).catch(
                                  (err) =>
                                    setError(
                                      err instanceof Error
                                        ? err.message
                                        : "Could not approve delivery"
                                    )
                                );
                              }}
                              className="rounded-lg bg-[#16A34A] px-3.5 py-1.5 text-xs font-semibold text-white"
                            >
                              Approve Delivery
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setError("");
                                void reviewDelivery(agr.id, {
                                  decision: "REVISION_REQUESTED",
                                }).catch((err) =>
                                  setError(
                                    err instanceof Error
                                      ? err.message
                                      : "Could not request revision"
                                  )
                                );
                              }}
                              className="rounded-lg border border-[#DCE5F5] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#1C2459]"
                            >
                              Request Revision
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </section>
            );
          })
          )}
        </div>
      )}

      {tab === "proposals" && (
        <div className="space-y-6">
          {clientJobs.length > 0 && (
            <div className="rounded-xl border border-[#DCE5F5] bg-white p-6">
              <h2 className="font-display text-lg font-bold text-[#1C2459]">
                Your Published Briefs ({clientJobs.length})
              </h2>
              <div className="mt-4 divide-y divide-[#DCE5F5]">
                {clientJobs.map((job) => (
                  <div
                    key={job.id}
                    className="flex flex-wrap items-center justify-between gap-4 py-3.5"
                  >
                    <div>
                      <p className="font-semibold text-[#1C2459]">{job.title}</p>
                      <p className="text-xs text-[#59617F] tabular-nums">
                        ${job.minimumBudget.toLocaleString()} · {job.applicationsCount} proposals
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
                            err instanceof Error ? err.message : "Could not update brief status"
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
          )}

          {clientApps.length === 0 ? (
            <div className="rounded-xl border border-[#DCE5F5] bg-white p-10 text-center">
              <p className="text-sm font-semibold text-[#1C2459]">
                No incoming freelancer proposals yet
              </p>
              <p className="mt-1 text-xs text-[#59617F]">
                Once you post a brief, submitted proposals will appear here for review and contract initialization.
              </p>
            </div>
          ) : (
            clientApps.map((app) => {
              const profile = clientFreelancerProfiles[app.freelancerId];
              const githubUrl = safeExternalHref(
                profile?.githubHandle
                  ? profile.githubHandle.startsWith("http")
                    ? profile.githubHandle
                    : `https://github.com/${profile.githubHandle.replace(/^@/, "")}`
                  : undefined
              );
              const websiteUrl = safeExternalHref(profile?.websiteUrl);
              return (
              <div
                key={app.id}
                className="rounded-xl border border-[#DCE5F5] bg-white p-6"
              >
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <p className="text-xs font-semibold text-[#6757C8]">{app.jobTitle}</p>
                    <h2 className="mt-1 font-display text-lg font-bold text-[#1C2459]">
                      {app.freelancerName}
                    </h2>
                    <p className="mt-1 text-xs text-[#59617F]">{app.freelancerHeadline}</p>
                  </div>
                  <div className="text-right">
                    <p className="font-mono text-sm font-bold tabular-nums text-[#1C2459]">
                      ${app.proposedRate.toLocaleString()} {app.currency}
                    </p>
                    <p className="text-xs text-[#59617F]">Project price</p>
                    <p className="text-xs text-[#59617F] tabular-nums">
                      {app.estimatedDays} days · Status: {app.status}
                    </p>
                  </div>
                </div>
                <p className="mt-3 text-sm leading-6 text-[#59617F]">{app.coverNote}</p>
                <FreelancerProposalProfile
                  profile={data?.publicFreelancerProfiles?.[app.freelancerId]}
                />
                {profile && (
                  <div className="mt-5 rounded-xl border border-[#DCE5F5] bg-[#F4F7FF]/60 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-xs font-bold uppercase tracking-wide text-[#1C2459]">
                        Freelancer profile
                      </h3>
                      <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
                        {profile.identityVerified && (
                          <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-emerald-700">
                            Identity verified
                          </span>
                        )}
                        <span className="rounded-full bg-white px-2.5 py-1 text-[#59617F]">
                          {profile.availability.replaceAll("_", " ")}
                        </span>
                      </div>
                    </div>
                    {profile.bio && (
                      <p className="mt-2 text-sm leading-6 text-[#59617F]">{profile.bio}</p>
                    )}
                    {profile.location && (
                      <p className="mt-2 text-xs text-[#59617F]">Location: {profile.location}</p>
                    )}
                    {(githubUrl || websiteUrl) && (
                      <div className="mt-3 flex flex-wrap gap-3 text-xs font-semibold text-[#6757C8]">
                        {githubUrl && <a href={githubUrl} target="_blank" rel="noreferrer" className="hover:underline">GitHub profile ↗</a>}
                        {websiteUrl && <a href={websiteUrl} target="_blank" rel="noreferrer" className="hover:underline">Website ↗</a>}
                      </div>
                    )}
                    {profile.skills.length > 0 && (
                      <div className="mt-4">
                        <p className="text-[11px] font-bold uppercase tracking-wide text-[#59617F]">Skills</p>
                        <div className="mt-2 flex flex-wrap gap-2">
                          {profile.skills.slice(0, 8).map((skill) => (
                            <span key={skill.id} className="rounded-full border border-[#DCE5F5] bg-white px-2.5 py-1 text-[11px] text-[#1C2459]">
                              {skill.name} · {skill.proficiency.toLowerCase()}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                    {profile.portfolio.length > 0 && (
                      <div className="mt-4">
                        <p className="text-[11px] font-bold uppercase tracking-wide text-[#59617F]">Selected portfolio work</p>
                        <div className="mt-2 grid gap-2 sm:grid-cols-2">
                          {profile.portfolio.slice(0, 2).map((item) => {
                            const repoUrl = safeExternalHref(item.repositoryUrl);
                            const liveUrl = safeExternalHref(item.liveUrl);
                            return (
                              <div key={item.id} className="rounded-lg border border-[#DCE5F5] bg-white p-3">
                                <p className="text-xs font-semibold text-[#1C2459]">{item.title}</p>
                                <p className="mt-1 text-xs leading-5 text-[#59617F]">{item.summary}</p>
                                <p className="mt-2 text-[11px] text-[#59617F]">{item.role} · {item.discipline}</p>
                                {item.stack.length > 0 && (
                                  <p className="mt-1 text-[11px] text-[#59617F]">Stack: {item.stack.slice(0, 5).join(", ")}</p>
                                )}
                                {(repoUrl || liveUrl) && (
                                  <div className="mt-2 flex gap-3 text-[11px] font-semibold text-[#6757C8]">
                                    {repoUrl && <a href={repoUrl} target="_blank" rel="noreferrer" className="hover:underline">Repository ↗</a>}
                                    {liveUrl && <a href={liveUrl} target="_blank" rel="noreferrer" className="hover:underline">Live project ↗</a>}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                )}
                {app.status !== "ACCEPTED" && app.status !== "REJECTED" && app.status !== "WITHDRAWN" && (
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
                                setNotice("Proposal accepted and project agreement initialized.");
                                setTab("projects");
                              } else if (nextStatus === "REJECTED") {
                                setNotice("Proposal declined.");
                              } else {
                                setNotice(
                                  nextStatus === "SHORTLISTED"
                                    ? "Freelancer added to your shortlist."
                                    : "Proposal moved to interview."
                                );
                              }
                            })
                            .catch((err) =>
                              setError(
                                err instanceof Error
                                  ? err.message
                                  : "Could not update proposal status"
                              )
                            );
                        }}
                        className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
                          nextStatus === "ACCEPTED"
                            ? "bg-[#1C2459] text-white disabled:opacity-45"
                            : nextStatus === "REJECTED"
                              ? "border border-red-200 bg-white text-red-700 hover:border-red-400 disabled:opacity-45"
                              : "border border-[#DCE5F5] bg-white text-[#1C2459] hover:border-[#6757C8] disabled:opacity-45"
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              );
            })
          )}
        </div>
      )}

      {tab === "post" && (
        <form
          onSubmit={handlePost}
          className="max-w-3xl space-y-5 rounded-2xl border border-[#DCE5F5] bg-white p-7"
        >
          <div>
            <h2 className="font-display text-xl font-bold text-[#1C2459]">
              Post an Individual Client Project
            </h2>
            <p className="mt-1 text-sm text-[#59617F]">
              Give freelancers a clear scope, budget range and delivery expectations.
            </p>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#1C2459]">Project Title</label>
            <input
              type="text"
              required
              maxLength={140}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Build an e-commerce website"
              className="mt-1.5 h-10 w-full rounded-lg border border-[#DCE5F5] px-3 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#1C2459]">Short Summary</label>
            <textarea
              rows={2}
              required
              maxLength={2000}
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              placeholder="Briefly explain what you need built and the outcome you expect."
              className="mt-1.5 w-full rounded-lg border border-[#DCE5F5] p-3 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#1C2459]">Detailed Scope & Deliverables</label>
            <textarea
              rows={5}
              maxLength={5000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe the features, technical requirements, expected deliverables and how you will judge completion..."
              className="mt-1.5 w-full rounded-lg border border-[#DCE5F5] p-3 text-sm"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-[#1C2459]">Minimum Budget (USD)</label>
              <input
                type="number"
                min={100}
                max={1000000}
                required
                value={minBudget}
                onChange={(e) => setMinBudget(e.target.value)}
                className="mt-1.5 h-10 w-full rounded-lg border border-[#DCE5F5] px-3 font-mono text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#1C2459]">Maximum Budget (USD)</label>
              <input
                type="number"
                min={100}
                max={1000000}
                required
                value={maxBudget}
                onChange={(e) => setMaxBudget(e.target.value)}
                className="mt-1.5 h-10 w-full rounded-lg border border-[#DCE5F5] px-3 font-mono text-sm tabular-nums"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-[#1C2459]">Technical Discipline</label>
              <input
                type="text"
                maxLength={80}
                required
                value={discipline}
                onChange={(e) => setDiscipline(e.target.value)}
                placeholder="e.g. Web Development, AI & Data"
                className="mt-1.5 h-10 w-full rounded-lg border border-[#DCE5F5] px-3 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#1C2459]">Required Skills</label>
              <input
                type="text"
                value={skillsText}
                onChange={(e) => setSkillsText(e.target.value)}
                placeholder="TypeScript, React, PostgreSQL"
                className="mt-1.5 h-10 w-full rounded-lg border border-[#DCE5F5] px-3 text-sm"
              />
              <p className="mt-1 text-[11px] text-[#59617F]">Separate skills with commas (up to 12).</p>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label className="block text-xs font-semibold text-[#1C2459]">Delivery Deadline (days)</label>
              <input
                type="number"
                min={1}
                max={365}
                required
                value={deadlineDays}
                onChange={(e) => setDeadlineDays(e.target.value)}
                className="mt-1.5 h-10 w-full rounded-lg border border-[#DCE5F5] px-3 font-mono text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#1C2459]">Work Arrangement</label>
              <select
                value={workArrangement}
                onChange={(e) => setWorkArrangement(e.target.value as "REMOTE" | "HYBRID" | "ONSITE")}
                className="mt-1.5 h-10 w-full rounded-lg border border-[#DCE5F5] bg-white px-3 text-sm"
              >
                <option value="REMOTE">Remote</option>
                <option value="HYBRID">Hybrid</option>
                <option value="ONSITE">On-site</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#1C2459]">Experience Level</label>
              <select
                value={experienceLevel}
                onChange={(e) => setExperienceLevel(e.target.value as "MID" | "SENIOR" | "STAFF")}
                className="mt-1.5 h-10 w-full rounded-lg border border-[#DCE5F5] bg-white px-3 text-sm"
              >
                <option value="MID">Mid-level</option>
                <option value="SENIOR">Senior</option>
                <option value="STAFF">Staff / Lead</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#1C2459]">Location or Time Zone</label>
            <input
              type="text"
              maxLength={80}
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="Remote, Nairobi, or preferred time zone"
              className="mt-1.5 h-10 w-full rounded-lg border border-[#DCE5F5] px-3 text-sm"
            />
          </div>

          <div className="rounded-xl border border-[#DCE5F5] bg-[#F4F7FF]/70 p-4 text-xs text-[#59617F]">
            Your budget is the maximum total project price you are prepared to approve. A freelancer's expected payout proposal must fit within this budget before you can accept it.
          </div>

          <button
            type="submit"
            disabled={busy}
            className="rounded-lg bg-[#6757C8] px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
          >
            {busy ? "Publishing..." : "Publish Project Brief"}
          </button>
        </form>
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
