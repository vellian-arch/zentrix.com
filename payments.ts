import crypto from "node:crypto";
import type express from "express";
import Stripe from "stripe";
import type { PaymentGatewayStatus } from "./src/shared/types.ts";

function envTrim(name: string): string {
  return (process.env[name] ?? "").trim();
}

export function isStripeConfigured(): boolean {
  return Boolean(envTrim("STRIPE_SECRET_KEY"));
}

export function isStripeWebhookConfigured(): boolean {
  return Boolean(envTrim("STRIPE_SECRET_KEY") && envTrim("STRIPE_WEBHOOK_SECRET"));
}

export function isPayPalConfigured(): boolean {
  return Boolean(envTrim("PAYPAL_CLIENT_ID") && envTrim("PAYPAL_CLIENT_SECRET"));
}

export function isPayPalWebhookConfigured(): boolean {
  return Boolean(isPayPalConfigured() && envTrim("PAYPAL_WEBHOOK_ID"));
}

let cachedPayPalEnv: { credsHash: string; env: "sandbox" | "live" } | null = null;

function currentPayPalCredsHash(): string {
  const id = envTrim("PAYPAL_CLIENT_ID");
  const sec = envTrim("PAYPAL_CLIENT_SECRET");
  return crypto.createHash("sha256").update(`${id}:${sec}`).digest("hex");
}

export function resolvePayPalEnv(settingMode?: "SANDBOX" | "LIVE"): "sandbox" | "live" {
  const credsHash = currentPayPalCredsHash();
  if (settingMode === "LIVE") return "live";
  const envMode = envTrim("PAYPAL_MODE").toLowerCase();
  if (envMode === "live") return "live";
  if (envMode === "sandbox") return "sandbox";
  if (cachedPayPalEnv && cachedPayPalEnv.credsHash === credsHash) {
    return cachedPayPalEnv.env;
  }
  return "sandbox";
}

export function isPayoneerConfigured(): boolean {
  return Boolean(
    envTrim("PAYONEER_CLIENT_ID") &&
      envTrim("PAYONEER_CLIENT_SECRET") &&
      envTrim("PAYONEER_PROGRAM_ID")
  );
}

export function isPayoneerWebhookConfigured(): boolean {
  return Boolean(envTrim("PAYONEER_WEBHOOK_SECRET"));
}

export function resolvePayoneerEnv(
  settingMode?: "SANDBOX" | "LIVE"
): "sandbox" | "live" {
  const envMode = envTrim("PAYONEER_MODE").toLowerCase();
  if (envMode === "live") return "live";
  if (envMode === "sandbox") return "sandbox";
  return settingMode === "LIVE" ? "live" : "sandbox";
}

export function resolveStripeEnv(settingMode?: "SANDBOX" | "LIVE"): "test" | "live" {
  const key = envTrim("STRIPE_SECRET_KEY");
  if (key.startsWith("sk_live_") || key.startsWith("rk_live_")) return "live";
  if (key.startsWith("sk_test_") || key.startsWith("rk_test_")) return "test";
  return settingMode === "LIVE" ? "live" : "test";
}

export function getPaymentGatewayStatus(
  paypalSettingMode?: "SANDBOX" | "LIVE",
  payoneerSettingMode?: "SANDBOX" | "LIVE",
  stripeSettingMode?: "SANDBOX" | "LIVE"
): PaymentGatewayStatus {
  return {
    stripeConfigured: isStripeConfigured(),
    stripeWebhookConfigured: isStripeWebhookConfigured(),
    stripeEnvironment: resolveStripeEnv(stripeSettingMode),
    paypalConfigured: isPayPalConfigured(),
    paypalWebhookConfigured: isPayPalWebhookConfigured(),
    paypalEnvironment: resolvePayPalEnv(paypalSettingMode),
    payoneerConfigured: isPayoneerConfigured(),
    payoneerWebhookConfigured: isPayoneerWebhookConfigured(),
    payoneerEnvironment: resolvePayoneerEnv(payoneerSettingMode),
  };
}

