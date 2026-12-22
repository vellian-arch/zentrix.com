import React, { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  AlertTriangle,
  Award,
  Calendar,
  CheckCircle2,
  ExternalLink,
  ShieldCheck,
  Trophy,
  Users,
} from "lucide-react";
import PublicShell from "../components/PublicShell";
import Seo from "../components/Seo";
import SafeImage from "../components/SafeImage";
import { useMarketplace } from "../context/MarketplaceContext";
import type { HackathonEvent } from "../shared/types";
import { safeExternalHref } from "../utils/url";

function escrowSummaryLabel(status: HackathonEvent["sponsorEscrowStatus"]) {
  switch (status) {
    case "UNFUNDED":
      return "Awaiting Sponsor Escrow";
    case "FUNDED_TO_ZENTRIX":
      return "Funded to ZENTRIX Escrow";
    case "JUDGED":
      return "Criteria Judged · Releasing";
    case "PAYOUT_HELD":
      return "Winner Payout Held";
    case "WINNERS_PAID":
      return "Criteria Judged · Winners Paid";
  }
}

export default function HackathonsPage() {
  const { data, registerHackathon, submitHackathonEntry } = useMarketplace();
  const navigate = useNavigate();
  const [statusFilter, setStatusFilter] = useState<
    "ALL" | "ACTIVE" | "UPCOMING" | "COMPLETED"
  >("ALL");
  const [activeModal, setActiveModal] = useState<HackathonEvent | null>(null);
  const [teamName, setTeamName] = useState("");
  const [repoUrls, setRepoUrls] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const hackathons = data?.hackathons ?? [];

  const filtered = useMemo(() => {
    return hackathons.filter(
      (h) => statusFilter === "ALL" || h.status === statusFilter
    );
  }, [hackathons, statusFilter]);

  async function handleRegister(e: React.FormEvent) {
    e.preventDefault();
    if (!activeModal) return;
    setBusy(true);
    setNotice("");
    setError("");
    try {
      await registerHackathon(activeModal.id, {
        teamName: teamName || "Solo Builder",
        trackChoice: activeModal.track,
      });
      setNotice(`Registered for ${activeModal.title}.`);
      setActiveModal(null);
      setTeamName("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not register for sprint");
    } finally {
      setBusy(false);
    }
  }

  async function handleSubmitRepo(e: React.FormEvent, hackId: string) {
    e.preventDefault();
    const url = (repoUrls[hackId] ?? "").trim();
    if (!url) return;
    setBusy(true);
    setNotice("");
    setError("");
    try {
      await submitHackathonEntry(hackId, url);
      setRepoUrls((prev) => ({ ...prev, [hackId]: "" }));
      setNotice("Hackathon repository submission recorded for judging.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not record submission");
    } finally {
      setBusy(false);
    }
  }

  return (
    <PublicShell>
      <Seo title="Technology Hackathons & Build Challenges | ZENTRIX" description="Discover technology hackathons, collaborative engineering challenges, and opportunities to build practical solutions with developers on ZENTRIX." path="/hackathons" />
      {/* Featured Sprint Header */}
      <section className="border-b border-[#DCE5F5] bg-white">
        <div className="mx-auto grid max-w-[1440px] items-center gap-10 px-5 py-12 sm:px-8 lg:grid-cols-[1.08fr_0.92fr] lg:px-12">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#B83D0D]">
              Sponsored Buildathons & Automated Payouts
            </p>
            <h1 className="mt-3 font-display text-3xl font-bold tracking-tight text-[#1C2459] sm:text-4xl">
              Compete on real engineering challenges
            </h1>
            <p className="mt-3 max-w-2xl text-sm leading-6 text-[#59617F]">
              Sponsors fund prize pools through PayPal. After submissions are scored against weighted judging criteria, ZENTRIX dispatches winner awards through Payoneer, subject to verified payout confirmation.
            </p>
            {notice && (
              <p className="mt-4 inline-flex items-center gap-2 rounded-lg border border-[#DCE5F5] bg-[#EAF6FF] px-4 py-2 text-xs font-semibold text-[#1C2459]">
                <CheckCircle2 className="h-4 w-4 text-[#16A34A]" />
                <span>{notice}</span>
              </p>
            )}
            {error && (
              <p
                role="alert"
                className="mt-4 inline-flex items-center gap-2 rounded-lg border border-[#DC2626]/30 bg-red-50 px-4 py-2 text-xs font-semibold text-[#DC2626]"
              >
                <AlertTriangle className="h-4 w-4" />
                <span>{error}</span>
              </p>
            )}
          </div>

          <div className="overflow-hidden rounded-2xl border border-[#DCE5F5]">
            <SafeImage
              src="/src/assets/images/hackathon_collab_sprint_1797447802716.jpg"
              alt="Developers collaborating on system diagrams during a ZENTRIX hackathon sprint"
              className="h-56 w-full object-cover sm:h-64"
              fallbackTitle="ZENTRIX Engineering Sprints"
            />
          </div>
        </div>
      </section>

      {/* Filter Tabs */}
      <section className="border-b border-[#DCE5F5] bg-[#EAF6FF]/50">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-4 px-5 py-4 sm:px-8 lg:px-12">
          <div className="flex flex-wrap items-center gap-1 rounded-lg border border-[#DCE5F5] bg-white p-1">
            {(["ALL", "ACTIVE", "UPCOMING", "COMPLETED"] as const).map((status) => (
              <button
                key={status}
                type="button"
                onClick={() => setStatusFilter(status)}
                className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                  statusFilter === status
                    ? "bg-[#1C2459] text-[#D8F04A]"
                    : "text-[#59617F] hover:text-[#1C2459]"
                }`}
              >
                {status === "ALL"
                  ? "All Events"
                  : status.charAt(0) + status.slice(1).toLowerCase()}
              </button>
            ))}
          </div>
          <p className="font-mono text-xs tabular-nums text-[#59617F]">
            {filtered.length} programs listed
          </p>
        </div>
      </section>

      {/* Hackathon List */}
      <section className="mx-auto max-w-[1440px] px-5 py-10 sm:px-8 lg:px-12">
        <div className="grid gap-6 lg:grid-cols-2">
          {filtered.map((hack) => {
            const reg = hack.registeredByCurrentUser;
            const statusColor =
              hack.status === "ACTIVE"
                ? "text-[#16A34A]"
                : hack.status === "UPCOMING"
                  ? "text-[#6757C8]"
                  : "text-[#59617F]";
            const escrowColor =
              hack.sponsorEscrowStatus === "WINNERS_PAID" ||
              hack.sponsorEscrowStatus === "FUNDED_TO_ZENTRIX"
                ? "text-[#16A34A]"
                : hack.sponsorEscrowStatus === "PAYOUT_HELD"
                  ? "text-[#B83D0D]"
                  : "text-[#59617F]";

            return (
              <article
                key={hack.id}
                className="flex flex-col justify-between rounded-2xl border border-[#DCE5F5] bg-white p-7"
              >
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
                    <span className="font-semibold text-[#59617F]">
                      {hack.organizer} · {hack.track}
                    </span>
                    <span className={`font-semibold ${statusColor}`}>
                      {hack.status.charAt(0) + hack.status.slice(1).toLowerCase()}
                    </span>
                  </div>

                  <h2 className="mt-3 font-display text-2xl font-bold text-[#1C2459]">
                    {hack.title}
                  </h2>
                  <p className="mt-2.5 text-sm leading-6 text-[#59617F]">
                    {hack.summary}
                  </p>

                  {/* Prize & Program Metrics */}
                  <div className="mt-5 grid grid-cols-3 gap-3 border-y border-[#DCE5F5] py-4 text-xs">
                    <div className="flex items-center gap-2">
                      <Trophy className="h-4 w-4 text-[#B83D0D]" />
                      <div>
                        <p className="text-[#59617F]">Winner Pool</p>
                        <p className="font-mono font-semibold tabular-nums text-[#1C2459]">
                          ${hack.netWinnerPool.toLocaleString()}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <Users className="h-4 w-4 text-[#6757C8]" />
                      <div>
                        <p className="text-[#59617F]">Builders</p>
                        <p className="font-mono font-semibold tabular-nums text-[#1C2459]">
                          {hack.participantsCount} registered
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <Calendar className="h-4 w-4 text-[#6757C8]" />
                      <div>
                        <p className="text-[#59617F]">Window</p>
                        <p className="font-mono font-semibold tabular-nums text-[#1C2459]">
                          {hack.startDate.slice(5)} → {hack.endDate.slice(5)}
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className={`inline-flex items-center gap-1.5 font-semibold ${escrowColor}`}>
                      <ShieldCheck className="h-3.5 w-3.5" />
                      <span>{escrowSummaryLabel(hack.sponsorEscrowStatus)}</span>
                    </span>
                    <span className="font-mono tabular-nums text-[#59617F]">
                      {hack.participantsCount} builders · {hack.startDate.slice(5)} →{" "}
                      {hack.endDate.slice(5)}
                    </span>
                  </div>

                  {/* Judging Criteria */}
                  <div className="mt-4 rounded-xl border border-[#DCE5F5] bg-[#F4F7FF]/60 p-4">
                    <p className="text-xs font-semibold text-[#1C2459]">
                      Judging Criteria (100% weighted evaluation)
                    </p>
                    <div className="mt-2 space-y-1 text-xs text-[#59617F]">
                      {hack.judgingCriteria.map((c) => (
                        <div key={c.id} className="flex items-center justify-between gap-2">
                          <span>· {c.label}</span>
                          <span className="font-mono font-semibold tabular-nums text-[#1C2459]">
                            {c.weightPercentage}%
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="mt-4">
                    <p className="text-xs font-semibold text-[#1C2459]">
                      Deliverable requirements
                    </p>
                    <ul className="mt-1.5 space-y-1 text-xs text-[#59617F]">
                      {hack.deliverableRequirements.map((req) => (
                        <li key={req}>· {req}</li>
                      ))}
                    </ul>
                  </div>

                  {/* Ranked Winners / Submitted Entries */}
                  {hack.entries.length > 0 && (
                    <div className="mt-5 border-t border-[#DCE5F5] pt-4">
                      <p className="flex items-center gap-1.5 text-xs font-semibold text-[#1C2459]">
                        <Award className="h-3.5 w-3.5 text-[#B83D0D]" />
                        <span>
                          {hack.judgedAt
                            ? `Official Judging Results & Winner Payouts (${hack.entries.length})`
                            : `Submitted Entries (${hack.entries.length})`}
                        </span>
                      </p>
                      <div className="mt-2.5 space-y-2">
                        {hack.entries.map((entry) => {
                          const safeRepo = safeExternalHref(entry.repoUrl);
                          return (
                            <div
                              key={entry.id}
                              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#DCE5F5] bg-white px-3.5 py-2.5 text-xs"
                            >
                              <div className="min-w-0">
                                <p className="font-semibold text-[#1C2459]">
                                  {entry.placement ? `#${entry.placement} · ` : ""}
                                  {entry.teamName}
                                  {entry.totalScore !== undefined
                                    ? ` · ${entry.totalScore}/100`
                                    : ""}
                                </p>
                                <p className="text-[#59617F]">
                                  {entry.participantName} · {entry.trackChoice}
                                </p>
                              </div>
                              <div className="text-right">
                                {entry.netWinnerPayout ? (
                                  <p className="font-mono font-bold tabular-nums text-[#16A34A]">
                                    ${entry.netWinnerPayout.toLocaleString()}{" "}
                                    {entry.payoutStatus === "DISPATCHED"
                                      ? "paid"
                                      : "queued"}
                                  </p>
                                ) : null}
                                {safeRepo && (
                                  <a
                                    href={safeRepo}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 font-semibold text-[#5143AE] hover:underline"
                                  >
                                    <span>Repo</span>
                                    <ExternalLink className="h-3 w-3" />
                                  </a>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>

                <div className="mt-6 border-t border-[#DCE5F5] pt-5">
                  {reg ? (
                    <div className="space-y-3 rounded-xl border border-[#DCE5F5] bg-[#EAF6FF]/60 p-4">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-[#16A34A]">
                          Registered · Team "{reg.teamName}"
                        </span>
                        <span className="text-[#59617F]">{reg.trackChoice}</span>
                      </div>

                      {reg.submittedRepoUrl ? (
                        <p className="truncate font-mono text-xs text-[#1C2459]">
                          Submitted: {reg.submittedRepoUrl}
                        </p>
                      ) : (
                        hack.status !== "COMPLETED" && (
                          <form
                            onSubmit={(e) => void handleSubmitRepo(e, hack.id)}
                            className="flex gap-2"
                          >
                            <input
                              type="url"
                              required
                              value={repoUrls[hack.id] ?? ""}
                              onChange={(e) =>
                                setRepoUrls((prev) => ({
                                  ...prev,
                                  [hack.id]: e.target.value,
                                }))
                              }
                              placeholder="https://github.com/your-team/build"
                              className="h-9 flex-1 rounded-lg border border-[#DCE5F5] bg-white px-3 text-xs text-[#1C2459]"
                            />
                            <button
                              type="submit"
                              disabled={busy}
                              className="h-9 rounded-lg bg-[#1C2459] px-3.5 text-xs font-semibold text-white whitespace-nowrap"
                            >
                              Submit entry
                            </button>
                          </form>
                        )
                      )}
                    </div>
                  ) : hack.status === "COMPLETED" ? (
                    <p className="text-xs font-medium text-[#59617F]">
                      Event concluded · Winners paid automatically after criteria judging
                    </p>
                  ) : !data?.authenticated ? (
                    <button
                      type="button"
                      onClick={() => navigate("/login?next=/hackathons")}
                      className="rounded-lg bg-[#FF7138] px-4 py-2.5 text-sm font-bold text-[#1C2459] transition-colors hover:bg-[#FF8452]"
                    >
                      Sign in to Register
                    </button>
                  ) : data.currentUser?.role === "FREELANCER" ? (
                    <button
                      type="button"
                      onClick={() => setActiveModal(hack)}
                      className="rounded-lg bg-[#FF7138] px-4 py-2.5 text-sm font-bold text-[#1C2459] transition-colors hover:bg-[#FF8452]"
                    >
                      Register for Sprint
                    </button>
                  ) : (
                    <p className="text-xs text-[#59617F]">
                      Hackathon participation is available to freelancer accounts.
                    </p>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* Registration Modal */}
      {activeModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1C2459]/40 p-4">
          <div className="w-full max-w-md rounded-2xl border border-[#DCE5F5] bg-white p-7">
            <h2 className="font-display text-xl font-bold text-[#1C2459]">
              Register for {activeModal.title}
            </h2>
            <p className="mt-1.5 text-xs text-[#59617F]">
              Track: {activeModal.track} · Winner Pool $
              {activeModal.netWinnerPool.toLocaleString()}
            </p>
            <form onSubmit={handleRegister} className="mt-5 space-y-4">
              <div>
                <label
                  htmlFor="team-name"
                  className="block text-xs font-semibold text-[#1C2459]"
                >
                  Team or Builder Name
                </label>
                <input
                  id="team-name"
                  type="text"
                  required
                  value={teamName}
                  onChange={(e) => setTeamName(e.target.value)}
                  placeholder="e.g., Nordkapp Builders or Solo"
                  className="mt-1.5 h-10 w-full rounded-lg border border-[#DCE5F5] px-3 text-sm text-[#1C2459]"
                />
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setActiveModal(null)}
                  className="rounded-lg border border-[#DCE5F5] px-4 py-2 text-xs font-semibold text-[#59617F]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-lg bg-[#1C2459] px-4 py-2 text-xs font-bold text-[#D8F04A] hover:bg-[#121940]"
                >
                  {busy ? "Registering..." : "Confirm Registration"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </PublicShell>
  );
}
