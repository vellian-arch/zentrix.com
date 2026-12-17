import React, { useState } from "react";
import { AlertTriangle, X } from "lucide-react";
import type { ProjectAgreement } from "../shared/types";

interface DisputeModalProps {
  agreement: ProjectAgreement;
  onClose: () => void;
  onSubmit: (payload: {
    reason: string;
    requestedAction: "REFUND" | "RELEASE_PAYOUT" | "PARTIAL_SPLIT";
    evidenceUrl?: string;
  }) => Promise<void>;
}

export default function DisputeModal({
  agreement,
  onClose,
  onSubmit,
}: DisputeModalProps) {
  const [reason, setReason] = useState("");
  const [requestedAction, setRequestedAction] = useState<
    "REFUND" | "RELEASE_PAYOUT" | "PARTIAL_SPLIT"
  >("PARTIAL_SPLIT");
  const [evidenceUrl, setEvidenceUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await onSubmit({ reason, requestedAction, evidenceUrl });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not submit dispute");
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1C2459]/45 p-4">
      <div className="w-full max-w-lg rounded-2xl border border-[#DCE5F5] bg-white p-7">
        <div className="flex items-start justify-between gap-4 border-b border-[#DCE5F5] pb-4">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-5 w-5 text-[#D97706]" />
            <h2 className="font-display text-lg font-bold text-[#1C2459]">
              Open Dispute or Refund Request
            </h2>
          </div>
          <button
            type="button"
            aria-label="Close dispute dialog"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[#59617F] hover:text-[#1C2459]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <p className="mt-3 text-xs text-[#59617F]">
          Agreement: <span className="font-semibold text-[#1C2459]">{agreement.jobTitle}</span>.
          Opening a dispute freezes automatic payout release until resolved in the Admin Operations queue.
        </p>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label className="block text-xs font-semibold text-[#1C2459]">
              Requested Resolution
            </label>
            <select
              value={requestedAction}
              onChange={(e) =>
                setRequestedAction(
                  e.target.value as "REFUND" | "RELEASE_PAYOUT" | "PARTIAL_SPLIT"
                )
              }
              className="mt-1.5 h-10 w-full rounded-lg border border-[#DCE5F5] bg-white px-3 text-sm"
            >
              <option value="PARTIAL_SPLIT">Milestone review / partial split</option>
              <option value="REFUND">Full refund to client</option>
              <option value="RELEASE_PAYOUT">Release payout to freelancer</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#1C2459]">
              Details & Reason
            </label>
            <textarea
              rows={4}
              required
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Explain the scope concern, missed deliverable, or refund basis..."
              className="mt-1.5 w-full rounded-lg border border-[#DCE5F5] p-3 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#1C2459]">
              Supporting Evidence URL (optional)
            </label>
            <input
              type="url"
              value={evidenceUrl}
              onChange={(e) => setEvidenceUrl(e.target.value)}
              placeholder="https://github.com/..."
              className="mt-1.5 h-10 w-full rounded-lg border border-[#DCE5F5] px-3 text-sm"
            />
          </div>

          {error && <p className="text-xs text-[#DC2626]">{error}</p>}

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-[#DCE5F5] px-4 py-2 text-xs font-semibold text-[#59617F]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bg-[#DC2626] px-4 py-2 text-xs font-semibold text-white"
            >
              {busy ? "Submitting..." : "Submit Dispute"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