export function resolveAppBaseUrl(req: express.Request): string {
  const envUrl = envTrim("APP_URL");
  if (envUrl) {
    try {
      const parsed = new URL(envUrl);
      if (parsed.protocol === "http:" || parsed.protocol === "https:") {
        return parsed.origin;
      }
    } catch {
      // Fall back to request host headers
    }
  }
  const protoHeader = String(req.headers["x-forwarded-proto"] || req.protocol || "http")
    .split(",")[0]
    .trim();
  const proto = protoHeader === "https" ? "https" : "http";
  const host = String(req.headers["x-forwarded-host"] || req.headers.host || "localhost:3000")
    .split(",")[0]
    .trim();
  return `${proto}://${host}`;
}

export function sanitizeReturnPath(raw?: unknown, fallback = "/"): string {
  if (typeof raw !== "string") return fallback;
  const trimmed = raw.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//")) return fallback;
  return trimmed.slice(0, 200);
}

function getStripeClient(): Stripe {
  const key = envTrim("STRIPE_SECRET_KEY");
  if (!key) {
    throw new Error("Stripe secret key is not configured.");
  }
  return new Stripe(key);
}

export async function createStripeCheckoutSession(params: {
  amountUsd: number;
  currency: string;
  title: string;
  description: string;
  successUrl: string;
  cancelUrl: string;
  metadata: Record<string, string>;
}): Promise<{ sessionId: string; checkoutUrl: string }> {
  const stripe = getStripeClient();
  const unitAmount = Math.max(50, Math.round(params.amountUsd * 100));
  const session = await stripe.checkout.sessions.create({
    mode: "payment",
    line_items: [
      {
        price_data: {
          currency: (params.currency || "USD").toLowerCase(),
          unit_amount: unitAmount,
          product_data: {
            name: params.title.slice(0, 120),
            description: params.description.slice(0, 240),
          },
        },
        quantity: 1,
      },
    ],
    metadata: params.metadata,
    success_url: params.successUrl,
    cancel_url: params.cancelUrl,
  });

  if (!session.url) {
    throw new Error("Stripe did not return a hosted checkout URL.");
  }
  return { sessionId: session.id, checkoutUrl: session.url };
}

export async function retrieveStripeCheckoutSession(sessionId: string): Promise<{
  id: string;
  paid: boolean;
  amountTotalUsd: number;
  paymentIntentId: string;
  metadata: Record<string, string>;
}> {
  const stripe = getStripeClient();
  const session = await stripe.checkout.sessions.retrieve(sessionId);
  const piId =
    typeof session.payment_intent === "string"
      ? session.payment_intent
      : session.payment_intent?.id || session.id;
  return {
    id: session.id,
    paid: session.payment_status === "paid",
    amountTotalUsd: Math.round((session.amount_total ?? 0) / 100),
    paymentIntentId: piId,
    metadata: (session.metadata ?? {}) as Record<string, string>,
  };
}

export function constructStripeWebhookEvent(
  rawBody: Buffer,
  signature: string
): Stripe.Event {
  const stripe = getStripeClient();
  const webhookSecret = envTrim("STRIPE_WEBHOOK_SECRET");
  if (!webhookSecret) {
    throw new Error("STRIPE_WEBHOOK_SECRET is not configured.");
  }
  return stripe.webhooks.constructEvent(rawBody, signature, webhookSecret);
}

