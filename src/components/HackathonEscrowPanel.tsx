import React, { useEffect, useState } from "react";
import {
  Award,
  CheckCircle2,
  CreditCard,
  ExternalLink,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trophy,
} from "lucide-react";
import { useMarketplace } from "../context/MarketplaceContext";
import type { HackathonEvent, PaymentProvider } from "../shared/types";
import { safeExternalHref } from "../utils/url";

interface HackathonEscrowPanelProps {
  mode: "COMPANY" | "ADMIN";
  onNotice?: (message: string) => void;
  onError?: (message: string) => void;
}

export default function HackathonEscrowPanel({
  mode,
  onNotice,
  onError,
}: HackathonEscrowPanelProps) {
  const {
    data,
    createHackathon,
    fundHackathon,
    confirmGatewayPayment,
    judgeHackathon,
    retryHackathonPayout,
  } = useMarketplace();

  const [busy, setBusy] = useState(false);
  const [fundingTarget, setFundingTarget] = useState<HackathonEvent | null>(null);
  const [fundingProvider, setFundingProvider] = useState<PaymentProvider>("STRIPE");
  const [pendingFundingCheckout, setPendingFundingCheckout] = useState<{
    url: string;
    referenceId: string;
    provider: PaymentProvider;
  } | null>(null);
  const [judgingTarget, setJudgingTarget] = useState<HackathonEvent | null>(null);
  const [scoreDrafts, setScoreDrafts] = useState<
    Record<string, Record<string, number>>
  >({});

  const [showCreateForm, setShowCreateForm] = useState(false);
  const [title, setTitle] = useState("");
  const [track, setTrack] = useState("Cloud & Distributed Systems");
  const [prizePool, setPrizePool] = useState("15000");
  const [summary, setSummary] = useState("");
  const [crit1Label, setCrit1Label] = useState("Technical Architecture & Reliability");
  const [crit1Weight, setCrit1Weight] = useState("40");
  const [crit2Label, setCrit2Label] = useState("Security & Fault Isolation");
  const [crit2Weight, setCrit2Weight] = useState("35");
  const [crit3Label, setCrit3Label] = useState("Developer Experience & Demo");
  const [crit3Weight, setCrit3Weight] = useState("25");

  const currentOrgId = data?.currentUser?.organizationId;
  const sponsorOrganization = data?.companies.find(
    (organization) => organization.id === currentOrgId
  );
  const canCreateHackathon =
    mode === "ADMIN" ||
    Boolean(
      sponsorOrganization?.verified &&
        sponsorOrganization.verificationStatus === "VERIFIED"
    );
  const allHackathons = data?.hackathons ?? [];
  const hackathons =
    mode === "ADMIN"
      ? allHackathons
      : allHackathons.filter(
          (h) => Boolean(currentOrgId && h.sponsorOrganizationId === currentOrgId)
        );

  function notify(msg: string) {
    onNotice?.(msg);
  }

  function fail(err: unknown, fallback: string) {
    onError?.(err instanceof Error ? err.message : fallback);
  }

  function openJudgingModal(hack: HackathonEvent) {
    const initial: Record<string, Record<string, number>> = {};
    hack.entries.forEach((entry) => {
      const map: Record<string, number> = {};
      hack.judgingCriteria.forEach((crit) => {
        map[crit.id] = entry.criteriaScores?.[crit.id] ?? 85;
      });
      initial[entry.id] = map;
    });
    setScoreDrafts(initial);
    setJudgingTarget(hack);
  }

  function previewWeightedScore(hack: HackathonEvent, entryId: string): number {
    const entryMap = scoreDrafts[entryId] ?? {};
    const total = hack.judgingCriteria.reduce((acc, crit) => {
      const val = Number(entryMap[crit.id] ?? 85);
      return acc + (val * crit.weightPercentage) / 100;
    }, 0);
    return Math.round(total * 10) / 10;
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    const w1 = Math.round(Number(crit1Weight) || 0);
    const w2 = Math.round(Number(crit2Weight) || 0);
    const w3 = Math.round(Number(crit3Weight) || 0);
    if (w1 + w2 + w3 !== 100) {
      fail(new Error(`Judging criteria weights must sum to 100% (currently ${w1 + w2 + w3}%).`), "Invalid weights");
      return;
    }

    setBusy(true);
    try {
      const created = await createHackathon({
        title,
        track,
        prizePool: Number(prizePool) || 5000,
        format: "REMOTE",
        summary,
        judgingCriteria: [
          { id: "crit_arch", label: crit1Label, weightPercentage: w1 },
          { id: "crit_sec", label: crit2Label, weightPercentage: w2 },
          { id: "crit_ux", label: crit3Label, weightPercentage: w3 },
        ],
      });
      setTitle("");
      setSummary("");
      setShowCreateForm(false);
      notify(
        `Sponsored hackathon "${created.title}" published. Fund $${created.prizePool.toLocaleString()} to ZENTRIX escrow to activate judging & automated payouts.`
      );
    } catch (err) {
      fail(err, "Could not publish sponsored hackathon");
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmFunding() {
    if (!fundingTarget) return;
    setBusy(true);
    try {
      const res = await fundHackathon(fundingTarget.id, fundingProvider);
      if (res.mode === "LIVE_CHECKOUT" && res.checkoutUrl) {
        setPendingFundingCheckout({
          url: res.checkoutUrl,
          referenceId: res.referenceId || "",
          provider: fundingProvider,
        });
      } else {
        notify(
          `$${fundingTarget.prizePool.toLocaleString()} sponsor prize pool captured into ZENTRIX escrow via ${fundingProvider}.`
        );
        setFundingTarget(null);
      }
    } catch (err) {
      fail(err, "Could not capture sponsor prize pool");
    } finally {
      setBusy(false);
    }
  }

  async function handleVerifyFundingCheckout() {
    if (!fundingTarget || !pendingFundingCheckout) return;
    setBusy(true);
    try {
      await confirmGatewayPayment({
        provider: pendingFundingCheckout.provider,
        sessionId:
          pendingFundingCheckout.provider === "STRIPE" ||
          pendingFundingCheckout.provider === "PAYONEER"
            ? pendingFundingCheckout.referenceId
            : undefined,
        orderId:
          pendingFundingCheckout.provider === "PAYPAL"
            ? pendingFundingCheckout.referenceId
            : undefined,
      });
      notify(
        `$${fundingTarget.prizePool.toLocaleString()} sponsor prize pool captured into ZENTRIX escrow via ${pendingFundingCheckout.provider}.`
      );
      setPendingFundingCheckout(null);
      setFundingTarget(null);
    } catch (err) {
      fail(err, "Could not verify sponsor escrow deposit yet");
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (!fundingTarget || !pendingFundingCheckout) return;
    let cancelled = false;
    const poll = async () => {
      try {
        await confirmGatewayPayment({
          provider: pendingFundingCheckout.provider,
          sessionId:
            pendingFundingCheckout.provider === "STRIPE" ||
            pendingFundingCheckout.provider === "PAYONEER"
              ? pendingFundingCheckout.referenceId
              : undefined,
          orderId:
            pendingFundingCheckout.provider === "PAYPAL"
              ? pendingFundingCheckout.referenceId
              : undefined,
        });
        if (!cancelled) {
          notify(
            `$${fundingTarget.prizePool.toLocaleString()} sponsor prize pool captured into ZENTRIX escrow via ${pendingFundingCheckout.provider}.`
          );
          setPendingFundingCheckout(null);
          setFundingTarget(null);
        }
      } catch {
        // Still awaiting sponsor payment completion
      }
    };
    const timer = window.setInterval(() => {
      void poll();
    }, 3000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [fundingTarget, pendingFundingCheckout, confirmGatewayPayment]);

  async function handleFinalizeJudging() {
    if (!judgingTarget) return;
    setBusy(true);
    try {
      await judgeHackathon(judgingTarget.id, scoreDrafts);
      notify(
        mode === "ADMIN"
          ? `Judging criteria finalized for ${judgingTarget.title}. ZENTRIX retained 40% ($${judgingTarget.platformCommissionAmount.toLocaleString()}) and processed automated winner payouts ($${judgingTarget.netWinnerPool.toLocaleString()}).`
          : `Judging criteria finalized for ${judgingTarget.title}. ZENTRIX processed automated winner awards.`
      );
      setJudgingTarget(null);
    } catch (err) {
      fail(err, "Could not finalize judging and winner payouts");
    } finally {
      setBusy(false);
    }
  }

  async function handleRetryWinnerPayouts(hackId: string) {
    setBusy(true);
    try {
      await retryHackathonPayout(hackId);
      notify("Held hackathon winner payouts retried and dispatched.");
    } catch (err) {
      fail(err, "Could not retry held winner payouts");
    } finally {
      setBusy(false);
    }
  }

  const parsedPrize = Math.max(500, Math.round(Number(prizePool) || 0));
  const previewFee = Math.round(parsedPrize * 0.4);
  const previewNet = parsedPrize - previewFee;

  return (
    <div className="space-y-6">
      {/* Header & Create Sponsored Hackathon Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#DCE5F5] bg-white p-6">
        <div>
          <h2 className="font-display text-lg font-bold text-[#1C2459]">
            {mode === "ADMIN"
              ? "Sponsored Hackathons · ZENTRIX Escrow & 40% Automated Commission"
              : "Sponsored Hackathons · ZENTRIX Escrow & Automated Payouts"}
          </h2>
          <p className="mt-1 text-xs text-[#59617F]">
            {mode === "ADMIN"
              ? "Sponsors pay prize pools directly to ZENTRIX. After weighted judging criteria are scored, ZENTRIX retains 40% commission and automatically pays the 60% net pool to winners."
              : "Sponsors deposit prize pools directly into ZENTRIX escrow. After weighted judging criteria are scored, ZENTRIX automatically dispatches awards to winners."}
          </p>
        </div>
        <button
          type="button"
          disabled={!canCreateHackathon}
          onClick={() => setShowCreateForm((p) => !p)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#1C2459] px-4 py-2 text-xs font-bold text-[#D8F04A] hover:bg-[#121940] whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>{showCreateForm ? "Close Form" : canCreateHackathon ? "Sponsor New Hackathon" : "Verification Required"}</span>
        </button>
      </div>

      {mode === "COMPANY" && !canCreateHackathon && (
        <p className="rounded-xl border border-[#DCE5F5] bg-white px-4 py-3 text-xs text-[#59617F]">
          Your organization must be verified by ZENTRIX before it can publish a public sponsored hackathon.
        </p>
      )}

      {showCreateForm && canCreateHackathon && (
        <form
          onSubmit={handleCreate}
          className="space-y-4 rounded-2xl border border-[#DCE5F5] bg-white p-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DCE5F5] pb-3">
            <h3 className="font-display text-base font-bold text-[#1C2459]">
              Configure Sponsored Hackathon & Judging Criteria
            </h3>
            <span className="font-mono text-xs font-semibold tabular-nums text-[#5143AE]">
              {mode === "ADMIN"
                ? `40% ZENTRIX Fee ($${previewFee.toLocaleString()}) · 60% Winner Pool ($${previewNet.toLocaleString()})`
                : `Escrow Prize Pool: $${parsedPrize.toLocaleString()}`}
            </span>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-[#1C2459]">
                Hackathon Title
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Sovereign Payments & Zero-Trust Sprint"
                className="mt-1.5 h-10 w-full rounded-lg border border-[#DCE5F5] px-3 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#1C2459]">
                Sponsor Prize Pool (USD)
              </label>
              <input
                type="number"
                min={500}
                required
                value={prizePool}
                onChange={(e) => setPrizePool(e.target.value)}
                className="mt-1.5 h-10 w-full rounded-lg border border-[#DCE5F5] px-3 font-mono text-sm tabular-nums"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-[#1C2459]">
                Primary Track
              </label>
              <input
                type="text"
                required
                value={track}
                onChange={(e) => setTrack(e.target.value)}
                className="mt-1.5 h-10 w-full rounded-lg border border-[#DCE5F5] px-3 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#1C2459]">
                Challenge Summary
              </label>
              <input
                type="text"
                required
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
                placeholder="Describe technical challenge, deliverables, and goal"
                className="mt-1.5 h-10 w-full rounded-lg border border-[#DCE5F5] px-3 text-sm"
              />
            </div>
          </div>

          <div className="rounded-xl border border-[#DCE5F5] bg-[#F4F7FF]/60 p-4">
            <p className="text-xs font-semibold text-[#1C2459]">
              Weighted Judging Criteria (must total 100%)
            </p>
            <div className="mt-3 grid gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <input
                  type="text"
                  required
                  value={crit1Label}
                  onChange={(e) => setCrit1Label(e.target.value)}
                  className="h-9 w-full rounded-lg border border-[#DCE5F5] bg-white px-2.5 text-xs"
                />
                <input
                  type="number"
                  min={1}
                  max={98}
                  required
                  value={crit1Weight}
                  onChange={(e) => setCrit1Weight(e.target.value)}
                  className="h-8 w-full rounded-lg border border-[#DCE5F5] bg-white px-2.5 font-mono text-xs tabular-nums"
                />
              </div>
              <div className="space-y-1.5">
                <input
                  type="text"
                  required
                  value={crit2Label}
                  onChange={(e) => setCrit2Label(e.target.value)}
                  className="h-9 w-full rounded-lg border border-[#DCE5F5] bg-white px-2.5 text-xs"
                />
                <input
                  type="number"
                  min={1}
                  max={98}
                  required
                  value={crit2Weight}
                  onChange={(e) => setCrit2Weight(e.target.value)}
                  className="h-8 w-full rounded-lg border border-[#DCE5F5] bg-white px-2.5 font-mono text-xs tabular-nums"
                />
              </div>
              <div className="space-y-1.5">
                <input
                  type="text"
                  required
                  value={crit3Label}
                  onChange={(e) => setCrit3Label(e.target.value)}
                  className="h-9 w-full rounded-lg border border-[#DCE5F5] bg-white px-2.5 text-xs"
                />
                <input
                  type="number"
                  min={1}
                  max={98}
                  required
                  value={crit3Weight}
                  onChange={(e) => setCrit3Weight(e.target.value)}
                  className="h-8 w-full rounded-lg border border-[#DCE5F5] bg-white px-2.5 font-mono text-xs tabular-nums"
                />
              </div>
            </div>
          </div>

          <button
            type="submit"
            disabled={busy}
            className="rounded-lg bg-[#FF7138] px-5 py-2.5 text-xs font-bold text-[#1C2459] hover:bg-[#FF8452] disabled:opacity-50"
          >
            {busy ? "Publishing..." : "Publish Sponsored Hackathon"}
          </button>
        </form>
      )}

      {/* Hackathon Escrow & Judging Cards */}
      <div className="space-y-5">
        {hackathons.map((hack) => {
          const isUnfunded = hack.sponsorEscrowStatus === "UNFUNDED";
          const isFundedReady = hack.sponsorEscrowStatus === "FUNDED_TO_ZENTRIX";
          const isHeld = hack.sponsorEscrowStatus === "PAYOUT_HELD";
          const isPaid = hack.sponsorEscrowStatus === "WINNERS_PAID";

          return (
            <section
              key={hack.id}
              className="rounded-2xl border border-[#DCE5F5] bg-white p-6"
            >
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#DCE5F5] pb-4">
                <div>
                  <p className="text-xs font-semibold text-[#5143AE]">
                    {hack.organizer} · {hack.track} · {hack.status}
                  </p>
                  <h3 className="mt-1 font-display text-xl font-bold text-[#1C2459]">
                    {hack.title}
                  </h3>
                  <p className="mt-1 font-mono text-xs tabular-nums text-[#59617F]">
                    Escrow State: {hack.sponsorEscrowStatus.replaceAll("_", " ")}
                    {hack.sponsorTransactionRef
                      ? ` · Ref: ${hack.sponsorTransactionRef} (${hack.sponsorFundingProvider})`
                      : ""}
                  </p>
                </div>

                <div className="text-right">
                  <p className="font-mono text-xl font-bold tabular-nums text-[#1C2459]">
                    ${hack.prizePool.toLocaleString()} {hack.currency}
                  </p>
                  <p className="font-mono text-xs tabular-nums text-[#59617F]">
                    {mode === "ADMIN"
                      ? `ZENTRIX 40%: $${hack.platformCommissionAmount.toLocaleString()} · Winners 60%: $${hack.netWinnerPool.toLocaleString()}`
                      : "Sponsor Escrow · Automated Winner Payouts"}
                  </p>
                </div>
              </div>

              {/* Action Controls */}
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-3 text-xs text-[#59617F]">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-[#1C2459]">
                    <ShieldCheck className="h-4 w-4 text-[#5143AE]" />
                    <span>{hack.entries.length} submitted entries</span>
                  </span>
                  <span>·</span>
                  <span>{hack.judgingCriteria.length} weighted criteria</span>
                </div>

                <div className="flex flex-wrap gap-2">
                  {isUnfunded && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setFundingTarget(hack)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#FF7138] px-4 py-2 text-xs font-bold text-[#1C2459] hover:bg-[#FF8452]"
                    >
                      <CreditCard className="h-3.5 w-3.5" />
                      <span>Pay Prize Pool to ZENTRIX</span>
                    </button>
                  )}

                  {isFundedReady && hack.entries.length > 0 && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => openJudgingModal(hack)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#1C2459] px-4 py-2 text-xs font-bold text-[#D8F04A] hover:bg-[#121940]"
                    >
                      <Award className="h-3.5 w-3.5" />
                      <span>Score Criteria & Pay Winners</span>
                    </button>
                  )}

                  {isHeld && mode === "ADMIN" && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleRetryWinnerPayouts(hack.id)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#FF7138] px-4 py-2 text-xs font-bold text-[#1C2459] hover:bg-[#FF8452]"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      <span>Retry Held Winner Payouts</span>
                    </button>
                  )}

                  {isPaid && (
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#16A34A]">
                      <CheckCircle2 className="h-4 w-4" />
                      <span>
                        {mode === "ADMIN"
                          ? "40% Retained · Winners Automatically Paid"
                          : "Criteria Judged · Winners Automatically Paid"}
                      </span>
                    </span>
                  )}
                </div>
              </div>

              {/* Entries & Automated Payout Breakdown */}
              {hack.entries.length > 0 && (
                <div className="mt-4 overflow-x-auto border-t border-[#DCE5F5] pt-4">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#DCE5F5] text-[#59617F]">
                        <th className="py-2 pr-4">Team / Lead</th>
                        <th className="py-2 pr-4">Track & Repo</th>
                        <th className="py-2 pr-4 text-right">Criteria Score</th>
                        <th className="py-2 pr-4 text-right">
                          {mode === "ADMIN" ? "Net Payout (after 40% fee)" : "Winner Award"}
                        </th>
                        <th className="py-2 text-right">Settlement</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#DCE5F5]">
                      {hack.entries.map((entry) => {
                        const safeRepo = safeExternalHref(entry.repoUrl);
                        return (
                          <tr key={entry.id}>
                            <td className="py-2.5 pr-4">
                              <p className="font-semibold text-[#1C2459]">
                                {entry.placement ? `#${entry.placement} · ` : ""}
                                {entry.teamName}
                              </p>
                              <p className="text-[#59617F]">{entry.participantName}</p>
                            </td>
                            <td className="py-2.5 pr-4">
                              <p className="text-[#59617F]">{entry.trackChoice}</p>
                              {safeRepo && (
                                <a
                                  href={safeRepo}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 font-semibold text-[#5143AE] hover:underline"
                                >
                                  <span>Inspect repo</span>
                                  <ExternalLink className="h-3 w-3" />
                                </a>
                              )}
                            </td>
                            <td className="py-2.5 pr-4 text-right font-mono font-semibold tabular-nums text-[#1C2459]">
                              {entry.totalScore !== undefined
                                ? `${entry.totalScore} / 100`
                                : "Pending"}
                            </td>
                            <td className="py-2.5 pr-4 text-right font-mono font-semibold tabular-nums text-[#1C2459]">
                              {entry.netWinnerPayout !== undefined ? (
                                <>
                                  ${entry.netWinnerPayout.toLocaleString()}
                                  <span className="block text-[11px] font-normal text-[#59617F]">
                                    {mode === "ADMIN"
                                      ? `${entry.prizePercentage}% of 60% pool`
                                      : "Automated award"}
                                  </span>
                                </>
                              ) : (
                                "—"
                              )}
                            </td>
                            <td className="py-2.5 text-right font-mono text-xs">
                              {entry.payoutStatus === "DISPATCHED" ? (
                                <span className="font-semibold text-[#16A34A]">
                                  PAID ({entry.payoutReference})
                                </span>
                              ) : entry.payoutStatus === "HELD_NO_DESTINATION" ? (
                                <span className="font-semibold text-[#B83D0D]">
                                  HELD · ADD PAYOUT RAIL
                                </span>
                              ) : (
                                <span className="text-[#59617F]">Awaiting judging</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          );
        })}
      </div>

      {/* Sponsor-to-ZENTRIX Funding Modal */}
      {fundingTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1C2459]/45 p-4">
          <div className="w-full max-w-md rounded-2xl border border-[#DCE5F5] bg-white p-7">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#B83D0D]">
              Sponsor-to-ZENTRIX Escrow Deposit
            </p>
            <h3 className="mt-1 font-display text-xl font-bold text-[#1C2459]">
              Fund {fundingTarget.title}
            </h3>

            {pendingFundingCheckout ? (
              <div className="mt-4 space-y-4">
                <div className="rounded-xl border border-[#DCE5F5] bg-[#EAF6FF]/70 p-4 text-xs text-[#1C2459]">
                  <p className="font-bold">
                    Complete {pendingFundingCheckout.provider} Hosted Checkout
                  </p>
                  <p className="mt-1 leading-5 text-[#59617F]">
                    Session{" "}
                    <span className="font-mono font-semibold text-[#1C2459]">
                      {pendingFundingCheckout.referenceId}
                    </span>{" "}
                    is open. Complete payment in {pendingFundingCheckout.provider} and ZENTRIX will automatically settle the prize pool into escrow.
                  </p>
                  {safeExternalHref(pendingFundingCheckout.url) && (
                    <a
                      href={safeExternalHref(pendingFundingCheckout.url)!}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-[#1C2459] px-4 py-2 text-xs font-bold text-[#D8F04A]"
                    >
                      <span>Open {pendingFundingCheckout.provider} Checkout</span>
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  )}
                </div>

                <div className="flex justify-end gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setPendingFundingCheckout(null);
                      setFundingTarget(null);
                    }}
                    className="rounded-lg border border-[#DCE5F5] px-4 py-2 text-xs font-semibold text-[#59617F]"
                  >
                    Close
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleVerifyFundingCheckout()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#FF7138] px-4 py-2 text-xs font-bold text-[#1C2459]"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>{busy ? "Verifying..." : "Verify & Sync Deposit"}</span>
                  </button>
                </div>
              </div>
            ) : (
              <>
                <p className="mt-2 text-xs leading-5 text-[#59617F]">
                  {mode === "ADMIN"
                    ? `Deposit the full $${fundingTarget.prizePool.toLocaleString()} prize pool to ZENTRIX. After judging criteria are scored, ZENTRIX retains 40% ($${fundingTarget.platformCommissionAmount.toLocaleString()}) and automatically transfers 60% ($${fundingTarget.netWinnerPool.toLocaleString()}) to winners.`
                    : `Deposit the full $${fundingTarget.prizePool.toLocaleString()} prize pool to ZENTRIX escrow. After weighted judging criteria are scored, ZENTRIX automatically dispatches awards to winners.`}
                </p>

                <div className="mt-5 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                  {(["STRIPE", "PAYPAL", "PAYONEER"] as const).map((prov) => {
                    const configured =
                      prov === "STRIPE"
                        ? Boolean(data?.gatewayStatus?.stripeConfigured)
                        : prov === "PAYONEER"
                          ? Boolean(data?.gatewayStatus?.payoneerConfigured)
                          : Boolean(data?.gatewayStatus?.paypalConfigured);
                    const isLiveMode =
                      prov === "STRIPE"
                        ? (data?.platformSettings?.stripeMode ?? "LIVE") === "LIVE"
                        : prov === "PAYONEER"
                          ? (data?.platformSettings?.payoneerMode ?? "LIVE") === "LIVE"
                          : (data?.platformSettings?.paypalMode ?? "LIVE") === "LIVE";
                    return (
                      <button
                        key={prov}
                        type="button"
                        onClick={() => setFundingProvider(prov)}
                        className={`rounded-xl border p-3.5 text-left text-xs font-semibold transition-colors ${
                          fundingProvider === prov
                            ? "border-[#1C2459] bg-[#EAF6FF] text-[#1C2459]"
                            : "border-[#DCE5F5] text-[#59617F]"
                        }`}
                      >
                        <p className="font-bold text-[#1C2459]">{prov}</p>
                        <p className="mt-0.5 font-normal text-[#59617F]">
                          {configured
                            ? "Live Checkout Ready"
                            : isLiveMode
                              ? "Awaiting Secrets"
                              : "Sandbox Mode"}
                        </p>
                      </button>
                    );
                  })}
                </div>

                <div className="mt-6 flex justify-end gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setPendingFundingCheckout(null);
                      setFundingTarget(null);
                    }}
                    className="rounded-lg border border-[#DCE5F5] px-4 py-2 text-xs font-semibold text-[#59617F]"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleConfirmFunding()}
                    className="rounded-lg bg-[#1C2459] px-4 py-2 text-xs font-bold text-[#D8F04A]"
                  >
                    {busy
                      ? "Authorizing..."
                      : `Pay $${fundingTarget.prizePool.toLocaleString()} to ZENTRIX`}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Judging Criteria Scoring & Auto-Payout Modal */}
      {judgingTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1C2459]/45 p-4">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-[#DCE5F5] bg-white p-7">
            <div className="flex items-start justify-between gap-4 border-b border-[#DCE5F5] pb-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-[#5143AE]">
                  {mode === "ADMIN"
                    ? "Official Judging Rubric · Automated 40% / 60% Settlement"
                    : "Official Judging Rubric · Automated Winner Settlement"}
                </p>
                <h3 className="mt-1 font-display text-xl font-bold text-[#1C2459]">
                  Score {judgingTarget.title}
                </h3>
              </div>
              <Trophy className="h-5 w-5 shrink-0 text-[#B83D0D]" />
            </div>

            <div className="mt-4 rounded-xl border border-[#DCE5F5] bg-[#EAF6FF]/60 p-4 text-xs text-[#1C2459]">
              {mode === "ADMIN" ? (
                <>
                  Confirming scores ranks entries, applies ZENTRIX&apos;s{" "}
                  <strong>40% commission (${judgingTarget.platformCommissionAmount.toLocaleString()})</strong>
                  , and automatically disburses{" "}
                  <strong>${judgingTarget.netWinnerPool.toLocaleString()} (60% net)</strong> across top winners.
                </>
              ) : (
                <>
                  Confirming scores finalizes official rankings and triggers ZENTRIX automated prize settlement to winning teams.
                </>
              )}
            </div>

            <div className="mt-5 space-y-4">
              {judgingTarget.entries.map((entry) => (
                <div
                  key={entry.id}
                  className="rounded-xl border border-[#DCE5F5] bg-[#F4F7FF]/40 p-4"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-bold text-[#1C2459]">
                        {entry.teamName}
                      </p>
                      <p className="text-xs text-[#59617F]">
                        {entry.participantName} · {entry.trackChoice}
                      </p>
                    </div>
                    <p className="font-mono text-sm font-bold tabular-nums text-[#5143AE]">
                      Weighted: {previewWeightedScore(judgingTarget, entry.id)} / 100
                    </p>
                  </div>

                  <div className="mt-3 grid gap-3 sm:grid-cols-3">
                    {judgingTarget.judgingCriteria.map((crit) => (
                      <div key={crit.id}>
                        <label className="block text-[11px] font-semibold text-[#59617F]">
                          {crit.label} ({crit.weightPercentage}%)
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={100}
                          value={scoreDrafts[entry.id]?.[crit.id] ?? 85}
                          onChange={(e) => {
                            const nextVal = Math.min(
                              100,
                              Math.max(0, Number(e.target.value) || 0)
                            );
                            setScoreDrafts((prev) => ({
                              ...prev,
                              [entry.id]: {
                                ...(prev[entry.id] ?? {}),
                                [crit.id]: nextVal,
                              },
                            }));
                          }}
                          className="mt-1 h-9 w-full rounded-lg border border-[#DCE5F5] bg-white px-2.5 font-mono text-xs tabular-nums text-[#1C2459]"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-6 flex justify-end gap-3 border-t border-[#DCE5F5] pt-4">
              <button
                type="button"
                onClick={() => setJudgingTarget(null)}
                className="rounded-lg border border-[#DCE5F5] px-4 py-2 text-xs font-semibold text-[#59617F]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleFinalizeJudging()}
                className="rounded-lg bg-[#1C2459] px-5 py-2.5 text-xs font-bold text-[#D8F04A]"
              >
                {busy
                  ? "Finalizing & Dispatching Payouts..."
                  : "Finalize Criteria & Auto-Pay Winners"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
