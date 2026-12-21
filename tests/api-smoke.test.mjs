import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const tempRoot = await mkdtemp(path.join(tmpdir(), "zentrix-api-smoke-"));
const sentEmails = [];
const emailServer = createServer(async (request, response) => {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  sentEmails.push(JSON.parse(Buffer.concat(chunks).toString("utf8")));
  response.writeHead(200, {
    "content-type": "application/x-amz-json-1.1",
    "x-amzn-requestid": "zentrix-smoke-test",
  });
  response.end(JSON.stringify({ MessageId: "zentrix-smoke-message" }));
});
await new Promise((resolve, reject) => {
  emailServer.once("error", reject);
  emailServer.listen(0, "127.0.0.1", resolve);
});
const emailPort = emailServer.address().port;
const port = 32000 + Math.floor(Math.random() * 20000);
const baseUrl = `http://127.0.0.1:${port}`;
const server = spawn(
  process.execPath,
  [
    path.join(repositoryRoot, "node_modules", "tsx", "dist", "cli.mjs"),
    path.join(repositoryRoot, "server.ts"),
  ],
  {
    cwd: tempRoot,
    env: {
      ...process.env,
      // Never inherit Render's production DATABASE_URL into the smoke-test server.
      DATABASE_URL: process.env.ZENTRIX_SMOKE_TEST_DATABASE_URL || "",
      NODE_ENV: "test", // Use isolated file storage; never require or inherit production PostgreSQL.
      RENDER_SERVICE_ID: "", // Do not let Render's parent build environment mark this isolated test server as production.
      PORT: String(port),
      ZENTRIX_DATA_DIR: path.join(tempRoot, "data"),
      ZENTRIX_ADMIN_PASSCODE: "", // Keep production admin credentials out of the isolated smoke-test server.
      AWS_REGION: "eu-north-1",
      AWS_ACCESS_KEY_ID: "smoke-access-key",
      AWS_SECRET_ACCESS_KEY: "smoke-secret-key",
      AWS_SES_ENDPOINT: `http://127.0.0.1:${emailPort}`,
      EMAIL_FROM: "ZENTRIX Test <no-reply@zentrix.test>",
    },
    stdio: ["ignore", "pipe", "pipe"],
  }
);

let serverOutput = "";
server.stdout.setEncoding("utf8").on("data", (chunk) => (serverOutput += chunk));
server.stderr.setEncoding("utf8").on("data", (chunk) => (serverOutput += chunk));