export async function createOrResumeStripeExpressOnboarding(params: {
  existingAccountId?: string;
  email: string;
  country: string;
  returnUrl: string;
  refreshUrl: string;
}): Promise<{ accountId: string; payoutsEnabled: boolean; onboardingUrl?: string }> {
  const stripe = getStripeClient();
  let accountId = params.existingAccountId;
  let payoutsEnabled = false;

  if (accountId) {
    const existing = await stripe.accounts.retrieve(accountId);
    payoutsEnabled = Boolean(existing.payouts_enabled);
  } else {
    const acct = await stripe.accounts.create({
      type: "express",
      country: params.country,
      email: params.email,
      capabilities: {
        transfers: { requested: true },
      },
    });
    accountId = acct.id;
    payoutsEnabled = Boolean(acct.payouts_enabled);
  }

  if (payoutsEnabled) {
    return { accountId, payoutsEnabled: true };
  }

  const link = await stripe.accountLinks.create({
    account: accountId,
    refresh_url: params.refreshUrl,
    return_url: params.returnUrl,
    type: "account_onboarding",
  });

  return { accountId, payoutsEnabled: false, onboardingUrl: link.url };
}

export async function checkStripeConnectAccountReady(accountId: string): Promise<boolean> {
  const stripe = getStripeClient();
  const acct = await stripe.accounts.retrieve(accountId);
  return Boolean(acct.payouts_enabled);
}

export async function dispatchStripeTransfer(params: {
  amountUsd: number;
  currency: string;
  destinationAccountId: string;
  transferGroup: string;
  metadata: Record<string, string>;
  idempotencyKey: string;
}): Promise<{ transferId: string }> {
  const stripe = getStripeClient();
  const amountCents = Math.max(100, Math.round(params.amountUsd * 100));
  const transfer = await stripe.transfers.create(
    {
      amount: amountCents,
      currency: (params.currency || "USD").toLowerCase(),
      destination: params.destinationAccountId,
      transfer_group: params.transferGroup,
      metadata: params.metadata,
    },
    { idempotencyKey: params.idempotencyKey }
  );
  return { transferId: transfer.id };
}

function paypalBaseForEnv(env: "sandbox" | "live"): string {
  return env === "live"
    ? "https://api-m.paypal.com"
    : "https://api-m.sandbox.paypal.com";
}

