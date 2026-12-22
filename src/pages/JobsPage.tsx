import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Bookmark, CheckCircle2, Search } from "lucide-react";
import PublicShell from "../components/PublicShell";
import Seo from "../components/Seo";
import SafeImage from "../components/SafeImage";
import { useMarketplace } from "../context/MarketplaceContext";

function formatLabel(value: string) {
  return value
    .toLowerCase()
    .split("_")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

export default function JobsPage() {
  const { data, loading, toggleBookmark } = useMarketplace();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [search, setSearch] = useState(searchParams.get("search") ?? "");
  const [employmentType, setEmploymentType] = useState("");
  const [arrangement, setArrangement] = useState("");
  const [sortBy, setSortBy] = useState<"NEWEST" | "BUDGET_DESC" | "DEADLINE_ASC">("NEWEST");
  const [onlySaved, setOnlySaved] = useState(false);

  useEffect(() => {
    setSearch(searchParams.get("search") ?? "");
  }, [searchParams]);

  const bookmarks = data?.bookmarks ?? [];

  const filteredJobs = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = (data?.jobs ?? []).filter((job) => {
      if (job.status !== "PUBLISHED") return false;
      if (onlySaved && !bookmarks.includes(job.id)) return false;
      if (employmentType && job.employmentType !== employmentType) return false;
      if (arrangement && job.workArrangement !== arrangement) return false;
      if (q) {
        const hay = [
          job.title,
          job.summary,
          job.discipline,
          job.organizationName ?? "",
          job.clientName ?? "",
          ...job.requiredSkills,
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (sortBy === "BUDGET_DESC") {
      return [...list].sort((a, b) => b.maximumBudget - a.maximumBudget);
    }
    if (sortBy === "DEADLINE_ASC") {
      return [...list].sort((a, b) => a.deadlineDays - b.deadlineDays);
    }
    return list;
  }, [data?.jobs, search, employmentType, arrangement, sortBy, onlySaved, bookmarks]);

  function handleSearchChange(val: string) {
    setSearch(val);
    if (val.trim()) {
      setSearchParams({ search: val });
    } else {
      setSearchParams({});
    }
  }

  return (
    <PublicShell>
      <Seo title="Technology Jobs & Freelance Projects | ZENTRIX" description="Browse software engineering, product design, data, AI, cloud, and cybersecurity freelance opportunities and technology projects on ZENTRIX." path="/jobs" />
      <section className="border-b border-[#DCE5F5] bg-white">
        <div className="mx-auto max-w-[1440px] px-5 py-12 sm:px-8 lg:px-12">
          <div className="grid items-center gap-8 lg:grid-cols-[1.2fr_0.8fr]">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#B83D0D]">
                Opportunities ·{" "}
                <span className="font-mono tabular-nums">{filteredJobs.length} open</span>
              </p>
              <h1 className="mt-2 font-display text-3xl font-bold tracking-tight text-[#1C2459] sm:text-4xl">
                Technology roles & milestone contracts
              </h1>
              <p className="mt-3 max-w-2xl text-sm leading-6 text-[#59617F]">
                Browse open engagements from verified technology companies and individual clients. Every contract uses transparent 40%/60% milestone scheduling.
              </p>
            </div>
            <div className="overflow-hidden rounded-2xl border border-[#DCE5F5] bg-[#1C2459]">
              <SafeImage
                src="/src/assets/images/bento_freelancer_craft_1797449893576.jpg"
                alt="Independent senior engineer workstation prepared for milestone delivery"
                className="h-44 w-full object-cover sm:h-52"
                fallbackTitle="ZENTRIX Technical Briefs"
              />
            </div>
          </div>

          {/* Search & Filters */}
          <div className="mt-8 grid gap-3 lg:grid-cols-[1.5fr_0.75fr_0.75fr_0.75fr_auto]">
            <div className="flex items-center gap-2.5 rounded-lg border border-[#DCE5F5] bg-[#F4F7FF] px-3.5">
              <Search className="h-4 w-4 shrink-0 text-[#59617F]" />
              <input
                type="search"
                value={search}
                onChange={(e) => handleSearchChange(e.target.value)}
                placeholder="Filter by role, company, or skill..."
                className="h-11 w-full bg-transparent text-sm text-[#1C2459] outline-none placeholder:text-[#59617F]/70"
              />
            </div>

            <select
              aria-label="Employment type"
              value={employmentType}
              onChange={(e) => setEmploymentType(e.target.value)}
              className="h-11 rounded-lg border border-[#DCE5F5] bg-white px-3 text-sm text-[#1C2459] outline-none"
            >
              <option value="">All engagement types</option>
              <option value="CONTRACT">Contract</option>
              <option value="FREELANCE">Freelance</option>
              <option value="FULL_TIME">Full-time</option>
              <option value="PART_TIME">Part-time</option>
            </select>

            <select
              aria-label="Work arrangement"
              value={arrangement}
              onChange={(e) => setArrangement(e.target.value)}
              className="h-11 rounded-lg border border-[#DCE5F5] bg-white px-3 text-sm text-[#1C2459] outline-none"
            >
              <option value="">All locations</option>
              <option value="REMOTE">Remote</option>
              <option value="HYBRID">Hybrid</option>
              <option value="ONSITE">On-site</option>
            </select>

            <select
              aria-label="Sort opportunities"
              value={sortBy}
              onChange={(e) =>
                setSortBy(e.target.value as "NEWEST" | "BUDGET_DESC" | "DEADLINE_ASC")
              }
              className="h-11 rounded-lg border border-[#DCE5F5] bg-white px-3 text-sm text-[#1C2459] outline-none"
            >
              <option value="NEWEST">Sort: Newest</option>
              <option value="BUDGET_DESC">Highest Budget</option>
              <option value="DEADLINE_ASC">Fastest Timeline</option>
            </select>

            <button
              type="button"
              onClick={() => setOnlySaved((prev) => !prev)}
              className={`h-11 rounded-lg border px-4 text-sm font-semibold transition-colors whitespace-nowrap ${
                onlySaved
                  ? "border-[#1C2459] bg-[#1C2459] text-[#D8F04A]"
                  : "border-[#DCE5F5] bg-white text-[#1C2459] hover:border-[#FF7138]"
              }`}
            >
              Saved ({bookmarks.length})
            </button>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-[1440px] px-5 py-10 sm:px-8 lg:px-12">
        {loading ? (
          <div className="grid gap-4 md:grid-cols-2">
            {[1, 2, 3, 4].map((n) => (
              <div
                key={n}
                className="h-52 animate-pulse rounded-xl border border-[#DCE5F5] bg-white p-6"
              />
            ))}
          </div>
        ) : filteredJobs.length === 0 ? (
          <div className="rounded-xl border border-[#DCE5F5] bg-white p-12 text-center">
            <h2 className="font-display text-lg font-bold text-[#1C2459]">
              No matching opportunities found
            </h2>
            <p className="mt-2 text-sm text-[#59617F]">
              Try clearing your search filter or switching to all engagement types.
            </p>
            <button
              type="button"
              onClick={() => {
                setSearch("");
                setEmploymentType("");
                setArrangement("");
                setSortBy("NEWEST");
                setOnlySaved(false);
                setSearchParams({});
              }}
              className="mt-5 rounded-lg bg-[#1C2459] px-4 py-2.5 text-sm font-semibold text-white"
            >
              Reset filters
            </button>
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {filteredJobs.map((job) => {
              const saved = bookmarks.includes(job.id);
              return (
                <article
                  key={job.id}
                  className="flex flex-col justify-between rounded-xl border border-[#DCE5F5] bg-white p-6 transition-colors hover:border-[#6757C8]"
                >
                  <div>
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-[#59617F]">
                        <span className="font-semibold text-[#1C2459]">
                          {job.organizationName || job.clientName}
                        </span>
                        {job.organizationVerified && (
                          <CheckCircle2
                            className="h-3.5 w-3.5 text-[#16A34A]"
                            aria-label="Verified"
                          />
                        )}
                        <span aria-hidden="true">·</span>
                        <span>{formatLabel(job.employmentType)}</span>
                        <span aria-hidden="true">·</span>
                        <span>{formatLabel(job.workArrangement)}</span>
                        <span aria-hidden="true">·</span>
                        <span>{formatLabel(job.experienceLevel)}</span>
                      </div>

                      <button
                        type="button"
                        aria-label={saved ? "Remove bookmark" : "Save opportunity"}
                        onClick={() => {
                          if (!data?.authenticated) {
                            navigate("/login?next=/jobs");
                            return;
                          }
                          void toggleBookmark(job.id);
                        }}
                        className={`rounded-lg border p-2 transition-colors ${
                          saved
                            ? "border-[#FF7138] bg-[#FF7138]/15 text-[#B83D0D]"
                            : "border-[#DCE5F5] text-[#59617F] hover:text-[#1C2459]"
                        }`}
                      >
                        <Bookmark
                          className="h-4 w-4"
                          fill={saved ? "currentColor" : "none"}
                        />
                      </button>
                    </div>

                    <Link to={`/jobs/${job.id}`} className="mt-3 block">
                      <h2 className="font-display text-xl font-bold text-[#1C2459] hover:text-[#6757C8]">
                        {job.title}
                      </h2>
                    </Link>

                    <p className="mt-2 text-sm leading-6 text-[#59617F]">{job.summary}</p>
                    <p className="mt-3 text-xs text-[#59617F]">
                      {job.requiredSkills.join(" · ")}
                    </p>
                  </div>

                  <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-[#DCE5F5] pt-4">
                    <div>
                      <span className="font-mono text-sm font-semibold tabular-nums text-[#1C2459]">
                        ${job.minimumBudget.toLocaleString()} - ${job.maximumBudget.toLocaleString()} {job.currency}
                      </span>
                      <span className="ml-2 text-xs text-[#59617F] tabular-nums">
                        / {job.deadlineDays}d · {job.applicationsCount} proposals
                      </span>
                    </div>
                    <Link
                      to={`/jobs/${job.id}`}
                      className="rounded-lg bg-[#1C2459] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#FF7138] hover:text-[#1C2459] whitespace-nowrap"
                    >
                      View & Apply
                    </Link>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </PublicShell>
  );
}
