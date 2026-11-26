# Security

Last review: **2026-11-26** · Scope: API, web, Docker images, CI.

## Reporting

Do not open a public issue for a vulnerability. Contact the maintainer privately
and include reproduction steps, affected version/route and impact. When the
repository has GitHub private vulnerability reporting enabled, use **Security →
Advisories → Report a vulnerability** instead of a public issue. This document
does not publish an e-mail address; use the private channel through which the
project was delivered.

## Threat model

| Asset | Why it matters |
|---|---|
| User passwords | Reused elsewhere; must never be logged or returned |
| Refresh tokens | Long-lived session material |
| MFA secrets and recovery codes | Second factor material; must not leak |
| Password-reset and email-change tokens | Account takeover material; email-change tokens bind a new address |
| Ticket content | May contain internal or personal data |
| Audit trail | Must not be silently altered |
| Deployment secrets | JWT secret, database URL |

Trust boundaries: browser → nginx → API → PostgreSQL. The API is the only
component that talks to the database. Nginx is trusted for `X-Forwarded-*` only
because `TRUST_PROXY` is explicitly configured.

Actors considered: unauthenticated visitors, authenticated requesters, agents,
admins, and an attacker with a stolen access or refresh token.

## Controls in place

| Area | Control |
|---|---|
| Passwords | bcrypt (cost 12), policy 12–128 chars with uppercase, lowercase, number and symbol; demo seed is an explicit local-only exception |
| Access token | JWT HS256, 15 min, issuer/audience pinned, algorithm pinned on verify |
| Refresh token | 48 random bytes, SHA-256 at rest, 7 days, rotation on every use |
| Reuse detection | Replayed rotated token revokes every refresh token for the user |
| Cookies | `HttpOnly`, `SameSite=Lax`, `Path=/api/v1/auth`, `Secure` in production |
| CORS | Only configured origins receive `Access-Control-Allow-Origin`; disallowed origins are not reflected and do not cause 500 |
| Containers | API runs as `node`; web nginx runs as `nginx` from the unprivileged image; only non-sensitive app ports are published in the demo |
| Authorization | Role checks per route; requester isolation returns 404 for foreign tickets |
| Account status | `isActive` reloaded from the database on every authenticated request |
| Login | Generic error, bcrypt dummy hash for unknown/inactive users, 5/min limiter |
| Input | Zod validation on every route, 100 KB JSON limit, Prisma parameterised queries |
| Output | Central error envelope without stack traces; React escapes rendered text |
| Headers | Helmet/CSP on API; `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy` on web |
| Logs | pino redacts authorization, cookies, passwords and tokens |
| CSV | Formula prefixes are escaped; export capped at 5,000 rows |
| Audit | Ticket mutation + activity row in the same transaction; closed tickets immutable |
| Admin users | Role/active changes and password resets require ADMIN; cannot remove own admin access or the last active admin; changes revoke sessions |
| Uploads | Logo PNG/JPEG/WebP by magic bytes, 2 MB; ticket files PDF/images/OOXML/text/CSV by magic bytes, 10 MB each, max 5 per ticket, generated filenames, `nosniff`, force download |
| Attachments | Every download re-checks ticket access; requesters can only see their own tickets; no public file URL |
| E-mail | SMTP password encrypted at rest (AES-256-GCM), never returned; admin-only settings; test recipient fixed to the logged-in admin; outbox deduplicates delivery attempts |
| MFA | TOTP secret AES-256-GCM at rest; recovery codes stored as SHA-256 hashes and consumed once; opaque single-use challenges (5 min); verification rate limit; enabling MFA revokes existing refresh sessions |
| Password reset | 32-byte token, SHA-256 at rest, 30 min, single-use; generic response for unknown/inactive accounts; password change revokes refresh sessions and pending MFA challenges; MFA is not disabled by a reset |
| Email change | Current password required; 32-byte token sent only to the new address; SHA-256 at rest; 30 min, single-use; no confirmation on GET; old address alerted; refresh sessions and pending reset/MFA challenges revoked on confirmation; SMTP required |
| Secrets | `.env` ignored; `.env.example` has placeholders only; JWT secret length enforced |

## Findings from the 2026-11-26 review

### Fixed