async function authenticatePayPal(
  settingMode?: "SANDBOX" | "LIVE"
): Promise<{ token: string; baseUrl: string; env: "sandbox" | "live" }> {
  const clientId = envTrim("PAYPAL_CLIENT_ID");
  const clientSecret = envTrim("PAYPAL_CLIENT_SECRET");
  if (!clientId || !clientSecret) {
    throw new Error("PayPal client credentials are not configured.");
  }

  const credsHash = currentPayPalCredsHash();
  const preferred = resolvePayPalEnv(settingMode);
  const envMode = envTrim("PAYPAL_MODE").toLowerCase();
  const strictLive = envMode === "live" || settingMode === "LIVE";
  const attempts: ("sandbox" | "live")[] = strictLive
    ? ["live"]
    : preferred === "live"
      ? ["live", "sandbox"]
      : ["sandbox", "live"];

  const auth = Buffer.from(`${clientId}:${clientSecret}`, "utf8").toString("base64");
  let lastError = "Failed to authenticate with PayPal API.";

  for (const env of attempts) {
    const baseUrl = paypalBaseForEnv(env);
    const res = await fetch(`${baseUrl}/v1/oauth2/token`, {
      method: "POST",
      headers: {
        Authorization: `Basic ${auth}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: "grant_type=client_credentials",
    });
    const json = (await res.json()) as {
      access_token?: string;
      error?: string;
      error_description?: string;
    };
    if (res.ok && json.access_token) {
      cachedPayPalEnv = { credsHash, env };
      return { token: json.access_token, baseUrl, env };
    }
    lastError =
      json.error_description || json.error || "Failed to authenticate with PayPal API.";
    if (strictLive || (res.status !== 401 && json.error !== "invalid_client")) {
      throw new Error(
        strictLive
          ? `PayPal live authentication failed: ${lastError}`
          : lastError
      );
    }
  }

  throw new Error(lastError);
}

export async function createPayPalOrder(params: {
  amountUsd: number;
  currency: string;
  description: string;
  customId: string;
  returnUrl: string;
  cancelUrl: string;
  settingMode?: "SANDBOX" | "LIVE";
}): Promise<{ orderId: string; approveUrl: string }> {
  const { token, baseUrl } = await authenticatePayPal(params.settingMode);
  const res = await fetch(`${baseUrl}/v2/checkout/orders`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      intent: "CAPTURE",
      purchase_units: [
        {
          custom_id: params.customId,
          description: params.description.slice(0, 120),
          amount: {
            currency_code: (params.currency || "USD").toUpperCase(),
            value: params.amountUsd.toFixed(2),
          },
        },
      ],
      application_context: {
        brand_name: "ZENTRIX",
        user_action: "PAY_NOW",
        return_url: params.returnUrl,
        cancel_url: params.cancelUrl,
      },
    }),
  });

  const order = (await res.json()) as {
    id?: string;
    message?: string;
    links?: { rel: string; href: string }[];
  };
  if (!res.ok || !order.id) {
    throw new Error(order.message || "Could not create PayPal checkout order.");
  }
  const approve =
    order.links?.find((l) => l.rel === "approve" || l.rel === "payer-action")?.href;
  if (!approve) {
    throw new Error("PayPal did not return an approval link.");
  }
  return { orderId: order.id, approveUrl: approve };
}

export async function capturePayPalOrder(params: {
  orderId: string;
  settingMode?: "SANDBOX" | "LIVE";
}): Promise<{
  completed: boolean;
  captureId: string;
  customId: string;
  amountUsd: number;
}> {
  const { token, baseUrl: base } = await authenticatePayPal(params.settingMode);

  let res = await fetch(
    `${base}/v2/checkout/orders/${encodeURIComponent(params.orderId)}/capture`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
    }
  );
  let json = (await res.json()) as {
    id?: string;
    status?: string;
    message?: string;
    purchase_units?: {
      custom_id?: string;
      payments?: {
        captures?: {
          id: string;
          status: string;
          amount?: { value?: string };
        }[];
      };
    }[];
  };

  if (res.status === 422 || !res.ok) {
    const getRes = await fetch(
      `${base}/v2/checkout/orders/${encodeURIComponent(params.orderId)}`,
      {
        headers: { Authorization: `Bearer ${token}` },
      }
    );
    if (getRes.ok) {
      res = getRes;
      json = (await getRes.json()) as typeof json;
    }
  }

  if (!res.ok) {
    throw new Error(json.message || "PayPal order capture failed.");
  }

  const unit = json.purchase_units?.[0];
  const capture = unit?.payments?.captures?.[0];
  const completed =
    json.status === "COMPLETED" || capture?.status === "COMPLETED";
  return {
    completed,
    captureId: capture?.id || json.id || params.orderId,
    customId: unit?.custom_id || "",
    amountUsd: Math.round(Number(capture?.amount?.value || 0)),
  };
}

export async function dispatchPayPalPayout(params: {
  recipientEmail: string;
  amountUsd: number;
  currency: string;
  note: string;
  referenceKey: string;
  settingMode?: "SANDBOX" | "LIVE";
}): Promise<{ batchId: string }> {
  const { token, baseUrl } = await authenticatePayPal(params.settingMode);
  const senderBatchId = `zen_${params.referenceKey}`.slice(0, 30);
  const res = await fetch(`${baseUrl}/v1/payments/payouts`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      sender_batch_header: {
        sender_batch_id: senderBatchId,
        email_subject: "ZENTRIX Automated Milestone Payout",
        email_message: params.note.slice(0, 200),
      },
      items: [
        {
          recipient_type: "EMAIL",
          amount: {
            value: params.amountUsd.toFixed(2),
            currency: (params.currency || "USD").toUpperCase(),
          },
          note: params.note.slice(0, 200),
          sender_item_id: `${params.referenceKey}_item`.slice(0, 30),
          receiver: params.recipientEmail,
        },
      ],
    }),
  });

  const json = (await res.json()) as {
    batch_header?: { payout_batch_id?: string };
    message?: string;
    name?: string;
  };
  if (!res.ok || !json.batch_header?.payout_batch_id) {
    throw new Error(json.message || json.name || "PayPal Payouts API request failed.");
  }
  return { batchId: json.batch_header.payout_batch_id };
}

export async function verifyPayPalWebhookSignature(params: {
  headers: express.Request["headers"];
  webhookEvent: unknown;
  settingMode?: "SANDBOX" | "LIVE";
}): Promise<boolean> {
  const webhookId = envTrim("PAYPAL_WEBHOOK_ID");
  if (!webhookId || !isPayPalConfigured()) return false;

  const transmissionId = String(params.headers["paypal-transmission-id"] || "");
  const transmissionTime = String(params.headers["paypal-transmission-time"] || "");
  const certUrl = String(params.headers["paypal-cert-url"] || "");
  const authAlgo = String(params.headers["paypal-auth-algo"] || "");
  const transmissionSig = String(params.headers["paypal-transmission-sig"] || "");

  if (
    !transmissionId ||
    !transmissionTime ||
    !certUrl ||
    !authAlgo ||
    !transmissionSig
  ) {
    return false;
  }

  const { token, baseUrl } = await authenticatePayPal(params.settingMode);
  const res = await fetch(
    `${baseUrl}/v1/notifications/verify-webhook-signature`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        transmission_id: transmissionId,
        transmission_time: transmissionTime,
        cert_url: certUrl,
        auth_algo: authAlgo,
        transmission_sig: transmissionSig,
        webhook_id: webhookId,
        webhook_event: params.webhookEvent,
      }),
    }
  );
  if (!res.ok) return false;
  const json = (await res.json()) as { verification_status?: string };
  return json.verification_status === "SUCCESS";
}

function payoneerAuthUrl(settingMode?: "SANDBOX" | "LIVE"): string {
  return resolvePayoneerEnv(settingMode) === "live"
    ? "https://login.payoneer.com/api/v2/oauth2/token"
    : "https://login.sandbox.payoneer.com/api/v2/oauth2/token";
}

function payoneerProgramBaseUrl(settingMode?: "SANDBOX" | "LIVE"): string {
  const programId = encodeURIComponent(envTrim("PAYONEER_PROGRAM_ID"));
  const host =
    resolvePayoneerEnv(settingMode) === "live"
      ? "https://api.payoneer.com"
      : "https://api.sandbox.payoneer.com";
  return `${host}/v4/programs/${programId}`;
}

async function getPayoneerAccessToken(
  settingMode?: "SANDBOX" | "LIVE"
): Promise<string> {
  const clientId = envTrim("PAYONEER_CLIENT_ID");
  const clientSecret = envTrim("PAYONEER_CLIENT_SECRET");
  const programId = envTrim("PAYONEER_PROGRAM_ID");
  if (!clientId || !clientSecret || !programId) {
    throw new Error("Payoneer API credentials are not configured.");
  }
  const auth = Buffer.from(`${clientId}:${clientSecret}`, "utf8").toString("base64");
  const res = await fetch(payoneerAuthUrl(settingMode), {
    method: "POST",
    headers: {
      Authorization: `Basic ${auth}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: "grant_type=client_credentials&scope=read+write",
  });
  const json = (await res.json()) as {
    access_token?: string;
    error_description?: string;
    error?: string;
  };
  if (!res.ok || !json.access_token) {
    throw new Error(
      json.error_description || json.error || "Failed to authenticate with Payoneer API."
    );
  }
  return json.access_token;
}

export async function createPayoneerCheckoutSession(params: {
  amountUsd: number;
  currency: string;
  title: string;
  description: string;
  referenceId: string;
  returnUrl: string;
  cancelUrl: string;
  notificationUrl?: string;
  metadata: Record<string, string>;
  settingMode?: "SANDBOX" | "LIVE";
}): Promise<{ sessionId: string; checkoutUrl: string }> {
  const token = await getPayoneerAccessToken(params.settingMode);
  const res = await fetch(`${payoneerProgramBaseUrl(params.settingMode)}/checkouts`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      transaction_id: params.referenceId,
      country: "US",
      payment: {
        amount: Number(params.amountUsd.toFixed(2)),
        currency: (params.currency || "USD").toUpperCase(),
        reference: params.title.slice(0, 120),
        description: params.description.slice(0, 240),
      },
      callback: {
        return_url: params.returnUrl,
        cancel_url: params.cancelUrl,
        notification_url: params.notificationUrl,
      },
      metadata: params.metadata,
    }),
  });

  const json = (await res.json()) as {
    result?: { id?: string; long_id?: string; redirect_url?: string };
    id?: string;
    checkout_id?: string;
    redirect_url?: string;
    links?: { redirect?: string; approve?: string };
    message?: string;
    error?: string;
  };

  const sessionId =
    json.result?.long_id || json.result?.id || json.checkout_id || json.id;
  const checkoutUrl =
    json.result?.redirect_url ||
    json.redirect_url ||
    json.links?.redirect ||
    json.links?.approve;

  if (!res.ok || !sessionId || !checkoutUrl) {
    throw new Error(
      json.message || json.error || "Could not create Payoneer checkout session."
    );
  }
  return { sessionId, checkoutUrl };
}

