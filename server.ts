import "dotenv/config";
import express from "express";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { Pool } from "pg";
import { SESv2Client, SendEmailCommand } from "@aws-sdk/client-sesv2";
import { createServer as createViteServer } from "vite";
import type {
  ApplicationStatus,
  CompanyOrganization,
  FreelancerProfile,
  HackathonEvent,
  HackathonSubmissionEntry,
  JobApplication,
  JobListing,
  PaymentDispute,
  PaymentProvider,
  PortfolioItem,
  PublicFreelancerProfile,
  ProjectAgreement,
  StoreState,
  UserAccount,
  UserRole,
} from "./src/shared/types.ts";
import {
  capturePayPalOrder,
  checkPayoneerPayeeReady,
  createOrResumePayoneerPayeeOnboarding,
  createPayPalOrder,
  dispatchPayoneerPayout,
  getPaymentGatewayStatus,
  getPayPalOrderCustomId,
  isPayoneerConfigured,
  isPayoneerWebhookConfigured,
  isPayPalConfigured,
  isPayPalWebhookConfigured,
  resolveAppBaseUrl,
  sanitizeReturnPath,
  verifyPayoneerWebhookSignature,
  verifyPayPalWebhookSignature,
} from "./payments.ts";

const configuredDataDir = process.env.ZENTRIX_DATA_DIR?.trim();
const configuredDatabaseUrl = process.env.DATABASE_URL?.trim();
const DATA_DIR = path.resolve(configuredDataDir || path.join(process.cwd(), "data"));
const PRIMARY_STORE_FILE = path.join(DATA_DIR, "zentrix-store.json");
const FALLBACK_STORE_FILE = "/tmp/zentrix-marketplace-store-v2.json";
const PRIMARY_AUTH_FILE = path.join(DATA_DIR, "zentrix-auth.json");
const FALLBACK_AUTH_FILE = "/tmp/zentrix-auth-v2.json";

function migrateLegacyDataFiles(): void {
  if (!configuredDataDir) return;
  const legacyDir = path.resolve(process.cwd(), "data");
  const candidates = [
    { source: path.join(legacyDir, "zentrix-store.json"), target: PRIMARY_STORE_FILE },
    { source: FALLBACK_STORE_FILE, target: PRIMARY_STORE_FILE },
    { source: path.join(legacyDir, "zentrix-auth.json"), target: PRIMARY_AUTH_FILE },
    { source: FALLBACK_AUTH_FILE, target: PRIMARY_AUTH_FILE },
  ];
  for (const { source, target } of candidates) {
    if (
      path.resolve(source) !== path.resolve(target) &&
      !fs.existsSync(target) &&
      fs.existsSync(source)
    ) {
      fs.copyFileSync(source, target);
      console.warn(`Migrated existing ZENTRIX data file into persistent storage: ${path.basename(target)}`);
    }
  }
}

function resolveDataPath(primary: string, fallback: string): string {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    migrateLegacyDataFiles();
    fs.accessSync(DATA_DIR, fs.constants.W_OK);
    return primary;
  } catch (error) {
    if (configuredDataDir) {
      throw new Error(
        `ZENTRIX_DATA_DIR is configured but is not writable: ${DATA_DIR}. Check the mounted persistent disk.`,
        { cause: error }
      );
    }
    console.warn(
      `ZENTRIX data directory is not writable; using temporary fallback storage: ${fallback}`
    );
    return fallback;
  }
}

const STORE_FILE = resolveDataPath(PRIMARY_STORE_FILE, FALLBACK_STORE_FILE);
const AUTH_FILE = resolveDataPath(PRIMARY_AUTH_FILE, FALLBACK_AUTH_FILE);

if (isProductionRuntime() && !configuredDataDir && !configuredDatabaseUrl) {
  console.warn(
    "ZENTRIX_DATA_DIR is not configured. Local application data may be lost when the hosting instance restarts or redeploys. Mount a persistent disk and set ZENTRIX_DATA_DIR to its mount path."
  );
}

function writeJsonAtomically(filePath: string, value: unknown): void {
  const temporaryPath = `${filePath}.${process.pid}.${crypto.randomBytes(4).toString("hex")}.tmp`;
  try {
    fs.writeFileSync(temporaryPath, JSON.stringify(value, null, 2), {
      encoding: "utf8",
      mode: 0o600,
    });
    fs.renameSync(temporaryPath, filePath);
  } catch (error) {
    try {
      if (fs.existsSync(temporaryPath)) fs.unlinkSync(temporaryPath);
    } catch {
      // Preserve the original persistence error.
    }
    throw error;
  }
}
const SESSION_COOKIE_NAME = "zentrix_session";
const SESSION_TTL_SECONDS = 12 * 60 * 60;
const ADMIN_SESSION_TTL_SECONDS = 60 * 60;
let cachedSessionSecret: string | null = null;

interface PasswordResetRecord {
  userId: string;
  expiresAt: number;
}

interface AuthSecretsStore {
  sessionSigningKey?: string;
  adminCredentialHash?: string;
  userPasswordHashes: Record<string, string>;
  tokenVersions: Record<string, number>;
  passwordResetTokens: Record<string, PasswordResetRecord>;
  emailVerificationTokens: Record<string, PasswordResetRecord>;
  adminLoginAttempts: Record<string, { count: number; windowStartedAt: number; lockedUntil: number }>;
}

let databasePool: Pool | null = null;
let runtimeStore: StoreState | null = null;
let runtimeAuthSecrets: AuthSecretsStore | null = null;
let storeWriteQueue: Promise<void> = Promise.resolve();
let authWriteQueue: Promise<void> = Promise.resolve();

function createEmptyAuthSecrets(): AuthSecretsStore {
  return {
    userPasswordHashes: {},
    tokenVersions: {},
    passwordResetTokens: {},
    emailVerificationTokens: {},
    adminLoginAttempts: {},
  };
}

function loadAuthSecrets(): AuthSecretsStore {
  if (runtimeAuthSecrets) return runtimeAuthSecrets;
  if (!fs.existsSync(AUTH_FILE)) {
    runtimeAuthSecrets = createEmptyAuthSecrets();
    return runtimeAuthSecrets;
  }
  let parsed: AuthSecretsStore;
  try {
    parsed = JSON.parse(fs.readFileSync(AUTH_FILE, "utf8")) as AuthSecretsStore;
  } catch (error) {
    throw new Error(
      `ZENTRIX authentication store is unreadable at ${AUTH_FILE}. Refusing to reset credentials automatically.`,
      { cause: error }
    );
  }
  runtimeAuthSecrets = {
    sessionSigningKey: parsed.sessionSigningKey,
    adminCredentialHash: parsed.adminCredentialHash,
    userPasswordHashes: parsed.userPasswordHashes ?? {},
    tokenVersions: parsed.tokenVersions ?? {},
    passwordResetTokens: parsed.passwordResetTokens ?? {},
    emailVerificationTokens: parsed.emailVerificationTokens ?? {},
    adminLoginAttempts: parsed.adminLoginAttempts ?? {},
  };
  return runtimeAuthSecrets;
}

function saveAuthSecrets(secrets: AuthSecretsStore): Promise<void> {
  runtimeAuthSecrets = secrets;
  if (!databasePool) {
    writeJsonAtomically(AUTH_FILE, secrets);
    return Promise.resolve();
  }
  const payload = JSON.stringify(secrets);
  authWriteQueue = authWriteQueue.catch(() => undefined).then(async () => {
    await databasePool!.query(
      `INSERT INTO zentrix_runtime_documents (document_key, payload, updated_at)
       VALUES ('authentication', $1::jsonb, now())
       ON CONFLICT (document_key)
       DO UPDATE SET payload = EXCLUDED.payload, updated_at = now()`,
      [payload]
    );
  });
  return authWriteQueue;
}
function getSesConfiguration() {
  const region = process.env.AWS_REGION?.trim() || process.env.AWS_DEFAULT_REGION?.trim();
  const accessKeyId = process.env.AWS_ACCESS_KEY_ID?.trim();
  const secretAccessKey = process.env.AWS_SECRET_ACCESS_KEY?.trim();
  const from = process.env.EMAIL_FROM?.trim();
  if (!region || !accessKeyId || !secretAccessKey || !from) return null;
  return { region, accessKeyId, secretAccessKey, from };
}

function isTransactionalEmailConfigured(): boolean {
  return getSesConfiguration() !== null;
}

async function sendTransactionalEmail(input: {
  to: string;
  subject: string;
  text: string;
  html: string;
}): Promise<void> {
  const ses = getSesConfiguration();
  if (!ses) {
    throw new Error(
      "Transactional email is not configured. Set AWS_REGION, AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, and EMAIL_FROM."
    );
  }

  const client = new SESv2Client({
    region: ses.region,
    credentials: {
      accessKeyId: ses.accessKeyId,
      secretAccessKey: ses.secretAccessKey,
    },
    ...(process.env.AWS_SES_ENDPOINT?.trim()
      ? { endpoint: process.env.AWS_SES_ENDPOINT.trim() }
      : {}),
  });

  try {
    await client.send(new SendEmailCommand({
      FromEmailAddress: ses.from,
      Destination: { ToAddresses: [input.to] },
      ...(process.env.EMAIL_REPLY_TO?.trim()
        ? { ReplyToAddresses: [process.env.EMAIL_REPLY_TO.trim()] }
        : {}),
      Content: {
        Simple: {
          Subject: { Data: input.subject, Charset: "UTF-8" },
          Body: {
            Text: { Data: input.text, Charset: "UTF-8" },
            Html: { Data: input.html, Charset: "UTF-8" },
          },
        },
      },
    }));
  } finally {
    client.destroy();
  }
}

function escapeEmailHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function getSessionSecret(): string {
  const envSecret = process.env.SESSION_SECRET?.trim();
  if (envSecret) return envSecret;
  if (cachedSessionSecret) return cachedSessionSecret;

  const secrets = loadAuthSecrets();
  if (secrets.sessionSigningKey && secrets.sessionSigningKey.length >= 32) {
    cachedSessionSecret = secrets.sessionSigningKey;
    return cachedSessionSecret;
  }

  const generated = crypto.randomBytes(32).toString("hex");
  secrets.sessionSigningKey = generated;
  void saveAuthSecrets(secrets);
  cachedSessionSecret = generated;
  return generated;
}

function getTokenVersion(userId: string, secrets?: AuthSecretsStore): number {
  const s = secrets ?? loadAuthSecrets();
  return s.tokenVersions[userId] ?? 1;
}

async function bumpTokenVersion(userId: string): Promise<number> {
  const secrets = loadAuthSecrets();
  const next = (secrets.tokenVersions[userId] ?? 1) + 1;
  secrets.tokenVersions[userId] = next;
  await saveAuthSecrets(secrets);
  return next;
}

