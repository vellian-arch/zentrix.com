import React, { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { CheckCircle2, ExternalLink, Search, Star } from "lucide-react";
import PublicShell from "../components/PublicShell";
import Seo from "../components/Seo";
import SafeImage from "../components/SafeImage";
import { useMarketplace } from "../context/MarketplaceContext";
import type { CompanyOrganization } from "../shared/types";
import { safeExternalHref } from "../utils/url";

export default function CompaniesPage() {
  const { data, addCompanyReview } = useMarketplace();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const [projectTitle, setProjectTitle] = useState("");
  const [rating, setRating] = useState("5");
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [reviewNotice, setReviewNotice] = useState("");
  const [reviewError, setReviewError] = useState("");

  const companies = (data?.companies ?? []).filter(
    (organization) => organization.verified && organization.verificationStatus === "VERIFIED"
  );
  const jobs = data?.jobs ?? [];

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return companies.filter((org) => {
      if (statusFilter !== "ALL" && org.hiringStatus !== statusFilter) return false;
      if (q) {
        const hay = `${org.name} ${org.industry} ${org.headquarters} ${org.summary}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [companies, search, statusFilter]);

  const activeCompany: CompanyOrganization | null =
    companies.find((c) => c.id === selectedId) ?? filtered[0] ?? null;
  const completedCompanyAgreements = activeCompany
    ? (data?.agreements ?? []).filter(
        (agreement) =>
          agreement.organizationId === activeCompany.id &&
          agreement.status === "COMPLETED" &&
          agreement.deliveryStatus === "APPROVED" &&
          agreement.payoutStatus === "DISPATCHED"
      )
    : [];
  const canReviewCompany =
    data?.currentUser?.role === "FREELANCER" &&
    completedCompanyAgreements.length > 0;
  const hasReviewedCompany = Boolean(
    activeCompany &&
      completedCompanyAgreements.some((agreement) =>
        activeCompany.reviews.some((review) => review.agreementId === agreement.id)
      )
  );

  const activeCompanyJobs = activeCompany
    ? jobs.filter((j) => j.organizationId === activeCompany.id && j.status === "PUBLISHED")
    : [];

  async function handleAddReview(e: React.FormEvent) {
    e.preventDefault();
    if (!activeCompany || !comment.trim()) return;
    setBusy(true);
    setReviewNotice("");
    setReviewError("");
    try {
      await addCompanyReview(activeCompany.id, {
        rating: Number(rating) || 5,
        projectTitle,
        comment,
      });
      setProjectTitle("");
      setComment("");
      setReviewNotice("Review published to organization profile.");
    } catch (err) {
      setReviewError(err instanceof Error ? err.message : "Could not publish review");
    } finally {
      setBusy(false);
    }
  }

  return (
    <PublicShell>
      <Seo title="Technology Companies Hiring | ZENTRIX" description="Discover technology organizations, explore their work, and connect with companies looking for independent technology talent on ZENTRIX." path="/companies" />
      {/* Header Banner */}
      <section className="border-b border-[#DCE5F5] bg-white">
        <div className="mx-auto grid max-w-[1440px] items-center gap-10 px-5 py-12 sm:px-8 lg:grid-cols-[1.15fr_0.85fr] lg:px-12">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#6757C8]">
              Verified Organizations
            </p>
            <h1 className="mt-3 font-display text-3xl font-bold tracking-tight text-[#1C2459] sm:text-4xl">
              Technology companies hiring on ZENTRIX
            </h1>
            <p className="mt-3 max-w-2xl text-sm leading-6 text-[#59617F]">
              Inspect verified engineering organizations, typical project budgets, response times, and contractor reviews before submitting your proposal.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Link
                to="/company"
                className="rounded-lg bg-[#1C2459] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#121940] whitespace-nowrap"
              >
                Open Company Workspace
              </Link>
              <Link
                to="/register"
                className="rounded-lg border border-[#DCE5F5] bg-white px-4 py-2.5 text-sm font-semibold text-[#1C2459] hover:border-[#6757C8] whitespace-nowrap"
              >
                Register Organization
              </Link>
            </div>
          </div>

          <div className="overflow-hidden rounded-2xl border border-[#DCE5F5] bg-[#F4F7FF]">
            <SafeImage
              src="/src/assets/images/company_hq_nordic_1797447802928.jpg"
              alt="Modern Nordic software engineering studio interior"
              className="h-56 w-full object-cover sm:h-64"
              fallbackTitle="Verified Engineering Organizations"
            />
          </div>
        </div>
      </section>

      {/* Filter Bar */}
      <section className="border-b border-[#DCE5F5] bg-[#EAF6FF]/50">
        <div className="mx-auto flex max-w-[1440px] flex-col gap-4 px-5 py-5 sm:px-8 lg:flex-row lg:items-center lg:justify-between lg:px-12">
          <div className="flex max-w-md flex-1 items-center gap-2.5 rounded-lg border border-[#DCE5F5] bg-white px-3.5">
            <Search className="h-4 w-4 shrink-0 text-[#59617F]" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search companies by name, industry, or city..."
              className="h-10 w-full bg-transparent text-sm text-[#1C2459] outline-none placeholder:text-[#59617F]/70"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1 rounded-lg border border-[#DCE5F5] bg-white p-1">
            {[
              ["ALL", "All Teams"],
              ["ACTIVELY_HIRING", "Actively Hiring"],
              ["SELECTIVE", "Selective"],
              ["PROJECT_BASED", "Project Based"],
            ].map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setStatusFilter(val)}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  statusFilter === val
                    ? "bg-[#1C2459] text-white"
                    : "text-[#59617F] hover:text-[#1C2459]"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Directory Grid + Detail Inspector */}
      <section className="mx-auto max-w-[1440px] px-5 py-10 sm:px-8 lg:px-12">
        <div className="grid gap-8 lg:grid-cols-[1.05fr_0.95fr]">
          <div className="space-y-4">
            {filtered.length === 0 ? (
              <div className="rounded-xl border border-[#DCE5F5] bg-white p-10 text-center">
                <p className="text-sm font-semibold text-[#1C2459]">
                  No companies match your filter
                </p>
              </div>
            ) : (
              filtered.map((org) => {
                const isSelected = activeCompany?.id === org.id;
                return (
                  <button
                    key={org.id}
                    type="button"
                    onClick={() => {
                      setSelectedId(org.id);
                      setReviewNotice("");
                    }}
                    className={`w-full rounded-xl border p-6 text-left transition-colors ${
                      isSelected
                        ? "border-[#6757C8] bg-white"
                        : "border-[#DCE5F5] bg-white/80 hover:border-[#6757C8]"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <div className="flex items-center gap-2">
                          <h2 className="font-display text-lg font-bold text-[#1C2459]">
                            {org.name}
                          </h2>
                          {org.verified && (
                            <CheckCircle2
                              className="h-4 w-4 text-[#16A34A]"
                              aria-label="Verified company"
                            />
                          )}
                        </div>
                        <p className="mt-1 text-xs text-[#59617F]">
                          {org.industry} · {org.headquarters} · {org.size}
                        </p>
                      </div>
                      <span className="font-mono text-xs font-semibold tabular-nums text-[#6757C8] whitespace-nowrap">
                        {org.openRolesCount} open roles
                      </span>
                    </div>

                    <p className="mt-3 text-sm leading-6 text-[#59617F]">{org.summary}</p>

                    <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-[#DCE5F5] pt-3 text-xs text-[#59617F]">
                      <span className="font-mono tabular-nums text-[#1C2459]">
                        {org.typicalBudgetRange}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">
                        Avg response {org.responseTimeHours}h
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{org.preferredArrangement.toLowerCase()}</span>
                    </div>
                  </button>
                );
              })
            )}
          </div>

          {/* Right Inspector */}
          {activeCompany && (
            <aside className="h-fit rounded-2xl border border-[#DCE5F5] bg-white p-7 lg:sticky lg:top-24">
              <div className="flex items-start justify-between gap-4 border-b border-[#DCE5F5] pb-5">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="font-display text-2xl font-bold text-[#1C2459]">
                      {activeCompany.name}
                    </h2>
                    {activeCompany.verified && (
                      <CheckCircle2 className="h-4 w-4 text-[#16A34A]" />
                    )}
                  </div>
                  <p className="mt-1 text-xs text-[#59617F]">
                    {activeCompany.industry} · {activeCompany.headquarters}
                  </p>
                </div>
                {safeExternalHref(activeCompany.website) && (
                  <a
                    href={safeExternalHref(activeCompany.website)!}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#6757C8] hover:underline whitespace-nowrap"
                  >
                    <span>Website</span>
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                )}
              </div>

              <p className="mt-5 text-sm leading-6 text-[#59617F]">
                {activeCompany.summary}
              </p>

              <div className="mt-6">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[#1C2459]">
                  Hiring Preferences
                </h3>
                <ul className="mt-2.5 space-y-1.5 text-sm text-[#59617F]">
                  {activeCompany.hiringPreferences.map((pref) => (
                    <li key={pref} className="flex items-center gap-2">
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#6757C8]" />
                      <span>{pref}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="mt-6 border-t border-[#DCE5F5] pt-5">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[#1C2459]">
                  Open Roles ({activeCompanyJobs.length})
                </h3>
                {activeCompanyJobs.length === 0 ? (
                  <p className="mt-2 text-xs text-[#59617F]">
                    No active public briefs right now.
                  </p>
                ) : (
                  <div className="mt-3 space-y-2.5">
                    {activeCompanyJobs.map((job) => (
                      <Link
                        key={job.id}
                        to={`/jobs/${job.id}`}
                        className="flex items-center justify-between gap-3 rounded-lg border border-[#DCE5F5] bg-[#F4F7FF]/70 px-4 py-3 hover:border-[#6757C8]"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-[#1C2459]">
                            {job.title}
                          </p>
                          <p className="text-xs text-[#59617F]">
                            {job.workArrangement.toLowerCase()} · {job.deadlineDays}d
                          </p>
                        </div>
                        <span className="shrink-0 font-mono text-xs font-semibold tabular-nums text-[#6757C8]">
                          ${job.minimumBudget.toLocaleString()}+
                        </span>
                      </Link>
                    ))}
                  </div>
                )}
              </div>

              <div className="mt-6 border-t border-[#DCE5F5] pt-5">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[#1C2459]">
                  Contractor Reviews ({activeCompany.reviews.length})
                </h3>
                {activeCompany.reviews.length > 0 && (
                  <div className="mt-3 space-y-3">
                    {activeCompany.reviews.map((rev) => (
                      <div
                        key={rev.id}
                        className="rounded-lg border border-[#DCE5F5] bg-[#EAF6FF]/50 p-4"
                      >
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-semibold text-[#1C2459]">
                            {rev.reviewerName} · {rev.reviewerRole}
                          </span>
                          <span className="inline-flex items-center gap-1 font-mono font-semibold tabular-nums text-[#1C2459]">
                            <Star className="h-3.5 w-3.5 fill-[#D8F04A] text-[#1C2459]" />
                            {rev.rating.toFixed(1)}
                          </span>
                        </div>
                        <p className="mt-1 text-[11px] font-medium text-[#6757C8]">
                          {rev.projectTitle}
                        </p>
                        <p className="mt-1.5 text-xs leading-5 text-[#59617F]">
                          "{rev.comment}"
                        </p>
                      </div>
                    ))}
                  </div>
                )}

                {!data?.authenticated ? (
                  <div className="mt-4 border-t border-[#DCE5F5] pt-4 text-xs">
                    <p className="font-semibold text-[#1C2459]">
                      Share a contractor review
                    </p>
                    <p className="mt-1 text-[#59617F]">
                      Sign in with your ZENTRIX account to publish a verified review.
                    </p>
                    <Link
                      to="/login?next=/companies"
                      className="mt-3 inline-flex rounded-lg bg-[#1C2459] px-3.5 py-2 text-xs font-semibold text-white"
                    >
                      Sign in to review
                    </Link>
                  </div>
                ) : canReviewCompany && !hasReviewedCompany ? (
                  <form onSubmit={handleAddReview} className="mt-4 space-y-2.5 border-t border-[#DCE5F5] pt-4">
                    <p className="text-xs font-semibold text-[#1C2459]">
                      Share a contractor review
                    </p>
                    <div className="grid grid-cols-[1fr_110px] gap-2">
                      <input
                        type="text"
                        value={projectTitle}
                        onChange={(e) => setProjectTitle(e.target.value)}
                        placeholder="Project / scope title"
                        className="h-9 rounded-lg border border-[#DCE5F5] px-3 text-xs text-[#1C2459]"
                      />
                      <select
                        aria-label="Rating"
                        value={rating}
                        onChange={(e) => setRating(e.target.value)}
                        className="h-9 rounded-lg border border-[#DCE5F5] bg-white px-2 text-xs font-semibold text-[#1C2459]"
                      >
                        <option value="5">5.0 ★</option>
                        <option value="4.5">4.5 ★</option>
                        <option value="4">4.0 ★</option>
                      </select>
                    </div>
                    <textarea
                      rows={2}
                      required
                      value={comment}
                      onChange={(e) => setComment(e.target.value)}
                      placeholder="Comment on spec clarity, review cadence, and payout speed..."
                      className="w-full rounded-lg border border-[#DCE5F5] p-2.5 text-xs text-[#1C2459]"
                    />
                    {reviewNotice && (
                      <p className="text-xs font-semibold text-[#16A34A]">{reviewNotice}</p>
                    )}
                    {reviewError && (
                      <p className="text-xs font-semibold text-[#DC2626]" role="alert">
                        {reviewError}
                      </p>
                    )}
                    <button
                      type="submit"
                      disabled={busy}
                      className="rounded-lg bg-[#1C2459] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#121940] disabled:opacity-60"
                    >
                      {busy ? "Publishing..." : "Post Review"}
                    </button>
                  </form>
                ) : (
                  <p className="mt-4 border-t border-[#DCE5F5] pt-4 text-xs leading-5 text-[#59617F]">
                    {hasReviewedCompany
                      ? "You have already reviewed a completed engagement with this organization."
                      : "Reviews are reserved for freelancers who have completed and received approval for a project with this organization."}
                  </p>
                )}
              </div>
            </aside>
          )}
        </div>
      </section>
    </PublicShell>
  );
}
