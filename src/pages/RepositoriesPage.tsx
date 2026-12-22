import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ExternalLink, GitBranch, Search, Star } from "lucide-react";
import PublicShell from "../components/PublicShell";
import Seo from "../components/Seo";
import SafeImage from "../components/SafeImage";
import { useMarketplace } from "../context/MarketplaceContext";
import { safeExternalHref } from "../utils/url";

type SortMode = "FEATURED" | "RECENT" | "POPULAR";

export default function RepositoriesPage() {
  const { data, starPortfolioItem } = useMarketplace();
  const navigate = useNavigate();
  const [search, setSearch] = useState("");
  const [discipline, setDiscipline] = useState("ALL");
  const [sortMode, setSortMode] = useState<SortMode>("FEATURED");
  const [starredIds, setStarredIds] = useState<string[]>([]);
  const items = data?.publicPortfolio ?? data?.freelancerProfile.portfolio ?? [];

  const disciplines = useMemo(() => {
    const values = new Set(items.map((item) => item.discipline).filter(Boolean));
    return ["ALL", ...Array.from(values).sort((a, b) => a.localeCompare(b))];
  }, [items]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const result = items.filter((item) => {
      if (discipline !== "ALL" && item.discipline !== discipline) return false;
      if (!q) return true;
      const haystack = [item.title, item.summary, item.authorName, item.authorHeadline, item.role, item.discipline, ...item.stack].join(" ").toLowerCase();
      return haystack.includes(q);
    });
    return result.sort((a, b) => {
      if (sortMode === "POPULAR") return (b.stars ?? 0) - (a.stars ?? 0);
      if (sortMode === "RECENT") return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      if (Boolean(a.featured) !== Boolean(b.featured)) return a.featured ? -1 : 1;
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
  }, [items, search, discipline, sortMode]);

  async function handleStar(itemId: string) {
    if (!data?.authenticated) { navigate("/login?next=/repositories"); return; }
    if (starredIds.includes(itemId)) return;
    setStarredIds((previous) => [...previous, itemId]);
    try { await starPortfolioItem(itemId); }
    catch { setStarredIds((previous) => previous.filter((id) => id !== itemId)); }
  }

  return (
    <PublicShell>
      <Seo title="Developer Portfolios & Engineering Projects | ZENTRIX" description="Explore developer portfolios, software projects, engineering case studies, and technology skills shared by independent professionals on ZENTRIX." path="/repositories" />
      <section className="border-b border-[#DCE5F5] bg-white">
        <div className="mx-auto grid max-w-[1440px] items-center gap-10 px-5 py-12 sm:px-8 lg:grid-cols-[1.1fr_0.9fr] lg:px-12">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#6757C8]">Global Developer Showcase</p>
            <h1 className="mt-3 font-display text-3xl font-bold tracking-tight text-[#1C2459] sm:text-4xl">Discover the people behind the projects</h1>
            <p className="mt-3 max-w-2xl text-sm leading-6 text-[#59617F]">Explore real-world builds, inspect source repositories, compare technology stacks, and discover independent specialists across the global technology community.</p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Link to="/dashboard/portfolio" className="rounded-lg bg-[#6757C8] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#5143AE] whitespace-nowrap">Publish your project</Link>
              <Link to="/jobs" className="rounded-lg border border-[#DCE5F5] bg-white px-4 py-2.5 text-sm font-semibold text-[#1C2459] hover:border-[#6757C8] whitespace-nowrap">Find open work</Link>
            </div>
          </div>
          <div className="overflow-hidden rounded-2xl border border-[#DCE5F5] bg-[#1C2459]">
            <SafeImage src="/src/assets/images/repo_system_architecture_1797447803380.jpg" alt="Modular distributed cloud architecture visualization" className="h-56 w-full object-cover sm:h-64" fallbackTitle="ZENTRIX Developer Architecture" />
          </div>
        </div>
      </section>
      <section className="border-b border-[#DCE5F5] bg-[#EAF6FF]/50">
        <div className="mx-auto flex max-w-[1440px] flex-col gap-4 px-5 py-5 sm:px-8 lg:px-12">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
            <label className="flex max-w-xl flex-1 items-center gap-2.5 rounded-lg border border-[#DCE5F5] bg-white px-3.5">
              <Search className="h-4 w-4 shrink-0 text-[#59617F]" />
              <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search projects, developers, skills, or technologies..." aria-label="Search developer projects" className="h-10 w-full bg-transparent text-sm text-[#1C2459] outline-none placeholder:text-[#59617F]/70" />
            </label>
            <label className="flex items-center gap-2 text-xs font-semibold text-[#59617F]">
              <span>Sort by</span>
              <select value={sortMode} onChange={(event) => setSortMode(event.target.value as SortMode)} className="h-10 rounded-lg border border-[#DCE5F5] bg-white px-3 text-sm text-[#1C2459]">
                <option value="FEATURED">Featured first</option><option value="RECENT">Newest</option><option value="POPULAR">Most starred</option>
              </select>
            </label>
          </div>
          <div className="flex flex-wrap items-center gap-1 rounded-lg border border-[#DCE5F5] bg-white p-1">
            {disciplines.map((value) => <button key={value} type="button" onClick={() => setDiscipline(value)} aria-pressed={discipline === value} className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${discipline === value ? "bg-[#1C2459] text-white" : "text-[#59617F] hover:text-[#1C2459]"}`}>{value === "ALL" ? "All disciplines" : value}</button>)}
          </div>
          <p className="text-xs text-[#59617F]" aria-live="polite">Showing <span className="font-semibold text-[#1C2459]">{filtered.length}</span> of {items.length} public projects</p>
        </div>
      </section>
      <section className="mx-auto max-w-[1440px] px-5 py-10 sm:px-8 lg:px-12">
        {filtered.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#B9C9E3] bg-white px-6 py-14 text-center">
            <Search className="mx-auto h-8 w-8 text-[#8A96B5]" />
            <h2 className="mt-4 font-display text-lg font-bold text-[#1C2459]">No matching projects</h2>
            <p className="mt-2 text-sm text-[#59617F]">Try another keyword or clear your discipline filter.</p>
            <button type="button" onClick={() => { setSearch(""); setDiscipline("ALL"); }} className="mt-5 rounded-lg border border-[#DCE5F5] px-4 py-2 text-xs font-semibold text-[#1C2459] hover:border-[#6757C8]">Clear filters</button>
          </div>
        ) : (
          <div className="grid gap-5 md:grid-cols-2">
            {filtered.map((item) => {
              const isStarred = starredIds.includes(item.id);
              const cover = safeExternalHref(item.coverImageUrl);
              return (
                <article key={item.id} className="flex flex-col overflow-hidden rounded-xl border border-[#DCE5F5] bg-white transition-colors hover:border-[#6757C8]">
                  {cover ? <SafeImage src={cover} alt={`${item.title} project preview`} className="h-48 w-full border-b border-[#DCE5F5] object-cover" fallbackTitle={item.title} /> : <div className="flex h-32 items-end border-b border-[#DCE5F5] bg-gradient-to-br from-[#1C2459] via-[#263B78] to-[#6757C8] p-5"><span className="max-w-full truncate font-display text-xl font-bold text-white">{item.title}</span></div>}
                  <div className="flex flex-1 flex-col justify-between p-6">
                    <div>
                      <div className="flex items-start justify-between gap-4">
                        <div className="flex min-w-0 items-center gap-3">
                          {item.authorAvatar ? <SafeImage src={item.authorAvatar} alt={item.authorName} className="h-10 w-10 shrink-0 rounded-full border border-[#DCE5F5] object-cover" /> : <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#EAF6FF] font-display text-xs font-bold text-[#1C2459]">{item.authorName.split(" ").map((part) => part[0]).join("").slice(0, 2)}</div>}
                          <div className="min-w-0"><p className="truncate text-sm font-semibold text-[#1C2459]">{item.authorName}</p><p className="truncate text-xs text-[#59617F]">{item.role} · {item.discipline}</p></div>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          {item.featured && <span className="rounded-full bg-[#FFF8D8] px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-[#745B00]">Featured</span>}
                          <button type="button" onClick={() => void handleStar(item.id)} aria-label={`Star ${item.title}`} aria-pressed={isStarred} className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-mono text-xs font-semibold tabular-nums transition-colors ${isStarred ? "border-[#6757C8] bg-[#EAF6FF] text-[#1C2459]" : "border-[#DCE5F5] bg-white text-[#1C2459] hover:border-[#6757C8]"}`}><Star className="h-3.5 w-3.5 fill-[#D8F04A] text-[#1C2459]" /><span>{item.stars}</span></button>
                        </div>
                      </div>
                      <h2 className="mt-4 font-display text-xl font-bold text-[#1C2459]">{item.title}</h2>
                      <p className="mt-2 text-sm leading-6 text-[#59617F]">{item.summary}</p>
                      {item.metrics && <p className="mt-3 rounded-lg bg-[#EAF6FF]/70 px-3.5 py-2 text-xs font-medium text-[#1C2459]">Outcome: {item.metrics}</p>}
                      <div className="mt-4 flex flex-wrap gap-2">{item.stack.filter(Boolean).map((technology) => <span key={technology} className="rounded-full border border-[#DCE5F5] bg-[#F7FAFF] px-2.5 py-1 text-[11px] font-medium text-[#34416E]">{technology}</span>)}</div>
                    </div>
                    <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-[#DCE5F5] pt-4">
                      <div className="flex flex-wrap items-center gap-4 text-xs font-semibold">
                        {safeExternalHref(item.repositoryUrl) && <a href={safeExternalHref(item.repositoryUrl)!} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-[#1C2459] hover:text-[#6757C8]"><GitBranch className="h-3.5 w-3.5" /><span>Repository</span></a>}
                        {safeExternalHref(item.liveUrl) && <a href={safeExternalHref(item.liveUrl)!} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-[#6757C8] hover:underline"><span>Live demo</span><ExternalLink className="h-3.5 w-3.5" /></a>}
                      </div>
                      <span className="text-[11px] text-[#7B86A5]">{new Date(item.createdAt).toLocaleDateString(undefined, { month: "short", year: "numeric" })}</span>
                    </div>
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
