import React, { useState } from "react";
import { AlertTriangle, CheckCircle2, CreditCard } from "lucide-react";
import WorkspaceShell from "../components/WorkspaceShell";
import SafeImage from "../components/SafeImage";
import CheckoutModal from "../components/CheckoutModal";
import DisputeModal from "../components/DisputeModal";
import { useMarketplace } from "../context/MarketplaceContext";
import type { ProjectAgreement } from "../shared/types";

export default function IndividualClientWorkspace() {
  const {
    data,
    createJob,
    updateJobStatus,
    updateApplicationStatus,
    confirmAgreement,
    payInstallment,
    reviewDelivery,
    openDispute,
  } = useMarketplace();

  const [tab, setTab] = useState<"projects" | "proposals" | "post">("projects");
  const [checkoutTarget, setCheckoutTarget] = useState<{
    agreement: ProjectAgreement;
    stage: "UPFRONT_40" | "COMPLETION_60";
  } | null>(null);
  const [disputeTarget, setDisputeTarget] = useState<ProjectAgreement | null>(null);
  const [title, setTitle] = useState("");
  const [summary, setSummary] = useState("");
  const [budget, setBudget] = useState("4000");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const myUserId = data?.currentUser?.id;
  const clientJobs = (data?.jobs ?? []).filter(
    (j) => j.ownerType === "INDIVIDUAL_CLIENT" && Boolean(myUserId && j.clientUserId === myUserId)
  );
  const clientApps = (data?.applications ?? []).filter(
    (a) => a.ownerType === "INDIVIDUAL_CLIENT"
  );
  const clientAgreements = (data?.agreements ?? []).filter(
    (a) => a.ownerType === "INDIVIDUAL_CLIENT"
  );

  const navItems = [
    {
      label: "Projects & Checkout",
      to: "#projects",
      active: tab === "projects",
      onClick: () => setTab("projects"),
    },
    {
      label: "Proposals",
      to: "#proposals",
      active: tab === "proposals",
      onClick: () => setTab("proposals"),
    },
    {
      label: "Post Brief",
      to: "#post",
      active: tab === "post",
      onClick: () => setTab("post"),
    },
  ];

  async function handlePost(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setNotice("");
    setError("");
    try {
      await createJob({
        title,
        summary,
        description: summary,
        minimumBudget: Number(budget) || 3500,
        maximumBudget: Number(budget) || 4500,
        employmentType: "FREELANCE",
      });
      setTitle("");
      setSummary("");
      setNotice("Project brief posted to ZENTRIX marketplace.");
      setTab("proposals");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not publish brief");
    } finally {
      setBusy(false);
    }
  }

  return (
    <WorkspaceShell
      workspace="Individual Client"
      breadcrumb={
        tab === "projects"
          ? "Projects & Checkout"
          : tab === "proposals"
            ? "Proposals"
            : "Post Brief"
      }
      navItems={navItems}
    >
      <div className="mb-6 grid items-center gap-6 rounded-2xl border border-[#DCE5F5] bg-white p-6 lg:grid-cols-[1.35fr_0.65fr]">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#6757C8]">
            Founder & Client Console
          </p>
          <h1 className="mt-1 font-display text-2xl font-bold text-[#1C2459]">
            Client Project Workspace
          </h1>
          <p className="mt-1.5 text-sm text-[#59617F]">
            Manage technical projects with clear kickoff and completion payment milestones.
          </p>
        </div>
        <div className="overflow-hidden rounded-xl border border-[#DCE5F5] bg-[#1C2459]">
          <SafeImage
            src="/src/assets/images/bento_client_founder_1797449893114.jpg"
            alt="Founder reviewing technical milestones in studio lounge"
            className="h-28 w-full object-cover"
            fallbackTitle="Client Workspace"
          />
        </div>
      </div>

      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <span className="text-xs font-medium text-[#59617F]">
          {clientAgreements.length} agreements · {clientApps.length} proposals · {clientJobs.length} briefs
        </span>

        <div className="flex gap-1 rounded-lg border border-[#DCE5F5] bg-white p-1">
          {(
            [
              ["projects", `Agreements (${clientAgreements.length})`],
              ["proposals", `Proposals (${clientApps.length})`],
              ["post", "Post Brief"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                tab === id
                  ? "bg-[#1C2459] text-white"
                  : "text-[#59617F] hover:text-[#1C2459]"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {notice && (
        <div className="mb-6 flex items-center gap-2 rounded-xl border border-[#DCE5F5] bg-[#EAF6FF] px-4 py-3 text-xs font-semibold text-[#1C2459]">
          <CheckCircle2 className="h-4 w-4 text-[#16A34A]" />
          <span>{notice}</span>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="mb-6 flex items-center gap-2 rounded-xl border border-[#DC2626]/30 bg-red-50 px-4 py-3 text-xs font-semibold text-[#DC2626]"
        >
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {tab === "projects" && (
        <div className="space-y-6">
          {clientAgreements.length === 0 ? (
            <div className="rounded-xl border border-[#DCE5F5] bg-white p-10 text-center">
              <p className="text-sm font-semibold text-[#1C2459]">
                No client agreements yet
              </p>
              <p className="mt-1 text-xs text-[#59617F]">
                Post a project brief and accept a freelancer proposal to initialize a project payment agreement.
              </p>
              <button
                type="button"
                onClick={() => setTab("post")}
                className="mt-4 rounded-lg bg-[#1C2459] px-4 py-2 text-xs font-semibold text-[#D8F04A]"
              >
                Post a Brief
              </button>
            </div>
          ) : (
            clientAgreements.map((agr) => {
            const upfront = agr.installments.find((i) => i.stage === "UPFRONT_40");
            const completion = agr.installments.find((i) => i.stage === "COMPLETION_60");
            return (
              <section
                key={agr.id}
                className="rounded-2xl border border-[#DCE5F5] bg-white p-6"
              >
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#DCE5F5] pb-4">
                  <div>
                    <p className="text-xs font-semibold text-[#6757C8]">
                      Freelancer: {agr.freelancerName} · {agr.status.replaceAll("_", " ")}
                    </p>
                    <h2 className="mt-1 font-display text-xl font-bold text-[#1C2459]">
                      {agr.jobTitle}
                    </h2>
                  </div>
                  <div className="text-right">
                    <p className="font-mono text-lg font-bold tabular-nums text-[#1C2459]">
                      ${agr.totalAmount.toLocaleString()} {agr.currency}
                    </p>
                    {agr.status !== "DISPUTED" && agr.status !== "REFUNDED" && (
                      <button
                        type="button"
                        onClick={() => setDisputeTarget(agr)}
                        className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-[#D97706] hover:underline"
                      >
                        <AlertTriangle className="h-3.5 w-3.5" />
                        <span>Dispute / Refund</span>
                      </button>
                    )}
                  </div>
                </div>

                {!agr.clientConfirmedAt && (
                  <div className="mt-4 flex items-center justify-between rounded-xl border border-[#DCE5F5] bg-[#EAF6FF] p-4">
                    <p className="text-xs font-medium text-[#1C2459]">
                      Confirm agreement terms before funding kickoff.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setError("");
                        void confirmAgreement(agr.id, "CLIENT").catch((err) =>
                          setError(
                            err instanceof Error ? err.message : "Could not confirm agreement"
                          )
                        );
                      }}
                      className="rounded-lg bg-[#1C2459] px-4 py-2 text-xs font-semibold text-white"
                    >
                      Confirm Agreement
                    </button>
                  </div>
                )}

                <div className="mt-5 grid gap-4 md:grid-cols-2">
                  <div className="rounded-xl border border-[#DCE5F5] bg-[#F4F7FF]/60 p-4">
                    <p className="text-xs font-semibold text-[#1C2459]">
                      Kickoff payment (${agr.upfrontAmount.toLocaleString()})
                    </p>
                    {upfront?.paidAt ? (
                      <p className="mt-2 text-xs font-semibold text-[#16A34A]">
                        {upfront.status} via {upfront.provider} ({upfront.transactionRef || "verified"})
                      </p>
                    ) : (
                      <button
                        type="button"
                        disabled={busy || agr.status !== "ACTIVE"}
                        onClick={() =>
                          setCheckoutTarget({ agreement: agr, stage: "UPFRONT_40" })
                        }
                        className="mt-3 inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#1C2459] px-3.5 text-xs font-semibold text-white disabled:opacity-45"
                      >
                        <CreditCard className="h-3.5 w-3.5" />
                        <span>Open kickoff checkout</span>
                      </button>
                    )}
                  </div>

                  <div className="rounded-xl border border-[#DCE5F5] bg-[#F4F7FF]/60 p-4">
                    <p className="text-xs font-semibold text-[#1C2459]">
                      Completion payment (${agr.completionAmount.toLocaleString()})
                    </p>
                    {completion?.paidAt ? (
                      <p className="mt-2 text-xs font-semibold text-[#16A34A]">
                        Completed & Payout Dispatched
                      </p>
                    ) : (
                      <button
                        type="button"
                        disabled={busy || agr.deliveryStatus !== "APPROVED" || agr.status !== "ACTIVE"}
                        onClick={() =>
                          setCheckoutTarget({ agreement: agr, stage: "COMPLETION_60" })
                        }
                        className="mt-3 inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#6757C8] px-3.5 text-xs font-semibold text-white disabled:opacity-45"
                      >
                        <CreditCard className="h-3.5 w-3.5" />
                        <span>Open completion checkout</span>
                      </button>
                    )}
                  </div>
                </div>

                {agr.submissions.length > 0 && (
                  <div className="mt-5 space-y-2 border-t border-[#DCE5F5] pt-4">
                    {agr.submissions.map((sub) => (
                      <div
                        key={sub.id}
                        className="rounded-lg border border-[#DCE5F5] bg-[#EAF6FF]/40 p-4 text-xs"
                      >
                        <p className="font-mono font-semibold text-[#1C2459]">
                          v{sub.version} · {sub.status}
                        </p>
                        <p className="mt-1.5 text-sm text-[#1C2459]">{sub.message}</p>
                        {sub.status === "SUBMITTED" && (
                          <div className="mt-3 flex gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setError("");
                                void reviewDelivery(agr.id, { decision: "APPROVED" }).catch(
                                  (err) =>
                                    setError(
                                      err instanceof Error
                                        ? err.message
                                        : "Could not approve delivery"
                                    )
                                );
                              }}
                              className="rounded-lg bg-[#16A34A] px-3.5 py-1.5 text-xs font-semibold text-white"
                            >
                              Approve Delivery
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setError("");
                                void reviewDelivery(agr.id, {
                                  decision: "REVISION_REQUESTED",
                                }).catch((err) =>
                                  setError(
                                    err instanceof Error
                                      ? err.message
                                      : "Could not request revision"
                                  )
                                );
                              }}
                              className="rounded-lg border border-[#DCE5F5] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#1C2459]"
                            >
                              Request Revision
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </section>
            );
          })
          )}
        </div>
      )}

      {tab === "proposals" && (
        <div className="space-y-6">
          {clientJobs.length > 0 && (
            <div className="rounded-xl border border-[#DCE5F5] bg-white p-6">
              <h2 className="font-display text-lg font-bold text-[#1C2459]">
                Your Published Briefs ({clientJobs.length})
              </h2>
              <div className="mt-4 divide-y divide-[#DCE5F5]">
                {clientJobs.map((job) => (
                  <div
                    key={job.id}
                    className="flex flex-wrap items-center justify-between gap-4 py-3.5"
                  >
                    <div>
                      <p className="font-semibold text-[#1C2459]">{job.title}</p>
                      <p className="text-xs text-[#59617F] tabular-nums">
                        ${job.minimumBudget.toLocaleString()} · {job.applicationsCount} proposals
                      </p>
                    </div>
                    <select
                      aria-label={`Status for ${job.title}`}
                      value={job.status}
                      onChange={(e) => {
                        setError("");
                        void updateJobStatus(
                          job.id,
                          e.target.value as "PUBLISHED" | "PAUSED" | "CLOSED"
                        ).catch((err) =>
                          setError(
                            err instanceof Error ? err.message : "Could not update brief status"
                          )
                        );
                      }}
                      className="h-9 rounded-lg border border-[#DCE5F5] bg-white px-3 text-xs font-semibold"
                    >
                      <option value="PUBLISHED">Published</option>
                      <option value="PAUSED">Paused</option>
                      <option value="CLOSED">Closed</option>
                    </select>
                  </div>
                ))}
              </div>
            </div>
          )}

          {clientApps.length === 0 ? (
            <div className="rounded-xl border border-[#DCE5F5] bg-white p-10 text-center">
              <p className="text-sm font-semibold text-[#1C2459]">
                No incoming freelancer proposals yet
              </p>
              <p className="mt-1 text-xs text-[#59617F]">
                Once you post a brief, submitted proposals will appear here for review and contract initialization.
              </p>
            </div>
          ) : (
            clientApps.map((app) => (
              <div
                key={app.id}
                className="rounded-xl border border-[#DCE5F5] bg-white p-6"
              >
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <p className="text-xs font-semibold text-[#6757C8]">{app.jobTitle}</p>
                    <h2 className="mt-1 font-display text-lg font-bold text-[#1C2459]">
                      {app.freelancerName}
                    </h2>
                  </div>
                  <div className="text-right">
                    <p className="font-mono text-sm font-bold tabular-nums text-[#1C2459]">
                      ${app.proposedRate.toLocaleString()} {app.currency}
                    </p>
                    <p className="text-xs text-[#59617F]">Project price · {app.status}</p>
                  </div>
                </div>
                <p className="mt-2 text-sm text-[#59617F]">{app.coverNote}</p>
                {app.status !== "ACCEPTED" && (
                  <button
                    type="button"
                    onClick={async () => {
                      setError("");
                      try {
                        await updateApplicationStatus(app.id, "ACCEPTED");
                        setNotice("Proposal accepted.");
                        setTab("projects");
                      } catch (err) {
                        setError(
                          err instanceof Error ? err.message : "Could not accept proposal"
                        );
                      }
                    }}
                    className="mt-4 rounded-lg bg-[#1C2459] px-4 py-2 text-xs font-semibold text-white"
                  >
                    Accept Proposal
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {tab === "post" && (
        <form
          onSubmit={handlePost}
          className="max-w-xl space-y-4 rounded-2xl border border-[#DCE5F5] bg-white p-7"
        >
          <h2 className="font-display text-xl font-bold text-[#1C2459]">
            Post Individual Client Brief
          </h2>
          <input
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Project title"
            className="h-10 w-full rounded-lg border border-[#DCE5F5] px-3 text-sm"
          />
          <textarea
            rows={4}
            required
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
            placeholder="Describe project scope and desired outcome..."
            className="w-full rounded-lg border border-[#DCE5F5] p-3 text-sm"
          />
          <input
            type="number"
            min={100}
            required
            value={budget}
            onChange={(e) => setBudget(e.target.value)}
            placeholder="Budget (USD)"
            className="h-10 w-full rounded-lg border border-[#DCE5F5] px-3 font-mono text-sm tabular-nums"
          />
          <button
            type="submit"
            disabled={busy}
            className="rounded-lg bg-[#6757C8] px-5 py-2.5 text-sm font-semibold text-white"
          >
            Publish Brief
          </button>
        </form>
      )}

      {checkoutTarget && (
        <CheckoutModal
          agreement={checkoutTarget.agreement}
          stage={checkoutTarget.stage}
          onClose={() => setCheckoutTarget(null)}
          onConfirmPay={async (provider) => {
            const res = await payInstallment(
              checkoutTarget.agreement.id,
              checkoutTarget.stage,
              provider
            );
            if (res.mode !== "LIVE_CHECKOUT") {
              setNotice(
                `${checkoutTarget.stage === "UPFRONT_40" ? "Kickoff" : "Completion"} checkout authorized via ${provider}.`
              );
            }
            return res;
          }}
        />
      )}

      {disputeTarget && (
        <DisputeModal
          agreement={disputeTarget}
          onClose={() => setDisputeTarget(null)}
          onSubmit={async (payload) => {
            await openDispute(disputeTarget.id, payload);
            setNotice("Dispute logged and routed to Admin Operations.");
          }}
        />
      )}
    </WorkspaceShell>
  );
}
