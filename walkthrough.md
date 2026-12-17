# Security Summary

**Reviewed Files**: 14
**Issues Resolved**: 11

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Global Session Hijacking | `server.ts` | 1904 | Switching roles updated a shared global user ID on disk, changing the active persona for all other visitors. | High | Fixed | Removed global current-user state on role switches and issued scoped HMAC-signed session tokens per visitor. |
| Passwordless Sign-In | `server.ts` | 2006 | Submitting a role or email without a password could bypass credential verification. | High | Fixed | Disabled role-only login shortcuts (`403`) and required `scrypt` password hash verification on `/api/auth/login`. |
| Unauthenticated Password Reset | `server.ts` | 2094 | Anyone could trigger `/api/auth/reset-password` without an active session or reset token. | High | Fixed | Required either a signed-in non-admin session or a single-use SHA-256 hashed 15-minute reset token, plus token revocation. |
| Missing Token Revocation | `server.ts` | 1998 | Signing out of Admin Operations or suspending a user left previously issued tokens valid until expiry. | High | Fixed | Added persistent token versioning (`tv` claim) bumped on admin logout, password changes, and user suspension. |
| Cross-Tenant Ownership Bypass | `server.ts` | 263 | Multiple endpoints fell back to a default organization ID when a caller lacked one, allowing unauthorized edits across orgs. | High | Fixed | Removed the default organization fallback and enforced strict `isOrgOwner` / `isAgreementClientOwner` checks across jobs, agreements, and hackathons. |
| Excess Data Exposure in Bootstrap | `server.ts` | 1747 | `/api/marketplace/bootstrap` returned all users, webhook logs, payout accounts, agreements, and internal commission metadata to non-admin clients. | High | Fixed | Scoped non-admin bootstrap responses strictly to the caller's own profile, agreements, applications, payout rails, and zeroed commission fields. |
| Duplicate Checkout Replay | `server.ts` | 2640 | Re-submitting payment for an already funded installment re-processed fees and triggered duplicate payouts. | High | Fixed | Added an idempotency guard (`409 Conflict`) rejecting checkout requests once an installment already has `paidAt` recorded. |
| Unvalidated Financial Inputs | `server.ts` | 3600 | Negative, `NaN`, or unbounded budgets, bids, and prize pools could corrupt escrow and payout math. | Medium | Fixed | Added strict `Number.isFinite` and min/max bounds across jobs, proposals, profiles, reviews, and hackathons. |
| Out-of-Order Workflow States | `server.ts` | 3685 | Participants could register or submit to completed hackathons, or trigger invalid delivery/review/dispute transitions. | Medium | Fixed | Locked completed/judged hackathons, restricted agreements to active confirmed states, and prevented payout retries on disputed/refunded items. |
| Permissive Link & Prototype Checks | `server.ts` | 276 | Link validation missed IPv6 local ranges, URL credentials, and `.internal` hostnames; judging scores used unsafe object indexing. | Medium | Fixed | Blocked private IPv6/IPv4/metadata hosts and URL credentials in `isSafeHttpUrl`, sanitized text inputs, and used `Object.hasOwn` guards on judging scores. |
| Frontend Error & State Sync Bugs | `src/pages/FreelancerWorkspace.tsx` | 82 | Failed workspace actions left uncaught promise rejections or miscalculated public escrow totals after scoping. | Low | Fixed | Added inline alert banners and `try/catch` handlers across workspace forms, fixed `JobDetailPage` initial load, validated 4-digit card input, and wired `publicEscrowVolume`. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Dependency Security | `package.json` | Audited all 260 resolved packages (`bun audit`) with 0 known vulnerabilities found. |
| Admin Access & Credentials | `server.ts` | Admin access requires either `ZENTRIX_ADMIN_PASSCODE` or first-run `scrypt` passcode setup, protected by constant-time comparison and a 10 req/min rate limit. |
| Commission Secrecy | `server.ts` | The 40% ZENTRIX commission on project escrow and sponsored hackathons is calculated server-side and stripped from all non-admin API responses and public pages. |
| XSS & Safe Navigation | `src/utils/url.ts` | React escapes rendered text with zero raw HTML injection sinks; external URLs pass through `safeExternalHref` before rendering in links. |
| Security Headers & Rate Limits | `server.ts` | Enforces `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`, HSTS, and sliding-window rate limits across auth and mutation routes. |

## PoC Verification

