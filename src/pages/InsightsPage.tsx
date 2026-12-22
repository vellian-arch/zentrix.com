import { Link, Navigate, useParams } from "react-router-dom";
import PublicShell from "../components/PublicShell";
import Seo from "../components/Seo";

type Article = {
  slug: string;
  title: string;
  description: string;
  category: string;
  readTime: string;
  intro: string;
  sections: { heading: string; paragraphs: string[]; bullets?: string[] }[];
};

const articles: Article[] = [
  {
    slug: "how-to-hire-a-freelance-developer",
    title: "How to Hire a Freelance Developer for Your Project",
    description: "A practical guide to defining scope, assessing portfolios, comparing proposals, and agreeing on delivery milestones when hiring a freelance developer.",
    category: "Hiring guide",
    readTime: "6 min read",
    intro: "A successful freelance software project starts before the first line of code. Clear expectations help clients compare candidates fairly and help developers estimate the work with fewer surprises.",
    sections: [
      { heading: "1. Define the outcome before choosing a technology", paragraphs: ["Describe the problem the project should solve, who will use the result, and what a successful delivery looks like. A short written brief is more useful than a long list of tools without context."] },
      { heading: "2. Break the scope into reviewable deliverables", paragraphs: ["List the main features, integrations, content requirements, and any constraints. Separate essential launch requirements from improvements that can wait for a later phase."], bullets: ["What must work at launch?", "Which devices, browsers, or systems must be supported?", "Who supplies content, designs, credentials, and feedback?", "How will completion be reviewed and accepted?"] },
      { heading: "3. Review evidence of relevant work", paragraphs: ["Look for projects that resemble the problem you need solved. Ask what the developer contributed, which decisions they owned, and what trade-offs they made. A portfolio is a starting point for a conversation, not a guarantee of future results."] },
      { heading: "4. Compare proposals on more than price", paragraphs: ["Compare each proposal's understanding of the brief, delivery plan, communication approach, assumptions, and availability. Ask candidates to identify risks and dependencies before work begins."] },
      { heading: "5. Agree on milestones and communication", paragraphs: ["Record the scope, budget, deadline, review process, and change-request procedure in writing. Set regular check-ins and agree how work will be demonstrated and handed over."] },
      { heading: "A practical next step", paragraphs: ["Prepare a concise project brief and browse relevant technology opportunities and portfolios on ZENTRIX. Clear project information makes it easier to start a focused conversation with potential collaborators."] }
    ]
  },
  {
    slug: "build-a-strong-developer-portfolio",
    title: "How to Build a Strong Developer Portfolio",
    description: "Learn how to present software projects, explain your contribution, document technical decisions, and make a developer portfolio useful to clients and hiring teams.",
    category: "Career development",
    readTime: "5 min read",
    intro: "A useful developer portfolio does more than list technologies. It helps a reviewer understand the problem you worked on, your individual contribution, and the quality of the result.",
    sections: [
      { heading: "Choose projects that demonstrate different strengths", paragraphs: ["Select a small number of relevant projects rather than publishing everything you have tried. Show a mix of technical depth, product thinking, and the kind of work you want to do next."] },
      { heading: "Explain your contribution clearly", paragraphs: ["For team projects, state exactly what you designed, built, tested, or maintained. Be transparent about collaboration and avoid presenting another person's work as your own."] },
      { heading: "Write a useful case study", paragraphs: ["For each featured project, describe the user or business problem, your approach, important technical choices, challenges, and outcome. Include measurable results only when you can substantiate them."] },
      { heading: "Make the work easy to review", paragraphs: ["Where appropriate, include a working demo, readable repository, setup instructions, screenshots, tests, and a short explanation of the architecture. Remove secrets and private customer information before publishing code."] },
      { heading: "Keep the portfolio current", paragraphs: ["Update links, archive unfinished experiments that no longer represent your skills, and tailor featured work to the roles or projects you want to pursue. Explore the ZENTRIX developer projects area to see how public work can support discovery."] }
    ]
  },
  {
    slug: "write-a-clear-technology-project-brief",
    title: "How to Write a Clear Technology Project Brief",
    description: "A step-by-step framework for describing project goals, users, features, constraints, budget, deadlines, and acceptance criteria before hiring technology talent.",
    category: "Project planning",
    readTime: "5 min read",
    intro: "A clear project brief gives everyone the same starting point. It reduces guesswork, improves estimates, and makes it easier to compare proposals on a like-for-like basis.",
    sections: [
      { heading: "Start with the problem and intended users", paragraphs: ["Explain why the project is needed, who will use it, and what is difficult today. Describe the desired outcome in plain language before listing technical requirements."] },
      { heading: "Describe the first release", paragraphs: ["Identify the essential workflows and features for the first usable version. Put optional enhancements in a separate section so the initial scope stays manageable."] },
      { heading: "List integrations and constraints", paragraphs: ["Mention existing systems, required APIs, hosting preferences, data migration, accessibility needs, security expectations, and any technology that must be retained."] },
      { heading: "Set review and acceptance criteria", paragraphs: ["Describe how each major deliverable will be checked. Include expected handover items such as source code, documentation, deployment notes, and training where relevant."] },
      { heading: "Share budget and timing assumptions", paragraphs: ["Provide a realistic budget range, target dates, decision-makers, and expected response times. State dependencies such as access to content, design files, or third-party accounts."] },
      { heading: "Publish and refine", paragraphs: ["Use the brief to invite relevant proposals, answer questions consistently, and record agreed changes. ZENTRIX provides a place to publish technology project opportunities and connect with independent professionals."] }
    ]
  },
  {
    slug: "prepare-for-remote-software-projects",
    title: "How to Prepare for a Successful Remote Software Project",
    description: "Practical advice on communication, documentation, access management, feedback cycles, and handover for distributed software teams.",
    category: "Remote collaboration",
    readTime: "5 min read",
    intro: "Remote software work succeeds when teams make decisions, responsibilities, and progress visible. Good collaboration habits matter as much as the tools used to communicate.",
    sections: [
      { heading: "Agree on one source of truth", paragraphs: ["Keep scope, decisions, task status, and acceptance criteria in a shared workspace. Summarize important decisions in writing so people in different time zones can follow along."] },
      { heading: "Set communication expectations", paragraphs: ["Agree which channel is used for urgent issues, normal updates, and formal approvals. Set reasonable response windows and avoid expecting everyone to be online at the same time."] },
      { heading: "Provide access safely", paragraphs: ["Give collaborators only the access they need, use individual accounts, and avoid sharing passwords in chat. Use a secure process for credentials, test data, and production access."] },
      { heading: "Review working software regularly", paragraphs: ["Ask for small demonstrations against agreed requirements. Frequent review helps catch misunderstandings earlier than a single large handover at the end."] },
      { heading: "Plan the handover", paragraphs: ["Agree on repository ownership, deployment instructions, documentation, support expectations, and any outstanding work before closing the project."] }
    ]
  },
  {
    slug: "find-global-remote-technology-opportunities",
    title: "How to Find Global Remote Technology Opportunities",
    description: "A practical guide to finding international software, data, cloud, AI, cybersecurity, and product projects and preparing to work with clients across borders.",
    category: "Global opportunities",
    readTime: "6 min read",
    intro: "Remote technology work can connect clients and independent professionals across countries. The strongest opportunities are easier to identify when you know what work you want, can show evidence of your skills, and understand the expectations of cross-border collaboration.",
    sections: [
      { heading: "1. Choose the kind of work you want", paragraphs: ["Narrow your search to a few services such as web development, mobile applications, cloud engineering, data analysis, AI, cybersecurity, or product design. A focused profile helps clients understand where you can contribute."] },
      { heading: "2. Build evidence that travels", paragraphs: ["Publish concise case studies, working demos, and readable project documentation. Explain your individual contribution, the problem solved, and the outcome. Never share confidential client information or credentials."] },
      { heading: "3. Search across relevant channels", paragraphs: ["Use specialist talent marketplaces, professional communities, open-source networks, and reputable hackathon or fellowship programs. Check eligibility, location restrictions, compensation, deadlines, and application requirements on the official listing before applying."] },
      { heading: "4. Prepare for international collaboration", paragraphs: ["Discuss time-zone overlap, communication preferences, language needs, delivery milestones, intellectual property, currency, invoicing, and applicable legal or tax responsibilities before accepting a project."] },
      { heading: "5. Evaluate opportunities carefully", paragraphs: ["Look for a clear scope, identifiable client or organizer, realistic compensation, documented selection process, and a safe way to communicate. Avoid requests for upfront fees, passwords, or sensitive identity documents outside verified processes."] },
      { heading: "Explore opportunities on ZENTRIX", paragraphs: ["Browse technology projects, review public developer work, and create a focused profile on ZENTRIX. Availability and eligibility depend on the details of each published opportunity."] }
    ]
  },
];

