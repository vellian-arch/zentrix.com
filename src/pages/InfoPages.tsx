import { Link } from "react-router-dom";
import PublicShell from "../components/PublicShell";
import Seo from "../components/Seo";
import SafeImage from "../components/SafeImage";

export function AboutPage() {
  return (
    <PublicShell>
      <Seo title="About ZENTRIX | Technology Talent Marketplace" description="Learn how ZENTRIX connects independent technology professionals, companies, and individual clients through project opportunities and developer portfolios." path="/about" />
      <div className="mx-auto max-w-5xl px-5 py-16 sm:px-8">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#6757C8]">
          About ZENTRIX
        </p>
        <h1 className="mt-3 max-w-3xl font-display text-4xl font-bold tracking-tight text-[#1C2459]">
          A clearer structure for technology collaboration.
        </h1>
        <p className="mt-5 max-w-3xl text-base leading-7 text-[#59617F]">
          ZENTRIX connects skilled independent engineers, verified technology companies, and individual founders in a single transparent workspace. Instead of vague retainers or unclear handoffs, every engagement is anchored in a two-party milestone agreement.
        </p>

        <div className="mt-10 overflow-hidden rounded-2xl border border-[#DCE5F5] bg-[#1C2459]">
          <SafeImage
            src="/src/assets/images/hero_talent_studio_1797447802678.jpg"
            alt="Engineers and product teams collaborating inside a ZENTRIX studio"
            className="h-64 w-full object-cover sm:h-80"
            fallbackTitle="ZENTRIX Technology Network"
          />
        </div>

        <div className="mt-10 grid gap-6 border-t border-[#DCE5F5] pt-10 md:grid-cols-2">
          <div className="rounded-xl border border-[#DCE5F5] bg-white p-6">
            <h2 className="font-display text-lg font-bold text-[#1C2459]">
              40% / 60% Milestone Schedule
            </h2>
            <p className="mt-2 text-sm leading-6 text-[#59617F]">
              Clients pay the 40% kickoff installment to ZENTRIX when the agreement is confirmed. After the completed deliverable is submitted and approved, the client is asked to pay the remaining 60% completion installment.
            </p>
          </div>
          <div className="rounded-xl border border-[#DCE5F5] bg-white p-6">
            <h2 className="font-display text-lg font-bold text-[#1C2459]">
              Verified Talent & Organizations
            </h2>
            <p className="mt-2 text-sm leading-6 text-[#59617F]">
              Freelancers showcase production repositories and verified skills, while organizations publish clear budget ranges, response times, and contractor reviews.
            </p>
          </div>
        </div>

        <div className="mt-10">
          <Link
            to="/jobs"
            className="inline-flex rounded-lg bg-[#1C2459] px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#121940]"
          >
            Explore open opportunities
          </Link>
        </div>
      </div>
    </PublicShell>
  );
}

export function PrivacyPage() {
  return (
    <PublicShell>
      <Seo title="Privacy Policy | ZENTRIX" description="Read the ZENTRIX privacy policy and learn how information is handled when using the technology talent marketplace." path="/privacy" />
      <div className="mx-auto max-w-3xl px-5 py-16 sm:px-8">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#6757C8]">
          Legal & Compliance
        </p>
        <h1 className="mt-3 font-display text-3xl font-bold text-[#1C2459]">
          Privacy Notice
        </h1>
        <div className="mt-6 space-y-5 text-sm leading-7 text-[#59617F]">
          <p>
            ZENTRIX collects only the account, profile, proposal, and settlement records required to operate marketplace matching, milestone agreements, and payout verification.
          </p>
          <p>
            Customer payments are processed through PayPal. Freelancer payout onboarding and disbursements are handled through Payoneer. Project deliverables and repository links remain scoped to the participating client and freelancer unless published to your public portfolio.
          </p>
          <p>
            Account holders may update profile records, export agreement history, or disconnect payout destinations from their workspace settings at any time.
          </p>
        </div>
      </div>
    </PublicShell>
  );
}

export function TermsPage() {
  return (
    <PublicShell>
      <Seo title="Terms of Service | ZENTRIX" description="Review the terms governing use of ZENTRIX technology talent marketplace services." path="/terms" />
      <div className="mx-auto max-w-3xl px-5 py-16 sm:px-8">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#6757C8]">
          Legal & Compliance
        </p>
        <h1 className="mt-3 font-display text-3xl font-bold text-[#1C2459]">
          Terms of Service
        </h1>
        <div className="mt-6 space-y-5 text-sm leading-7 text-[#59617F]">
          <p>
            All engagements initiated on ZENTRIX require explicit confirmation of scope, total contract amount, and delivery deadline by both the hiring party and the freelancer prior to installment checkout.
          </p>
          <p>
            Each agreement defines the project deliverables, deadline, and 40% kickoff / 60% completion payment schedule. Clients pay the 40% kickoff installment to ZENTRIX through PayPal. After the completed deliverable is approved, the client is asked to pay the remaining 60% completion installment. Eligible freelancer payouts are processed through Payoneer after the required approval and provider confirmation. Payment availability, verification, and processing are subject to the applicable provider's requirements.
          </p>
          <p>
            Participants agree to provide accurate identity, organization, and deliverable information and to resolve scope revisions through the recorded submission review workflow.
          </p>
        </div>
      </div>
    </PublicShell>
  );
}
