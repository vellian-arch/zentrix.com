# ZENTRIX production deployment

## PostgreSQL-backed persistent storage

The deployed Express application uses the PostgreSQL connection supplied through `DATABASE_URL`. A persistent Render disk is not required, so this works on Render Free compute.

At startup the application:
1. Connects to PostgreSQL and verifies the connection.
2. Creates `zentrix_runtime_documents` if it does not already exist.
3. Stores the marketplace state and authentication secrets in separate PostgreSQL JSONB documents.
4. Starts the HTTP server only after database initialization succeeds.

The active Express application currently uses a compatibility JSONB document store so its existing prefixed IDs and marketplace workflows are preserved. This is deliberately separate from the original NestJS/Prisma relational tables; no existing tables are dropped, reset, or rewritten. A later migration can normalize the active application's records into relational models after its workflows have been verified.

A fresh runtime database starts with an empty marketplace (no fictional demo freelancers, companies, jobs, applications, hackathons, or sample payment records), plus a single Admin operator account. Set `ZENTRIX_ADMIN_EMAIL` and `ZENTRIX_ADMIN_PASSCODE` in Render Environment before production startup. Public first-run Admin claiming is disabled in production; if the credential is missing, Admin access remains locked until the operator passcode is configured securely in Render. In non-production test environments, the isolated first-run setup flow remains available.

The first-run payment modes are SANDBOX. Keep PayPal and Payoneer in sandbox mode until checkout, webhook signature verification, duplicate-event handling, completion approval, and automatic payout release have all passed end-to-end tests. PayPal is used for customer collections only; Payoneer is used for freelancer and hackathon-winner payouts only. ZENTRIX's commission remains fixed at 40%; the freelancer allocation remains 60%; the freelancer payout must remain held until completion and explicit client approval.

**Run one Render instance for now.** The current compatibility store loads the JSONB document into process memory and persists complete state snapshots. It is durable across restarts and redeploys, but is not yet designed for multiple application instances writing concurrently.

The `/api/health` endpoint reports `databaseConfigured`, `databaseConnected`, and `storageProvider`. A production startup fails closed if `DATABASE_URL` is missing or PostgreSQL cannot be reached; it will not silently fall back to temporary local files.

## Render environment

In the Render service's **Environment** page, keep the existing protected `DATABASE_URL`. Also configure:

- `APP_URL=https://zentrixopportunities.com`
- `ZENTRIX_ADMIN_EMAIL`: the email address to display for the initial Admin operator.
- `ZENTRIX_ADMIN_PASSCODE`: a strong operator passcode (8–128 characters).
- `RESEND_API_KEY` and `EMAIL_FROM` for verification and password-reset email.
- Payment gateway credentials only when required; keep provider modes in SANDBOX during verification.

Do not paste secrets into GitHub or chat. Do not add `ZENTRIX_DATA_DIR` for Render Free.

## Transactional email

ZENTRIX uses the Resend API for email verification and password-reset links. Verify the sending domain and configure its DNS records before relying on production email delivery. Check `transactionalEmailConfigured` on `/api/health`.

## Automated validation

GitHub Actions runs TypeScript validation, API smoke tests against a temporary PostgreSQL service, and the production Vite build. The smoke tests verify that marketplace and authentication documents are written to PostgreSQL.