export async function retrievePayoneerCheckoutSession(params: {
  sessionId: string;
  settingMode?: "SANDBOX" | "LIVE";
}): Promise<{
  id: string;
  paid: boolean;
  amountTotalUsd: number;
  transactionRef: string;
  metadata: Record<string, string>;
}> {
  const token = await getPayoneerAccessToken(params.settingMode);
  const res = await fetch(
    `${payoneerProgramBaseUrl(params.settingMode)}/checkouts/${encodeURIComponent(params.sessionId)}`,
    {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    }
  );
  const json = (await res.json()) as {
    result?: {
      id?: string;
      status?: string;
      transaction_id?: string;
      payment?: { amount?: number };
      metadata?: Record<string, string>;
    };
    status?: string;
    transaction_id?: string;
    payment?: { amount?: number };
    metadata?: Record<string, string>;
    message?: string;
  };
  if (!res.ok) {
    throw new Error(json.message || "Could not verify Payoneer checkout session.");
  }

  const rawStatus = String(json.result?.status || json.status || "").toUpperCase();
  const paid =
    rawStatus === "CHARGED" ||
    rawStatus === "COMPLETED" ||
    rawStatus === "PAID" ||
    rawStatus === "SUCCEEDED";

  return {
    id: json.result?.id || params.sessionId,
    paid,
    amountTotalUsd: Math.round(
      Number(json.result?.payment?.amount ?? json.payment?.amount ?? 0)
    ),
    transactionRef:
      json.result?.transaction_id || json.transaction_id || params.sessionId,
    metadata: (json.result?.metadata ?? json.metadata ?? {}) as Record<string, string>,
  };
}

