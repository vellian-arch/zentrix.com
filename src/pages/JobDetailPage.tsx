import React, { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Bookmark, CheckCircle2 } from "lucide-react";
import PublicShell from "../components/PublicShell";
import Seo from "../components/Seo";
import { useMarketplace } from "../context/MarketplaceContext";

export default function JobDetailPage() {
  const { jobId } = useParams();
  const navigate = useNavigate();
  const { data, loading, toggleBookmark, applyToJob } = useMarketplace();

  const currentUser = data?.authenticated ? data.currentUser : null;
  const job = (data?.jobs ?? []).find((j) => j.id === jobId);
  const existingApp = currentUser
    ? (data?.applications ?? []).find(
        (a) =>
          a.jobId === jobId &&
          a.freelancerId === currentUser.id &&
          a.status !== "WITHDRAWN"
      )
    : undefined;

  const [proposedRate, setProposedRate] = useState("5000");
  const jobIsPublic = Boolean(job && job.status === "PUBLISHED");
  const seoTitle = jobIsPublic ? `${job!.title} | Technology Project on ZENTRIX` : "Technology Opportunity | ZENTRIX";
  const seoDescription = jobIsPublic
    ? `Explore the ${job!.title} opportunity on ZENTRIX. Review the project details, required skills, budget, and application information.`
    : "Explore technology freelance projects and opportunities on ZENTRIX.";
  const [estimatedDays, setEstimatedDays] = useState("21");
  const [coverNote, setCoverNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);

  useEffect(() => {
    if (job) {
      setProposedRate(String(Math.round(((job.minimumBudget + job.maximumBudget) / 2) * 0.6)));
      setEstimatedDays(String(job.deadlineDays));
    }
  }, [job]);

  if (loading && !data) {
    return (
      <PublicShell>
      <Seo title={seoTitle} description={seoDescription} path={`/jobs/${encodeURIComponent(jobId ?? "")}`} />
        <Seo title={seoTitle} description={seoDescription} path={`/jobs/${encodeURIComponent(jobId ?? "")}`} />
        <div className="mx-auto max-w-[1200px] px-5 py-16 sm:px-8">
          <div className="h-64 animate-pulse rounded-2xl border border-[#DCE5F5] bg-white" />
        </div>
      </PublicShell>
    );
  }

  if (!job) {
    return (
      <PublicShell>
        <Seo title="Opportunity not found | ZENTRIX" description="This technology opportunity is unavailable." path={`/jobs/${encodeURIComponent(jobId ?? "")}`} indexable={false} />
        <div className="mx-auto max-w-3xl px-5 py-20 text-center">
          <h1 className="font-display text-2xl font-bold text-[#1C2459]">
            Opportunity not found
          </h1>
          <Link
            to="/jobs"
            className="mt-5 inline-flex items-center gap-2 rounded-lg bg-[#1C2459] px-4 py-2.5 text-sm font-semibold text-white"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Back to opportunities</span>
          </Link>
        </div>
      </PublicShell>
    );
  }

  const saved = (data?.bookmarks ?? []).includes(job.id);
  const company = job.organizationId
    ? (data?.companies ?? []).find((c) => c.id === job.organizationId)
    : null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!job) return;
    setSubmitting(true);
    setError("");
    try {
      await applyToJob(job.id, {
        proposedRate: Number(proposedRate) || job.minimumBudget,
        estimatedDays: Number(estimatedDays) || job.deadlineDays,
        coverNote,
      });
      setSuccess(true);
      setCoverNote("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not submit proposal");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <PublicShell>
      <Seo title={seoTitle} description={seoDescription} path={`/jobs/${encodeURIComponent(jobId ?? "")}`} indexable={jobIsPublic} />
      <div className="mx-auto max-w-[1200px] px-5 py-10 sm:px-8">
        <Link
          to="/jobs"
          className="inline-flex items-center gap-2 text-xs font-semibold text-[#59617F] hover:text-[#1C2459]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>All opportunities</span>
        </Link>

        <div className="mt-6 grid gap-8 lg:grid-cols-[1.35fr_0.85fr]">
          {/* Main Brief */}
          <div className="rounded-2xl border border-[#DCE5F5] bg-white p-7 sm:p-9">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-2 text-xs text-[#59617F]">
                <span className="font-semibold text-[#1C2459]">
                  {job.organizationName || job.clientName}
                </span>
                {job.organizationVerified && (
                  <CheckCircle2 className="h-3.5 w-3.5 text-[#16A34A]" />
                )}
                <span aria-hidden="true">·</span>
                <span>{job.discipline}</span>
                <span aria-hidden="true">·</span>
                <span>{job.location}</span>
              </div>

              <button
                type="button"
                onClick={() => {
                  if (!currentUser) {
                    navigate(`/login?next=${encodeURIComponent(`/jobs/${job.id}`)}`);
                    return;
                  }
                  void toggleBookmark(job.id);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCE5F5] px-3 py-1.5 text-xs font-semibold text-[#1C2459] hover:border-[#6757C8]"
              >
                <Bookmark
                  className="h-3.5 w-3.5"
                  fill={saved ? "currentColor" : "none"}
                />
                <span>{saved ? "Saved" : "Save role"}</span>
              </button>
            </div>

            <h1 className="mt-4 font-display text-3xl font-bold tracking-tight text-[#1C2459]">
              {job.title}
            </h1>

            <div className="mt-5 grid grid-cols-3 gap-4 border-y border-[#DCE5F5] py-4">
              <div>
                <p className="text-xs text-[#59617F]">Budget Range</p>
                <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-[#1C2459]">
                  ${job.minimumBudget.toLocaleString()} - ${job.maximumBudget.toLocaleString()}
                </p>
              </div>
              <div>
                <p className="text-xs text-[#59617F]">Target Timeline</p>
                <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-[#1C2459]">
                  {job.deadlineDays} days
                </p>
              </div>
              <div>
                <p className="text-xs text-[#59617F]">Payment Schedule</p>
                <p className="mt-1 font-mono text-sm font-semibold tabular-nums text-[#1C2459]">
                  40% / 60%
                </p>
              </div>
            </div>

            <div className="mt-6">
              <h2 className="font-display text-base font-bold text-[#1C2459]">
                Project Scope
              </h2>
              <p className="mt-2.5 text-sm leading-7 text-[#59617F]">{job.summary}</p>
              <p className="mt-3 text-sm leading-7 text-[#1C2459]/90">{job.description}</p>
            </div>

            <div className="mt-7 border-t border-[#DCE5F5] pt-6">
              <h2 className="font-display text-base font-bold text-[#1C2459]">
                Required Technical Capabilities
              </h2>
              <p className="mt-2 text-sm text-[#59617F]">
                {job.requiredSkills.join(" · ")}
              </p>
            </div>

            {company && (
              <div className="mt-7 rounded-xl border border-[#DCE5F5] bg-[#EAF6FF]/60 p-5">
                <div className="flex items-center justify-between gap-3">
                  <p className="font-display text-sm font-bold text-[#1C2459]">
                    About {company.name}
                  </p>
                  <Link
                    to="/companies"
                    className="text-xs font-semibold text-[#6757C8] hover:underline"
                  >
                    Company profile
                  </Link>
                </div>
                <p className="mt-2 text-xs leading-5 text-[#59617F]">{company.summary}</p>
                <p className="mt-2 font-mono text-xs tabular-nums text-[#1C2459]">
                  Avg response: {company.responseTimeHours}h · {company.headquarters}
                </p>
              </div>
            )}
          </div>

          {/* Proposal Form */}
          <div className="h-fit rounded-2xl border border-[#DCE5F5] bg-white p-7">
            <h2 className="font-display text-xl font-bold text-[#1C2459]">
              Submit Proposal
            </h2>
            <p className="mt-1.5 text-xs leading-5 text-[#59617F]">
              Enter the amount you expect to receive for completing this project. The client will see the agreed project price.
            </p>

            {!currentUser ? (
              <div className="mt-6 rounded-xl border border-[#DCE5F5] bg-[#EAF6FF]/70 p-5">
                <p className="text-sm font-semibold text-[#1C2459]">
                  Sign in to submit a proposal
                </p>
                <p className="mt-1.5 text-xs leading-5 text-[#59617F]">
                  Create a Freelancer account or sign in to propose milestones, confirm agreements, and receive automated payouts.
                </p>
                <div className="mt-4 flex flex-wrap gap-2.5">
                  <Link
                    to={`/login?next=${encodeURIComponent(`/jobs/${job.id}`)}`}
                    className="rounded-lg bg-[#1C2459] px-4 py-2 text-xs font-semibold text-white"
                  >
                    Sign in
                  </Link>
                  <Link
                    to={`/register?role=FREELANCER&next=${encodeURIComponent(`/jobs/${job.id}`)}`}
                    className="rounded-lg bg-[#6757C8] px-4 py-2 text-xs font-semibold text-white"
                  >
                    Create Freelancer Account
                  </Link>
                </div>
              </div>
            ) : currentUser.role !== "FREELANCER" ? (
              <div className="mt-6 rounded-xl border border-[#DCE5F5] bg-[#F4F7FF] p-5">
                <p className="text-sm font-semibold text-[#1C2459]">
                  Freelancer account required to bid
                </p>
                <p className="mt-1.5 text-xs leading-5 text-[#59617F]">
                  You are currently signed in as {currentUser.firstName} ({currentUser.role.toLowerCase().replaceAll("_", " ")}). Proposals can only be submitted from a Freelancer account.
                </p>
              </div>
            ) : existingApp || success ? (
              <div className="mt-6 rounded-xl border border-[#DCE5F5] bg-[#EAF6FF] p-5">
                <p className="text-sm font-semibold text-[#1C2459]">
                  Proposal submitted
                </p>
                <p className="mt-1.5 text-xs leading-5 text-[#59617F]">
                  Your proposal is active in your Freelancer Workspace. Track review status or accept terms once shortlisted.
                </p>
                <Link
                  to="/dashboard/applications"
                  className="mt-4 inline-flex rounded-lg bg-[#1C2459] px-4 py-2 text-xs font-semibold text-white"
                >
                  View in Applications
                </Link>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="mt-6 space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="proposed-rate"
                      className="block text-xs font-semibold text-[#1C2459]"
                    >
                      Your Expected Payout ({job.currency})
                    </label>
                    <input
                      id="proposed-rate"
                      type="number"
                      min={100}
                      required
                      value={proposedRate}
                      onChange={(e) => setProposedRate(e.target.value)}
                      className="mt-1.5 h-10 w-full rounded-lg border border-[#DCE5F5] px-3 font-mono text-sm tabular-nums text-[#1C2459]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="estimated-days"
                      className="block text-xs font-semibold text-[#1C2459]"
                    >
                      Timeline (Days)
                    </label>
                    <input
                      id="estimated-days"
                      type="number"
                      min={1}
                      required
                      value={estimatedDays}
                      onChange={(e) => setEstimatedDays(e.target.value)}
                      className="mt-1.5 h-10 w-full rounded-lg border border-[#DCE5F5] px-3 font-mono text-sm tabular-nums text-[#1C2459]"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="cover-note"
                    className="block text-xs font-semibold text-[#1C2459]"
                  >
                    Technical Approach & Relevant Experience
                  </label>
                  <textarea
                    id="cover-note"
                    rows={5}
                    required
                    value={coverNote}
                    onChange={(e) => setCoverNote(e.target.value)}
                    placeholder="Outline how you will structure milestones and deliver this scope..."
                    className="mt-1.5 w-full rounded-lg border border-[#DCE5F5] p-3 text-sm text-[#1C2459] placeholder:text-[#59617F]/60"
                  />
                </div>

                {error && (
                  <p className="text-xs font-medium text-[#DC2626]" role="alert">
                    {error}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full rounded-lg bg-[#6757C8] px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#5143AE] disabled:opacity-60"
                >
                  {submitting ? "Submitting proposal..." : "Submit Proposal"}
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    </PublicShell>
  );
}