async function api(route, { token, method = "GET", body, headers: extraHeaders = {} } = {}) {
  const response = await fetch(`${baseUrl}${route}`, {
    method,
    headers: {
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...extraHeaders,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  let data = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { raw: text };
  }
  return { response, data };
}

async function waitForServer() {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    if (server.exitCode !== null) {
      throw new Error(`ZENTRIX server exited early. Output:\n${serverOutput}`);
    }
    try {
      const response = await fetch(`${baseUrl}/api/health`);
      if (response.ok) {
        assert.equal(response.headers.get("x-frame-options"), "DENY");
        assert.equal(response.headers.get("cache-control"), "no-store");
        return;
      }
    } catch {
      // Server is still starting.
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`ZENTRIX server did not become healthy. Output:\n${serverOutput}`);
}

async function emailTokenFor(recipient, subject) {
  const message = sentEmails.find((email) =>
    email.Destination?.ToAddresses?.some((address) => address.toLowerCase() === recipient.toLowerCase()) &&
    email.Content?.Simple?.Subject?.Data?.toLowerCase() === subject.toLowerCase()
  );
  assert.ok(message, `Expected transactional email "${subject}" for ${recipient}`);
  const searchableContent = [
    message.Content.Simple.Body?.Text?.Data,
    message.Content.Simple.Body?.Html?.Data,
  ].filter(Boolean).join("\\n");
  const match = searchableContent.match(/token=([a-f0-9]{64})/i);
  assert.ok(match, "Email must contain a 64-character one-time token.");
  return match[1];
}

test(
  "public API, role isolation, job applications, profile preview, agreement and delivery workflow",
  { timeout: 30_000 },
  async () => {
    try {
      await waitForServer();

      const health = await api("/api/health");
      assert.equal(health.response.status, 200);
      assert.equal(health.data.ok, true);
      assert.equal(health.data.persistentStorageConfigured, true);
      assert.equal(health.data.transactionalEmailConfigured, true);

      const publicBootstrap = await api("/api/marketplace/bootstrap");
      assert.equal(publicBootstrap.response.status, 200);
      assert.equal(publicBootstrap.data.authenticated, false);
      assert.deepEqual(publicBootstrap.data.users, []);
      assert.deepEqual(publicBootstrap.data.applications, []);
      assert.deepEqual(publicBootstrap.data.agreements, []);

      const publicJobs = await api("/api/jobs");
      assert.equal(publicJobs.response.status, 200);
      assert.ok(Array.isArray(publicJobs.data.data));

      const companyReg = await api("/api/auth/register", {
        method: "POST",
        body: {
          firstName: "Test",
          lastName: "Company",
          email: "company-smoke@example.test",
          role: "COMPANY",
          organizationName: "Smoke Test Systems",
          password: "SmokeTest-Company-2026!",
        },
      });
      assert.equal(companyReg.response.status, 201, JSON.stringify(companyReg.data));
      let companyToken = companyReg.data.token;
      assert.ok(companyToken);
      assert.equal(companyReg.data.user.emailVerified, false);
      assert.equal(companyReg.data.verificationEmailSent, true);
      const blockedBeforeVerification = await api("/api/jobs", {
        token: companyToken,
        method: "POST",
        body: {
          title: "Blocked Before Verification",
          summary: "This must not be published before email verification.",
          minimumBudget: 500,
          maximumBudget: 1000,
        },
      });
      assert.equal(blockedBeforeVerification.response.status, 403);
      const companyVerificationToken = await emailTokenFor(
        "company-smoke@example.test",
        "Verify your ZENTRIX email address"
      );
      const companyVerified = await api("/api/auth/verify-email", {
        method: "POST",
        body: { token: companyVerificationToken },
      });
      assert.equal(companyVerified.response.status, 200, JSON.stringify(companyVerified.data));
      assert.equal(companyVerified.data.user.emailVerified, true);
      companyToken = companyVerified.data.token;
      const reusedVerificationToken = await api("/api/auth/verify-email", {
        method: "POST",
        body: { token: companyVerificationToken },
      });
      assert.equal(reusedVerificationToken.response.status, 401);

      const freelancerReg = await api("/api/auth/register", {
        method: "POST",
        body: {
          firstName: "Test",
          lastName: "Freelancer",
          email: "freelancer-smoke@example.test",
          role: "FREELANCER",
          password: "SmokeTest-Freelancer-2026!",
        },
      });
      assert.equal(freelancerReg.response.status, 201, JSON.stringify(freelancerReg.data));
      let freelancerToken = freelancerReg.data.token;
      assert.ok(freelancerToken);
      assert.equal(freelancerReg.data.user.emailVerified, false);
      const freelancerVerificationToken = await emailTokenFor(
        "freelancer-smoke@example.test",
        "Verify your ZENTRIX email address"
      );
      const freelancerVerified = await api("/api/auth/verify-email", {
        method: "POST",
        body: { token: freelancerVerificationToken },
      });
      assert.equal(freelancerVerified.response.status, 200);
      freelancerToken = freelancerVerified.data.token;

      const outsiderReg = await api("/api/auth/register", {
        method: "POST",
        body: {
          firstName: "Other",
          lastName: "Client",
          email: "outsider-smoke@example.test",
          role: "INDIVIDUAL_CLIENT",
          password: "SmokeTest-Outsider-2026!",
        },
      });
      assert.equal(outsiderReg.response.status, 201, JSON.stringify(outsiderReg.data));
      let outsiderToken = outsiderReg.data.token;
      const outsiderVerificationToken = await emailTokenFor(
        "outsider-smoke@example.test",
        "Verify your ZENTRIX email address"
      );
      const outsiderVerified = await api("/api/auth/verify-email", {
        method: "POST",
        body: { token: outsiderVerificationToken },
      });
      assert.equal(outsiderVerified.response.status, 200);
      outsiderToken = outsiderVerified.data.token;

      const jobResult = await api("/api/jobs", {
        token: companyToken,
        method: "POST",
        body: {
          title: "Smoke Test Platform Engineer",
          summary: "Build and validate a small production-ready API integration.",
          description: "An end-to-end smoke-test project.",
          minimumBudget: 1000,
          maximumBudget: 5000,
          deadlineDays: 30,
          requiredSkills: ["TypeScript", "Node.js"],
        },
      });
      assert.equal(jobResult.response.status, 201, JSON.stringify(jobResult.data));
      const jobId = jobResult.data.job.id;
      assert.ok(jobId);

      const blockedUnverifiedApplication = await api(`/api/jobs/${jobId}/apply`, {
        token: freelancerToken,
        method: "POST",
        body: {
          proposedRate: 1200,
          estimatedDays: 14,
          coverNote: "This application must be blocked until the organization is verified.",
        },
      });
      assert.equal(blockedUnverifiedApplication.response.status, 404);

      const unverifiedPublicJobs = await api("/api/jobs");
      assert.ok(!unverifiedPublicJobs.data.data.some((job) => job.id === jobId));

      const weakAdminClaim = await api("/api/auth/admin-claim", {
        method: "POST",
        body: { passcode: "12345678" },
      });
      assert.equal(weakAdminClaim.response.status, 400);

      const unauthenticatedAdminMutation = await api("/api/admin/settings", {
        method: "PATCH",
        body: { automaticPayoutsEnabled: false },
      });
      assert.equal(unauthenticatedAdminMutation.response.status, 401);

      const adminClaim = await api("/api/auth/admin-claim", {
        method: "POST",
        body: { passcode: "SmokeTest-Admin-2026!" },
      });
      assert.equal(adminClaim.response.status, 201, JSON.stringify(adminClaim.data));
      const adminToken = adminClaim.data.token;
      const adminCookie = adminClaim.response.headers.get("set-cookie") || "";
      assert.match(adminCookie, /SameSite=Lax/i);
      assert.doesNotMatch(adminCookie, /SameSite=None/i);
      const adminPayload = JSON.parse(Buffer.from(adminToken.split(".")[0], "base64url").toString("utf8"));
      assert.ok(adminPayload.exp - Date.now() <= 60 * 60 * 1000 + 1000);

      for (let attempt = 0; attempt < 5; attempt += 1) {
        const failedAdminLogin = await api("/api/auth/admin-login", {
          method: "POST",
          body: { passcode: "Wrong-Admin-Passcode!" },
          headers: { "x-forwarded-for": "198.51.100.27" },
        });
        assert.equal(failedAdminLogin.response.status, attempt === 4 ? 429 : 401);
      }
      const blockedAdminLogin = await api("/api/auth/admin-login", {
        method: "POST",
        body: { passcode: "SmokeTest-Admin-2026!" },
        headers: { "x-forwarded-for": "198.51.100.27" },
      });
      assert.equal(blockedAdminLogin.response.status, 429);

      const successfulAdminLogin = await api("/api/auth/admin-login", {
        method: "POST",
        body: { passcode: "SmokeTest-Admin-2026!" },
        headers: { "x-forwarded-for": "198.51.100.28" },
      });
      assert.equal(successfulAdminLogin.response.status, 200);

      const individualJob = await api("/api/jobs", {
        token: outsiderToken,
        method: "POST",
        body: {
          title: "Individual Client Smoke Brief",
          summary: "A public client-owned project brief.",
          minimumBudget: 500,
          maximumBudget: 2500,
          deadlineDays: 21,
        },
      });
      assert.equal(individualJob.response.status, 201);
      const companyOrgId = companyReg.data.user.organizationId;
      const verifyCompany = await api(`/api/admin/organizations/${companyOrgId}/verification`, {
        token: adminToken,
        method: "PATCH",
        body: { verificationStatus: "VERIFIED" },
      });
      assert.equal(verifyCompany.response.status, 200, JSON.stringify(verifyCompany.data));

      const invalidCommissionChange = await api("/api/admin/settings", {
        token: adminToken,
        method: "PATCH",
        body: { platformCommissionRate: 35 },
      });
      assert.equal(invalidCommissionChange.response.status, 400);
      const fixedCommission = await api("/api/admin/settings", {
        token: adminToken,
        method: "PATCH",
        body: { platformCommissionRate: 40 },
      });
      assert.equal(fixedCommission.response.status, 200);

      const verifiedPublicJobs = await api("/api/jobs");
      assert.ok(verifiedPublicJobs.data.data.some((job) => job.id === jobId));
      const publicIndividualJob = verifiedPublicJobs.data.data.find(
        (job) => job.id === individualJob.data.job.id
      );
      assert.ok(publicIndividualJob);
      assert.equal(publicIndividualJob.clientUserId, undefined);

      const hackathonResult = await api("/api/hackathons", {
        token: companyToken,
        method: "POST",
        body: {
          title: "Smoke Test Engineering Challenge",
          track: "Platform Engineering",
          prizePool: 5000,
          format: "REMOTE",
          summary: "Validate participant registration and submission access.",
        },
      });
      assert.equal(hackathonResult.response.status, 201, JSON.stringify(hackathonResult.data));
      const hackathonId = hackathonResult.data.hackathon.id;
      const blockedClientRegistration = await api(`/api/hackathons/${hackathonId}/register`, {
        token: outsiderToken,
        method: "POST",
        body: { teamName: "Client Team", trackChoice: "Platform Engineering" },
      });
      assert.equal(blockedClientRegistration.response.status, 403);
      const freelancerRegistration = await api(`/api/hackathons/${hackathonId}/register`, {
        token: freelancerToken,
        method: "POST",
        body: { teamName: "Smoke Engineers", trackChoice: "Platform Engineering" },
      });
      assert.equal(freelancerRegistration.response.status, 200);
      const freelancerSubmission = await api(`/api/hackathons/${hackathonId}/submit`, {
        token: freelancerToken,
        method: "POST",
        body: { repoUrl: "https://github.com/example/hackathon-smoke" },
      });
      assert.equal(freelancerSubmission.response.status, 200);
      const publicHackathons = await api("/api/marketplace/bootstrap");
      const publicHack = publicHackathons.data.hackathons.find((item) => item.id === hackathonId);
      assert.ok(publicHack);
      assert.equal(publicHack.netWinnerPool, 3000);
      assert.equal(publicHack.entries[0].participantUserId, undefined);

      const profileUpdate = await api("/api/freelancer/profile", {
        token: freelancerToken,
        method: "PUT",
        body: {
          headline: "Senior TypeScript Engineer",
          bio: "Builds reliable APIs and developer platforms.",
          location: "Nairobi, Kenya",
          hourlyRate: 45,
          availability: "AVAILABLE",
          githubHandle: "smoke-engineer",
          websiteUrl: "https://example.com",
          avatarUrl: "https://example.com/avatar.png",
        },
      });
      assert.equal(profileUpdate.response.status, 200, JSON.stringify(profileUpdate.data));

      const skillResult = await api("/api/freelancer/skills", {
        token: freelancerToken,
        method: "POST",
        body: {
          name: "TypeScript",
          proficiency: "EXPERT",
          yearsExperience: 6,
        },
      });
      assert.equal(skillResult.response.status, 201, JSON.stringify(skillResult.data));

      const portfolioResult = await api("/api/freelancer/portfolio", {
        token: freelancerToken,
        method: "POST",
        body: {
          title: "Smoke Test API",
          summary: "A sample API project used to validate the ZENTRIX workflow.",
          role: "Backend Engineer",
          discipline: "Backend Engineering",
          stack: "TypeScript, Node.js",
          repositoryUrl: "https://github.com/example/smoke-api",
        },
      });
      assert.equal(portfolioResult.response.status, 201, JSON.stringify(portfolioResult.data));

      const applicationResult = await api(`/api/jobs/${jobId}/apply`, {
        token: freelancerToken,
        method: "POST",
        body: {
          proposedRate: 1200,
          estimatedDays: 14,
          coverNote: "I can deliver the scoped API project with tests and documentation.",
        },
      });
      assert.equal(applicationResult.response.status, 201, JSON.stringify(applicationResult.data));
      const applicationId = applicationResult.data.application.id;
      assert.ok(applicationId);

      const companyBootstrap = await api("/api/marketplace/bootstrap", { token: companyToken });
      assert.equal(companyBootstrap.response.status, 200);
      const preview = companyBootstrap.data.publicFreelancerProfiles?.[freelancerReg.data.user.id];
      assert.ok(preview, "Hiring client should receive the applicant profile preview.");
      assert.equal(preview.headline, "Senior TypeScript Engineer");
      assert.equal(preview.avatarUrl, "https://example.com/avatar.png");
      assert.equal(preview.bio, "Builds reliable APIs and developer platforms.");
      assert.equal(preview.skills?.[0]?.name, "TypeScript");
      assert.equal(preview.portfolio?.[0]?.title, "Smoke Test API");
      const companyApplication = companyBootstrap.data.applications.find(
        (item) => item.id === applicationId
      );
      assert.ok(companyApplication);
      assert.equal(companyApplication.freelancerEmail, "");

      const freelancerBootstrap = await api("/api/marketplace/bootstrap", { token: freelancerToken });
      assert.equal(freelancerBootstrap.response.status, 200);
      assert.deepEqual(freelancerBootstrap.data.publicFreelancerProfiles, {});
      assert.equal(freelancerBootstrap.data.freelancerProfile.headline, "Senior TypeScript Engineer");
      assert.equal(
        freelancerBootstrap.data.applications.find((item) => item.id === applicationId).freelancerEmail,
        "freelancer-smoke@example.test"
      );

      const outsiderBootstrap = await api("/api/marketplace/bootstrap", { token: outsiderToken });
      assert.equal(outsiderBootstrap.response.status, 200);
      assert.ok(!outsiderBootstrap.data.applications.some((item) => item.id === applicationId));

      const forbiddenUpdate = await api(`/api/applications/${applicationId}/status`, {
        token: outsiderToken,
        method: "PATCH",
        body: { status: "ACCEPTED" },
      });
      assert.equal(forbiddenUpdate.response.status, 403);

      const accepted = await api(`/api/applications/${applicationId}/status`, {
        token: companyToken,
        method: "PATCH",
        body: { status: "ACCEPTED" },
      });
      assert.equal(accepted.response.status, 200, JSON.stringify(accepted.data));
      const agreementId = accepted.data.agreement?.id;
      assert.ok(agreementId);
      assert.equal(accepted.data.agreement.totalAmount, 2000);
      assert.equal(accepted.data.agreement.freelancerGrossAmount, 0);

      const rejectAfterAcceptance = await api(`/api/applications/${applicationId}/status`, {
        token: companyToken,
        method: "PATCH",
        body: { status: "REJECTED" },
      });
      assert.equal(rejectAfterAcceptance.response.status, 409);

      const clientConfirm = await api(`/api/agreements/${agreementId}/confirm`, {
        token: companyToken,
        method: "POST",
        body: { party: "CLIENT" },
      });
      assert.equal(clientConfirm.response.status, 200);

      const freelancerConfirm = await api(`/api/agreements/${agreementId}/confirm`, {
        token: freelancerToken,
        method: "POST",
        body: { party: "FREELANCER" },
      });
      assert.equal(freelancerConfirm.response.status, 200);
      assert.equal(freelancerConfirm.data.agreement.status, "ACTIVE");

      const missingArtifact = await api(`/api/agreements/${agreementId}/deliver`, {
        token: freelancerToken,
        method: "POST",
        body: { message: "The implementation is complete." },
      });
      assert.equal(missingArtifact.response.status, 400);

      const delivery = await api(`/api/agreements/${agreementId}/deliver`, {
        token: freelancerToken,
        method: "POST",
        body: {
          message: "The implementation and verification are complete.",
          artifactUrl: "https://github.com/example/smoke-api",
        },
      });
      assert.equal(delivery.response.status, 201, JSON.stringify(delivery.data));

      const review = await api(`/api/agreements/${agreementId}/review`, {
        token: companyToken,
        method: "POST",
        body: { decision: "APPROVED", reviewNotes: "Smoke test approved." },
      });
      assert.equal(review.response.status, 200, JSON.stringify(review.data));
      assert.equal(review.data.agreement.deliveryStatus, "APPROVED");
      assert.equal(review.data.agreement.payoutStatus, "NOT_READY");
      assert.ok(review.data.agreement.installments.every((item) => item.paidAt === null));

      const prematureCompanyReview = await api(`/api/companies/${companyOrgId}/reviews`, {
        token: freelancerToken,
        method: "POST",
        body: {
          rating: 5,
          projectTitle: "Smoke Test Platform Engineer",
          comment: "This review must wait until the agreement is completed and paid.",
        },
      });
      assert.equal(prematureCompanyReview.response.status, 403);

      const freelancerAgreement = await api("/api/marketplace/bootstrap", {
        token: freelancerToken,
      });
      const safeAgreement = freelancerAgreement.data.agreements.find((item) => item.id === agreementId);
      assert.ok(safeAgreement);
      assert.equal(safeAgreement.totalAmount, 0);
      assert.equal(safeAgreement.upfrontAmount, 0);
      assert.equal(safeAgreement.freelancerGrossAmount, 1200);
      assert.ok(safeAgreement.installments.every((item) => item.amount === 0));
      assert.notEqual(safeAgreement.payoutStatus, "DISPATCHED");

      const resetRequest = await api("/api/auth/forgot-password", {
        method: "POST",
        body: { email: "outsider-smoke@example.test" },
      });
      assert.equal(resetRequest.response.status, 200);
      const resetToken = await emailTokenFor(
        "outsider-smoke@example.test",
        "Reset your ZENTRIX password"
      );
      const passwordReset = await api("/api/auth/reset-password", {
        method: "POST",
        body: {
          password: "SmokeTest-Outsider-Updated-2026!",
          resetToken,
        },
      });
      assert.equal(passwordReset.response.status, 200);
      const loginAfterReset = await api("/api/auth/login", {
        method: "POST",
        body: {
          email: "outsider-smoke@example.test",
          password: "SmokeTest-Outsider-Updated-2026!",
        },
      });
      assert.equal(loginAfterReset.response.status, 200);

      if (process.env.ZENTRIX_SMOKE_TEST_DATABASE_URL) {
        const { Pool } = await import("pg");
        const database = new Pool({
          connectionString: process.env.ZENTRIX_SMOKE_TEST_DATABASE_URL,
        });
        try {
          const stateResult = await database.query(
            "SELECT payload FROM zentrix_runtime_documents WHERE document_key = 'marketplace'"
          );
          assert.equal(stateResult.rows.length, 1);
          const persistedStore = stateResult.rows[0].payload;
          assert.ok(persistedStore.users.some((user) => user.email === "freelancer-smoke@example.test"));
          const authResult = await database.query(
            "SELECT payload FROM zentrix_runtime_documents WHERE document_key = 'authentication'"
          );
          assert.equal(authResult.rows.length, 1);
          assert.ok(Object.keys(authResult.rows[0].payload.userPasswordHashes).length > 0);
        } finally {
          await database.end();
        }
      } else {
        const persistedStore = JSON.parse(
          await readFile(path.join(tempRoot, "data", "zentrix-store.json"), "utf8")
        );
        assert.ok(persistedStore.users.some((user) => user.email === "freelancer-smoke@example.test"));
        const persistedAuth = await readFile(
          path.join(tempRoot, "data", "zentrix-auth.json"),
          "utf8"
        );
        assert.ok(persistedAuth.length > 0);
      }
    } finally {
      server.kill("SIGTERM");
      await new Promise((resolve) => {
        if (server.exitCode !== null) return resolve();
        server.once("exit", resolve);
        setTimeout(resolve, 3000);
      });
      await new Promise((resolve) => emailServer.close(resolve));
      await rm(tempRoot, { recursive: true, force: true });
    }
  }
);