export async function createOrResumePayoneerPayeeOnboarding(params: {
  payeeId: string;
  email: string;
  country: string;
  returnUrl: string;
  settingMode?: "SANDBOX" | "LIVE";
}): Promise<{ payeeId: string; payoutsEnabled: boolean; onboardingUrl?: string }> {
  const token = await getPayoneerAccessToken(params.settingMode);
  const base = payoneerProgramBaseUrl(params.settingMode);

  const statusRes = await fetch(
    `${base}/payees/${encodeURIComponent(params.payeeId)}/status`,
    {
      headers: { Authorization: `Bearer ${token}` },
    }
  );
  if (statusRes.ok) {
    const statusJson = (await statusRes.json()) as {
      result?: { status?: string; payouts_enabled?: boolean };
      status?: string;
    };
    const st = String(
      statusJson.result?.status || statusJson.status || ""
    ).toUpperCase();
    if (st === "ACTIVE" || statusJson.result?.payouts_enabled) {
      return { payeeId: params.payeeId, payoutsEnabled: true };
    }
  }

  const regRes = await fetch(`${base}/payees/registration-link`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      payee_id: params.payeeId,
      client_session_id: `zen_${crypto.randomBytes(4).toString("hex")}`,
      redirect_url: params.returnUrl,
      payee: {
        type: "INDIVIDUAL",
        contact: {
          email: params.email,
        },
        address: {
          country: params.country,
        },
      },
    }),
  });
  const regJson = (await regRes.json()) as {
    result?: { registration_link?: string };
    registration_link?: string;
    message?: string;
    error?: string;
  };
  const link = regJson.result?.registration_link || regJson.registration_link;
  if (!regRes.ok || !link) {
    throw new Error(
      regJson.message || regJson.error || "Could not create Payoneer payee onboarding link."
    );
  }
  return {
    payeeId: params.payeeId,
    payoutsEnabled: false,
    onboardingUrl: link,
  };
}

