# Security

Last review: **2026-11-26** · Scope: API, web, Docker images, CI.

## Reporting

Do not open a public issue for a vulnerability. Contact the maintainer privately
and include reproduction steps, affected version/route and impact. This document
does not publish an e-mail address; use the private channel through which the
project was delivered.

## Threat model

| Asset | Why it matters |
|---|---|
| User passwords | Reused elsewhere; must never be logged or returned |
| Refresh tokens | Long-lived session material |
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
| Passwords | bcrypt (cost 10), policy ≥10 chars, letter + number, max 128 |
| Access token | JWT HS256, 15 min, issuer/audience pinned, algorithm pinned on verify |
| Refresh token | 48 random bytes, SHA-256 at rest, 7 days, rotation on every use |
| Reuse detection | Replayed rotated token revokes every refresh token for the user |
| Cookies | `HttpOnly`, `SameSite=Lax`, `Path=/api/v1/auth`, `Secure` in production |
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
5. **No MFA, self-service password reset or e-mail verification.** Admins can
   reset passwords from `/admin/users`; public registration remains opt-in until
   those flows exist.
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

## Secret handling

- `JWT_SECRET` must be at least 32 random characters and unique per deployment.
- `SETTINGS_ENCRYPTION_KEY` should be a separate random value for SMTP passwords;
  if omitted, the JWT secret is hashed as a local fallback. Rotating it makes the
  stored SMTP password unreadable; the admin must enter it again.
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
```

Expected: web 0 vulnerabilities; API reports the accepted Zod advisory plus
Prisma tooling entries that are absent from the runtime image. Any new advisory
must be triaged here before release.

## Residual risk

The main residual risks are a dependency-level DoS in Zod (not reachable with the
current input shapes), credential stuffing without MFA, malicious attachment
content opened outside the app, and operational mistakes around TLS/cookies.
The deployment checklist in [`docs/DEPLOY.md`](docs/DEPLOY.md) covers the last
one.
