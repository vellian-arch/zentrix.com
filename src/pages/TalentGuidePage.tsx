import { Link, Navigate, useParams } from "react-router-dom";
import PublicShell from "../components/PublicShell";
import Seo from "../components/Seo";

const guides = {
  kenya: {
    title: "Technology Freelance Opportunities in Kenya",
    description: "Explore technology project opportunities and developer portfolios in Kenya, and learn how local clients and independent professionals can work together remotely.",
    eyebrow: "Kenya",
    heading: "Connect with technology talent in Kenya.",
    intro: "Kenya has an active technology and startup community spanning software development, digital products, data, cloud infrastructure, cybersecurity, and design. ZENTRIX gives clients and independent professionals a shared place to discover project opportunities and present relevant work.",
    sections: [
      ["For clients and growing businesses", "Write a clear project brief, identify the outcome you need, share a realistic budget range, and review portfolios for relevant experience. Agree on deliverables, deadlines, communication, and acceptance criteria before work begins."],
      ["For independent technology professionals", "Present a focused portfolio with working examples, readable project documentation, and a clear explanation of your contribution. Keep your availability and skills current so potential clients can assess fit."],
      ["Working across locations and time zones", "Remote projects benefit from written decisions, regular demonstrations, secure access management, and an agreed handover plan. These habits help teams collaborate whether they are in the same city or working internationally."]
    ]
  },
  africa: {
    title: "Remote Technology Talent Across Africa | ZENTRIX",
    description: "Discover how companies and independent technology professionals across Africa can collaborate on software, data, cloud, design, and digital product projects.",
    eyebrow: "Africa",
    heading: "Discover technology collaboration across Africa.",
    intro: "Technology professionals and digital businesses across African markets work with local and international partners. Clear project scopes, strong portfolios, and dependable remote collaboration practices help turn that reach into productive working relationships.",
    sections: [
      ["Make project requirements clear", "Describe the user problem, essential features, technical constraints, budget, and timeline. Avoid assumptions about connectivity, local regulations, payment availability, or working hours; discuss requirements with the people involved."],
      ["Show skills through real work", "Developers can make portfolios more useful with case studies, repository documentation, demonstrations, and honest descriptions of individual contributions. Clients should ask focused questions about work relevant to their project."],
      ["Build a reliable remote workflow", "Agree on communication channels, review cycles, access permissions, milestone approvals, and handover responsibilities. Keep important decisions documented so distributed teams can work asynchronously."]
    ]
  },
  global: {
    title: "Global Technology Freelance Projects & Talent | ZENTRIX",
    description: "Connect with independent technology professionals and clients for software development, product design, data, AI, cloud, and cybersecurity projects around the world.",
    eyebrow: "Global",
    heading: "Technology work without unnecessary borders.",
    intro: "Digital projects can bring together clients and independent professionals from different countries. ZENTRIX is designed to help people discover technology opportunities, review public work, and establish clear project expectations.",
    sections: [
      ["Find the right project fit", "Match the required skills and project context with relevant experience. Discuss availability, time-zone overlap, communication preferences, and any local requirements before agreeing to work together."],
      ["Agree on delivery expectations", "Record the scope, deliverables, review criteria, schedule, and change process. For international work, clarify currency, applicable taxes, payment-provider availability, and contractual responsibilities with appropriate professional advice."],
      ["Make collaboration visible", "Use shared documentation, regular progress demonstrations, secure account access, and a documented handover. These practices reduce ambiguity when a project team is distributed."]
    ]
  }
} as const;

export default function TalentGuidePage() {
  const { region } = useParams();
  const guide = region && region in guides ? guides[region as keyof typeof guides] : null;
  if (!guide) return <Navigate to="/" replace />;
  const path = `/technology-talent/${region}`;
  return (
    <PublicShell>
      <Seo title={guide.title} description={guide.description} path={path} />
      <article className="mx-auto max-w-4xl px-5 py-16 sm:px-8">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#6757C8]">ZENTRIX · {guide.eyebrow}</p>
        <h1 className="mt-3 max-w-3xl font-display text-4xl font-bold tracking-tight text-[#1C2459]">{guide.heading}</h1>
        <p className="mt-6 max-w-3xl text-lg leading-8 text-[#59617F]">{guide.intro}</p>
        <div className="mt-10 space-y-8">
          {guide.sections.map(([heading, body]) => (
            <section key={heading} className="border-t border-[#DCE5F5] pt-7">
              <h2 className="font-display text-xl font-bold text-[#1C2459]">{heading}</h2>
              <p className="mt-3 text-base leading-7 text-[#59617F]">{body}</p>
            </section>
          ))}
        </div>
        <div className="mt-12 rounded-2xl bg-[#1C2459] p-8 text-white">
          <h2 className="font-display text-2xl font-bold">Explore opportunities on ZENTRIX</h2>
          <p className="mt-3 text-sm leading-6 text-[#E1E7FF]">Browse published technology projects and discover public developer work.</p>
          <div className="mt-5 flex flex-wrap gap-3">
            <Link to="/jobs" className="rounded-lg bg-[#D8F04A] px-5 py-3 text-sm font-semibold text-[#1C2459]">Browse opportunities</Link>
            <Link to="/repositories" className="rounded-lg border border-white/30 px-5 py-3 text-sm font-semibold text-white">Developer projects</Link>
          </div>
        </div>
      </article>
    </PublicShell>
  );
}