### Cross-Visitor Session Isolation & Credential Enforcement
#### Summary
| Field | Value |
|---|---|
| Issue Type | Broken Authentication & Shared Session State |
| Impact | High |
| Affected File | `server.ts:1904` |
| Test Scenario | Sending `POST /api/auth/switch-role` with `{"role": "COMPANY"}` and `{"role": "ADMIN"}`, then fetching `GET /api/marketplace/bootstrap` as a new visitor, and attempting `POST /api/auth/login` without a password. |

#### How It Was Fixed
Role switching now issues a visitor-specific HMAC-signed token scoped strictly to non-privileged showcase personas without modifying server-wide state, while `/api/auth/login` blocks role shortcuts (`403`) and validates `scrypt` password hashes (`401`).

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `POST /api/auth/switch-role` arrives with `{"role": "COMPANY"}` or `{"role": "ADMIN"}` | Checked at `server.ts:1905` (`ADMIN` returns `403`; `COMPANY` issues an isolated token without editing global state) |
| 2 | A fresh `GET /api/marketplace/bootstrap` request without a token executes | Resolved at `server.ts:1879` cleanly to the default showcase freelancer persona |
| 3 | `POST /api/auth/login` arrives with missing password or `{"role": "COMPANY"}` | Rejected at `server.ts:2011` (`403`) and `server.ts:2049` (`401`) |

#### Conclusion
**Fix Verified** - Visitors can no longer hijack another user's active role or sign in without valid password verification.

---

### Cross-Organization Access Control & Commission Secrecy
#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Ownership Verification & Sensitive Data Exposure |
| Impact | High |
| Affected File | `server.ts:1747` |
| Test Scenario | Fetching `GET /api/marketplace/bootstrap` as a non-admin user, attempting `PATCH /api/jobs/:jobId/status` on a Company role as an Individual Client, and inspecting Company hackathon judging responses for commission fields. |

#### How It Was Fixed
Removed the fallback to a default organization ID across workspace and hackathon handlers, enforced `isOrgOwner` / `isAgreementClientOwner`, and filtered `sanitizeStateForViewer` and `sanitizeHackathonForViewer` for non-admin sessions.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Unauthenticated `GET /api/marketplace/bootstrap` enters `sanitizeStateForViewer` | Verified at `server.ts:1782`: returns only 1 scoped user, `[]` webhooks, and `0` for all commission fields |
| 2 | `PATCH /api/jobs/:jobId/status` is sent by `INDIVIDUAL_CLIENT` targeting a `COMPANY` job | Blocked at `isOrgOwner` check (`403 Forbidden`) |
| 3 | `POST /api/hackathons/:id/judge` completes automated payouts (`$10,000` pool -> `$6,000` winner payout) | Verified at `server.ts:3958` & `1720`: non-admin sees `0` commission while Admin ledger records the `$4,000` (40%) retention |

#### Conclusion
**Fix Verified** - Non-admin callers are isolated to their own records and never receive internal commission metrics or other users' private data.

---

### Duplicate Checkout Replay, SSRF URLs & Token Revocation
#### Summary
| Field | Value |
|---|---|
| Issue Type | Payment Replay, Server-Side Request Forgery Check, and Revoked Session Acceptance |
| Impact | High |
| Affected File | `server.ts:2640` |
| Test Scenario | Re-submitting `POST /api/agreements/:id/checkout` on a paid `UPFRONT_40` installment, submitting `http://169.254.169.254/latest/meta-data/` to `/api/hackathons/:id/submit`, and reusing an Admin token after `POST /api/auth/admin-logout`. |

#### How It Was Fixed
Added an `installment.paidAt` conflict guard, strengthened `isSafeHttpUrl` against private IPv4/IPv6/metadata hosts, and incremented persistent token versions on logout, suspension, and password resets.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `POST /api/agreements/:id/checkout` targets an installment with `paidAt !== null` | Blocked at `server.ts:2640` with `409 Conflict` |
| 2 | `POST /api/hackathons/:id/submit` receives `http://169.254.169.254/latest/meta-data/` | Rejected by `isSafeHttpUrl` (`server.ts:276`) with `400 Bad Request` |
| 3 | `POST /api/auth/admin-logout` increments `tv`, followed by `PATCH /api/admin/settings` using the old token | Rejected by `resolveAuthenticatedUser` token version check (`401 Unauthorized`) |

#### Conclusion
**Fix Verified** - Replay payments, unsafe internal URLs, and logged-out or reset tokens are all rejected before any state mutation occurs.
