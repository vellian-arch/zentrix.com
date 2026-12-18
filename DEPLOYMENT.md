# ZENTRIX production configuration

## Persistent marketplace storage

The application stores marketplace records and authentication secrets as JSON files. In production, these files must live on a persistent Render disk.

1. Open the Render service for `zentrix.com`.
2. Open **Disk** and attach a persistent disk.
3. Use `/var/data` as its mount path.
4. In **Environment**, set:

   `ZENTRIX_DATA_DIR=/var/data`

5. Save the environment change and deploy.

The server migrates existing `data/zentrix-store.json`, `data/zentrix-auth.json`, or legacy temporary files into the mounted directory when the destination files do not already exist. It never overwrites an existing persistent file.

The health endpoint `/api/health` reports `persistentStorageConfigured: true` when the environment variable is set. This flag confirms configuration, not the disk's backup status.

**Important production limit:** the current application store is a single JSON state file. A persistent disk protects it from redeploys, but it does not provide database transactions or safe multi-instance concurrent writes. Keep the service at one instance for now. Before enabling live money movement or scaling, migrate marketplace and payment state to PostgreSQL with transactional updates and idempotent payment records.

## Transactional email

ZENTRIX uses the Resend email API for email verification and password-reset links.

1. Create a Resend account and verify the sending domain `zentrixopportunities.com`.
2. Add the DNS records Resend provides to the domain's DNS zone.
3. In Render **Environment**, configure:
   - `RESEND_API_KEY`: the Resend API key.
   - `EMAIL_FROM`: for example, `ZENTRIX <no-reply@zentrixopportunities.com>`.
   - `EMAIL_REPLY_TO`: optional monitored support address.
   - `APP_URL`: `https://zentrixopportunities.com`.
4. Redeploy and check `/api/health` for `transactionalEmailConfigured: true`.

New accounts remain unverified until a one-time email link is used. Marketplace actions requiring an authenticated role are blocked until verification. Verification links expire after 30 minutes; password-reset links expire after 15 minutes.

Do not commit API keys or paste them into chat. Enter them only in Render's protected Environment settings.

## Automated validation

The GitHub Actions workflow runs the following checks. The production build script also runs the TypeScript validation and API smoke tests before Vite, so Render's existing `npm install && npm run build` command performs the same checks during deployment:

- `npm run lint` — TypeScript validation.
- `npm test` — API smoke tests covering registration, email verification, password reset, role access, job visibility, proposal/profile privacy, hackathon participation, agreements and delivery approval.
- `npm run build` — production Vite build.
