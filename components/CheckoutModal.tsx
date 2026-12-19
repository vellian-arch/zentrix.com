import { useEffect, useState } from "react";
import { CheckCircle2, CreditCard, ExternalLink, Receipt, RefreshCw, ShieldCheck, X } from "lucide-react";
import { useMarketplace, type CheckoutLaunchResult } from "../context/MarketplaceContext";
import type { PaymentProvider, ProjectAgreement } from "../shared/types";
import { safeExternalHref } from "../utils/url";

interface CheckoutModalProps {
  agreement: ProjectAgreement;
  stage: "UPFRONT_40" | "COMPLETION_60";
  onClose: () => void;
  onConfirmPay: (provider: PaymentProvider) => Promise<CheckoutLaunchResult | void>;
}

export default function CheckoutModal({
  agreement,
  stage,
  onClose,
  onConfirmPay,
}: CheckoutModalProps) {
  const { data, confirmGatewayPayment } = useMarketplace();
  const [provider, setProvider] = useState<PaymentProvider>("STRIPE");
  const [cardLast4, setCardLast4] = useState("4242");
  const [busy, setBusy] = useState(false);
  const [settledRef, setSettledRef] = useState("");
  const [pendingCheckout, setPendingCheckout] = useState<{
    url: string;
    referenceId: string;
    provider: PaymentProvider;
  } | null>(null);
  const [error, setError] = useState("");

  const settings = data?.platformSettings;
  const gatewayStatus = data?.gatewayStatus;

  const isProviderConfigured = (p: PaymentProvider) =>
    p === "STRIPE"
      ? Boolean(gatewayStatus?.stripeConfigured)
      : p === "PAYONEER"
        ? Boolean(gatewayStatus?.payoneerConfigured)
        : Boolean(gatewayStatus?.paypalConfigured);

  const isProviderSettingLive = (p: PaymentProvider) =>
    p === "STRIPE"
      ? (settings?.stripeMode ?? "LIVE") === "LIVE"
      : p === "PAYONEER"
        ? (settings?.payoneerMode ?? "LIVE") === "LIVE"
        : (settings?.paypalMode ?? "LIVE") === "LIVE";

  const isLiveProvider = isProviderConfigured(provider);
  const settingLive = isProviderSettingLive(provider);
  const missingLiveSecrets = settingLive && !isLiveProvider;
  const showSandboxCardInput =
    provider === "STRIPE" && !isLiveProvider && !settingLive;

  const gatewayMode = isLiveProvider
    ? `LIVE GATEWAY (${
        provider === "STRIPE"
          ? (gatewayStatus?.stripeEnvironment ?? "live").toUpperCase()
          : provider === "PAYONEER"
            ? gatewayStatus?.payoneerEnvironment?.toUpperCase() ?? "LIVE"
            : gatewayStatus?.paypalEnvironment?.toUpperCase() ?? "LIVE"
      })`
    : settingLive
      ? "LIVE · AWAITING SECRETS"
      : "SANDBOX";

  const amount =
    stage === "UPFRONT_40" ? agreement.upfrontAmount : agreement.completionAmount;
  const estFee =
    provider === "STRIPE"
      ? Math.round(amount * 0.029 + 0.3)
      : provider === "PAYONEER"
        ? Math.round(amount * 0.03 + 0.35)
        : Math.round(amount * 0.034 + 0.49);

  async function handleSubmit() {
    if (showSandboxCardInput && !/^\d{4}$/.test(cardLast4)) {
      setError("Enter the last four digits for the Stripe test card.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const res = await onConfirmPay(provider);
      if (res && res.mode === "LIVE_CHECKOUT" && res.checkoutUrl) {
        setPendingCheckout({
          url: res.checkoutUrl,
          referenceId: res.referenceId || "",
          provider,
        });
      } else {
        setSettledRef(
          res?.referenceId ||
            `${provider === "STRIPE" ? "cs_test" : provider === "PAYONEER" ? "PAYO" : "PAYPAL"}_${agreement.id.slice(-6).toUpperCase()}`
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Payment failed");
    } finally {
      setBusy(false);
    }
  }

  async function handleVerifyLiveCheckout() {
    if (!pendingCheckout) return;
    setBusy(true);
    setError("");
    try {
      const result = await confirmGatewayPayment({
        provider: pendingCheckout.provider,
        sessionId:
          pendingCheckout.provider === "STRIPE" || pendingCheckout.provider === "PAYONEER"
            ? pendingCheckout.referenceId
            : undefined,
        orderId:
          pendingCheckout.provider === "PAYPAL"
            ? pendingCheckout.referenceId
            : undefined,
      });
      setPendingCheckout(null);
      setSettledRef(result.referenceId || pendingCheckout.referenceId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not verify payment status yet");
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (!pendingCheckout) return;
    let cancelled = false;
    const poll = async () => {
      try {
        const result = await confirmGatewayPayment({
          provider: pendingCheckout.provider,
          sessionId:
            pendingCheckout.provider === "STRIPE" ||
            pendingCheckout.provider === "PAYONEER"
              ? pendingCheckout.referenceId
              : undefined,
          orderId:
            pendingCheckout.provider === "PAYPAL"
              ? pendingCheckout.referenceId
              : undefined,
        });
        if (!cancelled) {
          setPendingCheckout(null);
          setSettledRef(result.referenceId || pendingCheckout.referenceId);
        }
      } catch {
        // Still awaiting checkout completion in hosted gateway tab
      }
    };
    const timer = window.setInterval(() => {
      void poll();
    }, 3000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [pendingCheckout, confirmGatewayPayment]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1C2459]/55 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="checkout-modal-title"
    >
      <div className="surface-elevated w-full max-w-lg overflow-hidden rounded-2xl border border-[#DCE5F5] bg-white">
        <div className="zentrix-spectrum-bar w-full" aria-hidden="true" />
        <div className="p-6 sm:p-7">
        <div className="flex items-start justify-between gap-4 border-b border-[#DCE5F5] pb-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#B83D0D]">
              {stage === "UPFRONT_40" ? "ZENTRIX Commission Checkout" : "ZENTRIX Completion Payment Checkout"} · {gatewayMode}
            </p>
            <h2
              id="checkout-modal-title"
              className="mt-1 font-display text-xl font-bold text-[#1C2459]"
            >
              {settledRef
                ? "Milestone Settlement Confirmed"
                : pendingCheckout
                  ? `Complete ${pendingCheckout.provider} Hosted Checkout`
                  : stage === "UPFRONT_40"
                    ? "Pay ZENTRIX 40% Commission"
                    : "Pay Freelancer's 60% Completion Amount"}
            </h2>
          </div>
          <button
            type="button"
            aria-label="Close checkout"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[#59617F] transition-colors hover:bg-[#F4F7FF] hover:text-[#1C2459]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* 2-Stage Progress Bar */}
        <div className="mt-4 grid grid-cols-2 gap-2 text-xs">
          <div
            className={`rounded-lg border px-3 py-2 ${
              stage === "UPFRONT_40"
                ? "border-[#1C2459] bg-[#D8F04A] font-bold text-[#1C2459]"
                : "border-[#DCE5F5] bg-[#F4F7FF] text-[#59617F]"
            }`}
          >
            01. ZENTRIX 40% Commission
          </div>
          <div
            className={`rounded-lg border px-3 py-2 ${
              stage === "COMPLETION_60"
                ? "border-[#1C2459] bg-[#FF7138] font-bold text-[#1C2459]"
                : "border-[#DCE5F5] bg-[#F4F7FF] text-[#59617F]"
            }`}
          >
            02. Freelancer 60% Completion Payment
          </div>
        </div>

        {settledRef ? (
          <div className="mt-5 space-y-5">
            <div className="rounded-xl border border-[#16A34A]/25 bg-[#EAF6FF] p-5">
              <div className="flex items-center gap-2.5 text-sm font-bold text-[#1C2459]">
                <CheckCircle2 className="h-5 w-5 text-[#16A34A]" />
                <span>Payment captured via {provider}</span>
              </div>
              <p className="mt-2 text-xs leading-5 text-[#59617F]">
                Ledger webhook processed and reconciled automatically. Reference{" "}
                <span className="font-mono font-semibold text-[#1C2459]">{settledRef}</span>.
              </p>
              <div className="mt-4 grid grid-cols-2 gap-3 border-t border-[#DCE5F5] pt-3 text-xs">
                <div>
                  <span className="text-[#59617F]">Gross Milestone</span>
                  <p className="font-mono font-bold tabular-nums text-[#1C2459]">
                    ${amount.toLocaleString()} {agreement.currency}
                  </p>
                </div>
                <div>
                  <span className="text-[#59617F]">Processing Fee (covered by ZENTRIX)</span>
                  <p className="font-mono font-bold tabular-nums text-[#1C2459]">
                    ${estFee.toLocaleString()} {agreement.currency}
                  </p>
                </div>
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={onClose}
                className="inline-flex items-center gap-2 rounded-lg bg-[#1C2459] px-5 py-2.5 text-xs font-bold text-[#D8F04A] transition-colors hover:bg-[#121940]"
              >
                <Receipt className="h-4 w-4 text-[#D8F04A]" />
                <span>Done & Return to Workspace</span>
              </button>
            </div>
          </div>
        ) : pendingCheckout ? (
          <div className="mt-5 space-y-4">
            <div className="rounded-xl border border-[#DCE5F5] bg-[#EAF6FF]/70 p-5">
              <p className="text-xs font-bold text-[#1C2459]">
                Step 1: Authorize ${amount.toLocaleString()} {agreement.currency} on {pendingCheckout.provider}
              </p>
              <p className="mt-1.5 text-xs leading-5 text-[#59617F]">
                Session <span className="font-mono font-semibold text-[#1C2459]">{pendingCheckout.referenceId}</span> is ready. Complete payment on {pendingCheckout.provider}. {stage === "UPFRONT_40" ? "This 40% payment is ZENTRIX's platform commission; it is not paid to the freelancer." : "This is the freelancer's 60% share and is payable only after the client has approved completed delivery."}
              </p>
              {safeExternalHref(pendingCheckout.url) && (
                <a
                  href={safeExternalHref(pendingCheckout.url)!}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-4 inline-flex items-center gap-2 rounded-lg bg-[#1C2459] px-4 py-2.5 text-xs font-bold text-[#D8F04A] hover:bg-[#121940]"
                >
                  <span>Continue to {pendingCheckout.provider} Checkout</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              )}
            </div>

            {error && (
              <p className="text-xs font-medium text-[#DC2626]" role="alert">
                {error}
              </p>
            )}

            <div className="flex flex-wrap justify-end gap-3">
              <button
                type="button"
                onClick={() => setPendingCheckout(null)}
                className="rounded-lg border border-[#DCE5F5] px-4 py-2.5 text-xs font-semibold text-[#59617F]"
              >
                Back
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleVerifyLiveCheckout()}
                className="inline-flex items-center gap-2 rounded-lg bg-[#FF7138] px-5 py-2.5 text-xs font-bold text-[#1C2459] hover:bg-[#FF8452] disabled:opacity-50"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>{busy ? "Verifying..." : "Verify & Sync Payment"}</span>
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="mt-4 space-y-2 rounded-xl border border-[#DCE5F5] bg-[#F4F7FF] p-4 text-xs">
              <div className="flex justify-between gap-4">
                <span className="text-[#59617F]">Agreement</span>
                <span className="truncate font-semibold text-[#1C2459]">{agreement.jobTitle}</span>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-[#59617F]">Specialist</span>
                <span className="font-semibold text-[#1C2459]">{agreement.freelancerName}</span>
              </div>
              <div className="flex justify-between border-t border-[#DCE5F5] pt-2">
                <span className="text-[#59617F]">Processing Fee (covered by ZENTRIX)</span>
                <span className="font-mono tabular-nums text-[#59617F]">
                  ${estFee.toLocaleString()} {agreement.currency}
                </span>
              </div>
              <div className="flex justify-between border-t border-[#DCE5F5] pt-2 text-sm">
                <span className="font-semibold text-[#1C2459]">Amount paid by client</span>
                <span className="font-mono font-bold tabular-nums text-[#1C2459]">
                  ${amount.toLocaleString()} {agreement.currency}
                </span>
              </div>
            </div>

            <div className="mt-5">
              <p className="text-xs font-semibold text-[#1C2459]">Payment Rail</p>
              <div className="mt-2 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                <button
                  type="button"
                  onClick={() => {
                    setProvider("STRIPE");
                    setError("");
                  }}
                  className={`rounded-xl border p-3.5 text-left transition-colors ${
                    provider === "STRIPE"
                      ? "border-[#6757C8] bg-[#EAF6FF]/70"
                      : "border-[#DCE5F5] bg-white hover:border-[#6757C8]/50"
                  }`}
                >
                  <p className="text-sm font-bold text-[#1C2459]">Stripe</p>
                  <p className="mt-0.5 text-xs text-[#59617F]">
                    {gatewayStatus?.stripeConfigured
                      ? "Live Checkout Ready"
                      : isProviderSettingLive("STRIPE")
                        ? "Needs Stripe Secret"
                        : "Sandbox Card / ACH"}
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setProvider("PAYPAL");
                    setError("");
                  }}
                  className={`rounded-xl border p-3.5 text-left transition-colors ${
                    provider === "PAYPAL"
                      ? "border-[#6757C8] bg-[#EAF6FF]/70"
                      : "border-[#DCE5F5] bg-white hover:border-[#6757C8]/50"
                  }`}
                >
                  <p className="text-sm font-bold text-[#1C2459]">PayPal</p>
                  <p className="mt-0.5 text-xs text-[#59617F]">
                    {gatewayStatus?.paypalConfigured
                      ? "Live Orders Ready"
                      : isProviderSettingLive("PAYPAL")
                        ? "Needs PayPal Secrets"
                        : "Sandbox Capture"}
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setProvider("PAYONEER");
                    setError("");
                  }}
                  className={`rounded-xl border p-3.5 text-left transition-colors ${
                    provider === "PAYONEER"
                      ? "border-[#6757C8] bg-[#EAF6FF]/70"
                      : "border-[#DCE5F5] bg-white hover:border-[#6757C8]/50"
                  }`}
                >
                  <p className="text-sm font-bold text-[#1C2459]">Payoneer</p>
                  <p className="mt-0.5 text-xs text-[#59617F]">
                    {gatewayStatus?.payoneerConfigured
                      ? "Live API Ready"
                      : isProviderSettingLive("PAYONEER")
                        ? "Needs Payoneer Secrets"
                        : "Sandbox Global"}
                  </p>
                </button>
              </div>
            </div>

            {showSandboxCardInput && (
              <div className="mt-4">
                <label
                  htmlFor="stripe-card-last4"
                  className="block text-xs font-semibold text-[#1C2459]"
                >
                  Stripe test card (last four digits)
                </label>
                <input
                  id="stripe-card-last4"
                  type="text"
                  inputMode="numeric"
                  maxLength={4}
                  value={cardLast4}
                  onChange={(e) => setCardLast4(e.target.value.replace(/\D/g, "").slice(0, 4))}
                  className="mt-1.5 h-10 w-full rounded-lg border border-[#DCE5F5] px-3 font-mono text-sm tabular-nums text-[#1C2459]"
                />
              </div>
            )}

            {missingLiveSecrets && (
              <div className="mt-4 rounded-xl border border-[#FF7138]/40 bg-[#FF7138]/10 p-3.5 text-xs text-[#1C2459]">
                <p className="font-bold">Live server credentials required for {provider}</p>
                <p className="mt-1 text-[#59617F]">
                  {provider === "STRIPE"
                    ? "Add STRIPE_SECRET_KEY (and STRIPE_WEBHOOK_SECRET) in AI Studio Secrets to launch live Stripe Checkout."
                    : provider === "PAYPAL"
                      ? "Add PAYPAL_CLIENT_ID and PAYPAL_CLIENT_SECRET (plus PAYPAL_WEBHOOK_ID) in AI Studio Secrets to launch live PayPal Checkout."
                      : "Add PAYONEER_CLIENT_ID, PAYONEER_CLIENT_SECRET, and PAYONEER_PROGRAM_ID in AI Studio Secrets to launch live Payoneer Checkout."}
                </p>
              </div>
            )}

            <div className="mt-4 flex items-center gap-2 text-xs text-[#59617F]">
              <ShieldCheck className="h-4 w-4 shrink-0 text-[#16A34A]" />
              <span>
                {isLiveProvider
                  ? "Hosted checkout securely collects the payment. The freelancer's 60% is not released until delivery approval."
                  : "ZENTRIX receives its 40% commission at kickoff. The freelancer receives no kickoff payment; the full 60% is payable only after approved delivery."}
              </span>
            </div>

            {error && (
              <p className="mt-3 text-xs font-medium text-[#DC2626]" role="alert">
                {error}
              </p>
            )}

            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-[#DCE5F5] px-4 py-2.5 text-xs font-semibold text-[#59617F] hover:text-[#1C2459]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleSubmit()}
                className="inline-flex items-center gap-2 rounded-lg bg-[#FF7138] px-5 py-2.5 text-xs font-bold text-[#1C2459] transition-colors hover:bg-[#FF8452] disabled:opacity-50 whitespace-nowrap"
              >
                {busy ? (
                  <span>Authorizing...</span>
                ) : (
                  <>
                    <CreditCard className="h-4 w-4" />
                    <span>
                      {stage === "UPFRONT_40" ? "Pay ZENTRIX commission" : "Pay freelancer completion amount"} · ${amount.toLocaleString()} via {provider}
                    </span>
                    <CheckCircle2 className="h-4 w-4 text-[#1C2459]" />
                  </>
                )}
              </button>
            </div>
          </>
        )}
        </div>
      </div>
    </div>
  );
}