1. **Public registration was always on.** Production now defaults to
   `ALLOW_PUBLIC_REGISTRATION=false`; set it to `true` only when self-service
   signup is intended. Covered by an integration test.
2. **Swagger UI and OpenAPI were always public.** Production now defaults to
   `ENABLE_API_DOCS=false`; the compose demo opts in explicitly.
3. **Login timing revealed existing accounts.** Unknown and inactive users now
   go through a bcrypt verification against a dummy hash.
4. **JWT algorithm was not pinned.** Signing and verification now require HS256.
5. **Auth responses could be cached.** `/api/v1/auth/*` sets `Cache-Control:
   no-store`.
6. **The Swagger init script had an invalid literal** and the OpenAPI server
   pointed at `localhost:3001`. The script is valid and the server is `/`
   (current host), so Try-it-out works behind nginx.
7. **Branding uploads** validate magic bytes instead of trusting the multipart
   Content-Type, reject SVG (script vector), cap at 2 MB and serve generated
   filenames with `X-Content-Type-Options: nosniff`.
8. **Admin user management** cannot demote/deactivate the acting admin or remove
   the last active admin; role changes and password resets revoke refresh tokens.
9. **Ticket attachments** are validated by magic bytes, reject SVG/executables,
   use generated storage names, force a download and re-check ticket access on
   every request. The per-ticket limit is enforced server-side.
10. **SMTP credentials** are encrypted with AES-256-GCM using a dedicated
    environment key (JWT-derived fallback for local demo) and never returned by
    the API. Notifications are queued in `email_outbox`, so an SMTP outage does
    not fail ticket operations.
11. **MFA and password reset** use hashed single-use challenges/tokens, rate
    limits and session revocation. Recovery codes are shown once; only hashes
    are stored. The password-reset request never reveals whether an address
    exists and reset does not disable MFA.
12. **Enabling MFA** revokes existing refresh tokens, closing the window in which
    a pre-MFA session could keep refreshing without the second factor.
13. **Self-service email change** requires the current password and a one-time
    link sent to the new address. It rejects a GET confirmation so link scanners
    cannot consume the token, alerts the old address and revokes refresh sessions.
    No pending token is left behind when SMTP is not configured.
14. **Disallowed CORS origins** previously fell through to the global error handler
    and returned 500. The CORS callback now returns no allow header; the browser
    blocks the response and the API keeps its normal status. Covered by an
    integration test and the security probe.
15. **Admin password reset** now revokes pending MFA challenges, password-reset
    tokens and email-change tokens in the same transaction, not only refresh
    tokens.
16. **Self-service password reset** now also invalidates pending email-change
    tokens, preventing a stale change request from surviving a reset.
17. **Last-active-admin protection** is serialized with a PostgreSQL advisory
    lock, so two concurrent demotions cannot both observe two admins and leave
    zero.
18. **The web container** runs nginx as the unprivileged `nginx` user; the image
    listens on 8080 and the compose healthcheck was updated.
19. **Nginx version disclosure** is disabled with `server_tokens off`.

### Accepted / mitigated

1. **Zod advisory GHSA-mrhx-c7xc-m3w5 (high, memory exhaustion).**
   `npm audit --omit=dev` reports `zod < 4.6.6`. The API does not accept
   constrained collections (no `z.array(...).max(...)` inputs) and JSON bodies
   are capped at 100 KB, so the reported path is not reachable through the
   current schemas. The fix requires Zod 4 plus a `zod-to-openapi` major upgrade;
   tracked as a dependency migration, not silently ignored.
2. **Prisma tooling advisories (deepmerge-ts, effect).** These are pulled by the
   Prisma CLI and are not present in the runtime image: the image installs with
   `--omit=dev --omit=optional --omit=peer` and copies only the generated client
   and engine. `npm audit --omit=dev` still flags the lockfile because
   `@prisma/client` declares `prisma` as an optional peer.
3. **bcrypt truncates beyond 72 bytes.** The policy accepts up to 128 characters,
   but only the first 72 bytes matter. Move to Argon2id before allowing
   passphrases; until then, document the limit for admins.
4. **In-memory rate limits.** Effective per API process; scale-out needs Redis or
   edge rate limiting. Login is also limited per IP, so shared NATs share a bucket.
