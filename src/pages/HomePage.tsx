import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, ArrowUpRight, CheckCircle2, Search, Star } from "lucide-react";
import PublicShell from "../components/PublicShell";
import Seo from "../components/Seo";
import SafeImage from "../components/SafeImage";
import { useMarketplace } from "../context/MarketplaceContext";

const DISCIPLINES = [
  "Software Engineering",
  "Product Design",
  "Data & AI",
  "Cloud & DevOps",
  "Cybersecurity",
  "FinTech & Payments",
  "3D & Spatial Computing",
];

const BUDGET_PRESETS = [5000, 10000, 20000];

const PLATFORM_HIGHLIGHTS = [
  {
    title: "Clear project agreements",
    description:
      "Confirm the project scope, delivery deadline, and 40% kickoff / 60% completion schedule before work begins.",
  },
  {
    title: "Portfolio-led discovery",
    description:
      "Explore developer projects, technical skills, and published work when evaluating potential collaborators.",
  },
  {
    title: "Reviewed project delivery",
    description:
      "Keep versioned submissions, revision requests, and client approval together in the project workflow.",
  },
];

export default function HomePage() {
  const { data } = useMarketplace();
  const navigate = useNavigate();
  const [searchQuery, setSearchQuery] = useState("");
  const [sampleBudget, setSampleBudget] = useState(10000);

  const allJobs = data?.jobs ?? [];
  const publishedJobs = allJobs.filter((j) => j.status === "PUBLISHED").slice(0, 3);
  const companies = (data?.companies ?? []).filter(
    (company) => company.verified && company.verificationStatus === "VERIFIED"
  );
  const featuredCompanies = companies.slice(0, 3);
  const portfolio = data?.publicPortfolio ?? data?.freelancerProfile.portfolio ?? [];
  const featuredRepo = portfolio.find((item) => item.featured === true);

  const kickoffAmount = Math.round(sampleBudget * 0.4);
  const completionAmount = sampleBudget - kickoffAmount;

  function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    const q = searchQuery.trim();
    navigate(q ? `/jobs?search=${encodeURIComponent(q)}` : "/jobs");
  }

  return (
    <PublicShell>
      <Seo
        title="ZENTRIX | Hire Technology Freelancers & Find Tech Projects"
        description="Discover technology freelance opportunities, connect with skilled independent developers, explore engineering portfolios, and take part in technology hackathons on ZENTRIX."
        path="/"
        structuredData={{
          "@context": "https://schema.org",
          "@graph": [
            { "@type": "Organization", name: "ZENTRIX", url: "https://zentrixopportunities.com/", logo: "https://zentrixopportunities.com/favicon-192.png", description: "A global technology talent marketplace connecting clients, companies, and independent technology professionals." },
            { "@type": "WebSite", name: "ZENTRIX", url: "https://zentrixopportunities.com/", potentialAction: { "@type": "SearchAction", target: "https://zentrixopportunities.com/jobs?search={search_term_string}", "query-input": "required name=search_term_string" } }
          ]
        }}
      />
      {/* Hero Section */}
      <section className="zentrix-grid-bg border-b border-[#DCE5F5] bg-white">
        <div className="mx-auto grid max-w-[1440px] items-stretch gap-10 px-5 py-12 sm:px-8 sm:py-16 lg:grid-cols-[1.04fr_0.96fr] lg:gap-12 lg:px-12 lg:py-20">
          <div className="flex flex-col justify-center">
            <div className="flex items-center gap-3">
              <span className="zentrix-spectrum-bar inline-block w-8 rounded-full" aria-hidden="true" />
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#5143AE]">
                Global Technology Talent Marketplace
              </p>
            </div>
            <h1
              className="mt-4 max-w-2xl font-display font-bold tracking-tight"
              style={{
                fontSize: "clamp(2.45rem, 4.1vw, 3.85rem)",
                lineHeight: 1.06,
                textWrap: "balance",
              }}
            >
              <span className="text-[#1C2459]">Find your people.</span>{" "}
              <span className="text-[#5143AE]">Make </span>
              <span className="text-[#D9480F]">good work happen.</span>
            </h1>
            <p className="mt-6 max-w-xl text-base leading-7 text-[#475073]">
              ZENTRIX connects independent technology professionals, verified companies, and individual clients through public portfolios, clear project agreements, PayPal customer payments, and Payoneer payout processing.
            </p>

            <form
              onSubmit={handleSearch}
              className="mt-8 flex max-w-xl flex-col gap-2 rounded-xl border border-[#DCE5F5] bg-[#F4F7FF] p-2 sm:flex-row sm:items-center"
            >
              <label htmlFor="home-search" className="sr-only">
                Search technology opportunities
              </label>
              <div className="flex min-w-0 flex-1 items-center gap-2.5 px-3">
                <Search className="h-4 w-4 shrink-0 text-[#59617F]" aria-hidden="true" />
                <input
                  id="home-search"
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search TypeScript, telemetry, NestJS, Rust..."
                  className="h-11 w-full bg-transparent text-sm text-[#1C2459] outline-none placeholder:text-[#59617F]/75"
                />
              </div>
              <button
                type="submit"
                className="h-11 rounded-lg bg-[#FF7138] px-5 text-sm font-bold text-[#1C2459] transition-colors hover:bg-[#ff8452] whitespace-nowrap shrink-0"
              >
                Search opportunities
              </button>
            </form>

            <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-medium text-[#59617F]">
              <span>Freelancers</span>
              <span aria-hidden="true">·</span>
              <span>Organizations</span>
              <span aria-hidden="true">·</span>
              <span>Individual Clients</span>
              <span aria-hidden="true">·</span>
            </div>
          </div>

          {/* Right Focal Panel: Atelier Photography + Atomic Orange / Lemon Glitch Calculator */}
          <div className="surface-elevated flex flex-col justify-between overflow-hidden rounded-2xl border border-[#1C2459] bg-[#1C2459] text-white">
            <div className="zentrix-spectrum-bar h-1 w-full" aria-hidden="true" />
            <div className="relative h-64 sm:h-72 lg:min-h-[280px] lg:flex-1">
              <SafeImage
                src="/src/assets/images/hero_zentrix_atelier_1797449892102.webp"
                alt="Software architects collaborating on distributed systems inside a sunlit studio"
                className="h-full w-full object-cover"
                fallbackTitle="ZENTRIX Technology Studio"
                priority
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#1C2459] via-[#1C2459]/45 to-transparent" />
              <div className="absolute bottom-0 left-0 right-0 p-6">
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#FF7138]">
                  Interactive Milestone Calculator
                </p>
                <p className="mt-1 font-display text-xl font-semibold text-white">
                  Clear <span className="text-[#D8F04A]">40%</span> /{" "}
                  <span className="text-[#FF7138]">60%</span> project payment milestones
                </p>
              </div>
            </div>

            <div className="border-t border-white/15 bg-[#1C2459] px-6 py-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="text-xs font-medium text-white/80">
                  Simulate Contract Scope
                </span>
                <div className="flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 p-1">
                  {BUDGET_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setSampleBudget(preset)}
                      className={`rounded-md px-2.5 py-1 font-mono text-xs font-bold tabular-nums transition-colors ${
                        sampleBudget === preset
                          ? "bg-[#D8F04A] text-[#1C2459]"
                          : "text-white/80 hover:text-white"
                      }`}
                    >
                      ${(preset / 1000).toFixed(0)}k
                    </button>
                  ))}
                </div>
              </div>

              <input
                aria-label="Contract budget estimator"
                type="range"
                min={2000}
                max={30000}
                step={500}
                value={sampleBudget}
                onChange={(e) => setSampleBudget(Number(e.target.value))}
                className="mt-3 w-full accent-[#FF7138]"
              />

              <div className="mt-4 grid grid-cols-3 divide-x divide-white/15 border-t border-white/15 pt-4">
                <div className="pr-3">
                  <p className="text-[11px] text-white/70">Upfront Payment</p>
                  <p className="mt-1 font-mono text-lg font-bold tabular-nums text-[#D8F04A]">
                    ${kickoffAmount.toLocaleString()}
                  </p>
                </div>
                <div className="px-3">
                  <p className="text-[11px] text-white/70">60% Delivery</p>
                  <p className="mt-1 font-mono text-lg font-bold tabular-nums text-[#FF7138]">
                    ${completionAmount.toLocaleString()}
                  </p>
                </div>
                <div className="pl-3">
                  <p className="text-[11px] text-white/70">Total Contract</p>
                  <p className="mt-1 font-mono text-lg font-bold tabular-nums text-[#EAF6FF]">
                    ${sampleBudget.toLocaleString()}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Live Connected Marketplace Metrics Strip */}
      <section className="border-b border-[#DCE5F5] bg-[#EAF6FF]/80">
        <div className="mx-auto grid max-w-[1440px] grid-cols-2 divide-y divide-[#DCE5F5] px-5 sm:grid-cols-4 sm:divide-x sm:divide-y-0 sm:px-8 lg:px-12">
          <div className="py-5 sm:pr-6">
            <p className="text-xs font-medium text-[#59617F]">Live Opportunities</p>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-[#1C2459]">
              {allJobs.filter((j) => j.status === "PUBLISHED").length}
            </p>
          </div>
          <div className="py-5 pl-4 sm:px-6">
            <p className="text-xs font-medium text-[#59617F]">Verified Organizations</p>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-[#1C2459]">
              {companies.filter((c) => c.verified).length}
            </p>
          </div>
          <div className="py-5 sm:px-6">
            <p className="text-xs font-medium text-[#59617F]">Project Payment Milestones</p>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-[#5143AE]">
              40% / 60%
            </p>
          </div>
          <div className="py-5 pl-4 sm:pl-6">
            <p className="text-xs font-medium text-[#59617F]">Published Repositories</p>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-[#1C2459]">
              {portfolio.length}
            </p>
          </div>
        </div>
      </section>

      {/* Discipline Explorer Strip */}
      <section className="border-b border-[#DCE5F5] bg-white">
        <div className="mx-auto flex max-w-[1440px] flex-col gap-4 px-5 py-5 sm:px-8 lg:flex-row lg:items-center lg:gap-8 lg:px-12">
          <p className="shrink-0 text-xs font-semibold uppercase tracking-[0.14em] text-[#59617F]">
            Explore by discipline
          </p>
          <div className="flex flex-wrap gap-2">
            {DISCIPLINES.map((discipline) => (
              <Link
                key={discipline}
                to={`/jobs?search=${encodeURIComponent(discipline.split(" ")[0])}`}
                className="rounded-lg border border-[#DCE5F5] bg-[#F4F7FF]/70 px-3.5 py-2 text-xs font-medium text-[#1C2459] transition-colors hover:border-[#FF7138] hover:bg-white hover:text-[#1C2459] whitespace-nowrap"
              >
                {discipline}
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* Visual Asymmetric Bento Grid: All Four Connected Workspaces */}
      <section className="mx-auto max-w-[1440px] px-5 py-16 sm:px-8 lg:px-12 lg:py-20">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#B83D0D]">
              Connected Workspaces
            </p>
            <h2
              className="mt-2 font-display text-3xl font-bold tracking-tight text-[#1C2459] sm:text-4xl"
              style={{ textWrap: "balance" }}
            >
              One connected workflow for every participant.
            </h2>
          </div>
          <p className="max-w-md text-sm leading-6 text-[#59617F]">
            Track proposals, agreement confirmations, delivery reviews, and payment milestones in the relevant participant workspaces.
          </p>
        </div>

        <div className="mt-9 grid gap-6 lg:grid-cols-3">
          {/* Marquee Company Card */}
          <article className="flex flex-col justify-between overflow-hidden rounded-2xl border border-[#DCE5F5] bg-[#EAF6FF]">
            <div className="relative h-52 overflow-hidden border-b border-[#DCE5F5] bg-[#1C2459]">
              <SafeImage
                src="/src/assets/images/bento_company_studio_1797449892426.jpg"
                alt="Engineering leaders mapping system architecture inside a modern studio"
                className="h-full w-full object-cover"
                fallbackTitle="Company Hiring Studio"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#1C2459]/75 via-transparent to-transparent" />
              <span className="absolute bottom-3 left-5 font-mono text-xs font-semibold text-[#FF7138]">
                01 · Organizations
              </span>
            </div>
            <div className="flex flex-1 flex-col justify-between p-7">
              <div>
                <h3 className="font-display text-2xl font-bold text-[#1C2459]">
                  Company Hiring & Checkout Console
                </h3>
                <p className="mt-2.5 text-sm leading-6 text-[#59617F]">
                  Publish engineering roles, move candidates across hiring stages, confirm project scopes, collect the 40% kickoff payment through PayPal, and request the remaining 60% after approved delivery.
                </p>
              </div>
              <Link
                to="/company"
                className="mt-7 inline-flex w-fit items-center gap-2 rounded-lg bg-[#1C2459] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#121940] whitespace-nowrap"
              >
                <span>Open Company Console</span>
                <ArrowRight className="h-4 w-4 text-[#D8F04A]" />
              </Link>
            </div>
          </article>

          {/* Freelancer Hub */}
          <article className="flex flex-col justify-between overflow-hidden rounded-2xl border border-[#DCE5F5] bg-white">
            <div className="relative h-52 overflow-hidden border-b border-[#DCE5F5] bg-[#1C2459]">
              <SafeImage
                src="/src/assets/images/bento_freelancer_craft_1797449893576.jpg"
                alt="Senior engineer workstation with architectural grid notebook and aluminum laptop"
                className="h-full w-full object-cover"
                fallbackTitle="Freelancer Precision Craft"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#1C2459]/75 via-transparent to-transparent" />
              <span className="absolute bottom-3 left-5 font-mono text-xs font-semibold text-[#D8F04A]">
                02 · Specialists
              </span>
            </div>
            <div className="flex flex-1 flex-col justify-between p-7">
              <div>
                <h3 className="font-display text-xl font-bold text-[#1C2459]">
                  Freelancer Delivery & Payouts
                </h3>
                <p className="mt-2.5 text-sm leading-6 text-[#59617F]">
                  Curate verified skills, publish production case studies, submit milestone deliverables, and connect a Payoneer payout account.
                </p>
              </div>
              <Link
                to="/dashboard"
                className="mt-7 inline-flex w-fit items-center gap-2 rounded-lg bg-[#FF7138] px-4 py-2.5 text-sm font-bold text-[#1C2459] transition-colors hover:bg-[#ff8452] whitespace-nowrap"
              >
                <span>Open Freelancer Hub</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </article>

          {/* Individual Client */}
          <article className="flex flex-col justify-between overflow-hidden rounded-2xl border border-[#DCE5F5] bg-white">
            <div className="relative h-52 overflow-hidden border-b border-[#DCE5F5] bg-[#1C2459]">
              <SafeImage
                src="/src/assets/images/bento_client_founder_1797449893114.jpg"
                alt="Startup founder reviewing project milestones in a daylight studio"
                className="h-full w-full object-cover"
                fallbackTitle="Individual Client Workspace"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#1C2459]/75 via-transparent to-transparent" />
              <span className="absolute bottom-3 left-5 font-mono text-xs font-semibold text-[#FF7138]">
                03 · Founders
              </span>
            </div>
            <div className="flex flex-1 flex-col justify-between p-7">
              <div>
                <h3 className="font-display text-xl font-bold text-[#1C2459]">
                  Individual Client
                </h3>
                <p className="mt-2.5 text-sm leading-6 text-[#59617F]">
                  Define your project scope, review versioned deliverables, and make milestone payments with clear approval steps.
                </p>
              </div>
              <Link
                to="/individual-client"
                className="mt-7 inline-flex w-fit items-center gap-2 rounded-lg border border-[#DCE5F5] bg-[#F4F7FF] px-4 py-2.5 text-sm font-semibold text-[#1C2459] transition-colors hover:border-[#6757C8] whitespace-nowrap"
              >
                <span>Client Workspace</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </article>
        </div>
      </section>

      {/* Live Featured Opportunities & Developer Build Spotlight */}
      <section className="border-y border-[#DCE5F5] bg-white">
        <div className="mx-auto max-w-[1440px] px-5 py-16 sm:px-8 lg:px-12">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#6757C8]">
                Active Marketplace
              </p>
              <h2 className="mt-2 font-display text-2xl font-bold tracking-tight text-[#1C2459] sm:text-3xl">
                Featured opportunities & hiring teams
              </h2>
            </div>
            <Link
              to="/jobs"
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#B83D0D] hover:underline whitespace-nowrap"
            >
              <span>View all opportunities</span>
              <ArrowUpRight className="h-4 w-4" />
            </Link>
          </div>

          <div className="mt-8 grid gap-5 lg:grid-cols-3">
            {publishedJobs.map((job) => (
              <Link
                key={job.id}
                to={`/jobs/${job.id}`}
                className="group flex flex-col justify-between rounded-xl border border-[#DCE5F5] bg-[#F4F7FF]/60 p-6 transition-colors hover:border-[#FF7138] hover:bg-white"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 text-xs text-[#59617F]">
                    <span className="font-semibold text-[#1C2459]">
                      {job.organizationName || job.clientName}
                    </span>
                    <span className="tabular-nums">{job.workArrangement.toLowerCase()}</span>
                  </div>
                  <h3 className="mt-3 font-display text-lg font-bold text-[#1C2459] group-hover:text-[#6757C8]">
                    {job.title}
                  </h3>
                  <p className="mt-2 line-clamp-2 text-sm leading-6 text-[#59617F]">
                    {job.summary}
                  </p>
                </div>

                <div className="mt-5 flex items-center justify-between border-t border-[#DCE5F5] pt-4 text-xs">
                  <span className="font-mono font-semibold tabular-nums text-[#1C2459]">
                    ${job.minimumBudget.toLocaleString()} - ${job.maximumBudget.toLocaleString()}
                  </span>
                  <span className="text-[#59617F]">
                    {job.requiredSkills.slice(0, 2).join(" · ")}
                  </span>
                </div>
              </Link>
            ))}
          </div>

          {/* Verified Companies + Featured Build Strip */}
          <div className="mt-10 grid gap-5 border-t border-[#DCE5F5] pt-10 lg:grid-cols-4">
            {featuredCompanies.map((org) => (
              <Link
                key={org.id}
                to="/companies"
                className="flex flex-col justify-between rounded-xl border border-[#DCE5F5] bg-white p-5 transition-colors hover:border-[#6757C8]"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display text-base font-bold text-[#1C2459]">
                      {org.name}
                    </span>
                    {org.verified && (
                      <CheckCircle2
                        className="h-4 w-4 shrink-0 text-[#16A34A]"
                        aria-label="Verified company"
                      />
                    )}
                  </div>
                  <p className="mt-1 text-xs text-[#59617F]">
                    {org.industry} · {org.headquarters}
                  </p>
                </div>
                <p className="mt-4 font-mono text-xs font-semibold tabular-nums text-[#6757C8]">
                  {org.openRolesCount} open roles
                </p>
              </Link>
            ))}

            {featuredRepo && (
              <Link
                to="/repositories"
                className="flex flex-col justify-between rounded-xl border border-[#DCE5F5] bg-[#1C2459] p-5 text-white transition-colors hover:border-[#FF7138]"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-[#FF7138]">Featured Build</span>
                    <span className="inline-flex items-center gap-1 font-mono font-semibold tabular-nums text-[#D8F04A]">
                      <Star className="h-3.5 w-3.5 fill-[#D8F04A] text-[#D8F04A]" />
                      {featuredRepo.stars}
                    </span>
                  </div>
                  <p className="mt-2 font-display text-base font-bold text-white">
                    {featuredRepo.title}
                  </p>
                </div>
                <p className="mt-4 text-xs font-medium text-white/75">
                  By {featuredRepo.authorName} · Inspect repositories →
                </p>
              </Link>
            )}
          </div>
        </div>
      </section>

      {/* Platform capabilities, not unattributed testimonials */}
      <section className="mx-auto max-w-[1440px] px-5 py-16 sm:px-8 lg:px-12">
        <div className="max-w-2xl">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#B83D0D]">
            The ZENTRIX Approach
          </p>
          <h2 className="mt-2 font-display text-2xl font-bold tracking-tight text-[#1C2459] sm:text-3xl">
            Built around clarity at every stage.
          </h2>
          <p className="mt-3 text-sm leading-6 text-[#59617F]">
            Explore the tools that help clients and independent technology professionals work together with clear expectations.
          </p>
        </div>

        <div className="mt-8 grid gap-6 md:grid-cols-3">
          {PLATFORM_HIGHLIGHTS.map((highlight) => (
            <article
              key={highlight.title}
              className="rounded-2xl border border-[#DCE5F5] bg-white p-6"
            >
              <CheckCircle2 className="h-5 w-5 text-[#6757C8]" aria-hidden="true" />
              <h3 className="mt-4 font-display text-base font-bold text-[#1C2459]">
                {highlight.title}
              </h3>
              <p className="mt-2 text-sm leading-6 text-[#59617F]">
                {highlight.description}
              </p>
            </article>
          ))}
        </div>
      </section>

      {/* Process Section: Blueberry Void + Lemon Glitch + Atomic Orange + Ice */}
      <section className="bg-[#1C2459] text-white">
        <div className="mx-auto max-w-[1440px] px-5 py-16 sm:px-8 lg:px-12 lg:py-20">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#FF7138]">
              Agreement Architecture
            </p>
            <h2
              className="mt-3 font-display text-3xl font-bold tracking-tight sm:text-4xl"
              style={{ textWrap: "balance" }}
            >
              Good work needs clear expectations.
            </h2>
            <p className="mt-3 text-sm leading-7 text-white/85">
              ZENTRIX records each stage—from proposal acceptance and two-party agreement confirmation to versioned delivery, client approval, and payment processing.
            </p>
          </div>

          <div className="mt-10 grid border-y border-white/20 md:grid-cols-3">
            <div className="border-b border-white/20 py-7 md:border-b-0 md:border-r md:pr-7">
              <h3 className="font-display text-lg font-bold text-[#D8F04A]">
                01. Discover
              </h3>
              <p className="mt-2.5 text-sm leading-6 text-white/80">
                Browse curated engineering roles, verified organizations, developer builds, and active hackathons.
              </p>
            </div>
            <div className="border-b border-white/20 py-7 md:border-b-0 md:border-r md:px-7">
              <h3 className="font-display text-lg font-bold text-[#FF7138]">
                02. Agree
              </h3>
              <p className="mt-2.5 text-sm leading-6 text-white/80">
                Confirm fixed scope, delivery deadline, and 40% kickoff / 60% completion milestone terms.
              </p>
            </div>
            <div className="py-7 md:pl-7">
              <h3 className="font-display text-lg font-bold text-[#EAF6FF]">
                03. Deliver
              </h3>
              <p className="mt-2.5 text-sm leading-6 text-white/80">
                Submit versioned deliverables for client review. After approval, the remaining client payment and eligible freelancer payout are processed through the configured providers, subject to their confirmation.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Bottom CTA */}
      <section className="bg-white px-5 py-16 sm:px-8 lg:px-12">
        <div className="mx-auto max-w-[1440px] overflow-hidden rounded-2xl border border-[#DCE5F5] bg-[#EAF6FF]">
          <div className="zentrix-spectrum-bar h-1 w-full" aria-hidden="true" />
          <div className="flex flex-col justify-between gap-8 p-8 sm:p-12 lg:flex-row lg:items-center">
            <div className="max-w-xl">
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#B83D0D]">
                Start with ZENTRIX
              </p>
              <h2 className="mt-2 font-display text-3xl font-bold tracking-tight text-[#1C2459]">
                Bring your next build into focus.
              </h2>
              <p className="mt-3 text-sm leading-6 text-[#59617F]">
                Explore developer portfolios and hackathons, or create an account to publish projects, agree on payment milestones, and manage delivery and payout processing.
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <Link
                to="/register"
                className="rounded-lg bg-[#FF7138] px-5 py-3 text-sm font-bold text-[#1C2459] transition-colors hover:bg-[#ff8452] whitespace-nowrap"
              >
                Create an account
              </Link>
              <Link
                to="/repositories"
                className="rounded-lg bg-[#1C2459] px-5 py-3 text-sm font-semibold text-[#D8F04A] transition-colors hover:bg-[#121940] whitespace-nowrap"
              >
                Explore developer projects
              </Link>
            </div>
          </div>
        </div>
      </section>
    </PublicShell>
  );
}