function ArticleCard({ article }: { article: Article }) {
  return (
    <Link to={`/insights/${article.slug}`} className="group rounded-2xl border border-[#DCE5F5] bg-white p-6 transition-all hover:-translate-y-1 hover:border-[#B9C7E5] hover:shadow-lg">
      <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#6757C8]">{article.category} · {article.readTime}</p>
      <h2 className="mt-3 font-display text-xl font-bold leading-snug text-[#1C2459] group-hover:text-[#5143AE]">{article.title}</h2>
      <p className="mt-3 text-sm leading-6 text-[#59617F]">{article.description}</p>
      <span className="mt-5 inline-flex text-sm font-semibold text-[#1C2459]">Read article →</span>
    </Link>
  );
}

export function InsightsPage() {
  return (
    <PublicShell>
      <Seo title="ZENTRIX Insights | Technology Hiring & Developer Guides" description="Practical guides for hiring freelance developers, planning technology projects, building developer portfolios, and collaborating with remote teams." path="/insights" />
      <section className="border-b border-[#DCE5F5] bg-white">
        <div className="mx-auto max-w-6xl px-5 py-16 sm:px-8">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#6757C8]">ZENTRIX Insights</p>
          <h1 className="mt-3 max-w-3xl font-display text-4xl font-bold tracking-tight text-[#1C2459]">Better technology projects start with clear thinking.</h1>
          <p className="mt-5 max-w-3xl text-base leading-7 text-[#59617F]">Practical resources for clients planning digital work and technology professionals building their careers. Explore straightforward guidance on project briefs, developer portfolios, hiring, and remote collaboration.</p>
        </div>
      </section>
      <section className="mx-auto grid max-w-6xl gap-5 px-5 py-12 sm:px-8 md:grid-cols-2">
        {articles.map((article) => <ArticleCard key={article.slug} article={article} />)}
      </section>
      <section className="mx-auto mb-16 max-w-6xl px-5 sm:px-8">
        <div className="rounded-2xl bg-[#1C2459] p-8 text-white sm:p-10">
          <h2 className="font-display text-2xl font-bold">Ready to put your next project in motion?</h2>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-[#E1E7FF]">Explore technology opportunities, review public developer projects, or publish a clear brief for the talent you need.</p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link to="/jobs" className="rounded-lg bg-[#D8F04A] px-5 py-3 text-sm font-semibold text-[#1C2459]">Explore opportunities</Link>
            <Link to="/repositories" className="rounded-lg border border-white/30 px-5 py-3 text-sm font-semibold text-white">Explore developer projects</Link>
          </div>
        </div>
      </section>
    </PublicShell>
  );
}

export default function InsightArticlePage() {
  const { slug } = useParams();
  const article = articles.find((item) => item.slug === slug);
  if (!article) return <Navigate to="/insights" replace />;
  const path = `/insights/${article.slug}`;
  return (
    <PublicShell>
      <Seo title={`${article.title} | ZENTRIX Insights`} description={article.description} path={path} structuredData={{
        "@context": "https://schema.org",
        "@type": "Article",
        headline: article.title,
        description: article.description,
        mainEntityOfPage: `https://zentrixopportunities.com${path}`,
        publisher: { "@type": "Organization", name: "ZENTRIX", url: "https://zentrixopportunities.com/" }
      }} />
      <article className="mx-auto max-w-3xl px-5 py-14 sm:px-8">
        <Link to="/insights" className="text-sm font-semibold text-[#5143AE] hover:underline">← All insights</Link>
        <p className="mt-8 text-xs font-semibold uppercase tracking-[0.14em] text-[#6757C8]">{article.category} · {article.readTime}</p>
        <h1 className="mt-3 font-display text-3xl font-bold leading-tight tracking-tight text-[#1C2459] sm:text-4xl">{article.title}</h1>
        <p className="mt-5 text-lg leading-8 text-[#59617F]">{article.intro}</p>
        <div className="mt-10 space-y-9">
          {article.sections.map((section) => (
            <section key={section.heading}>
              <h2 className="font-display text-xl font-bold text-[#1C2459]">{section.heading}</h2>
              {section.paragraphs.map((paragraph) => <p key={paragraph} className="mt-3 text-base leading-7 text-[#59617F]">{paragraph}</p>)}
              {section.bullets && <ul className="mt-4 list-disc space-y-2 pl-6 text-sm leading-6 text-[#59617F]">{section.bullets.map((item) => <li key={item}>{item}</li>)}</ul>}
            </section>
          ))}
        </div>
        <div className="mt-12 rounded-2xl border border-[#DCE5F5] bg-white p-6">
          <h2 className="font-display text-lg font-bold text-[#1C2459]">Explore ZENTRIX</h2>
          <p className="mt-2 text-sm leading-6 text-[#59617F]">Connect project planning with real opportunities and public technical work.</p>
          <div className="mt-4 flex flex-wrap gap-4 text-sm font-semibold text-[#5143AE]">
            <Link to="/jobs">Browse opportunities</Link>
            <Link to="/companies">Explore companies</Link>
            <Link to="/repositories">View developer projects</Link>
          </div>
        </div>
      </article>
    </PublicShell>
  );
}
