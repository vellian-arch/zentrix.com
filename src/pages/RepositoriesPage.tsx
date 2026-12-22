import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ExternalLink, GitBranch, Search, Star } from "lucide-react";
import PublicShell from "../components/PublicShell";
import Seo from "../components/Seo";
import SafeImage from "../components/SafeImage";
import { useMarketplace } from "../context/MarketplaceContext";
import { safeExternalHref } from "../utils/url";

export default function RepositoriesPage() {
  const { data, starPortfolioItem } = useMarketplace();
  const navigate = useNavigate();
  const [search, setSearch] = useState("");
  const [discipline, setDiscipline] = useState("ALL");
  const [starredIds, setStarredIds] = useState<string[]>([]);

  const items = data?.publicPortfolio ?? data?.freelancerProfile.portfolio ?? [];

  const disciplines = useMemo(() => {
    const set = new Set(items.map((i) => i.discipline));
    return ["ALL", ...Array.from(set)];
  }, [items]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (discipline !== "ALL" && item.discipline !== discipline) return false;
      if (q) {
        const hay = `${item.title} ${item.summary} ${item.authorName} ${item.stack.join(" ")}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [items, search, discipline]);

  async function handleStar(itemId: string) {
    if (!data?.authenticated) {
      navigate("/login?next=/repositories");
      return;
    }
    if (starredIds.includes(itemId)) return;
    setStarredIds((prev) => [...prev, itemId]);
    try {
      await starPortfolioItem(itemId);
    } catch {
      setStarredIds((prev) => prev.filter((id) => id !== itemId));
    }
  }

  return (
    <PublicShell>
      <Seo title="Developer Portfolios & Engineering Projects | ZENTRIX" description="Explore developer portfolios, software projects, engineering case studies, and technology skills shared by independent professionals on ZENTRIX." path="/repositories" />
      {/* Top Showcase Banner */}
      <section className="border-b border-[#DCE5F5] bg-white">
        <div className="mx-auto grid max-w-[1440px] items-center gap-10 px-5 py-12 sm:px-8 lg:grid-cols-[1.1fr_0.9fr] lg:px-12">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#6757C8]">
              Developer Showcase
            </p>
            <h1 className="mt-3 font-display text-3xl font-bold tracking-tight text-[#1C2459] sm:text-4xl">
              Production builds & open repositories
            </h1>
            <p className="mt-3 max-w-2xl text-sm leading-6 text-[#59617F]">
              Inspect real engineering case studies, measurable delivery outcomes, and verified source repositories contributed by ZENTRIX specialists.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Link
                to="/dashboard/portfolio"
                className="rounded-lg bg-[#6757C8] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#5143AE] whitespace-nowrap"
              >
                Publish your project
              </Link>
              <Link
                to="/jobs"
                className="rounded-lg border border-[#DCE5F5] bg-white px-4 py-2.5 text-sm font-semibold text-[#1C2459] hover:border-[#6757C8] whitespace-nowrap"
              >
                Find open work
              </Link>
            </div>
          </div>

          <div className="overflow-hidden rounded-2xl border border-[#DCE5F5] bg-[#1C2459]">
            <SafeImage
              src="/src/assets/images/repo_system_architecture_1797447803380.jpg"
              alt="Modular distributed cloud architecture visualization"
              className="h-56 w-full object-cover sm:h-64"
              fallbackTitle="ZENTRIX Developer Architecture"
            />
          </div>
        </div>
      </section>

      {/* Filter Toolbar */}
      <section className="border-b border-[#DCE5F5] bg-[#EAF6FF]/50">
        <div className="mx-auto flex max-w-[1440px] flex-col gap-4 px-5 py-5 sm:px-8 lg:flex-row lg:items-center lg:justify-between lg:px-12">
          <div className="flex max-w-md flex-1 items-center gap-2.5 rounded-lg border border-[#DCE5F5] bg-white px-3.5">
            <Search className="h-4 w-4 shrink-0 text-[#59617F]" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search projects, authors, or tech stack..."
              className="h-10 w-full bg-transparent text-sm text-[#1C2459] outline-none placeholder:text-[#59617F]/70"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1 rounded-lg border border-[#DCE5F5] bg-white p-1">
            {disciplines.map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setDiscipline(d)}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  discipline === d
                    ? "bg-[#1C2459] text-white"
                    : "text-[#59617F] hover:text-[#1C2459]"
                }`}
              >
                {d === "ALL" ? "All Disciplines" : d}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Repository Grid */}
      <section className="mx-auto max-w-[1440px] px-5 py-10 sm:px-8 lg:px-12">
        <div className="grid gap-5 md:grid-cols-2">
          {filtered.map((item) => {
            const isStarred = starredIds.includes(item.id);
            return (
              <article
                key={item.id}
                className="flex flex-col justify-between rounded-xl border border-[#DCE5F5] bg-white p-6 transition-colors hover:border-[#6757C8]"
              >
                <div>
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex items-center gap-3">
                      {item.authorAvatar ? (
                        <SafeImage
                          src={item.authorAvatar}
                          alt={item.authorName}
                          className="h-10 w-10 rounded-full border border-[#DCE5F5] object-cover"
                        />
                      ) : (
                        <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#EAF6FF] font-display text-xs font-bold text-[#1C2459]">
                          {item.authorName
                            .split(" ")
                            .map((p) => p[0])
                            .join("")}
                        </div>
                      )}
                      <div>
                        <p className="text-sm font-semibold text-[#1C2459]">
                          {item.authorName}
                        </p>
                        <p className="text-xs text-[#59617F]">
                          {item.role} · {item.discipline}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => void handleStar(item.id)}
                      aria-label={`Star ${item.title}`}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-mono text-xs font-semibold tabular-nums transition-colors ${
                        isStarred
                          ? "border-[#6757C8] bg-[#EAF6FF] text-[#1C2459]"
                          : "border-[#DCE5F5] bg-white text-[#1C2459] hover:border-[#6757C8]"
                      }`}
                    >
                      <Star
                        className={`h-3.5 w-3.5 ${
                          isStarred ? "fill-[#D8F04A] text-[#1C2459]" : "fill-[#D8F04A] text-[#1C2459]"
                        }`}
                      />
                      <span>{item.stars}</span>
                    </button>
                  </div>

                  <h2 className="mt-4 font-display text-xl font-bold text-[#1C2459]">
                    {item.title}
                  </h2>
                  <p className="mt-2 text-sm leading-6 text-[#59617F]">{item.summary}</p>

                  {item.metrics && (
                    <p className="mt-3 rounded-lg bg-[#EAF6FF]/70 px-3.5 py-2 text-xs font-medium text-[#1C2459]">
                      Outcome: {item.metrics}
                    </p>
                  )}

                  <p className="mt-3 text-xs text-[#59617F]">{item.stack.join(" · ")}</p>
                </div>

                <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-[#DCE5F5] pt-4">
                  <div className="flex items-center gap-4 text-xs font-semibold">
                    {safeExternalHref(item.repositoryUrl) && (
                      <a
                        href={safeExternalHref(item.repositoryUrl)!}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-[#1C2459] hover:text-[#6757C8]"
                      >
                        <GitBranch className="h-3.5 w-3.5" />
                        <span>Repository</span>
                      </a>
                    )}
                    {safeExternalHref(item.liveUrl) && (
                      <a
                        href={safeExternalHref(item.liveUrl)!}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-[#6757C8] hover:underline"
                      >
                        <span>Live demo</span>
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    )}
                  </div>

                  <Link
                    to="/dashboard/profile"
                    className="text-xs font-semibold text-[#59617F] hover:text-[#1C2459]"
                  >
                    Inspect profile →
                  </Link>
                </div>
              </article>
            );
          })}
        </div>
      </section>
    </PublicShell>
  );
}