function hashSecret(plain: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(plain, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

function verifySecret(plain: string, stored: string): boolean {
  const parts = stored.split(":");
  if (parts.length !== 2) return false;
  const [salt, hashHex] = parts;
  if (!salt || !hashHex) return false;
  try {
    const derived = crypto.scryptSync(plain, salt, 64);
    const expected = Buffer.from(hashHex, "hex");
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function isWeakPassword(password: string): boolean {
  const normalized = password.toLowerCase();
  const commonPasswords = new Set([
    "12345678",
    "123456789",
    "1234567890",
    "87654321",
    "password",
    "password1",
    "password123",
    "qwerty123",
    "qwertyui",
    "abcdefgh",
    "abcdefg1",
    "11111111",
    "00000000",
    "admin123",
    "letmein1",
    "welcome1",
  ]);

  if (commonPasswords.has(normalized)) return true;
  if (/^(.)\1{7,}$/.test(normalized)) return true;
  if (/^(?:0123456789|1234567890|12345678|23456789|34567890|87654321|98765432)$/.test(normalized)) return true;
  if (/^(?:qwertyuiop|asdfghjk|zxcvbnm)/.test(normalized)) return true;
  return false;
}

function verifyEnvPasscode(candidate: string, expected: string): boolean {
  const a = crypto.createHash("sha256").update(candidate).digest();
  const b = crypto.createHash("sha256").update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}

function isProductionRuntime(): boolean {
  return process.env.NODE_ENV === "production" ||
    (Boolean(process.env.RENDER_SERVICE_ID) && process.env.NODE_ENV !== "test");
}

function isAdminConfigured(): boolean {
  if (process.env.ZENTRIX_ADMIN_PASSCODE?.trim()) return true;
  const secrets = loadAuthSecrets();
  return Boolean(secrets.adminCredentialHash);
}

function verifyAdminPasscode(passcode: string): boolean {
  const envPass = process.env.ZENTRIX_ADMIN_PASSCODE?.trim();
  if (envPass) {
    return verifyEnvPasscode(passcode, envPass);
  }
  const secrets = loadAuthSecrets();
  if (secrets.adminCredentialHash) {
    return verifySecret(passcode, secrets.adminCredentialHash);
  }
  return false;
}

interface SessionPayload {
  uid: string;
  role: UserRole;
  tv: number;
  exp: number;
}

function issueSessionToken(user: UserAccount, tokenVersion?: number): string {
  const tv = tokenVersion ?? getTokenVersion(user.id);
  const payload: SessionPayload = {
    uid: user.id,
    role: user.role,
    tv,
    exp: Date.now() + (user.role === "ADMIN" ? ADMIN_SESSION_TTL_SECONDS : SESSION_TTL_SECONDS) * 1000,
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = crypto
    .createHmac("sha256", getSessionSecret())
    .update(encoded)
    .digest("base64url");
  return `${encoded}.${sig}`;
}

function parseSessionToken(token?: string | null): SessionPayload | null {
  if (!token || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;
  const expectedSig = crypto
    .createHmac("sha256", getSessionSecret())
    .update(encoded)
    .digest("base64url");
  try {
    const sigBuf = Buffer.from(sig, "utf8");
    const expBuf = Buffer.from(expectedSig, "utf8");
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return null;
    }
    const payload = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8")
    ) as SessionPayload;
    if (!payload.uid || !payload.role || typeof payload.exp !== "number") return null;
    if (payload.exp < Date.now()) return null;
    return payload;
  } catch {
    return null;
  }
}

function isHttpsRequest(req: express.Request): boolean {
  const xfProto = req.headers["x-forwarded-proto"];
  const proto = Array.isArray(xfProto) ? xfProto[0] : xfProto || "";
  return Boolean(req.secure || proto.split(",")[0]?.trim().toLowerCase() === "https");
}

function setSessionCookie(
  req: express.Request,
  res: express.Response,
  token: string
): void {
  const payload = parseSessionToken(token);
  const maxAge = payload ? Math.max(1, Math.ceil((payload.exp - Date.now()) / 1000)) : SESSION_TTL_SECONDS;
  const attrs = isHttpsRequest(req)
    ? "Path=/; HttpOnly; Secure; SameSite=Lax"
    : "Path=/; HttpOnly; SameSite=Lax";
  res.setHeader(
    "Set-Cookie",
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(
      token
    )}; ${attrs}; Max-Age=${maxAge}`
  );
}

function clearSessionCookie(req: express.Request, res: express.Response): void {
  const attrs = isHttpsRequest(req)
    ? "Path=/; HttpOnly; Secure; SameSite=Lax"
    : "Path=/; HttpOnly; SameSite=Lax";
  res.setHeader("Set-Cookie", `${SESSION_COOKIE_NAME}=; ${attrs}; Max-Age=0`);
}

function extractBearerToken(req: express.Request): string | null {
  const auth = req.headers.authorization;
  if (!auth || typeof auth !== "string") return null;
  if (!auth.startsWith("Bearer ")) return null;
  return auth.slice(7).trim() || null;
}

function extractCookieToken(req: express.Request): string | null {
  const raw = req.headers.cookie;
  if (!raw || typeof raw !== "string") return null;
  for (const part of raw.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const name = part.slice(0, idx).trim();
    if (name === SESSION_COOKIE_NAME) {
      const value = part.slice(idx + 1).trim();
      if (!value) return null;
      try {
        return decodeURIComponent(value);
      } catch {
        return null;
      }
    }
  }
  return null;
}

function isSameOriginMutationRequest(req: express.Request): boolean {
  const forwardedHost = req.headers["x-forwarded-host"];
  const expectedHost = (
    Array.isArray(forwardedHost) ? forwardedHost[0] : forwardedHost || req.headers.host || ""
  )
    .split(",")[0]
    .trim()
    .toLowerCase();
  if (!expectedHost) return false;

  const origin = req.headers.origin;
  if (typeof origin === "string" && origin.trim()) {
    try {
      return new URL(origin).host.toLowerCase() === expectedHost;
    } catch {
      return false;
    }
  }
  const referer = req.headers.referer;
  if (typeof referer === "string" && referer.trim()) {
    try {
      return new URL(referer).host.toLowerCase() === expectedHost;
    } catch {
      return false;
    }
  }
  return false;
}

function resolveAuthenticatedUser(
  req: express.Request,
  state: StoreState
): UserAccount | null {
  const token = extractBearerToken(req) ?? extractCookieToken(req);
  const payload = parseSessionToken(token);
  if (!payload) return null;
  const user = state.users.find((u) => u.id === payload.uid);
  if (!user || user.status === "SUSPENDED") return null;
  if (user.role !== payload.role) return null;
  const currentTv = getTokenVersion(user.id);
  if ((payload.tv ?? 1) !== currentTv) return null;
  return user;
}

const rateBuckets = new Map<string, { count: number; resetAt: number }>();

function createRateLimiter(prefix: string, maxRequests: number, windowMs: number) {
  return (
    req: express.Request,
    res: express.Response,
    next: express.NextFunction
  ) => {
    const ip = req.ip || req.socket.remoteAddress || "unknown";
    const key = `${prefix}:${ip}`;
    const now = Date.now();
    if (rateBuckets.size > 4000) {
      for (const [k, b] of rateBuckets.entries()) {
        if (b.resetAt <= now) rateBuckets.delete(k);
      }
    }
    const bucket = rateBuckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }
    if (bucket.count >= maxRequests) {
      const retrySec = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
      res.setHeader("Retry-After", String(retrySec));
      res.status(429).json({
        message: "Too many requests. Please wait a moment and try again.",
      });
      return;
    }
    bucket.count += 1;
    next();
  };
}

const rateLimitAuth = createRateLimiter("auth", 25, 60_000);
const rateLimitAdminAuth = createRateLimiter("admin_auth", 10, 60_000);
const rateLimitMutations = createRateLimiter("mut", 120, 60_000);
const ADMIN_LOGIN_MAX_FAILURES = 5;
const ADMIN_LOGIN_WINDOW_MS = 15 * 60_000;
const ADMIN_LOGIN_LOCKOUT_MS = 15 * 60_000;

function adminAttemptKey(req: express.Request): string {
  const address = req.ip || req.socket.remoteAddress || "unknown";
  return crypto.createHash("sha256").update(address).digest("hex");
}

function adminLoginRetryAfter(req: express.Request): number {
  const record = loadAuthSecrets().adminLoginAttempts[adminAttemptKey(req)];
  if (!record || record.lockedUntil <= Date.now()) return 0;
  return Math.max(1, Math.ceil((record.lockedUntil - Date.now()) / 1000));
}

async function recordAdminLoginFailure(req: express.Request): Promise<number> {
  const secrets = loadAuthSecrets();
  const now = Date.now();
  const key = adminAttemptKey(req);
  const previous = secrets.adminLoginAttempts[key];
  const record = previous && now - previous.windowStartedAt < ADMIN_LOGIN_WINDOW_MS
    ? { ...previous }
    : { count: 0, windowStartedAt: now, lockedUntil: 0 };
  record.count += 1;
  if (record.count >= ADMIN_LOGIN_MAX_FAILURES) record.lockedUntil = now + ADMIN_LOGIN_LOCKOUT_MS;
  secrets.adminLoginAttempts[key] = record;
  for (const [attemptKey, attempt] of Object.entries(secrets.adminLoginAttempts)) {
    if (now - attempt.windowStartedAt > 24 * 60 * 60_000 && attempt.lockedUntil <= now) delete secrets.adminLoginAttempts[attemptKey];
  }
  const entries = Object.entries(secrets.adminLoginAttempts);
  if (entries.length > 1000) {
    entries.sort((a, b) => a[1].windowStartedAt - b[1].windowStartedAt);
    for (const [attemptKey] of entries.slice(0, entries.length - 1000)) delete secrets.adminLoginAttempts[attemptKey];
  }
  await saveAuthSecrets(secrets);
  return record.lockedUntil > now ? Math.max(1, Math.ceil((record.lockedUntil - now) / 1000)) : 0;
}

async function clearAdminLoginFailures(req: express.Request): Promise<void> {
  const secrets = loadAuthSecrets();
  const key = adminAttemptKey(req);
  if (!secrets.adminLoginAttempts[key]) return;
  delete secrets.adminLoginAttempts[key];
  await saveAuthSecrets(secrets);
}

function cleanText(raw: unknown, maxLen: number): string {
  if (typeof raw !== "string") return "";
  return raw.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim().slice(0, maxLen);
}

function isValidEmail(raw: string): boolean {
  return raw.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(raw);
}

function isOrgOwner(user: UserAccount, orgId?: string): boolean {
  return Boolean(user.organizationId && orgId && user.organizationId === orgId);
}

function isAgreementClientOwner(
  user: UserAccount,
  item: { organizationId?: string; clientUserId?: string }
): boolean {
  if (user.role === "ADMIN") return true;
  if (isOrgOwner(user, item.organizationId)) return true;
  return Boolean(item.clientUserId && item.clientUserId === user.id);
}

function isJobPubliclyVisible(state: StoreState, job: JobListing): boolean {
  if (job.status !== "PUBLISHED") return false;
  if (job.ownerType === "INDIVIDUAL_CLIENT") return true;
  const organization = state.companies.find((company) => company.id === job.organizationId);
  return Boolean(
    organization?.verified &&
      organization.verificationStatus === "VERIFIED"
  );
}

function isHackathonSponsorOwner(user: UserAccount, hackathon: HackathonEvent): boolean {
  if (user.role === "ADMIN") return true;
  if (hackathon.sponsorUserId && hackathon.sponsorUserId === user.id) return true;
  return Boolean(user.role === "COMPANY" && hackathon.sponsorOrganizationId && isOrgOwner(user, hackathon.sponsorOrganizationId));
}

function isHackathonPubliclyVisible(
  state: StoreState,
  hackathon: HackathonEvent
): boolean {
  if (!hackathon.sponsorOrganizationId) return true;
  const organization = state.companies.find(
    (company) => company.id === hackathon.sponsorOrganizationId
  );
  return Boolean(
    organization?.verified &&
      organization.verificationStatus === "VERIFIED"
  );
}

function sanitizeJobForViewer(
  job: JobListing,
  viewer: UserAccount | null
): JobListing {
  if (viewer && isAgreementClientOwner(viewer, job)) return job;
  const { clientUserId: _omitClientUserId, ...publicJob } = job;
  return publicJob;
}

function isSafeHttpUrl(raw?: string | null): boolean {
  if (!raw || typeof raw !== "string") return false;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 2048) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return false;
    }
    if (parsed.username || parsed.password) {
      return false;
    }
    const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
    if (
      host === "localhost" ||
      host === "127.0.0.1" ||
      host === "::1" ||
      host === "0.0.0.0" ||
      host === "metadata.google.internal" ||
      host.endsWith(".local") ||
      host.endsWith(".internal") ||
      host.startsWith("169.254.") ||
      host.startsWith("10.") ||
      host.startsWith("192.168.") ||
      host.startsWith("127.") ||
      host.startsWith("fe80:") ||
      host.startsWith("fc00:") ||
      host.startsWith("fd") ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function estimateFee(amount: number, provider: PaymentProvider): number {
  if (provider === "PAYONEER") return Math.round(amount * 0.03 + 0.35);
  return Math.round(amount * 0.034 + 0.49);
}

function createSeedState(): StoreState {
  const users: UserAccount[] = [
    {
      id: "user_freelancer_1",
      firstName: "Elena",
      lastName: "Vance",
      email: "elena.vance@zentrix.dev",
      role: "FREELANCER",
      emailVerified: true,
      status: "ACTIVE",
      avatarUrl: "/src/assets/images/avatar_freelancer_lead_1797447804098.jpg",
    },
    {
      id: "user_company_1",
      firstName: "Marcus",
      lastName: "Lindqvist",
      email: "marcus@nordkappsystems.io",
      role: "COMPANY",
      emailVerified: true,
      status: "ACTIVE",
      organizationId: "org_nordkapp",
      organizationName: "Nordkapp Systems",
      avatarUrl: "/src/assets/images/avatar_marcus_lead_1797449893226.jpg",
    },
    {
      id: "user_client_1",
      firstName: "Priya",
      lastName: "Nair",
      email: "priya.nair@verveanalytics.co",
      role: "INDIVIDUAL_CLIENT",
      emailVerified: true,
      status: "ACTIVE",
      avatarUrl: "/src/assets/images/avatar_priya_founder_1797449894635.jpg",
    },
    {
      id: "user_admin_1",
      firstName: "Soren",
      lastName: "Keller",
      email: "admin@zentrix.dev",
      role: "ADMIN",
      emailVerified: true,
      status: "ACTIVE",
    },
  ];

  const companies = [
    {
      id: "org_nordkapp",
      name: "Nordkapp Systems",
      slug: "nordkapp-systems",
      industry: "Cloud Infrastructure",
      size: "50-200 employees",
      headquarters: "Stockholm, Sweden",
      website: "https://nordkappsystems.io",
      verified: true,
      verificationStatus: "VERIFIED" as const,
      hiringStatus: "ACTIVELY_HIRING" as const,
      summary:
        "Builds deterministic telemetry pipelines and zero-trust observability tooling for European energy and logistics grids.",
      hiringPreferences: [
        "Written milestone specs",
        "Async code reviews",
        "40/60 escrow agreements",
      ],
      preferredArrangement: "REMOTE" as const,
      typicalBudgetRange: "$4,500 - $14,000",
      responseTimeHours: 6,
      openRolesCount: 2,
      reviews: [
        {
          id: "rev_1",
          reviewerName: "Tomasz Kowalski",
          reviewerRole: "Principal Rust Engineer",
          rating: 5.0,
          projectTitle: "Edge Collector Telemetry Agent",
          comment:
            "Specs were unambiguous from day one. Kickoff funding cleared immediately and final approval took less than 24 hours.",
          createdAt: "2026-10-18T10:00:00Z",
        },
      ],
    },
    {
      id: "org_kestrel",
      name: "Kestrel Robotics",
      slug: "kestrel-robotics",
      industry: "Autonomous Systems & Edge AI",
      size: "15-50 employees",
      headquarters: "Zurich, Switzerland",
      website: "https://kestrelrobotics.ch",
      verified: true,
      verificationStatus: "VERIFIED" as const,
      hiringStatus: "ACTIVELY_HIRING" as const,
      summary:
        "Autonomous warehouse inspection drones and real-time computer vision inspection dashboards for industrial sites.",
      hiringPreferences: [
        "TypeScript & WebGL telemetry",
        "Weekly demo check-ins",
        "Fixed-scope contracts",
      ],
      preferredArrangement: "HYBRID" as const,
      typicalBudgetRange: "$6,000 - $18,000",
      responseTimeHours: 12,
      openRolesCount: 2,
      reviews: [
        {
          id: "rev_2",
          reviewerName: "Nadia Okafor",
          reviewerRole: "Staff Frontend Architect",
          rating: 4.9,
          projectTitle: "Fleet Spatial Flight Viewer",
          comment:
            "Great engineering team that respects scope boundaries and gives actionable feedback on every delivery version.",
          createdAt: "2026-09-29T14:20:00Z",
        },
      ],
    },
    {
      id: "org_verve_fin",
      name: "Verve Ledger Tech",
      slug: "verve-ledger-tech",
      industry: "Fintech & Payments",
      size: "200+ employees",
      headquarters: "London, United Kingdom",
      website: "https://verveledger.com",
      verified: true,
      verificationStatus: "VERIFIED" as const,
      hiringStatus: "SELECTIVE" as const,
      summary:
        "Automated treasury reconciliation, multi-currency payout rails, and audit-grade compliance reporting for B2B marketplaces.",
      hiringPreferences: [
        "SOC2-conscious engineering",
        "PostgreSQL & NestJS",
        "Clean test coverage",
      ],
      preferredArrangement: "REMOTE" as const,
      typicalBudgetRange: "$5,000 - $16,000",
      responseTimeHours: 18,
      openRolesCount: 1,
      reviews: [
        {
          id: "rev_3",
          reviewerName: "Daniel Park",
          reviewerRole: "Backend Security Consultant",
          rating: 5.0,
          projectTitle: "Idempotent Webhook Reconciliation",
          comment:
            "Clear acceptance criteria, fast test environment provisioning, and transparent milestone payouts.",
          createdAt: "2026-11-04T09:15:00Z",
        },
      ],
    },
    {
      id: "org_solis",
      name: "Solis BioCompute",
      slug: "solis-biocompute",
      industry: "Biotech & Data Platforms",
      size: "15-50 employees",
      headquarters: "Boston, United States",
      website: "https://solisbiocompute.org",
      verified: false,
      verificationStatus: "PENDING" as const,
      hiringStatus: "PROJECT_BASED" as const,
      summary:
        "Interactive assay data pipelines and laboratory workflow tools built for wet-lab research teams.",
      hiringPreferences: [
        "Python / React visualization",
        "Accessible UI standards",
        "Reproducible builds",
      ],
      preferredArrangement: "REMOTE" as const,
      typicalBudgetRange: "$3,500 - $9,500",
      responseTimeHours: 24,
      openRolesCount: 1,
      reviews: [],
    },
  ];

  const jobs: JobListing[] = [
    {
      id: "job_1",
      slug: "distributed-telemetry-console-nordkapp",
      title: "Distributed Telemetry Console & Alert Engine",
      summary:
        "Design and build a high-density React + TypeScript observability console with live stream filtering and incident timelines.",
      description:
        "Nordkapp Systems needs an experienced frontend systems engineer to build our customer-facing telemetry console. You will implement virtualized log tables, latency percentile charts, rule threshold editors, and keyboard-first search over an existing OpenTelemetry JSON API.",
      discipline: "Frontend & Product Engineering",
      employmentType: "CONTRACT",
      workArrangement: "REMOTE",
      experienceLevel: "SENIOR",
      location: "Remote (Europe / Americas overlap)",
      minimumBudget: 6500,
      maximumBudget: 8500,
      currency: "USD",
      salaryPeriod: "FIXED_PROJECT",
      status: "PUBLISHED",
      requiredSkills: ["TypeScript", "React", "Tailwind CSS", "WebSockets"],
      ownerType: "COMPANY",
      organizationId: "org_nordkapp",
      organizationName: "Nordkapp Systems",
      organizationVerified: true,
      deadlineDays: 28,
      publishedAt: "2026-12-10T09:00:00Z",
      applicationsCount: 3,
    },
    {
      id: "job_2",
      slug: "nestjs-payout-ledger-hardening",
      title: "Multi-Currency Payout Ledger & Webhook Hardening",
      summary:
        "Audit and harden idempotent  and PayPal batch payout pipelines with automated reconciliation checks.",
      description:
        "We are expanding our automated marketplace payout engine to support multi-currency settlements across 18 countries. Scope includes idempotency key enforcement, dead-letter webhook replay, and deterministic fee ledger reconciliation.",
      discipline: "Backend & API Architecture",
      employmentType: "FREELANCE",
      workArrangement: "REMOTE",
      experienceLevel: "STAFF",
      location: "Remote (Global)",
      minimumBudget: 7200,
      maximumBudget: 10500,
      currency: "USD",
      salaryPeriod: "FIXED_PROJECT",
      status: "PUBLISHED",
      requiredSkills: ["NestJS", "PostgreSQL", "", "Node.js"],
      ownerType: "COMPANY",
      organizationId: "org_nordkapp",
      organizationName: "Nordkapp Systems",
      organizationVerified: true,
      deadlineDays: 21,
      publishedAt: "2026-12-12T11:30:00Z",
      applicationsCount: 2,
    },
    {
      id: "job_3",
      slug: "drone-inspection-webgl-viewer",
      title: "3D Warehouse Inspection Path & Defect Viewer",
      summary:
        "Build a Three.js spatial viewport allowing operators to inspect drone scan paths and annotate structural defects.",
      description:
        "Kestrel Robotics captures 3D point-cloud and photo surveys of logistics facilities. We need a clean browser-based inspection workspace with camera bookmarks, measurement overlays, and exportable PDF inspection summaries.",
      discipline: "3D & Spatial Computing",
      employmentType: "CONTRACT",
      workArrangement: "HYBRID",
      experienceLevel: "SENIOR",
      location: "Zurich or Remote (EU)",
      minimumBudget: 8000,
      maximumBudget: 12000,
      currency: "USD",
      salaryPeriod: "FIXED_PROJECT",
      status: "PUBLISHED",
      requiredSkills: ["Three.js", "TypeScript", "WebGL", "React"],
      ownerType: "COMPANY",
      organizationId: "org_kestrel",
      organizationName: "Kestrel Robotics",
      organizationVerified: true,
      deadlineDays: 35,
      publishedAt: "2026-12-08T14:00:00Z",
      applicationsCount: 4,
    },
    {
      id: "job_4",
      slug: "treasury-reconciliation-api",
      title: "Automated Treasury Reconciliation Microservice",
      summary:
        "Build a PostgreSQL-backed matching engine comparing settlement statements against internal installment tables.",
      description:
        "Verve Ledger Tech is seeking a backend engineer to deliver a standalone settlement matching service with CSV/JSON ingestion, discrepancy flagging, and comprehensive integration test suites.",
      discipline: "Data & FinTech Systems",
      employmentType: "FULL_TIME",
      workArrangement: "REMOTE",
      experienceLevel: "SENIOR",
      location: "Remote (UK / EMEA)",
      minimumBudget: 9000,
      maximumBudget: 13500,
      currency: "USD",
      salaryPeriod: "MONTHLY",
      status: "PUBLISHED",
      requiredSkills: ["PostgreSQL", "TypeScript", "Prisma", "Docker"],
      ownerType: "COMPANY",
      organizationId: "org_verve_fin",
      organizationName: "Verve Ledger Tech",
      organizationVerified: true,
      deadlineDays: 30,
      publishedAt: "2026-12-11T08:15:00Z",
      applicationsCount: 5,
    },
    {
      id: "job_5",
      slug: "lab-assay-batch-normalizer",
      title: "Biotech Assay Batch Normalization Workbench",
      summary:
        "Create a client-side and API-synced tabular workbench for normalizing multi-plate biological assay spreadsheets.",
      description:
        "Solis BioCompute researchers currently normalize 96-well plate exports manually. You will build an interactive normalization grid with calibration curve previews, outlier flags, and clean CSV/JSON export.",
      discipline: "Scientific & Data Tools",
      employmentType: "FREELANCE",
      workArrangement: "REMOTE",
      experienceLevel: "MID",
      location: "Remote (US / Canada)",
      minimumBudget: 4200,
      maximumBudget: 5800,
      currency: "USD",
      salaryPeriod: "FIXED_PROJECT",
      status: "PUBLISHED",
      requiredSkills: ["React", "TypeScript", "D3 / SVG", "Python"],
      ownerType: "COMPANY",
      organizationId: "org_solis",
      organizationName: "Solis BioCompute",
      organizationVerified: false,
      deadlineDays: 18,
      publishedAt: "2026-12-13T15:00:00Z",
      applicationsCount: 1,
    },
    {
      id: "job_6",
      slug: "b2b-saas-design-system-audit",
      title: "B2B Analytics Portal UI Architecture & Component Kit",
      summary:
        "Refactor an early-stage SaaS analytics product into a coherent, WCAG-AA compliant design system with responsive layouts.",
      description:
        "As an individual founder launching our customer analytics MVP, I need a senior product engineer/designer to establish clean typographic hierarchy, accessible tables, and mobile-responsive dashboards.",
      discipline: "UI Systems & Design",
      employmentType: "FREELANCE",
      workArrangement: "REMOTE",
      experienceLevel: "SENIOR",
      location: "Remote (Global)",
      minimumBudget: 3800,
      maximumBudget: 4800,
      currency: "USD",
      salaryPeriod: "FIXED_PROJECT",
      status: "PUBLISHED",
      requiredSkills: ["Design Systems", "Tailwind CSS", "React", "Accessibility"],
      ownerType: "INDIVIDUAL_CLIENT",
      clientUserId: "user_client_1",
      clientName: "Priya Nair",
      deadlineDays: 14,
      publishedAt: "2026-12-14T10:30:00Z",
      applicationsCount: 2,
    },
  ];

  const freelancerProfile = {
    userId: "user_freelancer_1",
    headline: "Senior Full-Stack & Distributed Systems Architect",
    bio: "8+ years designing resilient TypeScript, Node.js, and React platforms for developer tools, fintech ledgers, and real-time telemetry interfaces. Focused on predictable milestone delivery and clean architecture.",
    location: "Berlin, Germany",
    hourlyRate: 115,
    currency: "USD",
    availability: "AVAILABLE" as const,
    githubHandle: "elena-vance-dev",
    websiteUrl: "https://elenavance.dev",
    identityVerified: true,
    skills: [
      { id: "sk_1", name: "TypeScript", proficiency: "EXPERT" as const, yearsExperience: 7, verified: true },
      { id: "sk_2", name: "React & Next.js", proficiency: "EXPERT" as const, yearsExperience: 7, verified: true },
      { id: "sk_3", name: "NestJS / Node.js", proficiency: "ADVANCED" as const, yearsExperience: 6, verified: true },
      { id: "sk_4", name: "PostgreSQL & Prisma", proficiency: "ADVANCED" as const, yearsExperience: 5, verified: false },
      { id: "sk_5", name: "", proficiency: "ADVANCED" as const, yearsExperience: 4, verified: true },
    ],
    portfolio: [
      {
        id: "port_1",
        title: "PulseGrid Edge Telemetry Console",
        summary:
          "Sub-second streaming metrics dashboard handling 18,000 events/sec with virtualized log inspection and deterministic alert replay.",
        role: "Lead Frontend Architect",
        discipline: "Observability & Cloud",
        stack: ["TypeScript", "React 19", "WebSockets", "Tailwind CSS"],
        repositoryUrl: "https://github.com/zentrix-showcase/pulsegrid-console",
        liveUrl: "https://pulsegrid.zentrix.dev",
        metrics: "Reduced p95 triage time by 42% across 14 SRE teams",
        stars: 342,
        authorName: "Elena Vance",
        authorHeadline: "Senior Full-Stack & Distributed Systems Architect",
        authorAvatar: "/src/assets/images/avatar_freelancer_lead_1797447804098.jpg",
        featured: true,
        createdAt: "2026-10-12T10:00:00Z",
      },
      {
        id: "port_2",
        title: "EscrowFlow Milestone Engine",
        summary:
          "Two-party agreement state machine supporting 40/60 split installments,  transfers, and signed delivery artifacts.",
        role: "Backend & Payments Engineer",
        discipline: "Fintech & Payments",
        stack: ["NestJS", "PostgreSQL", "", "PayPal Payouts"],
        repositoryUrl: "https://github.com/zentrix-showcase/escrowflow-engine",
        metrics: "Zero reconciliation drift across 4,200+ settled contracts",
        stars: 218,
        authorName: "Elena Vance",
        authorHeadline: "Senior Full-Stack & Distributed Systems Architect",
        authorAvatar: "/src/assets/images/avatar_freelancer_lead_1797447804098.jpg",
        featured: true,
        createdAt: "2026-08-22T15:30:00Z",
      },
      {
        id: "port_3",
        title: "Kinetix Mesh Spatial Annotator",
        summary:
          "Browser-based 3D inspection suite allowing field engineers to pin defect reports directly onto facility CAD meshes.",
        role: "Graphics & UI Engineer",
        discipline: "3D & Spatial Computing",
        stack: ["Three.js", "TypeScript", "WebGL", "Canvas"],
        repositoryUrl: "https://github.com/zentrix-showcase/kinetix-spatial",
        metrics: "60fps rendering on 1.8M-triangle industrial scans",
        stars: 164,
        authorName: "Tomasz Kowalski",
        authorHeadline: "Graphics & Rust Systems Specialist",
        featured: false,
        createdAt: "2026-11-01T12:00:00Z",
      },
      {
        id: "port_4",
        title: "PlateNorm Bio-Assay Suite",
        summary:
          "High-precision microplate normalization workbench with automated baseline drift detection and reproducible audit exports.",
        role: "Scientific UI Engineer",
        discipline: "Biotech & Data Tools",
        stack: ["React", "TypeScript", "Python FastAPI", "SVG"],
        repositoryUrl: "https://github.com/zentrix-showcase/platenorm-suite",
        metrics: "Cut weekly wet-lab QC processing from 4 hours to 8 minutes",
        stars: 129,
        authorName: "Nadia Okafor",
        authorHeadline: "Staff Product & Data Visualization Engineer",
        featured: false,
        createdAt: "2026-09-14T09:45:00Z",
      },
    ],
  };

  const applications = [
    {
      id: "app_1",
      jobId: "job_1",
      jobTitle: "Distributed Telemetry Console & Alert Engine",
      ownerType: "COMPANY" as const,
      ownerName: "Nordkapp Systems",
      organizationId: "org_nordkapp",
      freelancerId: "user_freelancer_1",
      freelancerName: "Elena Vance",
      freelancerEmail: "elena.vance@zentrix.dev",
      freelancerHeadline: "Senior Full-Stack & Distributed Systems Architect",
      proposedRate: 7500,
      currency: "USD",
      estimatedDays: 24,
      coverNote:
        "I architected a similar WebSocket-backed SRE telemetry console handling 18k events/sec. Ready to deliver Milestone 1 wireframes and virtualized grid within week one.",
      status: "ACCEPTED" as ApplicationStatus,
      submittedAt: "2026-12-11T10:15:00Z",
      updatedAt: "2026-12-12T14:20:00Z",
    },
    {
      id: "app_2",
      jobId: "job_2",
      jobTitle: "Multi-Currency Payout Ledger & Webhook Hardening",
      ownerType: "COMPANY" as const,
      ownerName: "Nordkapp Systems",
      organizationId: "org_nordkapp",
      freelancerId: "user_freelancer_1",
      freelancerName: "Elena Vance",
      freelancerEmail: "elena.vance@zentrix.dev",
      freelancerHeadline: "Senior Full-Stack & Distributed Systems Architect",
      proposedRate: 8800,
      currency: "USD",
      estimatedDays: 20,
      coverNote:
        "Built idempotent  and PayPal batch payout pipelines with automated webhook signature verification and fee reconciliation.",
      status: "SHORTLISTED" as ApplicationStatus,
      submittedAt: "2026-12-13T09:00:00Z",
      updatedAt: "2026-12-14T16:10:00Z",
    },
    {
      id: "app_3",
      jobId: "job_6",
      jobTitle: "B2B Analytics Portal UI Architecture & Component Kit",
      ownerType: "INDIVIDUAL_CLIENT" as const,
      ownerName: "Priya Nair",
      clientUserId: "user_client_1",
      freelancerId: "user_freelancer_1",
      freelancerName: "Elena Vance",
      freelancerEmail: "elena.vance@zentrix.dev",
      freelancerHeadline: "Senior Full-Stack & Distributed Systems Architect",
      proposedRate: 4200,
      currency: "USD",
      estimatedDays: 14,
      coverNote:
        "Happy to audit your existing screens, define a clean WCAG-AA token system, and ship production React + Tailwind components.",
      status: "ACCEPTED" as ApplicationStatus,
      submittedAt: "2026-12-14T13:00:00Z",
      updatedAt: "2026-12-15T10:00:00Z",
    },
    {
      id: "app_4",
      jobId: "job_3",
      jobTitle: "3D Warehouse Inspection Path & Defect Viewer",
      ownerType: "COMPANY" as const,
      ownerName: "Kestrel Robotics",
      organizationId: "org_kestrel",
      freelancerId: "user_freelancer_1",
      freelancerName: "Elena Vance",
      freelancerEmail: "elena.vance@zentrix.dev",
      freelancerHeadline: "Senior Full-Stack & Distributed Systems Architect",
      proposedRate: 9500,
      currency: "USD",
      estimatedDays: 30,
      coverNote:
        "Experienced building WebGL spatial inspection tools with mesh defect annotations and PDF reporting.",
      status: "ACCEPTED" as ApplicationStatus,
      submittedAt: "2026-12-09T11:00:00Z",
      updatedAt: "2026-12-10T09:00:00Z",
    },
  ];

  const agreements: ProjectAgreement[] = [
    {
      id: "agr_1",
      applicationId: "app_1",
      jobId: "job_1",
      jobTitle: "Distributed Telemetry Console & Alert Engine",
      ownerType: "COMPANY",
      ownerName: "Nordkapp Systems",
      organizationId: "org_nordkapp",
      freelancerId: "user_freelancer_1",
      freelancerName: "Elena Vance",
      totalAmount: 7500,
      currency: "USD",
      platformCommissionPercentage: 40,
      freelancerPercentage: 60,
      platformCommissionAmount: 3000,
      freelancerGrossAmount: 4500,
      reconciledFeeTotal: 0,
      freelancerNetPayout: 4500,
      upfrontAmount: 3000,
      completionAmount: 4500,
      status: "ACTIVE",
      clientConfirmedAt: "2026-12-12T15:00:00Z",
      freelancerConfirmedAt: "2026-12-12T15:30:00Z",
      agreedDeadline: "2027-01-09T17:00:00Z",
      deliveryStatus: "SUBMITTED",
      submissions: [
        {
          id: "sub_1",
          version: 1,
          message:
            "Delivered virtualized log explorer, latency percentile charts, and keyboard shortcut palette against the OpenTelemetry staging endpoint.",
          artifactUrl: "https://github.com/vellian-arch/zentrix/releases/tag/v1.0-telemetry",
          status: "SUBMITTED",
          reviewNotes: null,
          submittedBy: "Elena Vance",
          submittedAt: "2026-12-15T18:20:00Z",
          reviewedAt: null,
        },
      ],
      installments: [
        {
          id: "inst_1a",
          stage: "UPFRONT_40",
          percentage: 40,
          amount: 3000,
          processingFee: 0,
          currency: "USD",
          status: "PENDING",
          paidAt: null,
          releasedAt: null,
        },
        {
          id: "inst_1b",
          stage: "COMPLETION_60",
          percentage: 60,
          amount: 4500,
          processingFee: 0,
          currency: "USD",
          status: "PENDING",
          paidAt: null,
          releasedAt: null,
        },
      ],
      payoutStatus: "NOT_READY",
      payoutDispatchedAt: null,
      payoutDestinationLabel: null,
    },
    {
      id: "agr_2",
      applicationId: "app_3",
      jobId: "job_6",
      jobTitle: "B2B Analytics Portal UI Architecture & Component Kit",
      ownerType: "INDIVIDUAL_CLIENT",
      ownerName: "Priya Nair",
      clientUserId: "user_client_1",
      freelancerId: "user_freelancer_1",
      freelancerName: "Elena Vance",
      totalAmount: 4200,
      currency: "USD",
      platformCommissionPercentage: 40,
      freelancerPercentage: 60,
      platformCommissionAmount: 1680,
      freelancerGrossAmount: 2520,
      reconciledFeeTotal: 49,
      freelancerNetPayout: 2471,
      upfrontAmount: 1680,
      completionAmount: 2520,
      status: "ACTIVE",
      clientConfirmedAt: "2026-12-15T11:00:00Z",
      freelancerConfirmedAt: "2026-12-15T11:20:00Z",
      agreedDeadline: "2026-12-30T17:00:00Z",
      deliveryStatus: "IN_PROGRESS",
      submissions: [],
      installments: [
        {
          id: "inst_2a",
          stage: "UPFRONT_40",
          percentage: 40,
          amount: 1680,
          processingFee: 49,
          currency: "USD",
          status: "PAID",
          provider: "PAYPAL",
          transactionRef: "cs_test_a19f02e8",
          paidAt: "2026-12-15T12:05:00Z",
          releasedAt: null,
        },
        {
          id: "inst_2b",
          stage: "COMPLETION_60",
          percentage: 60,
          amount: 2520,
          processingFee: 0,
          currency: "USD",
          status: "PENDING",
          paidAt: null,
          releasedAt: null,
        },
      ],
      payoutStatus: "NOT_READY",
      payoutDispatchedAt: null,
      payoutDestinationLabel: null,
    },
    {
      id: "agr_3",
      applicationId: "app_4",
      jobId: "job_3",
      jobTitle: "3D Warehouse Inspection Path & Defect Viewer",
      ownerType: "COMPANY",
      ownerName: "Kestrel Robotics",
      organizationId: "org_kestrel",
      freelancerId: "user_freelancer_1",
      freelancerName: "Elena Vance",
      totalAmount: 9500,
      currency: "USD",
      platformCommissionPercentage: 40,
      freelancerPercentage: 60,
      platformCommissionAmount: 3800,
      freelancerGrossAmount: 5700,
      reconciledFeeTotal: 276,
      freelancerNetPayout: 5424,
      upfrontAmount: 3800,
      completionAmount: 5700,
      status: "COMPLETED",
      clientConfirmedAt: "2026-12-10T10:00:00Z",
      freelancerConfirmedAt: "2026-12-10T10:15:00Z",
      agreedDeadline: "2026-12-20T17:00:00Z",
      deliveryStatus: "APPROVED",
      submissions: [
        {
          id: "sub_3",
          version: 1,
          message: "Completed WebGL point-cloud loader, defect pinning tool, and inspection summary exporter.",
          artifactUrl: "https://github.com/zentrix-showcase/kinetix-spatial/releases/tag/v1.0",
          status: "APPROVED",
          reviewNotes: "Verified 60fps performance across test warehouse scans.",
          submittedBy: "Elena Vance",
          submittedAt: "2026-12-14T09:00:00Z",
          reviewedAt: "2026-12-14T16:30:00Z",
        },
      ],
      installments: [
        {
          id: "inst_3a",
          stage: "UPFRONT_40",
          percentage: 40,
          amount: 3800,
          processingFee: 111,
          currency: "USD",
          status: "HELD",
          provider: "PAYPAL",
          transactionRef: "cs_test_k93b12c1",
          paidAt: "2026-12-10T11:00:00Z",
          releasedAt: null,
        },
        {
          id: "inst_3b",
          stage: "COMPLETION_60",
          percentage: 60,
          amount: 5700,
          processingFee: 165,
          currency: "USD",
          status: "HELD",
          provider: "PAYPAL",
          transactionRef: "cs_test_k93b99f4",
          paidAt: "2026-12-14T17:00:00Z",
          releasedAt: null,
        },
      ],
      payoutStatus: "HELD_NO_DESTINATION",
      payoutDispatchedAt: null,
      payoutDestinationLabel: null,
    },
  ];

  const payoutAccounts: StoreState["payoutAccounts"] = [];

  const disputes: PaymentDispute[] = [
    {
      id: "disp_1",
      agreementId: "agr_2",
      jobTitle: "B2B Analytics Portal UI Architecture & Component Kit",
      openedByName: "Priya Nair",
      openedByRole: "INDIVIDUAL_CLIENT",
      reason: "Clarifying whether dark-mode chart tokens are included in Milestone 1 scope.",
      requestedAction: "PARTIAL_SPLIT",
      amountInDispute: 1680,
      currency: "USD",
      status: "OPEN",
      resolutionNotes: null,
      messages: [
        {
          id: "msg_1",
          senderName: "Priya Nair",
          senderRole: "INDIVIDUAL_CLIENT",
          message: "Requesting confirmation on chart theme scope before final delivery.",
          createdAt: "2026-12-15T16:10:00Z",
        },
      ],
      createdAt: "2026-12-15T16:10:00Z",
      resolvedAt: null,
    },
  ];

  const webhookEvents = [
    {
      id: "wh_1",
      provider: "PAYPAL" as const,
      eventType: "checkout.session.completed",
      agreementId: "agr_2",
      referenceId: "cs_test_a19f02e8",
      amount: 1680,
      currency: "USD",
      status: "PROCESSED" as const,
      receivedAt: "2026-12-15T12:05:02Z",
    },
    {
      id: "wh_2",
      provider: "PAYPAL" as const,
      eventType: "checkout.session.completed",
      agreementId: "agr_3",
      referenceId: "cs_test_k93b99f4",
      amount: 5700,
      currency: "USD",
      status: "RETRY_QUEUED" as const,
      receivedAt: "2026-12-14T17:00:04Z",
    },
  ];

  const notifications = [
    {
      id: "notif_1",
      title: "Deliverable v1 awaiting company review",
      body: "Elena Vance submitted v1 for Distributed Telemetry Console & Alert Engine.",
      category: "DELIVERY" as const,
      read: false,
      createdAt: "2026-12-15T18:20:00Z",
    },
    {
      id: "notif_2",
      title: "Payout held awaiting retry",
      body: "3D Warehouse Inspection Path & Defect Viewer is fully paid and ready for payout dispatch.",
      category: "PAYMENT" as const,
      read: false,
      createdAt: "2026-12-14T17:05:00Z",
    },
  ];

  const hackathons: HackathonEvent[] = [
    {
      id: "hack_1",
      title: "ZENTRIX FinTech & Escrow Infrastructure Sprint",
      organizer: "Verve Ledger Tech × ZENTRIX",
      sponsorOrganizationId: "org_verve_fin",
      track: "Payments & Trust Systems",
      status: "ACTIVE",
      prizePool: 25000,
      currency: "USD",
      format: "REMOTE",
      startDate: "2026-12-10",
      endDate: "2026-12-28",
      summary:
        "Build verifiable milestone settlement tooling, webhook replay inspectors, or dispute evidence workflows for multi-party developer contracts.",
      deliverableRequirements: [
        "Public or demoable repository with setup guide",
        "Working settlement state machine",
        "3-minute architectural walkthrough video",
      ],
      participantsCount: 148,
      sponsorEscrowStatus: "FUNDED_TO_ZENTRIX",
      sponsorFundingProvider: "PAYPAL",
      sponsorTransactionRef: "cs_hack_verve_25k",
      sponsorFundedAt: "2026-12-09T14:00:00Z",
      platformCommissionPercentage: 40,
      platformCommissionAmount: 10000,
      netWinnerPool: 15000,
      reconciledProcessingFee: 725,
      judgingCriteria: [
        { id: "crit_1a", label: "Architecture & State Machine", weightPercentage: 40 },
        { id: "crit_1b", label: "Security & Auditability", weightPercentage: 35 },
        { id: "crit_1c", label: "Developer UX & Documentation", weightPercentage: 25 },
      ],
      entries: [
        {
          id: "hent_1",
          teamName: "Vance Protocol",
          participantUserId: "user_freelancer_1",
          participantName: "Elena Vance",
          trackChoice: "Payments & Trust Systems",
          repoUrl: "https://github.com/zentrix-showcase/ledger-escrow-engine",
          submittedAt: "2026-12-15T11:20:00Z",
        },
        {
          id: "hent_2",
          teamName: "Nordic Edge Collective",
          participantName: "Tomasz Kowalski",
          trackChoice: "Payments & Trust Systems",
          repoUrl: "https://github.com/zentrix-showcase/webhook-replay-guard",
          submittedAt: "2026-12-15T16:40:00Z",
        },
        {
          id: "hent_3",
          teamName: "Apex Telemetry Lab",
          participantName: "Nadia Okafor",
          trackChoice: "Payments & Trust Systems",
          repoUrl: "https://github.com/zentrix-showcase/dispute-merkle-vault",
          submittedAt: "2026-12-16T08:15:00Z",
        },
      ],
      judgedAt: null,
      winnersPaidAt: null,
      registeredByCurrentUser: null,
    },
    {
      id: "hack_2",
      title: "Nordic Grid Observability & Edge AI Challenge",
      organizer: "Nordkapp Systems",
      sponsorOrganizationId: "org_nordkapp",
      track: "Distributed Telemetry",
      status: "ACTIVE",
      prizePool: 18000,
      currency: "USD",
      format: "HYBRID",
      startDate: "2026-12-12",
      endDate: "2027-01-26",
      summary:
        "Create compact anomaly detection agents and operator dashboards capable of running smoothly in bandwidth-constrained edge nodes.",
      deliverableRequirements: [
        "OpenTelemetry compatible ingest adapter",
        "Real-time browser visualization",
        "Benchmark latency report",
      ],
      participantsCount: 92,
      sponsorEscrowStatus: "UNFUNDED",
      platformCommissionPercentage: 40,
      platformCommissionAmount: 7200,
      netWinnerPool: 10800,
      reconciledProcessingFee: 0,
      judgingCriteria: [
        { id: "crit_2a", label: "Ingestion Throughput & Accuracy", weightPercentage: 45 },
        { id: "crit_2b", label: "Edge Resource Footprint", weightPercentage: 30 },
        { id: "crit_2c", label: "Operator Telemetry Clarity", weightPercentage: 25 },
      ],
      entries: [
        {
          id: "hent_4",
          teamName: "GridPulse IO",
          participantUserId: "user_freelancer_1",
          participantName: "Elena Vance",
          trackChoice: "Distributed Telemetry",
          repoUrl: "https://github.com/zentrix-showcase/otel-edge-sampler",
          submittedAt: "2026-12-16T09:10:00Z",
        },
        {
          id: "hent_5",
          teamName: "Fjord Systems",
          participantName: "Henrik Lind",
          trackChoice: "Distributed Telemetry",
          repoUrl: "https://github.com/zentrix-showcase/fjord-stream-monitor",
          submittedAt: "2026-12-16T12:00:00Z",
        },
      ],
      judgedAt: null,
      winnersPaidAt: null,
      registeredByCurrentUser: null,
    },
    {
      id: "hack_3",
      title: "Spatial Robotics & CAD Annotation Buildathon",
      organizer: "Kestrel Robotics",
      sponsorOrganizationId: "org_kestrel",
      track: "3D & WebGL",
      status: "UPCOMING",
      prizePool: 15000,
      currency: "USD",
      format: "REMOTE",
      startDate: "2027-02-03",
      endDate: "2027-02-17",
      summary:
        "Prototype browser-native 3D inspection tools for industrial drone imagery, point-cloud diffs, and collaborative defect pinning.",
      deliverableRequirements: [
        "Interactive WebGL/Three.js scene",
        "JSON annotation export",
        "Keyboard navigation support",
      ],
      participantsCount: 64,
      sponsorEscrowStatus: "FUNDED_TO_ZENTRIX",
      sponsorFundingProvider: "PAYPAL",
      sponsorTransactionRef: "PP_HACK_KESTREL_15K",
      sponsorFundedAt: "2026-12-14T10:00:00Z",
      platformCommissionPercentage: 40,
      platformCommissionAmount: 6000,
      netWinnerPool: 9000,
      reconciledProcessingFee: 510,
      judgingCriteria: [
        { id: "crit_3a", label: "60fps Spatial Rendering", weightPercentage: 40 },
        { id: "crit_3b", label: "Defect Pinning Precision", weightPercentage: 35 },
        { id: "crit_3c", label: "Accessibility & Keyboard Flow", weightPercentage: 25 },
      ],
      entries: [],
      judgedAt: null,
      winnersPaidAt: null,
      registeredByCurrentUser: null,
    },
    {
      id: "hack_4",
      title: "Open BioCompute Assay Workbench",
      organizer: "Solis BioCompute",
      sponsorOrganizationId: "org_verve_fin",
      track: "Scientific Data",
      status: "COMPLETED",
      prizePool: 10000,
      currency: "USD",
      format: "REMOTE",
      startDate: "2026-11-01",
      endDate: "2026-11-15",
      summary:
        "Delivered reproducible tabular plate normalizers and calibration curve analyzers for distributed biotech labs.",
      deliverableRequirements: [
        "CSV/TSV parser with validation",
        "Deterministic export format",
      ],
      participantsCount: 210,
      sponsorEscrowStatus: "WINNERS_PAID",
      sponsorFundingProvider: "PAYPAL",
      sponsorTransactionRef: "cs_hack_solis_10k",
      sponsorFundedAt: "2026-10-28T09:00:00Z",
      platformCommissionPercentage: 40,
      platformCommissionAmount: 4000,
      netWinnerPool: 6000,
      reconciledProcessingFee: 290,
      judgingCriteria: [
        { id: "crit_4a", label: "Parser Accuracy & Determinism", weightPercentage: 50 },
        { id: "crit_4b", label: "Lab Usability & Export Schema", weightPercentage: 50 },
      ],
      entries: [
        {
          id: "hent_6",
          teamName: "BioMatrix Core",
          participantUserId: "user_freelancer_1",
          participantName: "Elena Vance",
          trackChoice: "Scientific Data",
          repoUrl: "https://github.com/zentrix-showcase/assay-plate-normalizer",
          submittedAt: "2026-11-14T15:00:00Z",
          criteriaScores: { crit_4a: 96, crit_4b: 94 },
          totalScore: 95,
          placement: 1,
          prizePercentage: 60,
          grossPrizeShare: 3600,
          netWinnerPayout: 3600,
          payoutStatus: "DISPATCHED",
          payoutReference: "po_hack_91b2a1",
          payoutDestinationLabel: " (DE · USD)",
          paidAt: "2026-11-17T12:00:00Z",
        },
        {
          id: "hent_7",
          teamName: "Helix Curve Studio",
          participantName: "Mateo Silva",
          trackChoice: "Scientific Data",
          repoUrl: "https://github.com/zentrix-showcase/calibration-curve-ui",
          submittedAt: "2026-11-14T18:10:00Z",
          criteriaScores: { crit_4a: 88, crit_4b: 90 },
          totalScore: 89,
          placement: 2,
          prizePercentage: 40,
          grossPrizeShare: 2400,
          netWinnerPayout: 2400,
          payoutStatus: "DISPATCHED",
          payoutReference: "po_hack_91b2c8",
          payoutDestinationLabel: "PayPal Payout (mateo@helix.dev)",
          paidAt: "2026-11-17T12:00:05Z",
        },
      ],
      judgedAt: "2026-11-17T11:30:00Z",
      winnersPaidAt: "2026-11-17T12:00:05Z",
      registeredByCurrentUser: null,
    },
  ];

  return {
    users,
    currentUserId: "",
    platformSettings: {
      automaticPayoutsEnabled: true,
      paypalMode: "LIVE",
      payoneerMode: "LIVE",
      platformCommissionRate: 40,
    },
    freelancerProfile,
    freelancerProfiles: {
      [freelancerProfile.userId]: freelancerProfile,
    },
    companies,
    jobs,
    bookmarks: ["job_2", "job_3"],
    bookmarksByUser: {
      user_freelancer_1: ["job_2", "job_3"],
    },
    applications,
    agreements,
    payoutAccounts,
    disputes,
    webhookEvents,
    notifications,
    hackathons,
  };
}

function createEmptyState(): StoreState {
  const seed = createSeedState();
  const adminUser: UserAccount = {
    id: `user_admin_${crypto.randomBytes(8).toString("hex")}`,
    firstName: "ZENTRIX",
    lastName: "Administrator",
    email: process.env.ZENTRIX_ADMIN_EMAIL?.trim().toLowerCase() || "admin@zentrix.dev",
    role: "ADMIN",
    emailVerified: true,
    status: "ACTIVE",
  };
  return {
    ...seed,
    users: [adminUser],
    currentUserId: "",
    platformSettings: {
      automaticPayoutsEnabled: true,
      paypalMode: "SANDBOX",
      payoneerMode: "SANDBOX",
      platformCommissionRate: 40,
    },
    freelancerProfile: createEmptyFreelancerProfile(""),
    freelancerProfiles: {},
    publicPortfolio: [],
    publicFreelancerProfiles: {},
    companies: [],
    jobs: [],
    bookmarks: [],
    bookmarksByUser: {},
    applications: [],
    agreements: [],
    payoutAccounts: [],
    disputes: [],
    webhookEvents: [],
    notifications: [],
    hackathons: [],
    publicEscrowVolume: 0,
    gatewayStatus: undefined,
  };
}

function createEmptyFreelancerProfile(userId: string): FreelancerProfile {
  return {
    userId,
    headline: "",
    bio: "",
    location: "",
    hourlyRate: 95,
    currency: "USD",
    availability: "AVAILABLE",
    githubHandle: "",
    websiteUrl: "",
    identityVerified: false,
    skills: [],
    portfolio: [],
  };
}

function ensureUserMaps(state: StoreState): void {
  if (!state.freelancerProfiles) {
    state.freelancerProfiles = {};
  }
  if (state.freelancerProfile?.userId && !state.freelancerProfiles[state.freelancerProfile.userId]) {
    state.freelancerProfiles[state.freelancerProfile.userId] = state.freelancerProfile;
  }
  if (!state.bookmarksByUser) {
    state.bookmarksByUser = {};
  }
  if (Array.isArray(state.bookmarks) && state.bookmarks.length > 0 && !state.bookmarksByUser.user_freelancer_1) {
    state.bookmarksByUser.user_freelancer_1 = [...state.bookmarks];
  }
}

function getFreelancerProfile(state: StoreState, userId: string): FreelancerProfile {
  ensureUserMaps(state);
  const profiles = state.freelancerProfiles!;
  if (!profiles[userId]) {
    profiles[userId] = createEmptyFreelancerProfile(userId);
  }
  return profiles[userId];
}

function getAllPortfolioItems(state: StoreState): PortfolioItem[] {
  ensureUserMaps(state);
  const seen = new Set<string>();
  const combined: PortfolioItem[] = [];
  const profiles = Object.values(state.freelancerProfiles ?? {});
  for (const prof of profiles) {
    for (const item of prof.portfolio ?? []) {
      if (!seen.has(item.id)) {
        seen.add(item.id);
        combined.push(item);
      }
    }
  }
  for (const item of state.freelancerProfile?.portfolio ?? []) {
    if (!seen.has(item.id)) {
      seen.add(item.id);
      combined.push(item);
    }
  }
  return combined.sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
}

function findPortfolioItem(state: StoreState, itemId: string): PortfolioItem | undefined {
  ensureUserMaps(state);
  for (const prof of Object.values(state.freelancerProfiles ?? {})) {
    const found = prof.portfolio.find((p) => p.id === itemId);
    if (found) return found;
  }
  return state.freelancerProfile?.portfolio.find((p) => p.id === itemId);
}

function removeLegacyStripeData(state: StoreState): boolean {
  let changed = false;
  const settings = state.platformSettings as (StoreState["platformSettings"] & {
    stripeMode?: unknown;
  }) | undefined;
  if (settings && "stripeMode" in settings) {
    delete settings.stripeMode;
    changed = true;
  }

  state.payoutAccounts = (state.payoutAccounts ?? []).filter((account) => {
    if ((account.provider as string) === "STRIPE") {
      changed = true;
      return false;
    }
    return true;
  });

  state.webhookEvents = (state.webhookEvents ?? []).filter((event) => {
    if ((event.provider as string) === "STRIPE") {
      changed = true;
      return false;
    }
    return true;
  });

  for (const agreement of state.agreements ?? []) {
    for (const installment of agreement.installments ?? []) {
      if ((installment.provider as string | undefined) === "STRIPE") {
        delete installment.provider;
        changed = true;
      }
    }
    if (agreement.payoutDestinationLabel?.toLowerCase().includes("stripe")) {
      agreement.payoutDestinationLabel = null;
      changed = true;
    }
  }

  for (const hackathon of state.hackathons ?? []) {
    if ((hackathon.sponsorFundingProvider as string | undefined) === "STRIPE") {
      delete hackathon.sponsorFundingProvider;
      changed = true;
    }
    let unverifiedWinnerPayoutFound = false;
    for (const entry of hackathon.entries ?? []) {
      if (entry.payoutDestinationLabel?.toLowerCase().includes("stripe")) {
        entry.payoutDestinationLabel = "Historical payout destination";
        changed = true;
      }

      // Older code treated a successful dispatch API response as proof of
      // payment and wrote a synthetic COMPLETED event without a provider event
      // ID. Reopen those records for reconciliation instead of showing winners
      // as paid without verified Payoneer confirmation.
      const syntheticCompletion = (state.webhookEvents ?? []).find(
        (event) =>
          event.provider === "PAYONEER" &&
          event.agreementId === hackathon.id &&
          event.referenceId === entry.payoutReference &&
          event.eventType === "PAYONEER.PAYOUT.COMPLETED" &&
          !event.providerEventId
      );
      if (entry.payoutStatus === "DISPATCHED" && syntheticCompletion) {
        entry.payoutStatus = "PENDING";
        entry.payoutAttemptReference ??= `${hackathon.id}_${entry.id}`;
        entry.paidAt = null;
        syntheticCompletion.eventType = "PAYONEER.PAYOUT.AWAITING_RECONCILIATION";
        syntheticCompletion.status = "RETRY_QUEUED";
        unverifiedWinnerPayoutFound = true;
        changed = true;
      }
    }
    if (unverifiedWinnerPayoutFound) {
      hackathon.sponsorEscrowStatus = "PAYOUT_HELD";
      hackathon.winnersPaidAt = null;
      changed = true;
    }
  }

  return changed;
}

function reconcileUnverifiedSyntheticPayPalPayments(state: StoreState): boolean {
  let changed = false;
  for (const agreement of state.agreements ?? []) {
    let agreementChanged = false;
    for (const installment of agreement.installments ?? []) {
      if (
        installment.provider === "PAYPAL" &&
        /^PAYPAL_[A-F0-9]{8}$/i.test(installment.transactionRef ?? "")
      ) {
        installment.status = "PENDING";
        installment.provider = undefined;
        installment.transactionRef = undefined;
        installment.paidAt = null;
        installment.processingFee = 0;
        changed = true;
        agreementChanged = true;
      }
    }
    if (agreementChanged) {
      agreement.reconciledFeeTotal = (agreement.installments ?? []).reduce(
        (sum, item) => sum + (item.processingFee || 0), 0
      );
    }
  }
  return changed;
}

function loadStore(): StoreState {
  if (runtimeStore) {
    const networkState = runtimeStore as StoreState & { interviews?: unknown[]; communityPosts?: unknown[] };
    networkState.interviews ??= [];
    networkState.communityPosts ??= [];
    return runtimeStore;
  }
  if (fs.existsSync(STORE_FILE)) {
      const raw = fs.readFileSync(STORE_FILE, "utf8");
      let parsed: StoreState;
      try {
        parsed = JSON.parse(raw) as StoreState;
      } catch (error) {
        throw new Error(
          `ZENTRIX data store is unreadable at ${STORE_FILE}. Refusing to replace existing marketplace data with seed data.`,
          { cause: error }
        );
      }
      const seedDefaults = createSeedState();
      const networkState = parsed as StoreState & { interviews?: unknown[]; communityPosts?: unknown[] };
      networkState.interviews ??= [];
      networkState.communityPosts ??= [];
      const avatarDefaults: Record<string, string> = {
        user_freelancer_1: "/src/assets/images/avatar_freelancer_lead_1797447804098.jpg",
        user_company_1: "/src/assets/images/avatar_marcus_lead_1797449893226.jpg",
        user_client_1: "/src/assets/images/avatar_priya_founder_1797449894635.jpg",
      };
      parsed.users?.forEach((u) => {
        if (!u.avatarUrl && avatarDefaults[u.id]) {
          u.avatarUrl = avatarDefaults[u.id];
        }
        // Preserve access for accounts created before email verification became mandatory.
        if (
          u.emailVerified === undefined ||
          (u.id === "user_freelancer_1" &&
            u.email === "elena.vance@zentrix.dev" &&
            u.emailVerified === false)
        ) {
          u.emailVerified = true;
        }
      });
      if (parsed.platformSettings) {
        if (!parsed.platformSettings.payoneerMode) {
          parsed.platformSettings.payoneerMode = "SANDBOX";
        }
        // ZENTRIX's marketplace commission is a fixed 40% of gross project value.
        parsed.platformSettings.platformCommissionRate = 40;
      }

      // Backfill hackathon escrow, 40% commission, judging criteria & entries on existing stores
      if (Array.isArray(parsed.hackathons)) {
        parsed.hackathons = parsed.hackathons.map((hack) => {
          if (hack.sponsorEscrowStatus && Array.isArray(hack.judgingCriteria) && Array.isArray(hack.entries)) {
            const commissionPct = Number.isFinite(hack.platformCommissionPercentage)
              ? hack.platformCommissionPercentage
              : 40;
            const commissionAmount = Number.isFinite(hack.platformCommissionAmount)
              ? hack.platformCommissionAmount
              : Math.round((hack.prizePool * commissionPct) / 100);
            return {
              ...hack,
              platformCommissionPercentage: commissionPct,
              platformCommissionAmount: commissionAmount,
              netWinnerPool:
                Number.isFinite(hack.netWinnerPool)
                  ? hack.netWinnerPool
                  : hack.prizePool - commissionAmount,
              reconciledProcessingFee: hack.reconciledProcessingFee ?? 0,
              registrations: hack.registrations ?? {},
              judgedAt: hack.judgedAt ?? null,
              winnersPaidAt: hack.winnersPaidAt ?? null,
            };
          }
          const matchedSeed = seedDefaults.hackathons.find((s) => s.id === hack.id);
          if (matchedSeed) {
            return {
              ...matchedSeed,
              ...hack,
              sponsorOrganizationId: hack.sponsorOrganizationId ?? matchedSeed.sponsorOrganizationId,
              sponsorEscrowStatus: hack.sponsorEscrowStatus ?? matchedSeed.sponsorEscrowStatus,
              sponsorFundingProvider: hack.sponsorFundingProvider ?? matchedSeed.sponsorFundingProvider,
              sponsorTransactionRef: hack.sponsorTransactionRef ?? matchedSeed.sponsorTransactionRef,
              sponsorFundedAt: hack.sponsorFundedAt ?? matchedSeed.sponsorFundedAt,
              platformCommissionPercentage:
                hack.platformCommissionPercentage ?? matchedSeed.platformCommissionPercentage,
              platformCommissionAmount:
                hack.platformCommissionAmount ?? matchedSeed.platformCommissionAmount,
              netWinnerPool: hack.netWinnerPool ?? matchedSeed.netWinnerPool,
              reconciledProcessingFee:
                hack.reconciledProcessingFee ?? matchedSeed.reconciledProcessingFee,
              judgingCriteria:
                hack.judgingCriteria ?? matchedSeed.judgingCriteria,
              entries: hack.entries ?? matchedSeed.entries,
              judgedAt: hack.judgedAt ?? matchedSeed.judgedAt,
              winnersPaidAt: hack.winnersPaidAt ?? matchedSeed.winnersPaidAt,
            };
          }
          const pct = parsed.platformSettings?.platformCommissionRate ?? 40;
          const comm = Math.round((hack.prizePool * pct) / 100);
          return {
            ...hack,
            sponsorEscrowStatus: hack.sponsorEscrowStatus ?? "UNFUNDED",
            platformCommissionPercentage: pct,
            platformCommissionAmount: comm,
            netWinnerPool: hack.prizePool - comm,
            reconciledProcessingFee: 0,
            judgingCriteria: [
              { id: "crit_def_1", label: "Technical Execution", weightPercentage: 50 },
              { id: "crit_def_2", label: "Reliability & Security", weightPercentage: 50 },
            ],
            entries: [],
          };
        });
      }
      const migratedLegacyProviders = removeLegacyStripeData(parsed);
      const reconciledSyntheticPayments = reconcileUnverifiedSyntheticPayPalPayments(parsed);
      ensureUserMaps(parsed);
      if (migratedLegacyProviders || reconciledSyntheticPayments) writeJsonAtomically(STORE_FILE, parsed);
      return parsed;
  }
  const seed = createSeedState();
  writeJsonAtomically(STORE_FILE, seed);
  runtimeStore = seed;
  return seed;
}

async function saveStore(state: StoreState): Promise<void> {
  runtimeStore = state;
  if (!databasePool) {
    writeJsonAtomically(STORE_FILE, state);
    return;
  }
  const payload = JSON.stringify(state);
  storeWriteQueue = storeWriteQueue.catch(() => undefined).then(async () => {
    await databasePool!.query(
      `INSERT INTO zentrix_runtime_documents (document_key, payload, updated_at)
       VALUES ('marketplace', $1::jsonb, now())
       ON CONFLICT (document_key)
       DO UPDATE SET payload = EXCLUDED.payload, updated_at = now()`,
      [payload]
    );
  });
  await storeWriteQueue;
}

async function initializePostgresPersistence(): Promise<void> {
  if (!configuredDatabaseUrl) {
    if (isProductionRuntime()) {
      throw new Error("DATABASE_URL is required in production. Refusing to start with temporary JSON storage.");
    }
    return;
  }

  databasePool = new Pool({
    connectionString: configuredDatabaseUrl,
    max: 5,
    connectionTimeoutMillis: 10_000,
    idleTimeoutMillis: 30_000,
    application_name: "zentrix-marketplace",
  });
  databasePool.on("error", (error) => {
    console.error("ZENTRIX PostgreSQL pool error:", error);
  });

  await databasePool.query("SELECT 1");
  await databasePool.query(`
    CREATE TABLE IF NOT EXISTS zentrix_runtime_documents (
      document_key text PRIMARY KEY,
      payload jsonb NOT NULL,
      updated_at timestamptz NOT NULL DEFAULT now()
    )
  `);

  const stateResult = await databasePool.query(
    "SELECT payload FROM zentrix_runtime_documents WHERE document_key = 'marketplace'"
  );
  if (stateResult.rows.length > 0) {
    const stored = stateResult.rows[0].payload;
    runtimeStore = typeof stored === "string" ? JSON.parse(stored) as StoreState : stored as StoreState;
    const networkState = runtimeStore as StoreState & { interviews?: unknown[]; communityPosts?: unknown[] };
    networkState.interviews ??= [];
    networkState.communityPosts ??= [];
    if (!runtimeStore || !Array.isArray(runtimeStore.users) || !Array.isArray(runtimeStore.jobs)) {
      throw new Error("The PostgreSQL marketplace document is invalid. Refusing to replace it.");
    }
    const migratedLegacyProviders = removeLegacyStripeData(runtimeStore);
    const reconciledSyntheticPayments = reconcileUnverifiedSyntheticPayPalPayments(runtimeStore);
    ensureUserMaps(runtimeStore);
    if (runtimeStore.platformSettings) runtimeStore.platformSettings.platformCommissionRate = 40;
    if (migratedLegacyProviders || reconciledSyntheticPayments) await saveStore(runtimeStore);
  } else {
    const initialState = createEmptyState();
    const inserted = await databasePool.query(
      `INSERT INTO zentrix_runtime_documents (document_key, payload)
       VALUES ('marketplace', $1::jsonb)
       ON CONFLICT (document_key) DO NOTHING
       RETURNING payload`,
      [JSON.stringify(initialState)]
    );
    if (inserted.rows.length > 0) {
      runtimeStore = initialState;
    } else {
      const retry = await databasePool.query(
        "SELECT payload FROM zentrix_runtime_documents WHERE document_key = 'marketplace'"
      );
      const stored = retry.rows[0]?.payload;
      runtimeStore = typeof stored === "string" ? JSON.parse(stored) as StoreState : stored as StoreState;
    }
  }

  const authResult = await databasePool.query(
    "SELECT payload FROM zentrix_runtime_documents WHERE document_key = 'authentication'"
  );
  if (authResult.rows.length > 0) {
    const stored = authResult.rows[0].payload;
    const parsed = (typeof stored === "string" ? JSON.parse(stored) : stored) as AuthSecretsStore;
    runtimeAuthSecrets = {
      sessionSigningKey: parsed.sessionSigningKey,
      adminCredentialHash: parsed.adminCredentialHash,
      userPasswordHashes: parsed.userPasswordHashes ?? {},
      tokenVersions: parsed.tokenVersions ?? {},
      passwordResetTokens: parsed.passwordResetTokens ?? {},
      emailVerificationTokens: parsed.emailVerificationTokens ?? {},
      adminLoginAttempts: parsed.adminLoginAttempts ?? {},
    };
  } else {
    runtimeAuthSecrets = createEmptyAuthSecrets();
  }

  const authSecrets = runtimeAuthSecrets ?? createEmptyAuthSecrets();
  runtimeAuthSecrets = authSecrets;
  if (!authSecrets.sessionSigningKey || authSecrets.sessionSigningKey.length < 32) {
    authSecrets.sessionSigningKey = crypto.randomBytes(32).toString("hex");
    await saveAuthSecrets(authSecrets);
  } else if (authResult.rows.length === 0) {
    await saveAuthSecrets(authSecrets);
  }

  console.log("ZENTRIX PostgreSQL persistence initialized successfully.");
}

function addNotification(
  state: StoreState,
  title: string,
  body: string,
  category: "PAYMENT" | "AGREEMENT" | "DELIVERY" | "DISPUTE" | "SYSTEM",
  recipientUserIds?: string[]
) {
  state.notifications.unshift({
    id: `notif_${crypto.randomBytes(3).toString("hex")}`,
    title,
    body,
    category,
    read: false,
    createdAt: new Date().toISOString(),
    ...(recipientUserIds?.length
      ? {
          recipientUserIds: [...new Set(recipientUserIds.filter(Boolean))],
          readByUserIds: [],
        }
      : {}),
  });
}

function getAgreementNotificationRecipients(
  state: StoreState,
  agreement: ProjectAgreement
): string[] {
  return [
    agreement.freelancerId,
    agreement.clientUserId,
    ...state.users
      .filter((user) => Boolean(agreement.organizationId && user.organizationId === agreement.organizationId))
      .map((user) => user.id),
  ].filter((id): id is string => Boolean(id));
}

function getHackathonNotificationRecipients(
  state: StoreState,
  hackathon: HackathonEvent
): string[] {
  return [
    hackathon.sponsorUserId,
    ...state.users
      .filter((user) => Boolean(hackathon.sponsorOrganizationId && user.organizationId === hackathon.sponsorOrganizationId))
      .map((user) => user.id),
    ...hackathon.entries
      .map((entry) => entry.participantUserId)
      .filter((id): id is string => Boolean(id)),
  ].filter((id): id is string => Boolean(id));
}

function getJobOwnerNotificationRecipients(
  state: StoreState,
  job: JobListing
): string[] {
  return [
    job.clientUserId,
    ...state.users
      .filter((user) => Boolean(job.organizationId && user.organizationId === job.organizationId))
      .map((user) => user.id),
  ].filter((id): id is string => Boolean(id));
}

function createAgreementForApplication(
  state: StoreState,
  appId: string
): ProjectAgreement | null {
  const existing = state.agreements.find((a) => a.applicationId === appId);
  if (existing) return existing;

  const app = state.applications.find((a) => a.id === appId);
  if (!app) return null;

  const commissionPct = state.platformSettings?.platformCommissionRate ?? 40;
  const freelancerPct = Math.max(0, 100 - commissionPct);
  // New applications quote the freelancer's desired payout. Legacy applications
  // without this field retain their original gross client bid for compatibility.
  const freelancerGrossAmount = app.freelancerPayoutQuote !== undefined
    ? Math.round(app.freelancerPayoutQuote)
    : Math.round((Number(app.proposedRate) || 4000) * freelancerPct / 100);
  const totalAmount = app.freelancerPayoutQuote !== undefined
    ? Math.round(freelancerGrossAmount / (freelancerPct / 100))
    : Math.round(Number(app.proposedRate) || 4000);
  const platformCommissionAmount = totalAmount - freelancerGrossAmount;
  // These are the client's two funding milestones. Freelancer earnings remain
  // separately calculated as 60% of the gross agreement value and are held
  // until the approved-delivery payout gate below is satisfied.
  const upfrontAmount = Math.round(totalAmount * 0.4);
  const completionAmount = totalAmount - upfrontAmount;
  const deadline = new Date(
    Date.now() + (app.estimatedDays || 21) * 86400 * 1000
  ).toISOString();

  const agreement: ProjectAgreement = {
    id: `agr_${crypto.randomBytes(4).toString("hex")}`,
    applicationId: app.id,
    jobId: app.jobId,
    jobTitle: app.jobTitle,
    ownerType: app.ownerType,
    ownerName: app.ownerName,
    organizationId: app.organizationId,
    clientUserId: app.clientUserId,
    freelancerId: app.freelancerId,
    freelancerName: app.freelancerName,
    totalAmount,
    currency: app.currency || "USD",
    platformCommissionPercentage: commissionPct,
    freelancerPercentage: freelancerPct,
    platformCommissionAmount,
    freelancerGrossAmount,
    reconciledFeeTotal: 0,
    freelancerNetPayout: freelancerGrossAmount,
    upfrontAmount,
    completionAmount,
    status: "PENDING_CONFIRMATION",
    clientConfirmedAt: null,
    freelancerConfirmedAt: null,
    agreedDeadline: deadline,
    deliveryStatus: "NOT_STARTED",
    submissions: [],
    installments: [
      {
        id: `inst_${crypto.randomBytes(3).toString("hex")}`,
        stage: "UPFRONT_40",
        percentage: 40,
        amount: upfrontAmount,
        processingFee: 0,
        currency: app.currency || "USD",
        status: "PENDING",
        paidAt: null,
        releasedAt: null,
      },
      {
        id: `inst_${crypto.randomBytes(3).toString("hex")}`,
        stage: "COMPLETION_60",
        percentage: 60,
        amount: completionAmount,
        processingFee: 0,
        currency: app.currency || "USD",
        status: "PENDING",
        paidAt: null,
        releasedAt: null,
      },
    ],
    payoutStatus: "NOT_READY",
    payoutDispatchedAt: null,
    payoutDestinationLabel: null,
  };

  state.agreements.unshift(agreement);
  addNotification(
    state,
    "New project agreement initialized",
    `${app.ownerName} accepted ${app.freelancerName}'s proposal for ${app.jobTitle}.`,
    "AGREEMENT",
    getAgreementNotificationRecipients(state, agreement)
  );
  return agreement;
}

function applyAgreementInstallmentPayment(
  state: StoreState,
  agr: ProjectAgreement,
  stage: "UPFRONT_40" | "COMPLETION_60",
  provider: PaymentProvider,
  txRef: string,
  fee?: number
): boolean {
  const installment = agr.installments.find((i) => i.stage === stage);
  if (!installment || installment.paidAt) {
    return false;
  }

  const now = new Date().toISOString();
  const resolvedFee = fee ?? estimateFee(installment.amount, provider);

  installment.status = "PAID";
  installment.provider = provider;
  installment.processingFee = resolvedFee;
  installment.transactionRef = txRef;
  installment.paidAt = now;

  agr.reconciledFeeTotal = agr.installments.reduce(
    (sum, i) => sum + (i.processingFee || 0),
    0
  );
  // The freelancer's agreed 60% is guaranteed in full. Payment-provider
  // processing fees are absorbed by ZENTRIX's commission, not deducted from
  // the freelancer's payout.
  agr.freelancerNetPayout = agr.freelancerGrossAmount;

  if (stage === "UPFRONT_40" && agr.deliveryStatus === "NOT_STARTED") {
    agr.deliveryStatus = "IN_PROGRESS";
  }

  if (!state.webhookEvents.some((ev) => ev.referenceId === txRef)) {
    state.webhookEvents.unshift({
      id: `wh_${crypto.randomBytes(3).toString("hex")}`,
      provider,
      eventType: "PAYMENT.CAPTURE.COMPLETED",
      agreementId: agr.id,
      referenceId: txRef,
      amount: installment.amount,
      currency: agr.currency,
      status: "PROCESSED",
      receivedAt: now,
    });
  }

  addNotification(
    state,
    `${stage === "UPFRONT_40" ? "ZENTRIX commission" : "Freelancer completion payment"} received`,
    `${agr.ownerName} paid ${installment.amount.toLocaleString()} via ${provider} (${txRef}); ${stage === "UPFRONT_40" ? "this is ZENTRIX's platform commission and does not pay the freelancer." : "this is the freelancer's 60% completion payment, payable only after delivery approval."}`,
    "PAYMENT",
    getAgreementNotificationRecipients(state, agr)
  );
  return true;
}

function applyHackathonFunding(
  state: StoreState,
  hack: HackathonEvent,
  provider: PaymentProvider,
  txRef: string,
  fee?: number
): boolean {
  if (hack.sponsorEscrowStatus !== "UNFUNDED") {
    return false;
  }

  const now = new Date().toISOString();
  hack.sponsorEscrowStatus = "FUNDED_TO_ZENTRIX";
  hack.sponsorFundingProvider = provider;
  hack.sponsorTransactionRef = txRef;
  hack.sponsorFundedAt = now;
  hack.platformCommissionPercentage = 40;
  hack.platformCommissionAmount = Math.round((hack.prizePool * 40) / 100);
  hack.netWinnerPool = hack.prizePool - hack.platformCommissionAmount;
  hack.reconciledProcessingFee = fee ?? estimateFee(hack.prizePool, provider);
  if (hack.status === "UPCOMING") {
    hack.status = "ACTIVE";
  }

  if (!state.webhookEvents.some((ev) => ev.referenceId === txRef)) {
    state.webhookEvents.unshift({
      id: `wh_${crypto.randomBytes(3).toString("hex")}`,
      provider,
      eventType: "PAYMENT.CAPTURE.COMPLETED",
      agreementId: hack.id,
      referenceId: txRef,
      amount: hack.prizePool,
      currency: hack.currency,
      status: "PROCESSED",
      receivedAt: now,
    });
  }

  addNotification(
    state,
    "Sponsor prize pool funded to ZENTRIX",
    `${hack.organizer} paid $${hack.prizePool.toLocaleString()} to ZENTRIX (${provider} · ${txRef}) for ${hack.title}.`,
    "PAYMENT",
    getHackathonNotificationRecipients(state, hack)
  );
  return true;
}

function recordAgreementPayoutResult(
  state: StoreState,
  agr: ProjectAgreement,
  provider: PaymentProvider,
  referenceId: string,
  providerEventId: string,
  outcome: "SUCCEEDED" | "FAILED",
  amount?: number,
  currency?: string,
  attemptReference?: string
): boolean {
  if (state.webhookEvents.some((ev) => ev.provider === provider && ev.providerEventId === providerEventId)) {
    return false;
  }
  if (
    agr.payoutStatus !== "PENDING" ||
    !(
      agr.payoutReference === referenceId ||
      (Boolean(attemptReference) &&
        agr.payoutAttemptReference === attemptReference)
    )
  ) {
    return false;
  }
  if (amount !== undefined) {
    const currencyCode = (currency || agr.currency).toLowerCase();
    const exponent = ["bif", "clp", "djf", "gnf", "jpy", "kmf", "krw", "mga", "pyg", "rwf", "ugx", "vnd", "vuv", "xaf", "xof", "xpf"].includes(currencyCode)
      ? 0
      : ["bhd", "jod", "kwd", "omr", "tnd"].includes(currencyCode)
        ? 3
        : 2;
    const scale = 10 ** exponent;
    if (Math.round(amount * scale) !== Math.round(agr.freelancerNetPayout * scale)) {
      return false;
    }
  }
  if (currency && currency.toUpperCase() !== agr.currency.toUpperCase()) {
    return false;
  }

  const now = new Date().toISOString();
  state.webhookEvents.unshift({
    id: `wh_${crypto.randomBytes(3).toString("hex")}`,
    provider,
    eventType: outcome === "SUCCEEDED" ? "PAYOUT.CONFIRMED" : "PAYOUT.FAILED",
    agreementId: agr.id,
    referenceId,
    amount: agr.freelancerNetPayout,
    currency: agr.currency,
    status: "PROCESSED",
    providerEventId,
    receivedAt: now,
  });

  if (outcome === "FAILED") {
    agr.payoutStatus = "FAILED";
    agr.payoutReference = null;
    agr.payoutAttemptReference = null;
    addNotification(
      state,
      "Freelancer payout failed",
      `The payment provider reported that the payout for ${agr.jobTitle} failed. It remains unpaid and can be safely retried.`,
      "PAYMENT",
      [agr.freelancerId]
    );
    return true;
  }

  agr.status = "COMPLETED";
  agr.payoutStatus = "DISPATCHED";
  agr.payoutReference = referenceId;
  agr.payoutAttemptReference = null;
  agr.payoutDispatchedAt = now;
  agr.installments.forEach((installment) => {
    if (installment.stage === "COMPLETION_60" && installment.paidAt) {
      installment.status = "RELEASED";
      installment.releasedAt = now;
    }
  });
  addNotification(
    state,
    "Freelancer payout confirmed",
    `The provider confirmed the full ${agr.freelancerNetPayout.toLocaleString()} payout to ${agr.payoutDestinationLabel || "the freelancer's payout destination"} for ${agr.jobTitle}.`,
    "PAYMENT",
    getAgreementNotificationRecipients(state, agr)
  );
  return true;
}

async function executeAgreementPayout(
  state: StoreState,
  agr: ProjectAgreement
): Promise<boolean> {
  const allPaid = agr.installments.length > 0 &&
    agr.installments.every((i) => i.paidAt !== null);
  const latestSubmission = agr.submissions[0];
  const hasClientApprovedSubmission =
    agr.deliveryStatus === "APPROVED" &&
    latestSubmission?.status === "APPROVED";
  const hasOpenDispute = state.disputes.some(
    (d) =>
      d.agreementId === agr.id &&
      (d.status === "OPEN" || d.status === "UNDER_REVIEW")
  );

  // No early, partial, admin-forced, or milestone payout is permitted.
  // ZENTRIX's 40% commission and the freelancer's 60% completion payment
  // must both be captured, and the latest deliverable explicitly approved,
  // before the freelancer's full share can be dispatched.
  if (
    agr.payoutStatus === "DISPATCHED" ||
    agr.payoutStatus === "PENDING" ||
    hasOpenDispute ||
    !allPaid ||
    !hasClientApprovedSubmission ||
    agr.status === "DISPUTED" ||
    agr.status === "REFUNDED"
  ) {
    return false;
  }
  const payoutDest = state.payoutAccounts.find(
    (p) => p.userId === agr.freelancerId && p.provider === "PAYONEER" && p.payoutsEnabled
  );
  if (!payoutDest || !state.platformSettings.automaticPayoutsEnabled) {
    agr.payoutStatus = "HELD_NO_DESTINATION";
    agr.installments.forEach((i) => {
      if (i.stage === "COMPLETION_60" && i.status === "PAID") i.status = "HELD";
    });
    return false;
  }

  const destinationReady = Boolean(payoutDest.payoneerPayeeId);
  if (!destinationReady) {
    agr.payoutStatus = "HELD_NO_DESTINATION";
    agr.installments.forEach((installment) => {
      if (installment.stage === "COMPLETION_60" && installment.status === "PAID") installment.status = "HELD";
    });
    return false;
  }

  const webhookReady = isPayoneerConfigured() && isPayoneerWebhookConfigured();
  if (!webhookReady) {
    agr.payoutStatus = "FAILED";
    agr.installments.forEach((installment) => {
      if (installment.stage === "COMPLETION_60" && installment.status === "PAID") {
        installment.status = "HELD";
      }
    });
    addNotification(
      state,
      "Payout held · webhook verification unavailable",
      `The ${payoutDest.provider} payout for ${agr.jobTitle} was not submitted because its signed webhook is not configured. Configure and verify the provider webhook before retrying.`,
      "PAYMENT",
      [agr.freelancerId]
    );
    return false;
  }

  const now = new Date().toISOString();
  const payoutAttempt = (agr.payoutAttempt ?? 0) + 1;
  const payoutAttemptReference = `${agr.id}_${payoutAttempt}`;
  agr.payoutAttempt = payoutAttempt;
  agr.payoutAttemptReference = payoutAttemptReference;
  agr.payoutReference = null;
  agr.payoutStatus = "PENDING";
  agr.payoutDestinationLabel = payoutDest.recipientLabel;
  let payoutRef = `po_${crypto.randomBytes(4).toString("hex")}`;

  try {
    if (payoutDest.provider === "PAYONEER") {
      if (isPayoneerConfigured() && payoutDest.payoneerPayeeId) {
        const po = await dispatchPayoneerPayout({
          payeeId: payoutDest.payoneerPayeeId,
          amountUsd: agr.freelancerNetPayout,
          currency: agr.currency,
          description: `ZENTRIX Milestone Payout: ${agr.jobTitle}`,
          referenceId: payoutAttemptReference,
          settingMode: state.platformSettings.payoneerMode,
        });
        payoutRef = po.payoutId;
      } else if ((state.platformSettings.payoneerMode ?? "LIVE") === "LIVE") {
        agr.payoutStatus = payoutDest.payoneerPayeeId ? "FAILED" : "HELD_NO_DESTINATION";
        agr.installments.forEach((i) => {
          if (i.stage === "COMPLETION_60" && i.status === "PAID") i.status = "HELD";
        });
        addNotification(
          state,
          "Live Payoneer payout held",
          !isPayoneerConfigured()
            ? `Payout for ${agr.jobTitle} is held: configure Payoneer credentials in Secrets to enable automatic payouts.`
            : `Payout for ${agr.jobTitle} is held until freelancer completes Payoneer onboarding.`,
          "PAYMENT",
          [agr.freelancerId]
        );
        return false;
      }
    }
  } catch (err) {
    // A timeout or transport error can happen after the provider has accepted
    // the request. Keep this attempt pending and reconcile by its stable
    // idempotency/reference key instead of risking a second transfer.
    agr.payoutStatus = "PENDING";
    agr.installments.forEach((installment) => {
      if (installment.stage === "COMPLETION_60" && installment.status === "PAID") {
        installment.status = "HELD";
      }
    });
    addNotification(
      state,
      "Payout awaiting provider reconciliation",
      `The provider response for ${agr.jobTitle} was inconclusive. The payout is held pending a verified webhook or provider reconciliation; it will not be submitted again automatically.`,
      "PAYMENT",
      [agr.freelancerId]
    );
    return false;
  }

  // A fast webhook may have confirmed the transfer while the API request
  // was still returning. Never overwrite that confirmed state with PENDING.
  if ((agr.payoutStatus as ProjectAgreement["payoutStatus"]) === "DISPATCHED" && agr.payoutReference === payoutRef) {
    return true;
  }

  // Provider API acceptance is not proof that the freelancer has been paid.
  // Keep the agreement active and funds held until a verified provider webhook
  // confirms this exact payout reference.
  agr.payoutStatus = "PENDING";
  agr.payoutReference = payoutRef;
  agr.payoutDestinationLabel = payoutDest.recipientLabel;
  agr.installments.forEach((i) => {
    if (i.stage === "COMPLETION_60" && i.paidAt) i.status = "HELD";
  });
  addNotification(
    state,
    "Freelancer payout submitted",
    `The ${agr.freelancerNetPayout.toLocaleString()} payout for ${agr.jobTitle} was submitted to the provider and is awaiting verified payment confirmation.`,
    "PAYMENT",
    getAgreementNotificationRecipients(state, agr)
  );
  return true;
}

async function executeHackathonWinnerPayouts(
  state: StoreState,
  hack: HackathonEvent,
  forceManualRetry = false
): Promise<boolean> {
  if (hack.sponsorEscrowStatus === "WINNERS_PAID") return false;
  const winners = hack.entries.filter(
    (e) => e.placement !== undefined && (e.netWinnerPayout ?? 0) > 0
  );
  if (winners.length === 0) return false;

  const autoEnabled = state.platformSettings.automaticPayoutsEnabled;
  if (!autoEnabled && !forceManualRetry) {
    winners.forEach((winner) => {
      if (winner.payoutStatus !== "DISPATCHED" && winner.payoutStatus !== "PENDING") {
        winner.payoutStatus = "HELD_NO_DESTINATION";
      }
    });
    hack.sponsorEscrowStatus = "PAYOUT_HELD";
    return false;
  }

  for (const winner of winners) {
    // A pending request may already have been accepted by Payoneer. Never
    // submit it again until its stable reference is reconciled by webhook.
    if (winner.payoutStatus === "DISPATCHED" || winner.payoutStatus === "PENDING") {
      continue;
    }

    const participantRail = winner.participantUserId
      ? state.payoutAccounts.find(
          (p) => p.userId === winner.participantUserId && p.provider === "PAYONEER" && p.payoutsEnabled
        )
      : undefined;
    if (
      !participantRail?.payoneerPayeeId ||
      !isPayoneerConfigured() ||
      !isPayoneerWebhookConfigured()
    ) {
      winner.payoutStatus = "HELD_NO_DESTINATION";
      continue;
    }

    const now = new Date().toISOString();
    const attemptReference = `${hack.id}_${winner.id}`;
    const awardAmount = winner.netWinnerPayout ?? 0;
    winner.payoutStatus = "PENDING";
    winner.payoutAttemptReference = attemptReference;
    delete winner.payoutReference;
    winner.payoutDestinationLabel = participantRail.recipientLabel;
    winner.paidAt = null;

    // Persist the stable reference before the external request. This lets a
    // fast webhook reconcile the payout even if it arrives before the API
    // response is returned.
    await saveStore(state);

    try {
      const po = await dispatchPayoneerPayout({
        payeeId: participantRail.payoneerPayeeId,
        amountUsd: awardAmount,
        currency: hack.currency,
        description: `ZENTRIX Hackathon Prize (${hack.title})`,
        referenceId: attemptReference,
        settingMode: state.platformSettings.payoneerMode,
      });

      // A verified webhook may have arrived while the request was in flight.
      if ((winner.payoutStatus as HackathonSubmissionEntry["payoutStatus"]) !== "DISPATCHED") {
        winner.payoutReference = po.payoutId;
        winner.payoutStatus = "PENDING";
      }
      addNotification(
        state,
        "Hackathon winner payout submitted",
        `The ${awardAmount.toLocaleString()} ${hack.currency} prize for ${winner.teamName} was submitted to Payoneer and is awaiting verified payment confirmation.`,
        "PAYMENT",
        [winner.participantUserId, ...getHackathonNotificationRecipients(state, hack)].filter(
          (id): id is string => Boolean(id)
        )
      );
    } catch {
      // The provider may have accepted the request despite a timeout. Keep
      // this attempt pending and do not risk a duplicate payout.
      winner.payoutStatus = "PENDING";
      state.webhookEvents.unshift({
        id: `wh_${crypto.randomBytes(3).toString("hex")}`,
        provider: "PAYONEER",
        eventType: "PAYONEER.PAYOUT.AWAITING_RECONCILIATION",
        agreementId: hack.id,
        referenceId: attemptReference,
        amount: awardAmount,
        currency: hack.currency,
        status: "RETRY_QUEUED",
        receivedAt: now,
      });
      addNotification(
        state,
        "Hackathon payout awaiting reconciliation",
        `Payoneer's response for the ${winner.teamName} prize was inconclusive. The payout remains pending and will not be resubmitted until provider confirmation is reconciled.`,
        "PAYMENT",
        getHackathonNotificationRecipients(state, hack)
      );
    }
    await saveStore(state);
  }

  const allPaid = winners.every((winner) => winner.payoutStatus === "DISPATCHED");
  if (allPaid) {
    const now = new Date().toISOString();
    hack.sponsorEscrowStatus = "WINNERS_PAID";
    hack.status = "COMPLETED";
    hack.winnersPaidAt = now;
    addNotification(
      state,
      "Hackathon winner payouts confirmed",
      `Payoneer confirmed all ${winners.length} winner awards for ${hack.title}.`,
      "PAYMENT",
      getHackathonNotificationRecipients(state, hack)
    );
    return true;
  }

  hack.sponsorEscrowStatus = "PAYOUT_HELD";
  hack.winnersPaidAt = null;
  return false;
}

function calculateClientProjectPrice(
  freelancerPayout: number,
  commissionPercentage: number
): number {
  const freelancerShare = Math.max(1, 100 - commissionPercentage);
  return Math.round(freelancerPayout / (freelancerShare / 100));
}

function sanitizeApplicationForViewer(
  application: JobApplication,
  viewerRole: UserRole,
  commissionPercentage: number
): JobApplication {
  if (viewerRole === "ADMIN") return application;
  const { freelancerPayoutQuote, freelancerEmail, ...publicApplication } = application;
  if (viewerRole === "FREELANCER") {
    return {
      ...publicApplication,
      freelancerEmail,
      proposedRate: freelancerPayoutQuote !== undefined
        ? freelancerPayoutQuote
        : Math.round(application.proposedRate * ((100 - commissionPercentage) / 100)),
    };
  }
  return {
    ...publicApplication,
    freelancerEmail: "",
    proposedRate: freelancerPayoutQuote !== undefined
      ? calculateClientProjectPrice(freelancerPayoutQuote, commissionPercentage)
      : application.proposedRate,
  };
}

function sanitizeAgreementForViewer(
  agr: ProjectAgreement,
  viewerRole: UserRole
): ProjectAgreement {
  if (viewerRole === "ADMIN") return agr;

  const {
    payoutReference: _payoutReference,
    payoutAttemptReference: _payoutAttemptReference,
    payoutAttempt: _payoutAttempt,
    ...safeAgreement
  } = agr;
  const sanitized: ProjectAgreement = {
    ...safeAgreement,
    platformCommissionPercentage: 0,
    platformCommissionAmount: 0,
    freelancerPercentage: 0,
  };

  if (viewerRole === "FREELANCER") {
    return {
      ...sanitized,
      // Freelancers see their contracted payout and funding status, never the
      // client's gross contract value or the amounts used for client funding.
      totalAmount: 0,
      upfrontAmount: 0,
      completionAmount: 0,
      installments: sanitized.installments.map((installment) => ({
        ...installment,
        amount: 0,
        percentage: 0,
        processingFee: 0,
      })),
    };
  }

  // Hiring parties see their contract and funding schedule, not the
  // freelancer's payout, processing-fee reconciliation, or platform share.
  return {
    ...sanitized,
    freelancerGrossAmount: 0,
    reconciledFeeTotal: 0,
    freelancerNetPayout: 0,
    payoutDestinationLabel: null,
  };
}

function sanitizeHackathonForViewer(
  hack: HackathonEvent,
  viewer: UserAccount | null
): HackathonEvent {
  const userReg = viewer
    ? hack.registrations?.[viewer.id] ??
      (viewer.id === "user_freelancer_1" ? hack.registeredByCurrentUser ?? null : null)
    : null;
  const { registrations: _omitRegistrations, ...publicHack } = hack;
  if (viewer?.role === "ADMIN") {
    return {
      ...publicHack,
      registeredByCurrentUser: userReg,
    };
  }
  const {
    sponsorTransactionRef: _omitSponsorTransactionRef,
    reconciledProcessingFee: _omitProcessingFee,
    ...safePublicHack
  } = publicHack;
  return {
    ...safePublicHack,
    registeredByCurrentUser: userReg,
    platformCommissionPercentage: 0,
    platformCommissionAmount: 0,
    netWinnerPool: hack.netWinnerPool,
    reconciledProcessingFee: 0,
    entries: hack.entries.map((entry) => {
      const {
        participantUserId: _omitParticipantUserId,
        payoutReference: _omitPayoutReference,
        payoutDestinationLabel: _omitPayoutDestination,
        ...safeEntry
      } = entry;
      return {
        ...safeEntry,
        grossPrizeShare: entry.netWinnerPayout,
      };
    }),
  };
}

function sanitizeCompanyForViewer(
  company: CompanyOrganization,
  viewer: UserAccount | null
): CompanyOrganization {
  if (viewer?.role === "ADMIN") return company;
  return {
    ...company,
    reviews: company.reviews.map((review) => {
      const { reviewerUserId, agreementId, ...safeReview } = review;
      return {
        ...safeReview,
        ...(viewer?.role === "FREELANCER" &&
        reviewerUserId === viewer.id &&
        agreementId
          ? { agreementId }
          : {}),
      };
    }),
  };
}

function sanitizeNotificationsForViewer(
  notifications: StoreState["notifications"],
  viewer: UserAccount
): StoreState["notifications"] {
  if (viewer.role === "ADMIN") return notifications;
  return notifications
    .filter((notification) => notification.recipientUserIds?.includes(viewer.id))
    .filter(
      (n) =>
        !/commission|retained|40%\s*fee|60%\s*net|admin security|held payout retried|password reset requested/i.test(
          `${n.title} ${n.body}`
        )
    )
    .map(({ recipientUserIds: _omitRecipients, readByUserIds, ...notification }) => ({
      ...notification,
      read: notification.read || Boolean(readByUserIds?.includes(viewer.id)),
    }))
    .map((n) =>
      n.category === "PAYMENT"
        ? {
            ...n,
            title: n.title.replace(/\$\s?[\d,]+(?:\.\d{2})?/g, "Payment"),
            body: n.body.replace(
              /(?:\$\s?[\d,]+(?:\.\d{2})?|\b(?:USD|KES|EUR|GBP)\s?[\d,]+(?:\.\d{2})?)/gi,
              "the payment amount"
            ),
          }
        : n
    );
}

function sanitizeStateForViewer(
  state: StoreState,
  viewer: UserAccount | null
): StoreState {
  ensureUserMaps(state);
  const publicEscrowVolume = state.agreements.reduce(
    (sum, a) => sum + a.totalAmount,
    0
  );
  const allPortfolio = getAllPortfolioItems(state);
  const publicPortfolio = allPortfolio.filter((item) => item.publiclyVisible !== false);

  const gatewayStatus = getPaymentGatewayStatus(
    state.platformSettings.paypalMode,
    state.platformSettings.payoneerMode
  );

  if (!viewer) {
    const publicJobs = state.jobs.filter((job) => isJobPubliclyVisible(state, job));
    return {
      users: [],
      currentUserId: "",
      publicEscrowVolume,
      gatewayStatus,
      platformSettings: {
        ...state.platformSettings,
        platformCommissionRate: 0,
      },
      freelancerProfile: {
        ...createEmptyFreelancerProfile(""),
        portfolio: publicPortfolio,
      },
      publicPortfolio,
      companies: state.companies.map((company) => sanitizeCompanyForViewer(company, viewer)),
      jobs: publicJobs.map((job) => sanitizeJobForViewer(job, null)),
      bookmarks: [],
      applications: [],
      agreements: [],
      payoutAccounts: [],
      disputes: [],
      webhookEvents: [],
      notifications: [],
      hackathons: state.hackathons
        .filter((hack) => isHackathonPubliclyVisible(state, hack))
        .map((hack) => sanitizeHackathonForViewer(hack, null)),
    };
  }

  if (viewer.role === "ADMIN") {
    const {
      freelancerProfiles: _omitProfiles,
      bookmarksByUser: _omitBookmarks,
      ...rest
    } = state;
    return {
      ...rest,
      publicPortfolio: allPortfolio,
      publicEscrowVolume,
      gatewayStatus,
      hackathons: state.hackathons.map((hack) =>
        sanitizeHackathonForViewer(hack, viewer)
      ),
    };
  }

  const visibleAgreements = state.agreements.filter(
    (agr) => agr.freelancerId === viewer.id || isAgreementClientOwner(viewer, agr)
  );
  const visibleAgreementIds = new Set(visibleAgreements.map((a) => a.id));

  // Hiring users can see their own drafts and all published opportunities.
  // Freelancers only receive published opportunities in their bootstrap data.
  const visibleJobs = state.jobs.filter(
    (job) => isJobPubliclyVisible(state, job) || isAgreementClientOwner(viewer, job)
  );
  const visibleHackathons = state.hackathons.filter(
    (hack) =>
      isHackathonPubliclyVisible(state, hack) ||
      Boolean(viewer.organizationId && hack.sponsorOrganizationId === viewer.organizationId) ||
      hack.sponsorUserId === viewer.id
  );

  const visibleApplications = state.applications.filter(
    (app) => app.freelancerId === viewer.id || isAgreementClientOwner(viewer, app)
  );

  const publicFreelancerProfiles: Record<string, PublicFreelancerProfile> = {};
  if (viewer.role === "COMPANY" || viewer.role === "INDIVIDUAL_CLIENT") {
    for (const freelancerUser of state.users.filter((user) => user.role === "FREELANCER" && user.status !== "SUSPENDED")) {
      if (freelancerUser.id === viewer.id) continue;
      const profile = getFreelancerProfile(state, freelancerUser.id);
      publicFreelancerProfiles[freelancerUser.id] = {
        userId: profile.userId,
        headline: profile.headline,
        bio: profile.bio,
        location: profile.location,
        availability: profile.availability,
        githubHandle: profile.githubHandle,
        websiteUrl: profile.websiteUrl,
        identityVerified: profile.identityVerified,
        avatarUrl: freelancerUser?.avatarUrl,
        skills: profile.skills ?? [],
        portfolio: (profile.portfolio ?? []).filter(
          (item) => item.publiclyVisible !== false
        ),
      };
    }
  }

  const viewerFreelancerProfile =
    viewer.role === "FREELANCER"
      ? getFreelancerProfile(state, viewer.id)
      : {
          ...createEmptyFreelancerProfile(viewer.id),
          portfolio: publicPortfolio,
        };

  const {
    freelancerProfiles: _omitProfiles,
    bookmarksByUser: _omitBookmarks,
    ...restState
  } = state;

  return {
    ...restState,
    companies: state.companies.map((company) => sanitizeCompanyForViewer(company, viewer)),
    users: [viewer],
    currentUserId: viewer.id,
    freelancerProfile: viewerFreelancerProfile,
    publicPortfolio,
    bookmarks: [...(state.bookmarksByUser?.[viewer.id] ?? [])],
    publicEscrowVolume,
    gatewayStatus,
    platformSettings: {
      ...state.platformSettings,
      platformCommissionRate: 0,
    },
    jobs: visibleJobs.map((job) => sanitizeJobForViewer(job, viewer)),
    applications: visibleApplications.map((application) =>
      sanitizeApplicationForViewer(
        application,
        viewer.role,
        state.platformSettings?.platformCommissionRate ?? 40
      )
    ),
    publicFreelancerProfiles,
    agreements: visibleAgreements.map((agr) =>
      sanitizeAgreementForViewer(agr, viewer.role)
    ),
    payoutAccounts: state.payoutAccounts.filter((p) => p.userId === viewer.id),
    disputes: state.disputes.filter((d) => visibleAgreementIds.has(d.agreementId)),
    webhookEvents: [],
    hackathons: visibleHackathons.map((hack) =>
      sanitizeHackathonForViewer(hack, viewer)
    ),
    notifications: sanitizeNotificationsForViewer(state.notifications, viewer),
  };
}

async function startServer() {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", 1);

  app.use((req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("X-Permitted-Cross-Domain-Policies", "none");
    res.setHeader("Content-Security-Policy", "frame-ancestors 'none'; object-src 'none'; base-uri 'self'");
    if (req.path.startsWith("/api/")) res.setHeader("Cache-Control", "no-store");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader(
      "Permissions-Policy",
      "camera=(), microphone=(), geolocation=()"
    );
    res.setHeader("Cross-Origin-Opener-Policy", "same-origin-allow-popups");
    res.setHeader("X-DNS-Prefetch-Control", "off");
    if (req.secure || req.headers["x-forwarded-proto"] === "https") {
      res.setHeader(
        "Strict-Transport-Security",
        "max-age=31536000; includeSubDomains"
      );
    }
    next();
  });

  app.post(
    "/api/webhooks/paypal",
    express.json({ limit: "512kb" }),
    async (req, res) => {
      const state = loadStore();
      const verified = await verifyPayPalWebhookSignature({
        headers: req.headers,
        webhookEvent: req.body,
        settingMode: state.platformSettings.paypalMode,
      });
      if (!verified) {
        res.status(401).json({ message: "Invalid or unverified PayPal webhook signature." });
        return;
      }

      const payload = (req.body ?? {}) as {
        id?: string;
        event_type?: string;
        resource?: {
          id?: string;
          custom_id?: string;
          supplementary_data?: {
            related_ids?: { order_id?: string };
          };
          payout_batch_id?: string;
          batch_id?: string;
          sender_batch_id?: string;
          batch_header?: {
            payout_batch_id?: string;
            sender_batch_header?: { sender_batch_id?: string };
          };
          purchase_units?: { custom_id?: string }[];
        };
      };

      const eventType = payload.event_type || "";
      if (
        eventType === "PAYMENT.PAYOUTSBATCH.SUCCESS" ||
        eventType === "PAYMENT.PAYOUTS-ITEM.SUCCEEDED" ||
        eventType === "PAYMENT.PAYOUTS-ITEM.FAILED" ||
        eventType === "PAYMENT.PAYOUTSBATCH.DENIED"
      ) {
        const resource = payload.resource;
        const payoutBatchId = String(
          resource?.payout_batch_id ||
            resource?.batch_id ||
            resource?.batch_header?.payout_batch_id ||
            ""
        );
        const senderBatchId = String(
          resource?.sender_batch_id ||
            resource?.batch_header?.sender_batch_header?.sender_batch_id ||
            ""
        );
        const agr = state.agreements.find(
          (item) =>
            item.payoutStatus === "PENDING" &&
            ((payoutBatchId && item.payoutReference === payoutBatchId) ||
              (senderBatchId && item.payoutAttemptReference === senderBatchId))
        );
        const succeeded =
          eventType === "PAYMENT.PAYOUTSBATCH.SUCCESS" ||
          eventType === "PAYMENT.PAYOUTS-ITEM.SUCCEEDED";
        if (
          agr &&
          payload.id &&
          recordAgreementPayoutResult(
            state,
            agr,
            "PAYPAL",
            payoutBatchId || senderBatchId,
            payload.id,
            succeeded ? "SUCCEEDED" : "FAILED",
            undefined,
            undefined,
            senderBatchId
          )
        ) {
          await saveStore(state);
        }
      } else if (eventType === "PAYMENT.CAPTURE.COMPLETED") {
        const resource = payload.resource as typeof payload.resource & {
          status?: string;
          amount?: { value?: string; currency_code?: string };
        };
        const providerEventId = String(payload.id || "");
        const txRef = String(resource?.id || "");
        let customId = String(
          resource?.custom_id ||
            (resource as typeof resource & { purchase_units?: { custom_id?: string }[] })
              ?.purchase_units?.find((unit) => unit.custom_id)?.custom_id ||
            ""
        );
        const relatedOrderId = String(
          resource?.supplementary_data?.related_ids?.order_id || ""
        );
        if (!customId && relatedOrderId) {
          try {
            customId = await getPayPalOrderCustomId({
              orderId: relatedOrderId,
              settingMode: state.platformSettings.paypalMode,
            });
          } catch (error) {
            console.error(
              "Could not resolve PayPal order metadata for completed capture webhook:",
              error
            );
          }
        }
        const amount = Number(resource?.amount?.value);
        const currency = String(resource?.amount?.currency_code || "").toUpperCase();
        const duplicateEvent = providerEventId &&
          state.webhookEvents.some((event) => event.providerEventId === providerEventId);
        if (
          !duplicateEvent && providerEventId && txRef &&
          resource?.status === "COMPLETED" &&
          Number.isFinite(amount) && amount > 0 && currency
        ) {
          let changed = false;
          if (customId.startsWith("agr:")) {
            const [, agreementId, rawStage] = customId.split(":");
            const stage = rawStage === "COMPLETION_60" ? "COMPLETION_60" : rawStage === "UPFRONT_40" ? "UPFRONT_40" : null;
            const agr = state.agreements.find((a) => a.id === agreementId);
            const installment = stage && agr?.installments.find((item) => item.stage === stage);
            if (
              agr && stage && installment &&
              installment.currency.toUpperCase() === currency &&
              Math.abs(installment.amount - amount) < 0.01 &&
              applyAgreementInstallmentPayment(state, agr, stage, "PAYPAL", txRef)
            ) {
              const recorded = state.webhookEvents.find((event) => event.referenceId === txRef);
              if (recorded) recorded.providerEventId = providerEventId;
              await executeAgreementPayout(state, agr);
              changed = true;
            }
          } else if (customId.startsWith("hack:")) {
            const [, hackathonId] = customId.split(":");
            const hack = state.hackathons.find((item) => item.id === hackathonId);
            if (
              hack && hack.currency.toUpperCase() === currency &&
              Math.abs(hack.prizePool - amount) < 0.01 &&
              applyHackathonFunding(state, hack, "PAYPAL", txRef)
            ) {
              const recorded = state.webhookEvents.find((event) => event.referenceId === txRef);
              if (recorded) recorded.providerEventId = providerEventId;
              changed = true;
            }
          }
          if (changed) await saveStore(state);
        }
      }

      res.json({ received: true });
    }
  );

  app.post(
    "/api/webhooks/payoneer",
    express.raw({ type: "application/json", limit: "512kb" }),
    async (req, res) => {
      const sigHeader = String(
        req.headers["x-payoneer-signature"] ||
          req.headers["x-webhook-signature"] ||
          ""
      );
      if (
        !Buffer.isBuffer(req.body) ||
        !verifyPayoneerWebhookSignature(req.body, sigHeader)
      ) {
        res.status(401).json({ message: "Invalid or unverified Payoneer webhook signature." });
        return;
      }

      let payload: {
        id?: string;
        event_type?: string;
        event?: string;
        data?: {
          id?: string;
          payout_id?: string;
          transaction_id?: string;
          client_reference_id?: string;
          reference_id?: string;
          event_id?: string;
          payee_id?: string;
          status?: string;
          metadata?: Record<string, string>;
        };
      };
      try {
        payload = JSON.parse(req.body.toString("utf8")) as typeof payload;
      } catch {
        res.status(400).json({ message: "Invalid Payoneer webhook JSON payload." });
        return;
      }

      const state = loadStore();
      const eventType = String(payload.event_type || payload.event || "").toUpperCase();
      const data = payload.data ?? {};
      const meta = data.metadata ?? {};
      const txRef = String(
        data.transaction_id || data.id || `PAYO_${crypto.randomBytes(4).toString("hex")}`
      );

      const payoutReference = String(data.payout_id || data.id || data.transaction_id || "");
      const payoutAttemptReference = String(data.client_reference_id || data.reference_id || "");
      const providerEventId = String(payload.id || data.event_id || `${eventType}:${payoutReference}:${data.status || ""}`);
      const payoutStatus = String(data.status || "").toUpperCase();
      if (
        (payoutReference || payoutAttemptReference) &&
        (eventType.includes("PAYOUT") || eventType.includes("TRANSFER")) &&
        (payoutStatus === "COMPLETED" ||
          payoutStatus === "SUCCESS" ||
          payoutStatus === "SUCCEEDED" ||
          payoutStatus === "PAID" ||
          payoutStatus === "FAILED" ||
          payoutStatus === "REJECTED" ||
          payoutStatus === "CANCELLED")
      ) {
        const succeeded = ["COMPLETED", "SUCCESS", "SUCCEEDED", "PAID"].includes(payoutStatus);
        const alreadyRecorded = state.webhookEvents.some(
          (event) => event.providerEventId === providerEventId
        );
        if (!alreadyRecorded && providerEventId) {
          const hackathonWinner = state.hackathons
            .map((hack) => ({
              hack,
              winner: hack.entries.find(
                (entry) =>
                  entry.payoutStatus === "PENDING" &&
                  ((payoutReference && entry.payoutReference === payoutReference) ||
                    (payoutAttemptReference && entry.payoutAttemptReference === payoutAttemptReference))
              ),
            }))
            .find((match) => Boolean(match.winner));
          if (hackathonWinner?.winner) {
            const { hack, winner } = hackathonWinner;
            const now = new Date().toISOString();
            winner.payoutStatus = succeeded ? "DISPATCHED" : "FAILED";
            if (payoutReference) winner.payoutReference = payoutReference;
            winner.paidAt = succeeded ? now : null;
            state.webhookEvents.unshift({
              id: `wh_${crypto.randomBytes(3).toString("hex")}`,
              provider: "PAYONEER",
              eventType: succeeded ? "PAYONEER.PAYOUT.COMPLETED" : "PAYONEER.PAYOUT.FAILED",
              agreementId: hack.id,
              referenceId: payoutReference || payoutAttemptReference,
              amount: winner.netWinnerPayout ?? 0,
              currency: hack.currency,
              status: "PROCESSED",
              providerEventId,
              receivedAt: now,
            });
            const winners = hack.entries.filter(
              (entry) => entry.placement !== undefined && (entry.netWinnerPayout ?? 0) > 0
            );
            const allPaid = winners.length > 0 &&
              winners.every((entry) => entry.payoutStatus === "DISPATCHED");
            if (allPaid) {
              hack.sponsorEscrowStatus = "WINNERS_PAID";
              hack.status = "COMPLETED";
              hack.winnersPaidAt = now;
              addNotification(
                state,
                "Hackathon winner payouts confirmed",
                `Payoneer confirmed all ${winners.length} winner awards for ${hack.title}.`,
                "PAYMENT",
                getHackathonNotificationRecipients(state, hack)
              );
            } else {
              hack.sponsorEscrowStatus = "PAYOUT_HELD";
              hack.winnersPaidAt = null;
            }
            addNotification(
              state,
              succeeded ? "Hackathon prize payout confirmed" : "Hackathon prize payout failed",
              succeeded
                ? `Payoneer confirmed the ${(winner.netWinnerPayout ?? 0).toLocaleString()} ${hack.currency} award for ${winner.teamName}.`
                : `Payoneer reported that the ${winner.teamName} prize payout failed. The award remains unpaid and requires reconciliation before retry.`,
              "PAYMENT",
              [winner.participantUserId, ...getHackathonNotificationRecipients(state, hack)].filter(
                (id): id is string => Boolean(id)
              )
            );
            await saveStore(state);
          } else {
            const agr = state.agreements.find(
              (item) =>
                item.payoutStatus === "PENDING" &&
                ((payoutReference && item.payoutReference === payoutReference) ||
                  (payoutAttemptReference && item.payoutAttemptReference === payoutAttemptReference))
            );
            if (
              agr &&
              recordAgreementPayoutResult(
                state,
                agr,
                "PAYONEER",
                payoutReference || payoutAttemptReference,
                providerEventId,
                succeeded ? "SUCCEEDED" : "FAILED",
                undefined,
                undefined,
                payoutAttemptReference
              )
            ) {
              await saveStore(state);
            }
          }
        }
      } else if (
        eventType === "CHECKOUT.COMPLETED" ||
        eventType === "PAYMENT.CHARGED" ||
        eventType === "PAYMENT.SUCCEEDED"
      ) {
        if (
          meta.kind === "AGREEMENT" &&
          meta.agreementId &&
          (meta.stage === "UPFRONT_40" || meta.stage === "COMPLETION_60")
        ) {
          const agr = state.agreements.find((a) => a.id === meta.agreementId);
          if (
            agr &&
            applyAgreementInstallmentPayment(state, agr, meta.stage, "PAYONEER", txRef)
          ) {
            await executeAgreementPayout(state, agr);
            await saveStore(state);
          }
        } else if (meta.kind === "HACKATHON" && meta.hackathonId) {
          const hack = state.hackathons.find((h) => h.id === meta.hackathonId);
          if (hack && applyHackathonFunding(state, hack, "PAYONEER", txRef)) {
            await saveStore(state);
          }
        }
      } else if (
        (eventType === "PAYEE.ACTIVATED" || eventType === "PAYEE.STATUS.UPDATED") &&
        data.payee_id
      ) {
        let changed = false;
        const impactedUsers = new Set<string>();
        const active = String(data.status || "ACTIVE").toUpperCase() === "ACTIVE";
        state.payoutAccounts.forEach((p) => {
          if (p.payoneerPayeeId === data.payee_id) {
            p.payoutsEnabled = active;
            p.status = active ? "ENABLED" : "PENDING";
            changed = true;
            if (active) impactedUsers.add(p.userId);
          }
        });
        for (const uid of impactedUsers) {
          for (const agr of state.agreements) {
            if (
              agr.freelancerId === uid &&
              (agr.payoutStatus === "HELD_NO_DESTINATION" || agr.payoutStatus === "FAILED")
            ) {
              await executeAgreementPayout(state, agr);
            }
          }
          for (const hack of state.hackathons) {
            if (
              hack.sponsorEscrowStatus === "PAYOUT_HELD" &&
              hack.entries.some((e) => e.participantUserId === uid)
            ) {
              await executeHackathonWinnerPayouts(state, hack);
            }
          }
        }
        if (changed) await saveStore(state);
      }

      res.json({ received: true });
    }
  );

  app.use(express.json({ limit: "256kb" }));
  app.use("/api", (req, res, next) => {
    if (
      req.method === "POST" ||
      req.method === "PUT" ||
      req.method === "PATCH" ||
      req.method === "DELETE"
    ) {
      if (
        !extractBearerToken(req) &&
        extractCookieToken(req) &&
        !isSameOriginMutationRequest(req)
      ) {
        res.status(403).json({ message: "Cross-origin cookie mutation rejected." });
        return;
      }
      rateLimitMutations(req, res, next);
      return;
    }
    next();
  });

  function requireRole(
    req: express.Request,
    res: express.Response,
    state: StoreState,
    allowedRoles?: UserRole[]
  ): UserAccount | null {
    const user = resolveAuthenticatedUser(req, state);
    if (!user) {
      res.status(401).json({
        message: "Authentication required. Sign in or unlock your workspace.",
      });
      return null;
    }
    if (allowedRoles && !allowedRoles.includes(user.role)) {
      res.status(403).json({
        message: "You do not have permission to perform this operation.",
      });
      return null;
    }
    if (user.role !== "ADMIN" && user.emailVerified !== true) {
      res.status(403).json({
        code: "EMAIL_VERIFICATION_REQUIRED",
        message: "Verify your email address before using this feature.",
      });
      return null;
    }
    return user;
  }

  app.get("/api/health", async (_req, res) => {
    let databaseConnected = false;
    if (databasePool) {
      try {
        await databasePool.query("SELECT 1");
        databaseConnected = true;
      } catch {
        res.status(503).json({
          ok: false,
          databaseConfigured: true,
          databaseConnected: false,
          persistentStorageConfigured: false,
          transactionalEmailConfigured: isTransactionalEmailConfigured(),
        });
        return;
      }
    }
    res.json({
      ok: true,
      databaseConfigured: Boolean(databasePool),
      databaseConnected,
      storageProvider: databasePool ? "postgresql" : configuredDataDir ? "persistent-disk" : "local-json",
      persistentStorageConfigured: Boolean(databasePool) || Boolean(configuredDataDir),
      transactionalEmailConfigured: isTransactionalEmailConfigured(),
    });
  });

  app.get("/api/marketplace/bootstrap", async (req, res) => {
    const state = loadStore();
    const authUser = resolveAuthenticatedUser(req, state);

    if (!authUser) {
      const publicState = sanitizeStateForViewer(state, null);
      res.json({
        ...publicState,
        authenticated: false,
        currentUser: null,
        currentUserId: "",
        adminConfigured: isAdminConfigured(),
        adminSetupAllowed: !isProductionRuntime(),
        adminAuthenticated: false,
      });
      return;
    }

    const sessionToken = extractBearerToken(req) ?? issueSessionToken(authUser);
    const safeState = sanitizeStateForViewer(state, authUser);

    res.json({
      ...safeState,
      authenticated: true,
      currentUser: authUser,
      currentUserId: authUser.id,
      sessionToken,
      adminConfigured: isAdminConfigured(),
      adminSetupAllowed: !isProductionRuntime(),
      adminAuthenticated: authUser.role === "ADMIN",
    });
  });

  // Auth
  app.post("/api/auth/switch-role", rateLimitAuth, async (_req, res) => {
    res.status(403).json({
      message:
        "Demo workspace switching is disabled. Sign in with your account credentials or create a new account.",
    });
  });

  app.post("/api/auth/logout", async (req, res) => {
    const state = loadStore();
    const authUser = resolveAuthenticatedUser(req, state);
    if (authUser) {
      await bumpTokenVersion(authUser.id);
    }
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  app.post("/api/auth/presence", async (req, res) => {
    const state = loadStore();
    const user = requireRole(req, res, state);
    if (!user) return;
    user.lastSeenAt = new Date().toISOString();
    await saveStore(state);
    res.json({ ok: true, lastSeenAt: user.lastSeenAt });
  });

  app.post("/api/auth/admin-claim", rateLimitAdminAuth, async (req, res) => {
    if (isAdminConfigured()) {
      res.status(409).json({
        message: "Admin security credential is already configured. Please unlock with your passcode.",
      });
      return;
    }
    if (isProductionRuntime()) {
      res.status(503).json({ message: "First-time Admin setup is disabled in production. Set ZENTRIX_ADMIN_PASSCODE securely in Render Environment, then refresh this page." });
      return;
    }
    const { passcode } = req.body as { passcode?: string };
    if (!passcode || typeof passcode !== "string" || passcode.trim().length < 8 || passcode.trim().length > 128) {
      res.status(400).json({
        message: "Choose an Admin security passcode of 8 to 128 characters.",
      });
      return;
    }
    if (isWeakPassword(passcode.trim())) {
      res.status(400).json({ message: "Choose a stronger Admin passcode. Avoid common passwords, repeated characters, and simple keyboard or number sequences." });
      return;
    }
    const state = loadStore();
    const adminUser = state.users.find((u) => u.role === "ADMIN");
    if (!adminUser) {
      res.status(404).json({ message: "Admin operator account not found." });
      return;
    }
    const secrets = loadAuthSecrets();
    secrets.adminCredentialHash = hashSecret(passcode.trim());
    const nextTv = (secrets.tokenVersions[adminUser.id] ?? 1) + 1;
    secrets.tokenVersions[adminUser.id] = nextTv;
    await saveAuthSecrets(secrets);

    const signedInAt = new Date().toISOString();
    adminUser.lastLoginAt = signedInAt;
    adminUser.lastSeenAt = signedInAt;
    const token = issueSessionToken(adminUser, nextTv);
    setSessionCookie(req, res, token);
    addNotification(
      state,
      "Admin security credential initialized",
      "Operator passcode configured and verified for Admin Operations.",
      "SYSTEM"
    );
    await saveStore(state);
    res.status(201).json({ user: adminUser, token, adminConfigured: true });
  });

  app.post("/api/auth/admin-login", rateLimitAdminAuth, async (req, res) => {
    if (!isAdminConfigured()) {
      res.status(409).json({
        message: "Admin passcode has not been initialized yet. Complete first-run setup.",
      });
      return;
    }
    const retryAfter = adminLoginRetryAfter(req);
    if (retryAfter > 0) {
      res.setHeader("Retry-After", String(retryAfter));
      res.status(429).json({ message: "Admin sign-in is temporarily locked after repeated failed attempts. Please wait before trying again." });
      return;
    }
    const { passcode } = req.body as { passcode?: string };
    if (!passcode || typeof passcode !== "string" || passcode.length > 128) {
      res.status(400).json({ message: "Admin passcode is required." });
      return;
    }
    if (!verifyAdminPasscode(passcode.trim())) {
      const lockoutSeconds = await recordAdminLoginFailure(req);
      if (lockoutSeconds > 0) {
        res.setHeader("Retry-After", String(lockoutSeconds));
        res.status(429).json({ message: "Admin sign-in is temporarily locked after repeated failed attempts. Please wait before trying again." });
        return;
      }
      res.status(401).json({ message: "Invalid Admin security passcode." });
      return;
    }
    await clearAdminLoginFailures(req);
    const state = loadStore();
    const adminUser = state.users.find((u) => u.role === "ADMIN");
    if (!adminUser) {
      res.status(404).json({ message: "Admin operator account not found." });
      return;
    }
    const signedInAt = new Date().toISOString();
    adminUser.lastLoginAt = signedInAt;
    adminUser.lastSeenAt = signedInAt;
    await saveStore(state);
    const token = issueSessionToken(adminUser);
    setSessionCookie(req, res, token);
    res.json({ user: adminUser, token, adminConfigured: true });
  });

  app.post("/api/auth/admin-logout", async (req, res) => {
    const state = loadStore();
    const adminUser = requireRole(req, res, state, ["ADMIN"]);
    if (!adminUser) return;
    await bumpTokenVersion(adminUser.id);
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  app.post("/api/auth/login", rateLimitAuth, async (req, res) => {
    const { email, password, role } = req.body as {
      email?: string;
      password?: string;
      role?: UserRole;
    };
    if (role !== undefined) {
      res.status(403).json({
        message: "Sign in with your registered email address and password.",
      });
      return;
    }

    const normalized = typeof email === "string" ? email.trim().toLowerCase() : "";
    if (!normalized || !isValidEmail(normalized)) {
      res.status(400).json({ message: "Please enter a valid email address." });
      return;
    }
    if (!password || typeof password !== "string" || password.length > 128) {
      res.status(400).json({ message: "Password is required." });
      return;
    }

    const state = loadStore();
    const user = state.users.find((u) => u.email.toLowerCase() === normalized);
    if (!user) {
      res.status(401).json({ message: "Invalid email or password." });
      return;
    }
    if (user.role === "ADMIN") {
      res.status(403).json({
        message: "Administrator sign-in must be verified via the Admin security gate at /admin.",
      });
      return;
    }
    if (user.status === "SUSPENDED") {
      res.status(403).json({
        message: "This account is currently suspended by Operations.",
      });
      return;
    }

    const secrets = loadAuthSecrets();
    const storedHash = secrets.userPasswordHashes[user.id];
    if (!storedHash || !verifySecret(password, storedHash)) {
      res.status(401).json({ message: "Invalid email or password." });
      return;
    }

    const signedInAt = new Date().toISOString();
    user.lastLoginAt = signedInAt;
    user.lastSeenAt = signedInAt;
    await saveStore(state);
    const token = issueSessionToken(user);
    setSessionCookie(req, res, token);
    res.json({ user, token });
  });

  app.post("/api/auth/forgot-password", rateLimitAuth, async (req, res) => {
    const emailRaw = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
    if (!emailRaw || !isValidEmail(emailRaw)) {
      res.status(400).json({ message: "Valid email address is required." });
      return;
    }
    if (!isTransactionalEmailConfigured()) {
      res.status(503).json({
        message: "Password reset email is temporarily unavailable. Transactional email must be configured by ZENTRIX Operations.",
      });
      return;
    }
    const state = loadStore();
    const user = state.users.find(
      (u) => u.email.toLowerCase() === emailRaw && u.role !== "ADMIN" && u.status !== "SUSPENDED"
    );
    if (user) {
      const secrets = loadAuthSecrets();
      const now = Date.now();
      for (const [key, record] of Object.entries(secrets.passwordResetTokens)) {
        if (record.expiresAt <= now || record.userId === user.id) {
          delete secrets.passwordResetTokens[key];
        }
      }
      const rawToken = crypto.randomBytes(32).toString("hex");
      const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");
      secrets.passwordResetTokens[tokenHash] = {
        userId: user.id,
        expiresAt: now + 15 * 60_000,
      };
      await saveAuthSecrets(secrets);
      const resetUrl = new URL("/reset-password", resolveAppBaseUrl(req));
      resetUrl.searchParams.set("token", rawToken);
      try {
        await sendTransactionalEmail({
          to: user.email,
          subject: "Reset your ZENTRIX password",
          text: `Hello ${user.firstName},\n\nUse this secure link to reset your ZENTRIX password. It expires in 15 minutes:\n${resetUrl.toString()}\n\nIf you did not request this, you can ignore this email.`,
          html: `<p>Hello ${escapeEmailHtml(user.firstName)},</p><p>Use the secure link below to reset your ZENTRIX password. It expires in 15 minutes.</p><p><a href="${escapeEmailHtml(resetUrl.toString())}">Reset password</a></p><p>If you did not request this, you can ignore this email.</p>`,
        });
      } catch (error) {
        delete secrets.passwordResetTokens[tokenHash];
        await saveAuthSecrets(secrets);
        res.status(502).json({
          message: error instanceof Error ? error.message : "Could not send the password reset email.",
        });
        return;
      }
    }
    res.json({
      ok: true,
      message: "If an eligible account exists for that email, a password reset link has been sent.",
    });
  });

  app.post("/api/auth/reset-password", rateLimitAuth, async (req, res) => {
    const { password, resetToken } = req.body as {
      password?: string;
      resetToken?: string;
    };
    if (!password || typeof password !== "string" || password.length < 8 || password.length > 128) {
      res.status(400).json({ message: "Password must be 8 to 128 characters." });
      return;
    }
    if (isWeakPassword(password)) {
      res.status(400).json({
        message: "Choose a stronger password. Avoid common passwords, repeated characters, and simple keyboard or number sequences.",
      });
      return;
    }

    const state = loadStore();
    const secrets = loadAuthSecrets();
    let targetUser: UserAccount | undefined;

    if (typeof resetToken === "string" && resetToken.trim().length > 0) {
      const tokenHash = crypto.createHash("sha256").update(resetToken.trim()).digest("hex");
      const record = secrets.passwordResetTokens[tokenHash];
      if (!record || record.expiresAt <= Date.now()) {
        res.status(401).json({ message: "Invalid or expired password reset token." });
        return;
      }
      targetUser = state.users.find(
        (u) => u.id === record.userId && u.role !== "ADMIN" && u.status !== "SUSPENDED"
      );
      delete secrets.passwordResetTokens[tokenHash];
    } else {
      const caller = resolveAuthenticatedUser(req, state);
      if (!caller) {
        res.status(401).json({
          message: "Sign in to your account or provide a valid password reset token.",
        });
        return;
      }
      if (caller.role === "ADMIN") {
        res.status(403).json({
          message: "Admin operator passcodes cannot be changed via this endpoint.",
        });
        return;
      }
      targetUser = caller;
    }

    if (!targetUser) {
      res.status(404).json({ message: "Target account not found." });
      return;
    }

    secrets.userPasswordHashes[targetUser.id] = hashSecret(password);
    const nextTv = (secrets.tokenVersions[targetUser.id] ?? 1) + 1;
    secrets.tokenVersions[targetUser.id] = nextTv;
    await saveAuthSecrets(secrets);

    addNotification(
      state,
      "Account password updated",
      "Your ZENTRIX account credentials were updated successfully.",
      "SYSTEM",
      [targetUser.id]
    );
    await saveStore(state);
    const newToken = issueSessionToken(targetUser, nextTv);
    setSessionCookie(req, res, newToken);
    res.json({ ok: true, token: newToken });
  });

  app.post("/api/auth/verify-email", rateLimitAuth, async (req, res) => {
    const state = loadStore();
    const secrets = loadAuthSecrets();
    const rawToken = typeof req.body?.token === "string" ? req.body.token.trim() : "";

    if (rawToken) {
      const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");
      const record = secrets.emailVerificationTokens[tokenHash];
      if (!record || record.expiresAt <= Date.now()) {
        res.status(401).json({ message: "Invalid or expired email verification link." });
        return;
      }
      const targetUser = state.users.find(
        (user) => user.id === record.userId && user.role !== "ADMIN" && user.status !== "SUSPENDED"
      );
      if (!targetUser) {
        res.status(401).json({ message: "This account can no longer be verified." });
        return;
      }
      delete secrets.emailVerificationTokens[tokenHash];
      targetUser.emailVerified = true;
      await saveAuthSecrets(secrets);
      addNotification(
        state,
        "Email verified",
        `${targetUser.email} is verified for contracts and marketplace features.`,
        "SYSTEM",
        [targetUser.id]
      );
      await saveStore(state);
      const sessionToken = issueSessionToken(
        targetUser,
        secrets.tokenVersions[targetUser.id] ?? 1
      );
      setSessionCookie(req, res, sessionToken);
      res.json({ ok: true, user: targetUser, token: sessionToken });
      return;
    }

    const caller = resolveAuthenticatedUser(req, state);
    if (!caller) {
      res.status(401).json({ message: "Sign in or use the verification link sent to your email." });
      return;
    }
    if (caller.emailVerified) {
      res.json({ ok: true, user: caller, verificationEmailSent: false });
      return;
    }
    if (!isTransactionalEmailConfigured()) {
      res.status(503).json({
        message: "Email verification is not configured yet. Please contact ZENTRIX support.",
      });
      return;
    }

    for (const [key, record] of Object.entries(secrets.emailVerificationTokens)) {
      if (record.expiresAt <= Date.now() || record.userId === caller.id) {
        delete secrets.emailVerificationTokens[key];
      }
    }
    const newRawToken = crypto.randomBytes(32).toString("hex");
    const tokenHash = crypto.createHash("sha256").update(newRawToken).digest("hex");
    secrets.emailVerificationTokens[tokenHash] = {
      userId: caller.id,
      expiresAt: Date.now() + 30 * 60_000,
    };
    await saveAuthSecrets(secrets);
    const verificationUrl = new URL("/verify-email", resolveAppBaseUrl(req));
    verificationUrl.searchParams.set("token", newRawToken);
    try {
      await sendTransactionalEmail({
        to: caller.email,
        subject: "Verify your ZENTRIX email address",
        text: `Hello ${caller.firstName},\n\nVerify your ZENTRIX email address using this link. It expires in 30 minutes:\n${verificationUrl.toString()}\n\nIf you did not create this account, you can ignore this email.`,
        html: `<p>Hello ${escapeEmailHtml(caller.firstName)},</p><p>Verify your ZENTRIX email address using the secure link below. It expires in 30 minutes.</p><p><a href="${escapeEmailHtml(verificationUrl.toString())}" style="display:inline-block;padding:12px 20px;background:#6757C8;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:600;">Verify email address</a></p><p>If the button does not work, copy this complete link into your browser:</p><p style="overflow-wrap:anywhere;"><a href="${escapeEmailHtml(verificationUrl.toString())}">${escapeEmailHtml(verificationUrl.toString())}</a></p><p>If you did not create this account, you can ignore this email.</p>`,
      });
    } catch (error) {
      delete secrets.emailVerificationTokens[tokenHash];
      await saveAuthSecrets(secrets);
      res.status(502).json({
        message: error instanceof Error ? error.message : "Could not send the verification email.",
      });
      return;
    }
    res.json({ ok: true, verificationEmailSent: true });
  });

  app.post("/api/auth/register", rateLimitAuth, async (req, res) => {
    const { firstName, lastName, email, role, organizationName, password } = req.body as {
      firstName?: string;
      lastName?: string;
      email?: string;
      role?: UserRole;
      organizationName?: string;
      password?: string;
    };
    const fName = cleanText(firstName, 60);
    const lName = cleanText(lastName, 60);
    const normalizedEmail = cleanText(email, 254).toLowerCase();

    if (!fName || !lName || !normalizedEmail || !role) {
      res
        .status(400)
        .json({ message: "First name, last name, email, and role are required." });
      return;
    }
    if (!isValidEmail(normalizedEmail)) {
      res.status(400).json({ message: "Please provide a valid email address." });
      return;
    }
    if (role === "ADMIN") {
      res.status(403).json({
        message: "Administrator accounts cannot be created via public registration.",
      });
      return;
    }
    if (role !== "FREELANCER" && role !== "COMPANY" && role !== "INDIVIDUAL_CLIENT") {
      res.status(400).json({ message: "Unsupported account role." });
      return;
    }
    if (!password || typeof password !== "string" || password.length < 8 || password.length > 128) {
      res.status(400).json({ message: "Password must be 8 to 128 characters." });
      return;
    }
    if (isWeakPassword(password)) {
      res.status(400).json({
        message: "Choose a stronger password. Avoid common passwords, repeated characters, and simple keyboard or number sequences.",
      });
      return;
    }

    const state = loadStore();
    const existing = state.users.find(
      (u) => u.email.toLowerCase() === normalizedEmail
    );
    if (existing) {
      res.status(409).json({
        message: "An account with this email already exists. Please sign in instead.",
      });
      return;
    }

    let orgId: string | undefined;
    let orgName: string | undefined;
    if (role === "COMPANY") {
      orgName = cleanText(organizationName, 100) || `${fName} Labs`;
      orgId = `org_${crypto.randomBytes(3).toString("hex")}`;
      const slug =
        orgName
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-|-$/g, "") || orgId;
      state.companies.unshift({
        id: orgId,
        name: orgName,
        slug,
        industry: "Software & Technology",
        size: "10-50 employees",
        headquarters: "Remote",
        website: "https://zentrix.dev",
        verified: false,
        verificationStatus: "PENDING",
        hiringStatus: "ACTIVELY_HIRING",
        summary: `Technology organization managed by ${fName} ${lName}.`,
        hiringPreferences: ["Clear milestone scopes", "40/60 escrow agreements"],
        preferredArrangement: "REMOTE",
        typicalBudgetRange: "$3,000 - $12,000",
        responseTimeHours: 12,
        openRolesCount: 0,
        reviews: [],
      });
    }

    const newUser: UserAccount = {
      id: `user_${crypto.randomBytes(4).toString("hex")}`,
      firstName: fName,
      lastName: lName,
      email: normalizedEmail,
      role,
      emailVerified: false,
      status: "ACTIVE",
      organizationId: orgId,
      organizationName: orgName,
      createdAt: new Date().toISOString(),
      lastLoginAt: new Date().toISOString(),
      lastSeenAt: new Date().toISOString(),
    };
    state.users.push(newUser);
    ensureUserMaps(state);
    if (role === "FREELANCER") {
      state.freelancerProfiles![newUser.id] = createEmptyFreelancerProfile(newUser.id);
    }
    state.bookmarksByUser![newUser.id] = [];

    const secrets = loadAuthSecrets();
    secrets.userPasswordHashes[newUser.id] = hashSecret(password);
    secrets.tokenVersions[newUser.id] = 1;
    const verificationToken = crypto.randomBytes(32).toString("hex");
    const verificationTokenHash = crypto
      .createHash("sha256")
      .update(verificationToken)
      .digest("hex");
    secrets.emailVerificationTokens[verificationTokenHash] = {
      userId: newUser.id,
      expiresAt: Date.now() + 30 * 60_000,
    };
    await saveAuthSecrets(secrets);
    await saveStore(state);

    let verificationEmailSent = false;
    if (isTransactionalEmailConfigured()) {
      const verificationUrl = new URL("/verify-email", resolveAppBaseUrl(req));
      verificationUrl.searchParams.set("token", verificationToken);
      try {
        await sendTransactionalEmail({
          to: newUser.email,
          subject: "Verify your ZENTRIX email address",
          text: `Hello ${newUser.firstName},\n\nVerify your ZENTRIX email address using this link. It expires in 30 minutes:\n${verificationUrl.toString()}\n\nIf you did not create this account, you can ignore this email.`,
          html: `<p>Hello ${escapeEmailHtml(newUser.firstName)},</p><p>Verify your ZENTRIX email address using the secure link below. It expires in 30 minutes.</p><p><a href="${escapeEmailHtml(verificationUrl.toString())}" style="display:inline-block;padding:12px 20px;background:#6757C8;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:600;">Verify email address</a></p><p>If the button does not work, copy this complete link into your browser:</p><p style="overflow-wrap:anywhere;"><a href="${escapeEmailHtml(verificationUrl.toString())}">${escapeEmailHtml(verificationUrl.toString())}</a></p><p>If you did not create this account, you can ignore this email.</p>`,
        });
        verificationEmailSent = true;
      } catch (error) {
        console.error(
          "ZENTRIX verification email could not be sent:",
          error instanceof Error ? error.message : "Unknown email provider error"
        );
      }
    }

    const token = issueSessionToken(newUser, 1);
    setSessionCookie(req, res, token);
    res.status(201).json({ user: newUser, token, verificationEmailSent });
  });

  // Notifications
  app.post("/api/notifications/mark-read", async (req, res) => {
    const state = loadStore();
    const user = requireRole(req, res, state);
    if (!user) return;
    state.notifications.forEach((notification) => {
      if (user.role === "ADMIN") {
        notification.read = true;
      } else if (notification.recipientUserIds?.includes(user.id)) {
        notification.readByUserIds = [
          ...new Set([...(notification.readByUserIds ?? []), user.id]),
        ];
      }
    });
    await saveStore(state);
    res.json({
      notifications: sanitizeNotificationsForViewer(state.notifications, user),
    });
  });

  // Jobs
  app.get("/api/jobs", async (req, res) => {
    const state = loadStore();
    const q = String(req.query.search ?? "").trim().toLowerCase();
    const employmentType = String(req.query.employmentType ?? "").trim();
    const arrangement = String(req.query.arrangement ?? "").trim();

    const filtered = state.jobs.filter((job) => {
      if (!isJobPubliclyVisible(state, job)) return false;
      if (employmentType && job.employmentType !== employmentType) return false;
      if (arrangement && job.workArrangement !== arrangement) return false;
      if (q) {
        const hay = [
          job.title,
          job.summary,
          job.discipline,
          job.organizationName ?? "",
          job.clientName ?? "",
          ...job.requiredSkills,
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    res.json({ data: filtered.map((job) => sanitizeJobForViewer(job, null)) });
  });

  app.post("/api/jobs", async (req, res) => {
    const state = loadStore();
    const user = requireRole(req, res, state, ["COMPANY", "INDIVIDUAL_CLIENT", "ADMIN"]);
    if (!user) return;
    const body = req.body as Partial<JobListing>;
    const cleanTitle = cleanText(body.title, 140);
    const cleanSummary = cleanText(body.summary, 2000);
    if (!cleanTitle || !cleanSummary) {
      res.status(400).json({ message: "Title and summary are required." });
      return;
    }
    const minB = Number(body.minimumBudget ?? 3500);
    const maxB = Number(body.maximumBudget ?? Math.max(minB, 6000));
    const days = Number(body.deadlineDays ?? 21);
    const employmentTypes = ["FULL_TIME", "PART_TIME", "CONTRACT", "FREELANCE", "INTERNSHIP"] as const;
    const workArrangements = ["REMOTE", "HYBRID", "ONSITE"] as const;
    const experienceLevels = ["MID", "SENIOR", "STAFF"] as const;
    const salaryPeriods = ["FIXED_PROJECT", "MONTHLY", "HOURLY"] as const;
    const employmentType = body.employmentType ?? "CONTRACT";
    const workArrangement = body.workArrangement ?? "REMOTE";
    const experienceLevel = body.experienceLevel ?? "SENIOR";
    const salaryPeriod = body.salaryPeriod ?? "FIXED_PROJECT";
    if (
      !employmentTypes.includes(employmentType as (typeof employmentTypes)[number]) ||
      !workArrangements.includes(workArrangement as (typeof workArrangements)[number]) ||
      !experienceLevels.includes(experienceLevel as (typeof experienceLevels)[number]) ||
      !salaryPeriods.includes(salaryPeriod as (typeof salaryPeriods)[number])
    ) {
      res.status(400).json({ message: "One or more job classification values are invalid." });
      return;
    }
    if (!Number.isFinite(minB) || !Number.isFinite(maxB) || minB < 100 || maxB > 1_000_000 || maxB < minB) {
      res.status(400).json({ message: "Provide valid project budgets ($100 - $1,000,000)." });
      return;
    }
    if (!Number.isFinite(days) || days < 1 || days > 365) {
      res.status(400).json({ message: "Deadline must be between 1 and 365 days." });
      return;
    }

    const isCompany = user.role === "COMPANY";
    const org = isCompany && user.organizationId
      ? state.companies.find((c) => c.id === user.organizationId)
      : undefined;
    if (isCompany && !org) {
      res.status(403).json({ message: "Company account is missing an active organization." });
      return;
    }

    const newJob: JobListing = {
      id: `job_${crypto.randomBytes(4).toString("hex")}`,
      slug: cleanTitle
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, ""),
      title: cleanTitle,
      summary: cleanSummary,
      description: cleanText(body.description, 5000) || cleanSummary,
      discipline: cleanText(body.discipline, 80) || "Software Engineering",
      employmentType,
      workArrangement,
      experienceLevel,
      location: cleanText(body.location, 80) || "Remote",
      minimumBudget: Math.round(minB),
      maximumBudget: Math.round(maxB),
      currency: "USD",
      salaryPeriod,
      status: "PUBLISHED",
      requiredSkills:
        Array.isArray(body.requiredSkills) && body.requiredSkills.length > 0
          ? body.requiredSkills.map((s) => cleanText(s, 40)).filter(Boolean).slice(0, 12)
          : ["TypeScript", "React"],
      ownerType: isCompany ? "COMPANY" : "INDIVIDUAL_CLIENT",
      organizationId: org?.id,
      organizationName: org?.name,
      organizationVerified: org?.verified ?? false,
      clientUserId: isCompany ? undefined : user.id,
      clientName: isCompany ? undefined : `${user.firstName} ${user.lastName}`,
      deadlineDays: Math.round(days),
      publishedAt: new Date().toISOString(),
      applicationsCount: 0,
    };

    state.jobs.unshift(newJob);
    if (org) org.openRolesCount += 1;
    await saveStore(state);
    res.status(201).json({ job: newJob });
  });

  app.patch("/api/jobs/:jobId/status", async (req, res) => {
    const state = loadStore();
    const user = requireRole(req, res, state, ["COMPANY", "INDIVIDUAL_CLIENT", "ADMIN"]);
    if (!user) return;
    const job = state.jobs.find((j) => j.id === req.params.jobId);
    if (!job) {
      res.status(404).json({ message: "Job not found" });
      return;
    }
    const isOwner =
      user.role === "ADMIN" ||
      isOrgOwner(user, job.organizationId) ||
      Boolean(job.clientUserId && job.clientUserId === user.id);
    if (!isOwner) {
      res.status(403).json({ message: "You can only update your own job postings." });
      return;
    }
    const nextStatus = req.body?.status;
    if (nextStatus !== "PUBLISHED" && nextStatus !== "PAUSED" && nextStatus !== "CLOSED") {
      res.status(400).json({ message: "Invalid job status." });
      return;
    }
    job.status = nextStatus;
    if (job.organizationId) {
      const org = state.companies.find((c) => c.id === job.organizationId);
      if (org) {
        org.openRolesCount = state.jobs.filter(
          (j) => j.organizationId === org.id && j.status === "PUBLISHED"
        ).length;
      }
    }
    await saveStore(state);
    res.json({ job });
  });

  app.post("/api/bookmarks/toggle", async (req, res) => {
    const state = loadStore();
    const user = requireRole(req, res, state);
    if (!user) return;
    const { jobId } = req.body as { jobId?: string };
    if (typeof jobId !== "string" || !state.jobs.some((j) => j.id === jobId)) {
      res.status(400).json({ message: "Valid jobId is required." });
      return;
    }
    ensureUserMaps(state);
    const current = state.bookmarksByUser![user.id] ?? [];
    const next = current.includes(jobId)
      ? current.filter((id) => id !== jobId)
      : [...current, jobId];
    state.bookmarksByUser![user.id] = next;
    if (user.id === "user_freelancer_1") {
      state.bookmarks = next;
    }
    await saveStore(state);
    res.json({ bookmarks: next });
  });

  app.post("/api/jobs/:jobId/apply", async (req, res) => {
    const state = loadStore();
    const freelancer = requireRole(req, res, state, ["FREELANCER"]);
    if (!freelancer) return;
    const job = state.jobs.find((j) => j.id === req.params.jobId);
    if (!job || !isJobPubliclyVisible(state, job)) {
      res.status(404).json({ message: "Published opportunity not found" });
      return;
    }

    const existing = state.applications.find(
      (a) =>
        a.jobId === job.id &&
        a.freelancerId === freelancer.id &&
        a.status !== "WITHDRAWN"
    );
    if (existing) {
      res
        .status(409)
        .json({ message: "You already have an active application for this role." });
      return;
    }

    const { proposedRate, estimatedDays, coverNote } = req.body as {
      proposedRate?: number;
      estimatedDays?: number;
      coverNote?: string;
    };
    const cleanNote = cleanText(coverNote, 3000);
    if (!cleanNote) {
      res.status(400).json({ message: "Please include a short proposal note." });
      return;
    }
    const rateNum = proposedRate !== undefined ? Number(proposedRate) : job.minimumBudget;
    const daysNum = estimatedDays !== undefined ? Number(estimatedDays) : job.deadlineDays;
    if (!Number.isFinite(rateNum) || rateNum < 100 || rateNum > 1_000_000) {
      res.status(400).json({ message: "Expected payout must be between $100 and $1,000,000." });
      return;
    }
    const commissionPct = state.platformSettings?.platformCommissionRate ?? 40;
    if (!Number.isFinite(commissionPct) || commissionPct < 0 || commissionPct >= 100) {
      res.status(503).json({ message: "Project pricing is temporarily unavailable. Please try again later." });
      return;
    }
    const clientProjectPrice = calculateClientProjectPrice(rateNum, commissionPct);
    if (clientProjectPrice > job.maximumBudget) {
      const maximumPayout = Math.floor(job.maximumBudget * (100 - commissionPct) / 100);
      res.status(400).json({
        message: `Your expected payout is above this project's approved budget. The maximum expected payout for this project is ${maximumPayout.toLocaleString()} ${job.currency}.`,
      });
      return;
    }
    if (!Number.isFinite(daysNum) || daysNum < 1 || daysNum > 365) {
      res.status(400).json({ message: "Estimated timeline must be between 1 and 365 days." });
      return;
    }

    const freelancerProfile = getFreelancerProfile(state, freelancer.id);
    const appItem = {
      id: `app_${crypto.randomBytes(4).toString("hex")}`,
      jobId: job.id,
      jobTitle: job.title,
      ownerType: job.ownerType,
      ownerName: job.organizationName || job.clientName || "ZENTRIX Client",
      organizationId: job.organizationId,
      clientUserId: job.clientUserId,
      freelancerId: freelancer.id,
      freelancerName: `${freelancer.firstName} ${freelancer.lastName}`,
      freelancerEmail: freelancer.email,
      freelancerHeadline: freelancerProfile.headline || "Independent Specialist",
      proposedRate: Math.round(rateNum),
      freelancerPayoutQuote: Math.round(rateNum),
      currency: job.currency,
      estimatedDays: Math.round(daysNum),
      coverNote: cleanNote,
      status: "PENDING" as ApplicationStatus,
      submittedAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    state.applications.unshift(appItem);
    job.applicationsCount += 1;
    addNotification(
      state,
      "New proposal received",
      `${appItem.freelancerName} submitted a proposal for ${job.title}.`,
      "AGREEMENT",
      getJobOwnerNotificationRecipients(state, job)
    );
    await saveStore(state);
    res.status(201).json({
      application: sanitizeApplicationForViewer(
        appItem,
        freelancer.role,
        state.platformSettings?.platformCommissionRate ?? 40
      ),
    });
  });

  app.patch("/api/applications/:applicationId/status", async (req, res) => {
    const state = loadStore();
    const user = requireRole(req, res, state, ["COMPANY", "INDIVIDUAL_CLIENT", "ADMIN"]);
    if (!user) return;
    const appItem = state.applications.find(
      (a) => a.id === req.params.applicationId
    );
    if (!appItem) {
      res.status(404).json({ message: "Application not found" });
      return;
    }
    if (!isAgreementClientOwner(user, appItem)) {
      res.status(403).json({ message: "You do not own this application." });
      return;
    }
    const status = req.body.status as ApplicationStatus;
    const allowedStatuses: ApplicationStatus[] = [
      "PENDING",
      "UNDER_REVIEW",
      "SHORTLISTED",
      "INTERVIEW",
      "ACCEPTED",
      "REJECTED",
    ];
    if (!allowedStatuses.includes(status)) {
      res.status(400).json({ message: "Invalid application status." });
      return;
    }
    const allowedTransitions: Record<ApplicationStatus, ApplicationStatus[]> = {
      PENDING: ["UNDER_REVIEW", "SHORTLISTED", "INTERVIEW", "ACCEPTED", "REJECTED"],
      UNDER_REVIEW: ["SHORTLISTED", "INTERVIEW", "ACCEPTED", "REJECTED"],
      SHORTLISTED: ["INTERVIEW", "ACCEPTED", "REJECTED"],
      INTERVIEW: ["ACCEPTED", "REJECTED"],
      ACCEPTED: [],
      REJECTED: [],
      WITHDRAWN: [],
    };
    if (
      status !== appItem.status &&
      !allowedTransitions[appItem.status]?.includes(status)
    ) {
      res.status(409).json({
        message: `A proposal cannot move from ${appItem.status} to ${status}.`,
      });
      return;
    }
    if (status === "ACCEPTED") {
      const job = state.jobs.find((item) => item.id === appItem.jobId);
      if (!job) {
        res.status(404).json({ message: "The project linked to this proposal no longer exists." });
        return;
      }
      const commissionPct = state.platformSettings?.platformCommissionRate ?? 40;
      const approvedProjectPrice = appItem.freelancerPayoutQuote !== undefined
        ? calculateClientProjectPrice(appItem.freelancerPayoutQuote, commissionPct)
        : Number(appItem.proposedRate);
      if (!Number.isFinite(approvedProjectPrice) || approvedProjectPrice > job.maximumBudget) {
        res.status(409).json({
          message: "This proposal is above the project's current approved budget. Please agree on a revised payout with the freelancer before accepting.",
        });
        return;
      }
    }

    appItem.status = status;
    appItem.updatedAt = new Date().toISOString();
    if (status !== "ACCEPTED" && status !== "PENDING") {
      addNotification(
        state,
        `Proposal ${status.toLowerCase().replaceAll("_", " ")}`,
        `Your proposal for ${appItem.jobTitle} was updated by ${appItem.ownerName}.`,
        "AGREEMENT",
        [appItem.freelancerId]
      );
    }

    let agreement: ProjectAgreement | null = null;
    if (status === "ACCEPTED") {
      agreement = createAgreementForApplication(state, appItem.id);
    }

    await saveStore(state);
    res.json({
      application: sanitizeApplicationForViewer(
        appItem,
        user.role,
        state.platformSettings?.platformCommissionRate ?? 40
      ),
      agreement: agreement ? sanitizeAgreementForViewer(agreement, user.role) : null,
    });
  });

  // Agreements, Checkout (40% Upfront / 60% Completion), Delivery & Payouts
  app.post("/api/agreements/:agreementId/confirm", async (req, res) => {
    const state = loadStore();
    const user = requireRole(req, res, state);
    if (!user) return;
    const agr = state.agreements.find((a) => a.id === req.params.agreementId);
    if (!agr) {
      res.status(404).json({ message: "Agreement not found" });
      return;
    }
    const party = req.body.party as "CLIENT" | "FREELANCER";
    if (party !== "CLIENT" && party !== "FREELANCER") {
      res.status(400).json({ message: "Invalid confirmation party." });
      return;
    }
    const isClientOwner = isAgreementClientOwner(user, agr);
    const isFreelancerOwner = user.role === "ADMIN" || agr.freelancerId === user.id;

    if (party === "CLIENT" && !isClientOwner) {
      res.status(403).json({ message: "Only the hiring client or organization can confirm as client." });
      return;
    }
    if (party === "FREELANCER" && !isFreelancerOwner) {
      res.status(403).json({ message: "Only the contracted freelancer can confirm as freelancer." });
      return;
    }

    const now = new Date().toISOString();
    if (party === "CLIENT") agr.clientConfirmedAt = now;
    if (party === "FREELANCER") agr.freelancerConfirmedAt = now;

    if (
      agr.clientConfirmedAt &&
      agr.freelancerConfirmedAt &&
      agr.status === "PENDING_CONFIRMATION"
    ) {
      agr.status = "ACTIVE";
      if (agr.deliveryStatus === "NOT_STARTED") {
        agr.deliveryStatus = "IN_PROGRESS";
      }
    }
    await saveStore(state);
    res.json({ agreement: sanitizeAgreementForViewer(agr, user.role) });
  });

  app.post("/api/agreements/:agreementId/checkout", async (req, res) => {
    const state = loadStore();
    const user = requireRole(req, res, state, ["COMPANY", "INDIVIDUAL_CLIENT", "ADMIN"]);
    if (!user) return;
    const agr = state.agreements.find((a) => a.id === req.params.agreementId);
    if (!agr) {
      res.status(404).json({ message: "Agreement not found" });
      return;
    }
    if (!isAgreementClientOwner(user, agr)) {
      res.status(403).json({ message: "Only the hiring party can fund this agreement." });
      return;
    }
    const { stage, provider, returnPath } = req.body as {
      stage: "UPFRONT_40" | "COMPLETION_60";
      provider?: PaymentProvider;
      returnPath?: string;
    };
    if (stage !== "UPFRONT_40" && stage !== "COMPLETION_60") {
      res.status(400).json({ message: "Invalid payment stage." });
      return;
    }
    if (provider !== undefined && provider !== "PAYPAL") {
      res.status(400).json({ message: "Unsupported payment provider." });
      return;
    }
    if (agr.status !== "ACTIVE") {
      res.status(400).json({ message: "Both parties must confirm an active agreement first." });
      return;
    }
    if (stage === "COMPLETION_60" && agr.deliveryStatus !== "APPROVED") {
      res.status(400).json({
        message: "Approve project delivery before initiating the completion payment.",
      });
      return;
    }

    const installment = agr.installments.find((i) => i.stage === stage);
    if (!installment) {
      res.status(404).json({ message: "Installment not found" });
      return;
    }
    if (installment.paidAt) {
      res.status(409).json({ message: "This milestone installment has already been paid." });
      return;
    }

    const chosenProvider: PaymentProvider = "PAYPAL";
    const safeReturn = sanitizeReturnPath(
      returnPath,
      user.role === "INDIVIDUAL_CLIENT" ? "/individual-client" : "/company"
    );
    const sep = safeReturn.includes("?") ? "&" : "?";
    const baseUrl = resolveAppBaseUrl(req);

    if (chosenProvider === "PAYPAL") {
      if (isPayPalConfigured()) {
        try {
          const order = await createPayPalOrder({
            amountUsd: installment.amount,
            currency: agr.currency,
            description: stage === "UPFRONT_40"
              ? `ZENTRIX 40% platform commission: ${agr.jobTitle}`
              : `Freelancer 60% completion payment after approved delivery: ${agr.jobTitle}`,
            customId: `agr:${agr.id}:${stage}`,
            returnUrl: `${baseUrl}${safeReturn}${sep}payment=success&provider=PAYPAL`,
            cancelUrl: `${baseUrl}${safeReturn}${sep}payment=cancelled&provider=PAYPAL`,
            settingMode: state.platformSettings.paypalMode,
          });
          res.json({
            mode: "LIVE_CHECKOUT",
            checkoutUrl: order.approveUrl,
            referenceId: order.orderId,
            agreement: sanitizeAgreementForViewer(agr, user.role),
          });
          return;
        } catch (err) {
          res.status(502).json({
            message: err instanceof Error ? err.message : "Could not initialize PayPal checkout.",
          });
          return;
        }
      }
      if (state.platformSettings.paypalMode === "LIVE") {
        res.status(503).json({
          message:
            "PayPal live checkout is active, but PAYPAL_CLIENT_ID and PAYPAL_CLIENT_SECRET are not configured in server Secrets. Add them in AI Studio Secrets or switch PayPal to Sandbox in /admin.",
        });
        return;
      }
    }

    res.status(503).json({
      message: "PayPal checkout is unavailable. No payment was recorded. Please try again later.",
    });
  });

  app.post("/api/payments/confirm", async (req, res) => {
    const state = loadStore();
    const user = requireRole(req, res, state, ["COMPANY", "INDIVIDUAL_CLIENT", "ADMIN"]);
    if (!user) return;
    const { provider, orderId } = req.body as {
      provider?: PaymentProvider;
      orderId?: string;
    };

    if (provider === "PAYPAL") {
      if (!isPayPalConfigured()) {
        res.status(400).json({ message: "PayPal live credentials are not configured." });
        return;
      }
      if (!orderId || typeof orderId !== "string" || orderId.trim().length < 6) {
        res.status(400).json({ message: "Valid PayPal order ID is required." });
        return;
      }
      let capture;
      try {
        capture = await capturePayPalOrder({
          orderId: orderId.trim(),
          settingMode: state.platformSettings.paypalMode,
        });
      } catch (err) {
        res.status(502).json({
          message: err instanceof Error ? err.message : "Could not capture PayPal order.",
        });
        return;
      }
      if (!capture.completed || !capture.captureId || !Number.isFinite(capture.amountUsd)) {
        res.status(402).json({
          message: "PayPal has not confirmed a completed capture. No payment was recorded.",
        });
        return;
      }
      if (capture.customId.startsWith("agr:")) {
        const [, agreementId, rawStage] = capture.customId.split(":");
        const agr = state.agreements.find((a) => a.id === agreementId);
        if (!agr) {
          res.status(404).json({ message: "Agreement not found." });
          return;
        }
        if (!isAgreementClientOwner(user, agr)) {
          res.status(403).json({ message: "Only the hiring party can confirm this payment." });
          return;
        }
        const stage = rawStage === "COMPLETION_60" ? "COMPLETION_60" : rawStage === "UPFRONT_40" ? "UPFRONT_40" : null;
        const installment = stage && agr.installments.find((item) => item.stage === stage);
        if (
          !stage || !installment ||
          installment.currency.toUpperCase() !== capture.currencyCode ||
          Math.abs(installment.amount - capture.amountUsd) >= 0.01
        ) {
          res.status(409).json({ message: "Captured PayPal amount does not match this agreement installment. Payment requires reconciliation." });
          return;
        }
        if (!applyAgreementInstallmentPayment(state, agr, stage, "PAYPAL", capture.captureId)) {
          res.status(409).json({ message: "This installment is already paid or cannot be applied. Payment requires reconciliation." });
          return;
        }
        await executeAgreementPayout(state, agr);
        await saveStore(state);
        res.json({
          referenceId: capture.captureId,
          agreement: sanitizeAgreementForViewer(agr, user.role),
        });
        return;
      }
      if (capture.customId.startsWith("hack:")) {
        const [, hackathonId] = capture.customId.split(":");
        const hack = state.hackathons.find((h) => h.id === hackathonId);
        if (!hack) {
          res.status(404).json({ message: "Hackathon not found." });
          return;
        }
        if (!isHackathonSponsorOwner(user, hack)) {
          res.status(403).json({ message: "Only the sponsoring client or organization can confirm this deposit." });
          return;
        }
        if (
          hack.currency.toUpperCase() !== capture.currencyCode ||
          Math.abs(hack.prizePool - capture.amountUsd) >= 0.01
        ) {
          res.status(409).json({ message: "Captured PayPal amount does not match this hackathon funding amount. Payment requires reconciliation." });
          return;
        }
        if (!applyHackathonFunding(state, hack, "PAYPAL", capture.captureId)) {
          res.status(409).json({ message: "Hackathon funding is already recorded or cannot be applied." });
          return;
        }
        await saveStore(state);
        res.json({
          referenceId: capture.captureId,
          hackathon: sanitizeHackathonForViewer(hack, user),
        });
        return;
      }
      res.status(400).json({ message: "Unrecognized PayPal order reference." });
      return;
    }

    res.status(400).json({ message: "Unsupported payment provider." });
  });

  app.post("/api/agreements/:agreementId/deliver", async (req, res) => {
    const state = loadStore();
    const user = requireRole(req, res, state, ["FREELANCER", "ADMIN"]);
    if (!user) return;
    const agr = state.agreements.find((a) => a.id === req.params.agreementId);
    if (!agr) {
      res.status(404).json({ message: "Agreement not found" });
      return;
    }
    if (user.role !== "ADMIN" && agr.freelancerId !== user.id) {
      res.status(403).json({ message: "Only the assigned freelancer can submit delivery." });
      return;
    }
    if (agr.status !== "ACTIVE" || agr.deliveryStatus === "APPROVED") {
      res.status(400).json({ message: "Deliverables can only be submitted on active, unapproved agreements." });
      return;
    }
    const { message, artifactUrl } = req.body as {
      message?: string;
      artifactUrl?: string;
    };
    const cleanMsg = cleanText(message, 4000);
    if (!cleanMsg) {
      res.status(400).json({ message: "Delivery summary is required." });
      return;
    }
    const cleanArtifactUrl = typeof artifactUrl === "string" ? artifactUrl.trim() : "";
    if (!cleanArtifactUrl || !isSafeHttpUrl(cleanArtifactUrl)) {
      res.status(400).json({
        message: "A valid public http/https deliverable URL is required.",
      });
      return;
    }
    const submission = {
      id: `sub_${crypto.randomBytes(4).toString("hex")}`,
      version: agr.submissions.length + 1,
      message: cleanMsg,
      artifactUrl: cleanArtifactUrl,
      status: "SUBMITTED" as const,
      reviewNotes: null,
      submittedBy: agr.freelancerName,
      submittedAt: new Date().toISOString(),
      reviewedAt: null,
    };
    agr.submissions.unshift(submission);
    agr.deliveryStatus = "SUBMITTED";
    addNotification(
      state,
      `Deliverable v${submission.version} submitted`,
      `${agr.freelancerName} submitted work for ${agr.jobTitle}.`,
      "DELIVERY",
      getAgreementNotificationRecipients(state, agr)
    );
    await saveStore(state);
    res.status(201).json({ agreement: sanitizeAgreementForViewer(agr, user.role) });
  });

  app.post("/api/agreements/:agreementId/review", async (req, res) => {
    const state = loadStore();
    const user = requireRole(req, res, state, ["COMPANY", "INDIVIDUAL_CLIENT", "ADMIN"]);
    if (!user) return;
    const agr = state.agreements.find((a) => a.id === req.params.agreementId);
    if (!agr) {
      res.status(404).json({ message: "Agreement not found" });
      return;
    }
    if (!isAgreementClientOwner(user, agr)) {
      res.status(403).json({ message: "Only the hiring party can review deliverables." });
      return;
    }
    if (agr.status !== "ACTIVE" || agr.deliveryStatus !== "SUBMITTED") {
      res.status(400).json({ message: "A pending submitted deliverable is required for review." });
      return;
    }
    const { decision, reviewNotes } = req.body as {
      decision: "APPROVED" | "REVISION_REQUESTED";
      reviewNotes?: string;
    };
    if (decision !== "APPROVED" && decision !== "REVISION_REQUESTED") {
      res.status(400).json({ message: "Invalid review decision." });
      return;
    }
    const latest = agr.submissions[0];
    if (latest) {
      latest.status = decision;
      latest.reviewNotes = cleanText(reviewNotes, 2000) || null;
      latest.reviewedAt = new Date().toISOString();
    }
    agr.deliveryStatus = decision;
    if (decision === "APPROVED") {
      // This dispatches only when all client funding is captured and the
      // latest submission is explicitly approved; otherwise funds stay held.
      await executeAgreementPayout(state, agr);
    }
    addNotification(
      state,
      decision === "APPROVED" ? "Deliverable approved" : "Revision requested",
      `${agr.ownerName} marked ${agr.jobTitle} as ${decision.toLowerCase().replace("_", " ")}.`,
      "DELIVERY",
      getAgreementNotificationRecipients(state, agr)
    );
    await saveStore(state);
    res.json({ agreement: sanitizeAgreementForViewer(agr, user.role) });
  });

  // Disputes & Refunds
  app.post("/api/agreements/:agreementId/disputes", async (req, res) => {
    const state = loadStore();
    const user = requireRole(req, res, state);
    if (!user) return;
    const agr = state.agreements.find((a) => a.id === req.params.agreementId);
    if (!agr) {
      res.status(404).json({ message: "Agreement not found" });
      return;
    }
    const isParticipant =
      user.role === "ADMIN" ||
      agr.freelancerId === user.id ||
      isAgreementClientOwner(user, agr);
    if (!isParticipant) {
      res.status(403).json({ message: "Only agreement participants can open a dispute." });
      return;
    }
    if (agr.status === "DISPUTED" || agr.status === "REFUNDED" || agr.status === "COMPLETED") {
      res.status(400).json({ message: "A dispute cannot be opened on an already disputed, refunded, or completed agreement." });
      return;
    }
    const { reason, requestedAction, evidenceUrl } = req.body as {
      reason?: string;
      requestedAction?: "REFUND" | "RELEASE_PAYOUT" | "PARTIAL_SPLIT";
      evidenceUrl?: string;
    };
    const cleanReason = cleanText(reason, 3000);
    if (!cleanReason) {
      res.status(400).json({ message: "Please describe the dispute or refund reason." });
      return;
    }
    const cleanReasonText = cleanReason;
    if (evidenceUrl?.trim() && !isSafeHttpUrl(evidenceUrl)) {
      res.status(400).json({ message: "Evidence URL must be a valid public http/https link." });
      return;
    }
    const paidSum = agr.installments
      .filter((i) => i.paidAt)
      .reduce((sum, i) => sum + i.amount, 0);

    const dispute: PaymentDispute = {
      id: `disp_${crypto.randomBytes(3).toString("hex")}`,
      agreementId: agr.id,
      jobTitle: agr.jobTitle,
      openedByName: `${user.firstName} ${user.lastName}`,
      openedByRole: user.role,
      reason: cleanReasonText,
      requestedAction: requestedAction || "PARTIAL_SPLIT",
      amountInDispute: paidSum || agr.totalAmount,
      currency: agr.currency,
      status: "OPEN",
      resolutionNotes: null,
      messages: [
        {
          id: `msg_${crypto.randomBytes(3).toString("hex")}`,
          senderName: `${user.firstName} ${user.lastName}`,
          senderRole: user.role,
          message: cleanReasonText,
          evidenceUrl: evidenceUrl?.trim() || undefined,
          createdAt: new Date().toISOString(),
        },
      ],
      createdAt: new Date().toISOString(),
      resolvedAt: null,
    };

    state.disputes.unshift(dispute);
    agr.status = "DISPUTED";
    addNotification(
      state,
      "Payment dispute opened",
      `${dispute.openedByName} opened a dispute on ${agr.jobTitle}.`,
      "DISPUTE",
      getAgreementNotificationRecipients(state, agr)
    );
    await saveStore(state);
    res.status(201).json({ dispute });
  });

  app.post("/api/admin/disputes/:disputeId/message", async (req, res) => {
    const state = loadStore();
    const sender = requireRole(req, res, state, ["ADMIN"]);
    if (!sender) return;
    const disp = state.disputes.find((d) => d.id === req.params.disputeId);
    if (!disp) {
      res.status(404).json({ message: "Dispute not found" });
      return;
    }
    const { message, evidenceUrl } = req.body as {
      message?: string;
      evidenceUrl?: string;
    };
    const cleanMsg = cleanText(message, 3000);
    if (!cleanMsg) {
      res.status(400).json({ message: "Message cannot be empty." });
      return;
    }
    if (evidenceUrl?.trim() && !isSafeHttpUrl(evidenceUrl)) {
      res.status(400).json({ message: "Evidence URL must be a valid public http/https link." });
      return;
    }
    disp.messages.push({
      id: `msg_${crypto.randomBytes(3).toString("hex")}`,
      senderName: `${sender.firstName} ${sender.lastName}`,
      senderRole: sender.role,
      message: cleanMsg,
      evidenceUrl: evidenceUrl?.trim() || undefined,
      createdAt: new Date().toISOString(),
    });
    if (disp.status === "OPEN") {
      disp.status = "UNDER_REVIEW";
    }
    await saveStore(state);
    res.status(201).json({ dispute: disp });
  });

  app.post("/api/admin/disputes/:disputeId/resolve", async (req, res) => {
    const state = loadStore();
    if (!requireRole(req, res, state, ["ADMIN"])) return;
    const disp = state.disputes.find((d) => d.id === req.params.disputeId);
    if (!disp) {
      res.status(404).json({ message: "Dispute not found" });
      return;
    }
    if (disp.status !== "OPEN" && disp.status !== "UNDER_REVIEW") {
      res.status(400).json({ message: "Dispute has already been resolved." });
      return;
    }
    const { decision, resolutionNotes } = req.body as {
      decision?: "RESOLVED_RELEASE" | "RESOLVED_REFUND" | "REJECTED";
      resolutionNotes?: string;
    };
    if (
      decision !== "RESOLVED_RELEASE" &&
      decision !== "RESOLVED_REFUND" &&
      decision !== "REJECTED"
    ) {
      res.status(400).json({ message: "Invalid dispute decision." });
      return;
    }
    const now = new Date().toISOString();
    disp.status = decision;
    disp.resolutionNotes = cleanText(resolutionNotes, 2000) || "Resolved by ZENTRIX Operations.";
    disp.resolvedAt = now;

    const agr = state.agreements.find((a) => a.id === disp.agreementId);
    if (agr) {
      if (decision === "RESOLVED_REFUND") {
        agr.status = "REFUNDED";
        agr.payoutStatus = "NOT_READY";
        let refundedTotal = 0;
        agr.installments.forEach((i) => {
          if (i.paidAt) {
            i.status = "REFUNDED";
            refundedTotal += i.amount;
          }
        });
        state.webhookEvents.unshift({
          id: `wh_${crypto.randomBytes(3).toString("hex")}`,
          provider:
            agr.installments.find((i) => i.provider)?.provider ?? "PAYPAL",
          eventType: "charge.refunded",
          agreementId: agr.id,
          referenceId: `re_${crypto.randomBytes(4).toString("hex")}`,
          amount: refundedTotal || disp.amountInDispute,
          currency: agr.currency,
          status: "PROCESSED",
          receivedAt: now,
        });
      } else if (decision === "RESOLVED_RELEASE") {
        // Resolving a dispute does not replace the hiring party's explicit
        // approval of the latest project submission. Keep escrow held unless
        // the normal payout gate independently confirms that approval.
        agr.status = "ACTIVE";
        await executeAgreementPayout(state, agr);
      } else {
        agr.status = "ACTIVE";
      }
    }

    addNotification(
      state,
      `Dispute ${decision.replaceAll("_", " ").toLowerCase()}`,
      `Admin resolved dispute on ${disp.jobTitle}.`,
      "DISPUTE",
      agr ? getAgreementNotificationRecipients(state, agr) : []
    );
    await saveStore(state);
    res.json({ dispute: disp, agreement: agr });
  });

  // Admin Operations: Payout Retries, Settings, Verifications, Users
  app.post("/api/admin/agreements/:agreementId/retry-payout", async (req, res) => {
    const state = loadStore();
    if (!requireRole(req, res, state, ["ADMIN"])) return;
    const agr = state.agreements.find((a) => a.id === req.params.agreementId);
    if (!agr) {
      res.status(404).json({ message: "Agreement not found" });
      return;
    }
    if (agr.status === "DISPUTED" || agr.status === "REFUNDED") {
      res.status(400).json({ message: "Disputed or refunded agreements cannot have payouts retried." });
      return;
    }
    if (
      agr.deliveryStatus !== "APPROVED" ||
      agr.submissions[0]?.status !== "APPROVED" ||
      !agr.installments.length ||
      !agr.installments.every((i) => i.paidAt !== null)
    ) {
      res.status(400).json({
        message: "Payout retry is allowed only after all client payments are captured and the latest project submission is approved.",
      });
      return;
    }
    if (agr.payoutStatus === "DISPATCHED") {
      res.status(400).json({ message: "Payout has already been confirmed by the provider." });
      return;
    }
    if (agr.payoutStatus === "PENDING") {
      res.status(409).json({ message: "Payout request is already submitted and is awaiting provider confirmation. Do not submit it again." });
      return;
    }
    const payoutDest = state.payoutAccounts.find(
      (p) => p.userId === agr.freelancerId && p.payoutsEnabled
    );
    if (!payoutDest) {
      res
        .status(400)
        .json({ message: "Freelancer has no enabled payout destination yet." });
      return;
    }

    const dispatched = await executeAgreementPayout(state, agr);
    await saveStore(state);
    if (!dispatched) {
      res.status(502).json({
        message: "Gateway payout transfer could not complete and remains queued for retry.",
      });
      return;
    }
    res.json({ agreement: agr });
  });

  app.post("/api/admin/hackathons/:hackathonId/retry-payout", async (req, res) => {
    const state = loadStore();
    const adminUser = requireRole(req, res, state, ["ADMIN"]);
    if (!adminUser) return;
    const hack = state.hackathons.find((h) => h.id === req.params.hackathonId);
    if (!hack) {
      res.status(404).json({ message: "Hackathon not found" });
      return;
    }
    if (!hack.judgedAt) {
      res.status(400).json({ message: "Hackathon judging criteria must be finalized first." });
      return;
    }
    if (hack.sponsorEscrowStatus === "WINNERS_PAID") {
      res.status(400).json({ message: "Winner payouts have already been dispatched." });
      return;
    }
    const dispatched = await executeHackathonWinnerPayouts(state, hack, true);
    if (!dispatched) {
      await saveStore(state);
      res.status(400).json({
        message:
          "One or more winners still need an enabled , PayPal, or Payoneer payout destination.",
      });
      return;
    }
    await saveStore(state);
    res.json({ hackathon: sanitizeHackathonForViewer(hack, adminUser) });
  });

  app.patch("/api/admin/settings", async (req, res) => {
    const state = loadStore();
    if (!requireRole(req, res, state, ["ADMIN"])) return;
    const body = req.body as {
      automaticPayoutsEnabled?: unknown;
      paypalMode?: unknown;
      payoneerMode?: unknown;
      platformCommissionRate?: unknown;
    };

    if (
      body.paypalMode !== undefined &&
      body.paypalMode !== "SANDBOX" &&
      body.paypalMode !== "LIVE"
    ) {
      res.status(400).json({ message: "Invalid PayPal gateway mode." });
      return;
    }
    if (
      body.payoneerMode !== undefined &&
      body.payoneerMode !== "SANDBOX" &&
      body.payoneerMode !== "LIVE"
    ) {
      res.status(400).json({ message: "Invalid Payoneer gateway mode." });
      return;
    }
    if (body.platformCommissionRate !== undefined) {
      const rate = Number(body.platformCommissionRate);
      if (rate !== 40) {
        res.status(400).json({
          message: "The ZENTRIX platform commission is fixed at 40%; freelancer earnings are 60%.",
        });
        return;
      }
      state.platformSettings.platformCommissionRate = 40;
    }
    if (body.automaticPayoutsEnabled !== undefined) {
      state.platformSettings.automaticPayoutsEnabled = Boolean(
        body.automaticPayoutsEnabled
      );
    }
    if (body.paypalMode !== undefined) {
      state.platformSettings.paypalMode = body.paypalMode;
    }
    if (body.payoneerMode !== undefined) {
      state.platformSettings.payoneerMode = body.payoneerMode;
    }

    await saveStore(state);
    res.json({ platformSettings: state.platformSettings });
  });

  app.patch("/api/admin/organizations/:orgId/verification", async (req, res) => {
    const state = loadStore();
    if (!requireRole(req, res, state, ["ADMIN"])) return;
    const org = state.companies.find((c) => c.id === req.params.orgId);
    if (!org) {
      res.status(404).json({ message: "Organization not found" });
      return;
    }
    const status = req.body?.verificationStatus;
    if (status !== "VERIFIED" && status !== "PENDING" && status !== "REVOKED") {
      res.status(400).json({ message: "Invalid organization verification status." });
      return;
    }
    org.verificationStatus = status;
    org.verified = status === "VERIFIED";
    state.jobs.forEach((j) => {
      if (j.organizationId === org.id) {
        j.organizationVerified = org.verified;
      }
    });
    addNotification(
      state,
      `Organization ${status.toLowerCase()}`,
      `${org.name} verification status updated to ${status}.`,
      "SYSTEM",
      state.users.filter((account) => account.organizationId === org.id).map((account) => account.id)
    );
    await saveStore(state);
    res.json({ company: org });
  });

  app.patch("/api/admin/skills/:skillId/verify", async (req, res) => {
    const state = loadStore();
    if (!requireRole(req, res, state, ["ADMIN"])) return;
    ensureUserMaps(state);
    let skill = state.freelancerProfile.skills.find(
      (s) => s.id === req.params.skillId
    );
    if (!skill) {
      for (const prof of Object.values(state.freelancerProfiles ?? {})) {
        const match = prof.skills.find((s) => s.id === req.params.skillId);
        if (match) {
          skill = match;
          break;
        }
      }
    }
    if (!skill) {
      res.status(404).json({ message: "Skill not found" });
      return;
    }
    skill.verified = Boolean(req.body?.verified);
    await saveStore(state);
    res.json({ skill });
  });

  app.patch("/api/admin/users/:userId/status", async (req, res) => {
    const state = loadStore();
    if (!requireRole(req, res, state, ["ADMIN"])) return;
    const user = state.users.find((u) => u.id === req.params.userId);
    if (!user) {
      res.status(404).json({ message: "User not found" });
      return;
    }
    if (user.role === "ADMIN") {
      res.status(400).json({ message: "Cannot suspend an administrator account." });
      return;
    }
    const nextStatus = req.body?.status;
    if (nextStatus !== "ACTIVE" && nextStatus !== "SUSPENDED") {
      res.status(400).json({ message: "Invalid user status." });
      return;
    }
    user.status = nextStatus;
    if (nextStatus === "SUSPENDED") {
      await bumpTokenVersion(user.id);
    }
    await saveStore(state);
    res.json({ user });
  });

  // Freelancer profile, skills, portfolio & payout accounts
  app.put("/api/freelancer/profile", async (req, res) => {
    const state = loadStore();
    const freelancer = requireRole(req, res, state, ["FREELANCER"]);
    if (!freelancer) return;
    const profile = getFreelancerProfile(state, freelancer.id);
    const { headline, bio, location, hourlyRate, availability, githubHandle, websiteUrl, avatarUrl } =
      req.body as Record<string, string | number | undefined>;
    if (websiteUrl && String(websiteUrl).trim() && !isSafeHttpUrl(String(websiteUrl))) {
      res.status(400).json({ message: "Website URL must use a public http/https address." });
      return;
    }
    if (
      avatarUrl &&
      String(avatarUrl).trim() &&
      (!String(avatarUrl).trim().toLowerCase().startsWith("https://") ||
        !isSafeHttpUrl(String(avatarUrl)))
    ) {
      res.status(400).json({ message: "Profile photo URL must use a public HTTPS address." });
      return;
    }
    let nextRate = profile.hourlyRate;
    if (hourlyRate !== undefined) {
      const parsed = Number(hourlyRate);
      if (!Number.isFinite(parsed) || parsed < 10 || parsed > 2000) {
        res.status(400).json({ message: "Hourly rate must be between $10 and $2,000 USD." });
        return;
      }
      nextRate = Math.round(parsed);
    }
    const updated: FreelancerProfile = {
      ...profile,
      headline:
        typeof headline === "string"
          ? cleanText(headline, 160)
          : profile.headline,
      bio:
        typeof bio === "string"
          ? cleanText(bio, 4000)
          : profile.bio,
      location:
        typeof location === "string"
          ? cleanText(location, 120)
          : profile.location,
      hourlyRate: nextRate,
      availability:
        availability === "AVAILABLE" || availability === "LIMITED" || availability === "BOOKED"
          ? availability
          : profile.availability,
      githubHandle:
        typeof githubHandle === "string"
          ? cleanText(githubHandle, 60)
          : profile.githubHandle,
      websiteUrl:
        typeof websiteUrl === "string"
          ? websiteUrl.trim().slice(0, 2048)
          : profile.websiteUrl,
    };
    state.freelancerProfiles![freelancer.id] = updated;
    if (freelancer.id === state.freelancerProfile.userId) {
      state.freelancerProfile = updated;
    }
    const account = state.users.find((user) => user.id === freelancer.id);
    if (account && typeof avatarUrl === "string") {
      account.avatarUrl = avatarUrl.trim() || undefined;
    }
    await saveStore(state);
    res.json({ profile: updated });
  });

  app.post("/api/freelancer/skills", async (req, res) => {
    const state = loadStore();
    const freelancer = requireRole(req, res, state, ["FREELANCER"]);
    if (!freelancer) return;
    const profile = getFreelancerProfile(state, freelancer.id);
    const { name, proficiency, yearsExperience } = req.body as {
      name?: string;
      proficiency?: "INTERMEDIATE" | "ADVANCED" | "EXPERT";
      yearsExperience?: number;
    };
    const cleanName = cleanText(name, 80);
    if (!cleanName) {
      res.status(400).json({ message: "Skill name is required." });
      return;
    }
    const yearsNum = yearsExperience !== undefined ? Number(yearsExperience) : 3;
    if (!Number.isFinite(yearsNum) || yearsNum < 0 || yearsNum > 60) {
      res.status(400).json({ message: "Years of experience must be between 0 and 60." });
      return;
    }
    const skill = {
      id: `sk_${crypto.randomBytes(3).toString("hex")}`,
      name: cleanName,
      proficiency:
        proficiency === "INTERMEDIATE" || proficiency === "ADVANCED" || proficiency === "EXPERT"
          ? proficiency
          : "ADVANCED",
      yearsExperience: Math.round(yearsNum),
      verified: false,
    };
    profile.skills.push(skill);
    await saveStore(state);
    res.status(201).json({ skill, skills: profile.skills });
  });

  app.delete("/api/freelancer/skills/:skillId", async (req, res) => {
    const state = loadStore();
    const freelancer = requireRole(req, res, state, ["FREELANCER"]);
    if (!freelancer) return;
    const profile = getFreelancerProfile(state, freelancer.id);
    profile.skills = profile.skills.filter(
      (s) => s.id !== req.params.skillId
    );
    await saveStore(state);
    res.json({ skills: profile.skills });
  });

  app.post("/api/freelancer/portfolio", async (req, res) => {
    const state = loadStore();
    const freelancer = requireRole(req, res, state, ["FREELANCER"]);
    if (!freelancer) return;
    const profile = getFreelancerProfile(state, freelancer.id);
    const { title, summary, role, discipline, stack, repositoryUrl, liveUrl, coverImageUrl, metrics } =
      req.body as {
        title?: string;
        summary?: string;
        role?: string;
        discipline?: string;
        stack?: string | string[];
        repositoryUrl?: string;
        liveUrl?: string;
        coverImageUrl?: string;
        metrics?: string;
      };
    const cleanTitle = cleanText(title, 180);
    const cleanSummary = cleanText(summary, 3000);
    if (!cleanTitle || !cleanSummary) {
      res.status(400).json({ message: "Title and summary are required." });
      return;
    }
    if (repositoryUrl?.trim() && !isSafeHttpUrl(repositoryUrl)) {
      res.status(400).json({ message: "Repository URL must be a valid public http/https link." });
      return;
    }
    if (liveUrl?.trim() && !isSafeHttpUrl(liveUrl)) {
      res.status(400).json({ message: "Live URL must be a valid public http/https link." });
      return;
    }
    if (coverImageUrl?.trim() && !isSafeHttpUrl(coverImageUrl)) {
      res.status(400).json({ message: "Project cover image must be a valid public http/https link." });
      return;
    }
    const rawStack = Array.isArray(stack)
      ? stack
      : String(stack || "TypeScript, React").split(",");
    const cleanedStack = rawStack
      .map((s) => cleanText(String(s), 40))
      .filter(Boolean)
      .slice(0, 12);

    const item = {
      id: `port_${crypto.randomBytes(4).toString("hex")}`,
      title: cleanTitle,
      summary: cleanSummary,
      coverImageUrl: coverImageUrl?.trim() || undefined,
      role: cleanText(role, 80) || "Lead Engineer",
      discipline: cleanText(discipline, 80) || "Full-Stack Engineering",
      stack: cleanedStack.length > 0 ? cleanedStack : ["TypeScript"],
      repositoryUrl: repositoryUrl?.trim() || undefined,
      liveUrl: liveUrl?.trim() || undefined,
      metrics: cleanText(metrics, 240) || undefined,
      stars: 1,
      authorName: `${freelancer.firstName} ${freelancer.lastName}`,
      authorHeadline: profile.headline || "Independent Specialist",
      authorAvatar: freelancer.avatarUrl,
      featured: false,
      createdAt: new Date().toISOString(),
    };
    profile.portfolio.unshift(item);
    await saveStore(state);
    res.status(201).json({ item, portfolio: profile.portfolio });
  });

  app.delete("/api/freelancer/portfolio/:itemId", async (req, res) => {
    const state = loadStore();
    const freelancer = requireRole(req, res, state, ["FREELANCER"]);
    if (!freelancer) return;
    const profile = getFreelancerProfile(state, freelancer.id);
    profile.portfolio = profile.portfolio.filter(
      (p) => p.id !== req.params.itemId
    );
    await saveStore(state);
    res.json({ portfolio: profile.portfolio });
  });

  app.post("/api/payout-accounts", async (req, res) => {
    const state = loadStore();
    const freelancer = requireRole(req, res, state, ["FREELANCER"]);
    if (!freelancer) return;
    const { provider, country, currency, recipientEmail } = req.body as {
      provider: PaymentProvider;
      country?: string;
      currency?: string;
      recipientEmail?: string;
    };
    if (provider !== "PAYONEER") {
      res.status(400).json({ message: "Unsupported payout provider." });
      return;
    }
    const cleanCountry = (country || "US").trim().toUpperCase();
    const cleanCurrency = (currency || "USD").trim().toUpperCase();
    if (!/^[A-Z]{2}$/.test(cleanCountry)) {
      res.status(400).json({ message: "Country code must be a valid 2-letter ISO code." });
      return;
    }
    if (!/^[A-Z]{3}$/.test(cleanCurrency)) {
      res.status(400).json({ message: "Currency must be a valid 3-letter ISO code." });
      return;
    }
    const cleanRecipientEmail =
      typeof recipientEmail === "string" && recipientEmail.trim()
        ? recipientEmail.trim().toLowerCase()
        : freelancer.email;
    if (!isValidEmail(cleanRecipientEmail)) {
      res.status(400).json({
        message: "A valid Payoneer recipient email is required.",
      });
      return;
    }
    const label = `Payoneer (${cleanRecipientEmail} · ${cleanCurrency})`;

    const existing = state.payoutAccounts.find(
      (p) => p.provider === provider && p.userId === freelancer.id
    );

    let onboardingUrl: string | undefined;
    let payoneerPayeeId = existing?.payoneerPayeeId || `zen_payo_${freelancer.id}`;
    let payoutsEnabled = true;

    if (provider === "PAYONEER" && payoneerPayeeId) {
      if (isPayoneerConfigured()) {
        try {
          const baseUrl = resolveAppBaseUrl(req);
          const onboarding = await createOrResumePayoneerPayeeOnboarding({
            payeeId: payoneerPayeeId,
            email: cleanRecipientEmail,
            country: cleanCountry,
            returnUrl: `${baseUrl}/settings/payouts?connect=success`,
            settingMode: state.platformSettings.payoneerMode,
          });
          payoneerPayeeId = onboarding.payeeId;
          payoutsEnabled = onboarding.payoutsEnabled;
          onboardingUrl = onboarding.onboardingUrl;
        } catch (err) {
          res.status(400).json({
            message:
              err instanceof Error
                ? err.message
                : "Could not initialize Payoneer payee onboarding.",
          });
          return;
        }
      } else if ((state.platformSettings.payoneerMode ?? "LIVE") === "LIVE") {
        res.status(503).json({
          message:
            "Payoneer live payee onboarding requires PAYONEER_CLIENT_ID, PAYONEER_CLIENT_SECRET, and PAYONEER_PROGRAM_ID in AI Studio Secrets.",
        });
        return;
      }
    }

    if (existing) {
      existing.recipientLabel = label;
      existing.country = cleanCountry;
      existing.currency = cleanCurrency;
      existing.payoutsEnabled = payoutsEnabled;
      existing.status = payoutsEnabled ? "ENABLED" : "PENDING";
      if (provider === "PAYONEER") {
        existing.payoneerPayeeId = payoneerPayeeId;
        existing.payoneerEmail = cleanRecipientEmail;
      }
    } else {
      state.payoutAccounts.push({
        id: `pay_${crypto.randomBytes(3).toString("hex")}`,
        userId: freelancer.id,
        provider: "PAYONEER",
        status: payoutsEnabled ? "ENABLED" : "PENDING",
        recipientLabel: label,
        country: cleanCountry,
        currency: cleanCurrency,
        payoutsEnabled,
        connectedAt: new Date().toISOString(),
        payoneerPayeeId: provider === "PAYONEER" ? payoneerPayeeId : undefined,
        payoneerEmail: provider === "PAYONEER" ? cleanRecipientEmail : undefined,
      });
    }

    if (payoutsEnabled) {
      for (const agr of state.agreements) {
        if (
          agr.freelancerId === freelancer.id &&
          (agr.payoutStatus === "HELD_NO_DESTINATION" || agr.payoutStatus === "FAILED")
        ) {
          await executeAgreementPayout(state, agr);
        }
      }
      for (const hack of state.hackathons) {
        if (
          hack.sponsorEscrowStatus === "PAYOUT_HELD" &&
          hack.entries.some((e) => e.participantUserId === freelancer.id)
        ) {
          await executeHackathonWinnerPayouts(state, hack);
        }
      }
    }

    await saveStore(state);
    res.json({
      onboardingUrl,
      payoutAccounts: state.payoutAccounts.filter((p) => p.userId === freelancer.id),
    });
  });

  app.post("/api/payout-accounts/sync", async (req, res) => {
    const state = loadStore();
    const freelancer = requireRole(req, res, state, ["FREELANCER"]);
    if (!freelancer) return;

    const myAccounts = state.payoutAccounts.filter((p) => p.userId === freelancer.id);
    for (const acc of myAccounts) {
      if (acc.provider === "PAYONEER" && acc.payoneerPayeeId && isPayoneerConfigured()) {
        try {
          const ready = await checkPayoneerPayeeReady({ payeeId: acc.payoneerPayeeId, settingMode: state.platformSettings.payoneerMode });
          acc.payoutsEnabled = ready;
          acc.status = ready ? "ENABLED" : "PENDING";
        } catch {
          // Preserve current status if Payoneer retrieval is temporarily unavailable
        }
      }
    }

    if (myAccounts.some((acc) => acc.payoutsEnabled)) {
      for (const agr of state.agreements) {
        if (
          agr.freelancerId === freelancer.id &&
          (agr.payoutStatus === "HELD_NO_DESTINATION" || agr.payoutStatus === "FAILED")
        ) {
          await executeAgreementPayout(state, agr);
        }
      }
      for (const hack of state.hackathons) {
        if (
          hack.sponsorEscrowStatus === "PAYOUT_HELD" &&
          hack.entries.some((e) => e.participantUserId === freelancer.id)
        ) {
          await executeHackathonWinnerPayouts(state, hack);
        }
      }
    }

    await saveStore(state);
    res.json({ payoutAccounts: myAccounts });
  });

  // Community: Company Reviews & Repository Starring
  app.post("/api/companies/:companyId/reviews", async (req, res) => {
    const state = loadStore();
    const user = requireRole(req, res, state, ["FREELANCER"]);
    if (!user) return;
    const company = state.companies.find((c) => c.id === req.params.companyId);
    if (!company) {
      res.status(404).json({ message: "Organization not found" });
      return;
    }
    const completedAgreement = state.agreements.find(
      (agreement) =>
        agreement.freelancerId === user.id &&
        agreement.organizationId === company.id &&
        agreement.status === "COMPLETED" &&
        agreement.deliveryStatus === "APPROVED" &&
        agreement.payoutStatus === "DISPATCHED"
    );
    if (!completedAgreement) {
      res.status(403).json({
        message: "Only freelancers with a completed, approved project can review this organization.",
      });
      return;
    }
    if (
      company.reviews.some(
        (review) => review.agreementId === completedAgreement.id
      )
    ) {
      res.status(409).json({ message: "A review has already been submitted for this engagement." });
      return;
    }
    const { rating, projectTitle, comment } = req.body as {
      rating?: number;
      projectTitle?: string;
      comment?: string;
    };
    const cleanComment = cleanText(comment, 2000);
    if (!cleanComment) {
      res.status(400).json({ message: "Review comment is required." });
      return;
    }
    const parsedRating = rating !== undefined ? Number(rating) : 5;
    if (!Number.isFinite(parsedRating) || parsedRating < 1 || parsedRating > 5) {
      res.status(400).json({ message: "Rating must be between 1 and 5." });
      return;
    }
    const review = {
      id: `rev_${crypto.randomBytes(3).toString("hex")}`,
      reviewerName: `${user.firstName} ${user.lastName}`,
      reviewerRole: getFreelancerProfile(state, user.id).headline || "Freelancer",
      reviewerUserId: user.id,
      agreementId: completedAgreement.id,
      rating: Math.round(parsedRating * 10) / 10,
      projectTitle: cleanText(projectTitle, 140) || completedAgreement.jobTitle,
      comment: cleanComment,
      createdAt: new Date().toISOString(),
    };
    company.reviews.unshift(review);
    await saveStore(state);
    res.status(201).json({ review, company });
  });

  app.post("/api/portfolio/:itemId/star", async (req, res) => {
    const state = loadStore();
    if (!requireRole(req, res, state)) return;
    const item = findPortfolioItem(state, req.params.itemId);
    if (!item) {
      res.status(404).json({ message: "Repository not found" });
      return;
    }
    item.stars += 1;
    await saveStore(state);
    res.json({ item });
  });

  app.patch("/api/admin/portfolio/:itemId/visibility", async (req, res) => {
    const state = loadStore();
    const admin = requireRole(req, res, state, ["ADMIN"]);
    if (!admin) return;
    const item = findPortfolioItem(state, req.params.itemId);
    if (!item) {
      res.status(404).json({ message: "Repository not found" });
      return;
    }
    if (typeof req.body?.publiclyVisible !== "boolean") {
      res.status(400).json({ message: "publiclyVisible must be a boolean." });
      return;
    }
    item.publiclyVisible = req.body.publiclyVisible;
    await saveStore(state);
    res.json({ item });
  });

  // Sponsored Hackathons: Creation, Sponsor-to-ZENTRIX Escrow, Judging & Automated 40% Commission Winner Payouts
  app.post("/api/hackathons", async (req, res) => {
    const state = loadStore();
    const user = requireRole(req, res, state, ["COMPANY", "INDIVIDUAL_CLIENT", "ADMIN"]);
    if (!user) return;
    if (user.role === "COMPANY") {
      const sponsorOrganization = state.companies.find(
        (company) => company.id === user.organizationId
      );
      if (
        !sponsorOrganization?.verified ||
        sponsorOrganization.verificationStatus !== "VERIFIED"
      ) {
        res.status(403).json({
          message: "Only verified organizations can create public sponsored hackathons.",
        });
        return;
      }
    }
    const {
      title,
      track,
      prizePool,
      format,
      startDate,
      endDate,
      summary,
      deliverableRequirements,
      judgingCriteria,
    } = req.body as {
      title?: string;
      track?: string;
      prizePool?: number;
      format?: "REMOTE" | "HYBRID";
      startDate?: string;
      endDate?: string;
      summary?: string;
      deliverableRequirements?: string[];
      judgingCriteria?: { id?: string; label: string; weightPercentage: number }[];
    };

    const cleanTitle = cleanText(title, 180);
    const cleanSummary = cleanText(summary, 4000);
    if (!cleanTitle || !cleanSummary) {
      res.status(400).json({ message: "Hackathon title and summary are required." });
      return;
    }
    const rawPrize = prizePool !== undefined ? Number(prizePool) : 5000;
    if (!Number.isFinite(rawPrize) || rawPrize < 500 || rawPrize > 10_000_000) {
      res.status(400).json({
        message: "Prize pool must be a valid amount between $500 and $10,000,000 USD.",
      });
      return;
    }
    const totalPrize = Math.round(rawPrize);
    if (format !== undefined && format !== "REMOTE" && format !== "HYBRID") {
      res.status(400).json({ message: "Hackathon format must be REMOTE or HYBRID." });
      return;
    }
    const rawStartDate = cleanText(startDate, 32) || new Date().toISOString().slice(0, 10);
    const rawEndDate =
      cleanText(endDate, 32) ||
      new Date(Date.now() + 14 * 86400_000).toISOString().slice(0, 10);
    const parsedStartDate = new Date(rawStartDate);
    const parsedEndDate = new Date(rawEndDate);
    if (
      !Number.isFinite(parsedStartDate.getTime()) ||
      !Number.isFinite(parsedEndDate.getTime()) ||
      parsedEndDate.getTime() < parsedStartDate.getTime()
    ) {
      res.status(400).json({ message: "Provide valid hackathon dates with the end date on or after the start date." });
      return;
    }
    const normalizedStartDate = parsedStartDate.toISOString().slice(0, 10);
    const normalizedEndDate = parsedEndDate.toISOString().slice(0, 10);
    const commissionPct = 40;
    const commissionAmt = Math.round((totalPrize * commissionPct) / 100);
    const netPool = totalPrize - commissionAmt;

    let criteria: { id: string; label: string; weightPercentage: number }[];
    if (Array.isArray(judgingCriteria) && judgingCriteria.length > 0) {
      if (judgingCriteria.length > 10) {
        res.status(400).json({ message: "Specify up to 10 judging criteria." });
        return;
      }
      criteria = [];
      for (let idx = 0; idx < judgingCriteria.length; idx += 1) {
        const c = judgingCriteria[idx];
        const w = Number(c?.weightPercentage);
        if (!Number.isFinite(w) || w < 1 || w > 100) {
          res.status(400).json({ message: "Each judging criterion weight must be between 1% and 100%." });
          return;
        }
        criteria.push({
          id: cleanText(c?.id, 40) || `crit_${idx + 1}`,
          label: cleanText(c?.label, 120) || `Criterion ${idx + 1}`,
          weightPercentage: Math.round(w),
        });
      }
    } else {
      criteria = [
        { id: "crit_arch", label: "Technical Architecture & Reliability", weightPercentage: 40 },
        { id: "crit_prod", label: "Production Readiness & Security", weightPercentage: 35 },
        { id: "crit_ux", label: "Developer & User Experience", weightPercentage: 25 },
      ];
    }

    const criterionIds = new Set(criteria.map((criterion) => criterion.id));
    if (criterionIds.size !== criteria.length) {
      res.status(400).json({ message: "Judging criterion IDs must be unique." });
      return;
    }
    const weightSum = criteria.reduce((sum, c) => sum + c.weightPercentage, 0);
    if (weightSum !== 100) {
      res.status(400).json({
        message: `Judging criteria weights must sum to 100% (currently ${weightSum}%).`,
      });
      return;
    }

    let org: CompanyOrganization | undefined;
    if (user.role === "COMPANY") {
      if (!user.organizationId) {
        res.status(403).json({
          message: "Company account requires an associated organization to sponsor a hackathon.",
        });
        return;
      }
      org = state.companies.find((c) => c.id === user.organizationId);
      if (!org) {
        res.status(403).json({ message: "Associated sponsor organization not found." });
        return;
      }
    }

    const cleanedReqs = Array.isArray(deliverableRequirements)
      ? deliverableRequirements.map((r) => cleanText(String(r), 160)).filter(Boolean).slice(0, 10)
      : [];

    const newHack: HackathonEvent = {
      id: `hack_${crypto.randomBytes(3).toString("hex")}`,
      title: cleanTitle,
      organizer: org?.name || user.organizationName || (user.firstName + " " + user.lastName).trim() || "ZENTRIX Partner Sponsor",
      sponsorOrganizationId: org?.id,
      sponsorUserId: user.role === "INDIVIDUAL_CLIENT" ? user.id : undefined,
      track: cleanText(track, 80) || "Applied Engineering",
      status: "ACTIVE",
      prizePool: totalPrize,
      currency: "USD",
      format: format === "HYBRID" ? "HYBRID" : "REMOTE",
      startDate: normalizedStartDate,
      endDate: normalizedEndDate,
      summary: cleanSummary,
      deliverableRequirements:
        cleanedReqs.length > 0
          ? cleanedReqs
          : ["Public source repository", "Architecture README", "Live demo URL"],
      participantsCount: 0,
      sponsorEscrowStatus: "UNFUNDED",
      platformCommissionPercentage: commissionPct,
      platformCommissionAmount: commissionAmt,
      netWinnerPool: netPool,
      reconciledProcessingFee: 0,
      judgingCriteria: criteria,
      entries: [],
      judgedAt: null,
      winnersPaidAt: null,
      registeredByCurrentUser: null,
      registrations: {},
    };

    state.hackathons.unshift(newHack);
    addNotification(
      state,
      "Sponsored hackathon published",
      `${newHack.organizer} launched ${newHack.title} ($${totalPrize.toLocaleString()} prize pool).`,
      "SYSTEM",
      getHackathonNotificationRecipients(state, newHack)
    );
    await saveStore(state);
    res.status(201).json({ hackathon: sanitizeHackathonForViewer(newHack, user) });
  });

  app.post("/api/hackathons/:hackathonId/fund", async (req, res) => {
    const state = loadStore();
    const user = requireRole(req, res, state, ["COMPANY", "INDIVIDUAL_CLIENT", "ADMIN"]);
    if (!user) return;
    const hack = state.hackathons.find((h) => h.id === req.params.hackathonId);
    if (!hack) {
      res.status(404).json({ message: "Hackathon not found" });
      return;
    }
    if (!isHackathonSponsorOwner(user, hack)) {
      res.status(403).json({
        message: "Only the sponsoring client or organization can fund this prize pool.",
      });
      return;
    }
    if (hack.sponsorEscrowStatus !== "UNFUNDED") {
      res.status(400).json({ message: "This hackathon prize pool has already been funded to ZENTRIX." });
      return;
    }

    const { provider, returnPath } = req.body as {
      provider?: PaymentProvider;
      returnPath?: string;
    };
    if (provider !== undefined && provider !== "PAYPAL") {
      res.status(400).json({ message: "Unsupported payment provider." });
      return;
    }
    const chosenProvider: PaymentProvider = "PAYPAL";
    const safeReturn = sanitizeReturnPath(
      returnPath,
      user.role === "ADMIN" ? "/admin" : user.role === "INDIVIDUAL_CLIENT" ? "/individual-client" : "/company"
    );
    const sep = safeReturn.includes("?") ? "&" : "?";
    const baseUrl = resolveAppBaseUrl(req);

    if (chosenProvider === "PAYPAL") {
      if (isPayPalConfigured()) {
        try {
          const order = await createPayPalOrder({
            amountUsd: hack.prizePool,
            currency: hack.currency,
            description: `ZENTRIX Hackathon Escrow: ${hack.title}`,
            customId: `hack:${hack.id}`,
            returnUrl: `${baseUrl}${safeReturn}${sep}payment=success&provider=PAYPAL`,
            cancelUrl: `${baseUrl}${safeReturn}${sep}payment=cancelled&provider=PAYPAL`,
            settingMode: state.platformSettings.paypalMode,
          });
          res.json({
            mode: "LIVE_CHECKOUT",
            checkoutUrl: order.approveUrl,
            referenceId: order.orderId,
            hackathon: sanitizeHackathonForViewer(hack, user),
          });
          return;
        } catch (err) {
          res.status(502).json({
            message: err instanceof Error ? err.message : "Could not initialize PayPal checkout.",
          });
          return;
        }
      }
      if (state.platformSettings.paypalMode === "LIVE") {
        res.status(503).json({
          message:
            "PayPal live checkout is active, but PAYPAL_CLIENT_ID and PAYPAL_CLIENT_SECRET are not configured in server Secrets. Add them in AI Studio Secrets or switch PayPal to Sandbox in /admin.",
        });
        return;
      }
    }

    const txRef = `PP_HACK_${crypto.randomBytes(4).toString("hex").toUpperCase()}`;

    applyHackathonFunding(state, hack, chosenProvider, txRef);
    await saveStore(state);
    res.json({
      mode: "SANDBOX",
      referenceId: txRef,
      hackathon: sanitizeHackathonForViewer(hack, user),
    });
  });

  app.post("/api/hackathons/:hackathonId/register", async (req, res) => {
    const state = loadStore();
    const user = requireRole(req, res, state, ["FREELANCER"]);
    if (!user) return;
    const hack = state.hackathons.find((h) => h.id === req.params.hackathonId);
    if (!hack || !isHackathonPubliclyVisible(state, hack)) {
      res.status(404).json({ message: "Hackathon not found" });
      return;
    }
    const registrationDeadline = new Date(`${hack.endDate}T23:59:59.999Z`).getTime();
    if (
      hack.status === "COMPLETED" ||
      hack.judgedAt != null ||
      !Number.isFinite(registrationDeadline) ||
      Date.now() > registrationDeadline
    ) {
      res.status(400).json({ message: "Registration is closed for completed, judged, or expired hackathons." });
      return;
    }
    const { teamName, trackChoice } = req.body as {
      teamName?: string;
      trackChoice?: string;
    };
    hack.registrations = hack.registrations ?? {};
    const existingReg =
      hack.registrations[user.id] ??
      (user.id === "user_freelancer_1" ? hack.registeredByCurrentUser ?? null : null);
    if (!existingReg) {
      hack.participantsCount += 1;
    }
    const record = {
      teamName: cleanText(teamName, 80) || existingReg?.teamName || "Solo Builder",
      trackChoice: cleanText(trackChoice, 80) || existingReg?.trackChoice || hack.track,
      submittedRepoUrl: existingReg?.submittedRepoUrl,
      registeredAt: existingReg?.registeredAt || new Date().toISOString(),
    };
    hack.registrations[user.id] = record;
    await saveStore(state);
    res.json({ hackathon: sanitizeHackathonForViewer(hack, user) });
  });

  app.post("/api/hackathons/:hackathonId/submit", async (req, res) => {
    const state = loadStore();
    const user = requireRole(req, res, state, ["FREELANCER"]);
    if (!user) return;
    const hack = state.hackathons.find((h) => h.id === req.params.hackathonId);
    if (!hack || !isHackathonPubliclyVisible(state, hack)) {
      res.status(404).json({ message: "Hackathon not found" });
      return;
    }
    const submissionStart = new Date(`${hack.startDate}T00:00:00.000Z`).getTime();
    const submissionDeadline = new Date(`${hack.endDate}T23:59:59.999Z`).getTime();
    if (
      hack.status === "COMPLETED" ||
      hack.judgedAt != null ||
      !Number.isFinite(submissionStart) ||
      !Number.isFinite(submissionDeadline) ||
      Date.now() < submissionStart ||
      Date.now() > submissionDeadline
    ) {
      res.status(400).json({ message: "Submissions are only accepted during the hackathon period." });
      return;
    }
    const { repoUrl } = req.body as { repoUrl?: string };
    if (!repoUrl?.trim() || !isSafeHttpUrl(repoUrl)) {
      res.status(400).json({
        message: "A valid public http/https repository URL is required.",
      });
      return;
    }
    hack.registrations = hack.registrations ?? {};
    let userReg =
      hack.registrations[user.id] ??
      (user.id === "user_freelancer_1" ? hack.registeredByCurrentUser ?? null : null);
    if (!userReg) {
      hack.participantsCount += 1;
      userReg = {
        teamName: "Solo Builder",
        trackChoice: hack.track,
        registeredAt: new Date().toISOString(),
      };
    } else {
      userReg = { ...userReg };
    }
    const cleanUrl = repoUrl.trim();
    const now = new Date().toISOString();
    userReg.submittedRepoUrl = cleanUrl;
    hack.registrations[user.id] = userReg;

    const existingEntry = hack.entries.find((e) => e.participantUserId === user.id);
    if (existingEntry) {
      existingEntry.repoUrl = cleanUrl;
      existingEntry.submittedAt = now;
      existingEntry.trackChoice = userReg.trackChoice;
    } else {
      const entry: HackathonSubmissionEntry = {
        id: `ent_${crypto.randomBytes(3).toString("hex")}`,
        teamName: userReg.teamName,
        participantUserId: user.id,
        participantName: `${user.firstName} ${user.lastName}`,
        trackChoice: userReg.trackChoice,
        repoUrl: cleanUrl,
        submittedAt: now,
      };
      hack.entries.push(entry);
    }

    await saveStore(state);
    res.json({ hackathon: sanitizeHackathonForViewer(hack, user) });
  });

  app.post("/api/hackathons/:hackathonId/judge", async (req, res) => {
    const state = loadStore();
    const user = requireRole(req, res, state, ["COMPANY", "INDIVIDUAL_CLIENT", "ADMIN"]);
    if (!user) return;
    const hack = state.hackathons.find((h) => h.id === req.params.hackathonId);
    if (!hack) {
      res.status(404).json({ message: "Hackathon not found" });
      return;
    }
    if (!isHackathonSponsorOwner(user, hack)) {
      res.status(403).json({
        message: "Only the sponsoring client or organization can submit judging scores.",
      });
      return;
    }
    if (hack.sponsorEscrowStatus === "UNFUNDED") {
      res.status(400).json({
        message: "Sponsor must pay the prize pool to ZENTRIX escrow before judging and winner payouts.",
      });
      return;
    }
    if (hack.sponsorEscrowStatus === "WINNERS_PAID") {
      res.status(400).json({ message: "Hackathon has already been judged and paid out." });
      return;
    }
    if (hack.entries.length === 0) {
      res.status(400).json({ message: "No participant submissions available to judge." });
      return;
    }

    const { scores } = req.body as {
      scores?: Record<string, Record<string, number>>;
    };
    if (
      !scores ||
      typeof scores !== "object" ||
      Array.isArray(scores) ||
      Object.prototype.hasOwnProperty.call(scores, "__proto__") ||
      Object.prototype.hasOwnProperty.call(scores, "constructor") ||
      Object.prototype.hasOwnProperty.call(scores, "prototype")
    ) {
      res.status(400).json({ message: "Judging criterion scores are required." });
      return;
    }

    for (const entry of hack.entries) {
      const entryScores = Object.prototype.hasOwnProperty.call(scores, entry.id)
        ? scores[entry.id]
        : undefined;
      if (!entryScores || typeof entryScores !== "object" || Array.isArray(entryScores)) {
        res.status(400).json({
          message: `Scores are required for every submission (missing ${entry.teamName}).`,
        });
        return;
      }
      for (const criterion of hack.judgingCriteria) {
        const rawValue: unknown = Object.prototype.hasOwnProperty.call(entryScores, criterion.id)
          ? entryScores[criterion.id]
          : undefined;
        const raw =
          rawValue === undefined || rawValue === null || rawValue === ""
            ? Number.NaN
            : Number(rawValue);
        if (!Number.isFinite(raw) || raw < 0 || raw > 100) {
          res.status(400).json({
            message: `Provide a score from 0 to 100 for ${entry.teamName}: ${criterion.label}.`,
          });
          return;
        }
      }
    }

    // Score each entry using weighted judging criteria (0-100 scale)
    hack.entries.forEach((entry) => {
      const entryScores = Object.prototype.hasOwnProperty.call(scores, entry.id)
        ? scores[entry.id]
        : undefined;
      const normalizedMap: Record<string, number> = {};
      let weightedSum = 0;

      hack.judgingCriteria.forEach((crit) => {
        const rawScore =
          entryScores &&
          typeof entryScores === "object" &&
          Object.prototype.hasOwnProperty.call(entryScores, crit.id)
            ? entryScores[crit.id]
            : undefined;
        const rawVal = Number(rawScore);
        const clamped = Math.min(100, Math.max(0, Math.round(rawVal)));
        normalizedMap[crit.id] = clamped;
        weightedSum += (clamped * crit.weightPercentage) / 100;
      });

      entry.criteriaScores = normalizedMap;
      entry.totalScore = Math.round(weightedSum * 10) / 10;
      entry.placement = undefined;
      entry.prizePercentage = undefined;
      entry.grossPrizeShare = undefined;
      entry.netWinnerPayout = undefined;
      entry.payoutStatus = undefined;
    });

    // Rank entries descending by weighted criteria score
    const ranked = [...hack.entries].sort(
      (a, b) => (b.totalScore ?? 0) - (a.totalScore ?? 0)
    );

    // Apply mandatory 40% ZENTRIX commission before calculating winner payouts
    hack.platformCommissionPercentage = 40;
    hack.platformCommissionAmount = Math.round((hack.prizePool * 40) / 100);
    hack.netWinnerPool = hack.prizePool - hack.platformCommissionAmount;

    const winnerCount = Math.min(3, ranked.length);
    const splitByCount: Record<number, number[]> = {
      1: [100],
      2: [60, 40],
      3: [50, 30, 20],
    };
    const splits = splitByCount[winnerCount];

    let allocatedNet = 0;
    for (let i = 0; i < winnerCount; i += 1) {
      const winner = ranked[i];
      const pct = splits[i];
      winner.placement = (i + 1) as 1 | 2 | 3;
      winner.prizePercentage = pct;
      winner.grossPrizeShare = Math.round((hack.prizePool * pct) / 100);
      const netShare = Math.round((hack.netWinnerPool * pct) / 100);
      winner.netWinnerPayout = netShare;
      allocatedNet += netShare;
      winner.payoutStatus = "PENDING";
    }
    if (winnerCount > 0 && allocatedNet !== hack.netWinnerPool) {
      ranked[0].netWinnerPayout =
        (ranked[0].netWinnerPayout ?? 0) + (hack.netWinnerPool - allocatedNet);
    }

    hack.entries = ranked;
    hack.judgedAt = new Date().toISOString();
    hack.sponsorEscrowStatus = "JUDGED";

    addNotification(
      state,
      "Judging complete · winner payouts initiated",
      `${hack.title} submissions scored against judging criteria and automated winner awards initiated.`,
      "PAYMENT",
      getHackathonNotificationRecipients(state, hack)
    );

    // Automatically disburse remaining 60% net pool from ZENTRIX to winners
    await executeHackathonWinnerPayouts(state, hack);
    await saveStore(state);
    res.json({ hackathon: sanitizeHackathonForViewer(hack, user) });
  });


  // Talent interviews: invitations are persisted in the marketplace document.
  app.get("/api/network/interviews", async (req, res) => {
    const state = loadStore();
    const user = requireRole(req, res, state, ["FREELANCER", "COMPANY", "INDIVIDUAL_CLIENT", "ADMIN"]);
    if (!user) return;
    const records = ((state as StoreState & { interviews?: any[] }).interviews ?? []);
    res.json({ interviews: records.filter((item) =>
      user.role === "ADMIN" || item.freelancerId === user.id || item.organizerId === user.id
    ).sort((a, b) => Date.parse(a.scheduledAt) - Date.parse(b.scheduledAt)) });
  });

  app.post("/api/network/interviews", rateLimitMutations, async (req, res) => {
    const state = loadStore();
    const user = requireRole(req, res, state, ["COMPANY", "INDIVIDUAL_CLIENT"]);
    if (!user) return;
    const body = req.body as { applicationId?: string; scheduledAt?: string; durationMinutes?: number; meetingUrl?: string; notes?: string };
    const application = state.applications.find((item) => item.id === body.applicationId);
    if (!application || !["SHORTLISTED", "INTERVIEW"].includes(application.status)) {
      res.status(404).json({ message: "A shortlisted applicant is required to schedule an interview." });
      return;
    }
    const ownsApplication = user.role === "INDIVIDUAL_CLIENT"
      ? application.clientUserId === user.id
      : Boolean(user.organizationId && application.organizationId === user.organizationId);
    if (!ownsApplication) {
      res.status(403).json({ message: "You can only schedule interviews for applicants to your own projects." });
      return;
    }
    const scheduledAt = typeof body.scheduledAt === "string" ? Date.parse(body.scheduledAt) : Number.NaN;
    const durationMinutes = Number(body.durationMinutes);
    if (!Number.isFinite(scheduledAt) || scheduledAt < Date.now() + 15 * 60_000 || scheduledAt > Date.now() + 90 * 24 * 60 * 60_000) {
      res.status(400).json({ message: "Choose an interview time at least 15 minutes from now and within 90 days." });
      return;
    }
    if (![15, 30, 45, 60, 90, 120, 180].includes(durationMinutes)) {
      res.status(400).json({ message: "Choose a supported interview duration." });
      return;
    }
    const meetingUrl = cleanText(body.meetingUrl, 2048);
    if (meetingUrl && !isSafeHttpUrl(meetingUrl)) {
      res.status(400).json({ message: "Meeting link must be a valid public http/https URL." });
      return;
    }
    const freelancer = state.users.find((item) => item.id === application.freelancerId);
    if (!freelancer) {
      res.status(404).json({ message: "Freelancer account not found." });
      return;
    }
    const records = ((state as StoreState & { interviews?: any[] }).interviews ??= []);
    const existingInvitation = records.find((item) =>
      item.applicationId === application.id && ["PROPOSED", "ACCEPTED"].includes(item.status)
    );
    if (existingInvitation) {
      res.status(409).json({ message: "An active interview invitation already exists for this applicant." });
      return;
    }
    const interview = {
      id: `int_${crypto.randomBytes(8).toString("hex")}`,
      applicationId: application.id, jobTitle: application.jobTitle,
      freelancerId: freelancer.id, freelancerName: application.freelancerName,
      organizerId: user.id, organizerName: `${user.firstName} ${user.lastName}`.trim(),
      scheduledAt: new Date(scheduledAt).toISOString(), durationMinutes,
      meetingUrl: meetingUrl || undefined, notes: cleanText(body.notes, 1000) || undefined,
      status: "PROPOSED", createdAt: new Date().toISOString(),
    };
    records.unshift(interview);
    application.status = "INTERVIEW";
    application.updatedAt = new Date().toISOString();
    addNotification(state, "Interview invitation", `${user.firstName} invited you to interview for ${application.jobTitle}.`, "SYSTEM", [freelancer.id]);
    await saveStore(state);
    res.status(201).json({ interview });
  });

  app.patch("/api/network/interviews/:interviewId", rateLimitMutations, async (req, res) => {
    const state = loadStore();
    const user = requireRole(req, res, state, ["FREELANCER", "COMPANY", "INDIVIDUAL_CLIENT"]);
    if (!user) return;
    const records = ((state as StoreState & { interviews?: any[] }).interviews ?? []);
    const interview = records.find((item) => item.id === req.params.interviewId);
    if (!interview) {
      res.status(404).json({ message: "Interview not found." });
      return;
    }
    const nextStatus = req.body?.status;
    const isFreelancer = interview.freelancerId === user.id;
    const isOrganizer = interview.organizerId === user.id;
    const allowed = (isFreelancer && interview.status === "PROPOSED" && ["ACCEPTED", "DECLINED"].includes(nextStatus)) ||
      (isOrganizer && ["PROPOSED", "ACCEPTED"].includes(interview.status) && nextStatus === "CANCELLED");
    if (!allowed) {
      res.status(403).json({ message: "You are not allowed to make that change to this interview." });
      return;
    }
    interview.status = nextStatus;
    interview.updatedAt = new Date().toISOString();
    const recipientId = isFreelancer ? interview.organizerId : interview.freelancerId;
    addNotification(
      state,
      "Interview updated",
      `${isFreelancer ? interview.freelancerName : interview.organizerName} ${String(nextStatus).toLowerCase()} the interview for ${interview.jobTitle}.`,
      "SYSTEM",
      [recipientId]
    );
    await saveStore(state);
    res.json({ interview });
  });

  // Developer community posts are public to read; posting and discussion require an account.
  const serializeCommunityPost = (post: any, viewerId?: string) => ({
    id: post.id,
    authorName: post.authorName,
    authorRole: post.authorRole,
    body: post.body,
    tags: Array.isArray(post.tags) ? post.tags : [],
    createdAt: post.createdAt,
    comments: (Array.isArray(post.comments) ? post.comments : []).map((comment: any) => ({
      id: comment.id,
      authorName: comment.authorName,
      authorRole: comment.authorRole,
      body: comment.body,
      createdAt: comment.createdAt,
    })),
    likesCount: Array.isArray(post.likedByUserIds) ? post.likedByUserIds.length : 0,
    likedByMe: Boolean(viewerId && post.likedByUserIds?.includes(viewerId)),
  });

  app.get("/api/community/posts", async (req, res) => {
    const state = loadStore();
    const viewer = resolveAuthenticatedUser(req, state);
    const records = ((state as StoreState & { communityPosts?: any[] }).communityPosts ?? []);
    res.json({ posts: records.slice(0, 100).map((post) => serializeCommunityPost(post, viewer?.id)) });
  });

  app.post("/api/community/posts", rateLimitMutations, async (req, res) => {
    const state = loadStore();
    const user = requireRole(req, res, state, ["FREELANCER", "COMPANY", "INDIVIDUAL_CLIENT"]);
    if (!user) return;
    const body = cleanText(req.body?.body, 2000);
    if (body.length < 3) {
      res.status(400).json({ message: "Write at least 3 characters before publishing." });
      return;
    }
    const tags = Array.isArray(req.body?.tags)
      ? [...new Set(req.body.tags.map((tag: unknown) => cleanText(tag, 24).replace(/[^a-zA-Z0-9_-]/g, "")).filter(Boolean))].slice(0, 5)
      : [];
    const records = ((state as StoreState & { communityPosts?: any[] }).communityPosts ??= []);
    const post = {
      id: `post_${crypto.randomBytes(8).toString("hex")}`,
      authorId: user.id, authorName: `${user.firstName} ${user.lastName}`.trim(),
      authorRole: user.role, body, tags, createdAt: new Date().toISOString(),
      comments: [], likedByUserIds: [],
    };
    records.unshift(post);
    await saveStore(state);
    res.status(201).json({ post: serializeCommunityPost(post, user.id) });
  });

  app.post("/api/community/posts/:postId/comments", rateLimitMutations, async (req, res) => {
    const state = loadStore();
    const user = requireRole(req, res, state, ["FREELANCER", "COMPANY", "INDIVIDUAL_CLIENT"]);
    if (!user) return;
    const records = ((state as StoreState & { communityPosts?: any[] }).communityPosts ?? []);
    const post = records.find((item) => item.id === req.params.postId);
    if (!post) {
      res.status(404).json({ message: "Community post not found." });
      return;
    }
    const body = cleanText(req.body?.body, 1000);
    if (body.length < 2) {
      res.status(400).json({ message: "Comment must contain at least 2 characters." });
      return;
    }
    post.comments.push({
      id: `cmt_${crypto.randomBytes(8).toString("hex")}`, authorId: user.id,
      authorName: `${user.firstName} ${user.lastName}`.trim(), authorRole: user.role,
      body, createdAt: new Date().toISOString(),
    });
    post.comments = post.comments.slice(-100);
    await saveStore(state);
    res.status(201).json({ post: serializeCommunityPost(post, user.id) });
  });

  app.post("/api/community/posts/:postId/like", rateLimitMutations, async (req, res) => {
    const state = loadStore();
    const user = requireRole(req, res, state, ["FREELANCER", "COMPANY", "INDIVIDUAL_CLIENT"]);
    if (!user) return;
    const records = ((state as StoreState & { communityPosts?: any[] }).communityPosts ?? []);
    const post = records.find((item) => item.id === req.params.postId);
    if (!post) {
      res.status(404).json({ message: "Community post not found." });
      return;
    }
    post.likedByUserIds = Array.isArray(post.likedByUserIds) ? post.likedByUserIds : [];
    post.likedByUserIds = post.likedByUserIds.includes(user.id)
      ? post.likedByUserIds.filter((id: string) => id !== user.id)
      : [...post.likedByUserIds, user.id];
    await saveStore(state);
    res.json({ liked: post.likedByUserIds.includes(user.id) });
  });

  // Public SEO endpoints must be registered before the SPA fallback below.
  const canonicalSiteUrl = "https://zentrixopportunities.com";
  const publicSitemapPaths = [
    "/",
    "/jobs",
    "/companies",
    "/repositories",
    "/hackathons",
    "/about",
    "/privacy",
    "/terms",
  ];

  app.get("/sitemap.xml", (_req, res) => {
    const urls = publicSitemapPaths
      .map((route) => `    <url><loc>${canonicalSiteUrl}${route}</loc></url>`)
      .join("\n");
    const sitemap = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
      urls,
      "</urlset>",
    ].join("\n");

    res
      .status(200)
      .type("application/xml")
      .set("Cache-Control", "public, max-age=3600")
      .send(sitemap);
  });

  app.get("/robots.txt", (_req, res) => {
    res
      .status(200)
      .type("text/plain")
      .set("Cache-Control", "public, max-age=3600")
      .send([
        "User-agent: *",
        "Allow: /",
        "Disallow: /dashboard",
        "Disallow: /company",
        "Disallow: /individual-client",
        "Disallow: /admin",
        "Disallow: /settings",
        `Sitemap: ${canonicalSiteUrl}/sitemap.xml`,
        "",
      ].join("\n"));
  });

  if (!isProductionRuntime()) {
    app.use(
      "/src/assets/images",
      express.static(path.resolve(process.cwd(), "src/assets/images"), {
        maxAge: "365d",
        immutable: true,
      })
    );
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), "dist");
    app.use(
      "/src/assets/images",
      express.static(path.resolve(distDir, "src/assets/images"), {
        maxAge: "365d",
        immutable: true,
      })
    );
    app.use("/src/assets", express.static(path.resolve(distDir, "src/assets")));
    app.use(express.static(distDir));
    app.get("*", async (_req, res) => {
      res.sendFile(path.resolve(distDir, "index.html"));
    });
  }

  const PORT = Number(process.env.PORT) || 3000;

app.listen(PORT, "0.0.0.0", () => {
  console.log(`ZENTRIX server listening on port ${PORT}`);
});
}

void (async () => {
  await initializePostgresPersistence();
  await startServer();
})().catch((error) => {
  console.error("ZENTRIX startup failed:", error);
  process.exitCode = 1;
});