5. **No username or inbound e-mail.** Login remains the email address; public
   registration stays opt-in. Email-change and password-reset delivery depend on
   SMTP, and there is no bounce processing.
6. **No CSP on the SPA.** The web container sends the headers above but not a
   Content-Security-Policy, because the Swagger UI proxied under `/api/` needs
   its own policy. Add a strict SPA CSP when the docs path is separated.
7. **HSTS is not set by the app.** Terminate TLS at the proxy and add HSTS there;
   see `docs/DEPLOY.md`.
8. **The logo/upload volume is only as protected as the host.** Anyone with host
   access can replace files; keep the volume permissions private and include it
   in backups. Multi-replica deployments need shared storage (ADR 0006).
9. **No antivirus scanning of attachments.** Allowed types are rendered as
   downloads, never executed, and SVG is rejected; a malicious PDF/OOXML remains
   a risk if the user opens it in a vulnerable client. A production deployment
   should add an AV scan (ClamAV or a service) before serving files.
10. **SMTP settings are admin-controlled.** An admin can point the server at an
    internal host; this is a trusted-admin capability, but restrict the admin role
    accordingly. There is no inbound e-mail or bounce processing.
11. **Mailpit is for local/demo use only.** It has no authentication; never expose
    ports 8025/1025 on a public host.
12. **MFA is TOTP-only.** There is no SMS/passkey or self-service account-recovery
    process beyond the eight recovery codes. A lost authenticator and all recovery
    codes require an operator-assisted reset (verify identity and clear the MFA
    fields directly); there is no admin MFA-reset UI in v1.
13. **TOTP replay window.** A TOTP code is accepted for one 30-second step of
    drift in each direction, and a code can technically be reused within that
    window; verification is rate limited. Add per-time-step replay tracking if
    the deployment requires stricter guarantees.
14. **Email-dependent flows require SMTP.** Password-reset requests stay generic
    when SMTP is missing; email-change requests fail with 422 and create no pending
    token. Administrators must configure e-mail before relying on either flow.
15. **Access tokens survive an email change for up to 15 minutes.** Refresh
    tokens and pending challenges are revoked immediately, and the UI forces a
    new login; a global token version/denylist is required for instant revocation.
16. **Rotating `SETTINGS_ENCRYPTION_KEY` invalidates MFA secrets** as well as the
    stored SMTP password. Keep it stable and backed up; users must re-enroll MFA
    if it is lost.

## Secret handling

- `JWT_SECRET` must be at least 32 random characters and unique per deployment.
- `SETTINGS_ENCRYPTION_KEY` should be a separate random value for SMTP passwords
  and MFA secrets; if omitted, the JWT secret is hashed as a local fallback.
  Rotating it makes stored SMTP passwords and MFA secrets unreadable; users must
  enter the SMTP password and re-enroll MFA.
- The compose file ships local development secrets; they must not be reused.
- Database credentials belong in the platform secret store or an untracked `.env`.
- Rotating `JWT_SECRET` invalidates all access tokens; refresh tokens remain valid
  until revoked. Revoke sessions in the database when rotating after an incident.
- Never paste production tokens into issues, logs or chat.

## Verification commands

```bash
cd api && npm audit --omit=dev
cd web && npm audit --omit=dev
# Confirm the runtime image has no Prisma CLI (tooling advisories):
docker run --rm --entrypoint sh sistema-tickets-api -c "ls node_modules | grep -E '^(prisma|typescript)$' || echo clean"
python scripts/security-probe.py http://localhost:8080
```

Expected: web 0 vulnerabilities; API reports the accepted Zod/zod-to-openapi
advisory plus Prisma tooling entries that are absent from the runtime image. Any
new advisory must be triaged here before release. Nodemailer is pinned at 10.x
after the 2026 SMTP/addressparser advisories; the current version passes the API
tests and the Mailpit E2E flows.

## Residual risk

The main residual risks are a dependency-level DoS in Zod (not reachable with the
current input shapes), credential stuffing without MFA, malicious attachment
content opened outside the app, TOTP replay inside the drift window, and
operational mistakes around TLS/cookies or SMTP. The deployment checklist in
[`docs/DEPLOY.md`](docs/DEPLOY.md) covers the last one.