export async function checkPayoneerPayeeReady(params: {
  payeeId: string;
  settingMode?: "SANDBOX" | "LIVE";
}): Promise<boolean> {
  const token = await getPayoneerAccessToken(params.settingMode);
  const res = await fetch(
    `${payoneerProgramBaseUrl(params.settingMode)}/payees/${encodeURIComponent(params.payeeId)}/status`,
    {
      headers: { Authorization: `Bearer ${token}` },
    }
  );
  if (!res.ok) return false;
  const json = (await res.json()) as {
    result?: { status?: string; payouts_enabled?: boolean };
    status?: string;
  };
  const st = String(json.result?.status || json.status || "").toUpperCase();
  return st === "ACTIVE" || Boolean(json.result?.payouts_enabled);
}

export async function dispatchPayoneerPayout(params: {
  payeeId: string;
  amountUsd: number;
  currency: string;
  description: string;
  referenceId: string;
  settingMode?: "SANDBOX" | "LIVE";
}): Promise<{ payoutId: string }> {
  const token = await getPayoneerAccessToken(params.settingMode);
  const res = await fetch(`${payoneerProgramBaseUrl(params.settingMode)}/payouts`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      payee_id: params.payeeId,
      amount: Number(params.amountUsd.toFixed(2)),
      currency: (params.currency || "USD").toUpperCase(),
      client_reference_id: params.referenceId,
      description: params.description.slice(0, 200),
      payout_date: new Date().toISOString().slice(0, 10),
    }),
  });
  const json = (await res.json()) as {
    result?: { payout_id?: string; description?: string };
    payout_id?: string;
    message?: string;
    error?: string;
  };
  const payoutId = json.result?.payout_id || json.payout_id;
  if (!res.ok || !payoutId) {
    throw new Error(
      json.message || json.error || "Payoneer Payouts API request failed."
    );
  }
  return { payoutId };
}

export function verifyPayoneerWebhookSignature(
  rawBody: Buffer,
  signatureHeader: string
): boolean {
  const secret = envTrim("PAYONEER_WEBHOOK_SECRET");
  if (!secret || !signatureHeader) return false;
  const cleanSig = signatureHeader.trim().replace(/^sha256=/i, "");
  const expectedHex = crypto
    .createHmac("sha256", secret)
    .update(rawBody)
    .digest("hex");
  const expectedB64 = crypto
    .createHmac("sha256", secret)
    .update(rawBody)
    .digest("base64");

  for (const candidate of [expectedHex, expectedB64]) {
    const a = Buffer.from(cleanSig, "utf8");
    const b = Buffer.from(candidate, "utf8");
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
      return true;
    }
  }
  return false;
}

