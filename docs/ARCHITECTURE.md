# Architecture

SistemaTickets is a single-tenant helpdesk for small teams. One deployment serves
one organisation; users, tickets and settings live in that deployment's database.

## Goals and non-goals

**Goals**

- Clear ticket lifecycle with SLA deadlines, assignment, comments and an audit trail.
- Small operational footprint: one API, one web container, one PostgreSQL database.
- Secure defaults that are easy to explain and audit.
- A UI that works on a phone and with a keyboard.

**Non-goals (v1)**

- Per-organisation branding, custom roles or SSO.
- Inbound e-mail, public customer portal, SSO/passkeys and multi-tenancy.
  Attachments, SMTP, MFA, password reset and self-service email change are in
  scope; see ADR 0007/0008/0010.
- Horizontal scaling and a shared rate-limit store.

## System context

```mermaid
flowchart LR
  staff[Staff browser] -->|HTTPS| proxy[nginx]
  requester[Requester browser] -->|HTTPS| proxy
  proxy -->|/api/*| api[Express API]
  proxy -->|static SPA| spa[React build]
  api --> db[(PostgreSQL)]
  api -->|JSON logs| stdout[Container stdout]
```

In development the proxy is replaced by two processes: Vite on `:5173` and the
API on `:3001`, with CORS restricted to the Vite origin.

## Runtime topology

| Component | Development | Docker Compose |
|---|---|---|
| Web | Vite dev server `:5173` | nginx `:8080` (proxies `/api/`) |
| API | `tsx watch` `:3001` | Node `:3001`, published as `:3002` |
| Database | PostgreSQL `:5439` | PostgreSQL `:5432`, published as `:5440` |
| Migrations | `prisma migrate dev` | one-shot `migrate` service |
| Seed | `npm run prisma:seed` | `docker compose run --rm seed` |
| Logo storage | `api/uploads/` | `uploads_data` volume mounted at `/app/uploads` |

The API is stateless apart from PostgreSQL: access tokens are signed, refresh
tokens are rows. Any number of API replicas can share the database, but the
current rate limiter is in-memory per process (see known limits).

## Code organisation

Operational detail, invariants and runbooks live in [`MANUTENCAO.md`](MANUTENCAO.md).

```
api/src/
  domain/        SLA, status machine, password policy, CSV escaping — no I/O
  application/   auth, ticket, comment, user, branding, attachment and email use cases; Prisma transactions
  http/          Express app, routes, schemas, middleware, error mapping
  infra/         config, Prisma client, logger, password/token/crypto helpers
  openapi/       registry that generates the OpenAPI 3.0 document
web/src/
  api/           typed fetch client, token refresh, ApiError
  auth/          AuthContext (access token in memory)
  branding/      public company name/logo context and favicon
  components/    layout, brand mark, badges, states, forms, attachments, timeline
  pages/         login, list, detail, create, dashboard, admin users/settings/email, 404
  lib/           formatting, attachment validation and dashboard helpers
  i18n/          en + pt-BR dictionaries, provider, locale detection
```

Dependency rule: `domain` imports nothing from Express or Prisma; `application`
imports domain + Prisma; `http` imports application; `infra` is shared. This
keeps SLA and status rules testable without a database.

## Request lifecycle

1. `helmet` sets security headers, including the CSP used by Swagger UI.
2. CORS checks the origin allow-list (browser calls only).
3. Compression, a 100 KB JSON limit and cookie parsing run.
4. A request id is attached to `res.locals` and to every log line.
5. `pino-http` logs the request; `/health` is excluded.
6. A global 300 req/min limiter protects the API.
7. Routes authenticate with a Bearer access token, then enforce roles.
8. Unknown routes return the standard error envelope; the error handler maps
   Zod, Prisma and application errors to stable codes (`401`, `403`, `404`, `409`,
   `422`, `500`) and never exposes stack traces.

Auth endpoints add `Cache-Control: no-store` and a 5/min login limiter
(configurable with `LOGIN_RATE_LIMIT_MAX`).

## Authentication and sessions

```mermaid
sequenceDiagram
  participant B as Browser
  participant A as API
  participant D as PostgreSQL
  B->>A: POST /auth/login (email, password)
  A->>D: find user + verify bcrypt
  alt TOTP enabled
    A->>D: insert short-lived MFA challenge
    A-->>B: mfaRequired + challenge token
    B->>A: POST /auth/mfa/verify (code or recovery code)
    A->>D: consume challenge + verify factor
  end
  A->>D: insert refresh token hash
  A-->>B: access token (JSON) + refresh cookie (httpOnly)
  B->>A: GET /tickets (Authorization: Bearer ...)
  A->>D: verify user isActive + role
  A-->>B: data
  B->>A: POST /auth/refresh (cookie)
  A->>D: revoke old row, create new row
  A-->>B: new access token + rotated cookie
```

- Access token: JWT HS256, 15 minutes, issuer/audience pinned; the role in the
  token is ignored in favour of the database role.
- Refresh token: 48 random bytes, stored as SHA-256, 7 days, cookie scoped to
  `/api/v1/auth` with `HttpOnly` and `SameSite=Lax`. `Secure` defaults to on in
  production and can be disabled only for local HTTP (`COOKIE_SECURE`).
- Reuse of a rotated token revokes every refresh token for that user.
- TOTP is optional per user. The secret is encrypted at rest, and the first
  valid code creates eight single-use recovery codes (hashes only). Enabling MFA
  revokes existing refresh tokens, so a pre-MFA session cannot silently bypass
  the factor.
- MFA challenges are opaque random tokens stored as a hash, expire after five
  minutes and are single-use. A wrong code does not consume the challenge, but
  verification is rate limited.
- Requester deactivation takes effect on the next request because the API reloads
  the user; access tokens are not trusted for `isActive` or role.
- Logout revokes the presented refresh token and clears the cookie.
- Password-reset links use a 32-byte random token (SHA-256 at rest), expire in
  30 minutes and are single-use. The request always returns the same message;
  unknown/inactive accounts get no message. Confirming a reset revokes every
  refresh token and pending MFA challenge, but does not disable MFA.
- Email-change links use the same token shape and TTL, but are sent to the new
  address after the current password is checked. Confirmation re-checks that the
  address is free, revokes refresh sessions/reset tokens/challenges, alerts the
  old address and never confirms on a GET request.

## Authorization matrix

| Capability | ADMIN | AGENT | REQUESTER |
|---|---|---|---|
| See all tickets | yes | yes | only own |
| Create ticket | yes | yes | yes |
| Update status/priority/assignee | yes | yes | no |
| Comment | yes | yes | own tickets |
| See stats/dashboard | yes | yes | no |
| Export CSV | yes | yes | no |
| List users | yes | yes | no |
| Create users | yes | no | no |

Requester requests for other tickets return `404`, not `403`, to avoid leaking
existence.

## Ticket lifecycle and SLA

```
OPEN ──▶ IN_PROGRESS ──▶ RESOLVED ──▶ CLOSED
                 ▲            │
                 └────────────┘  (reopen)
```

`CLOSED` is terminal. Every transition is validated in `domain/ticket-status.ts`
and produces an activity row in the same transaction. Due dates are computed
from the priority at creation (or when priority changes, from the original
creation time):

| Priority | SLA |
|---|---|
| URGENT | 4 h |
| HIGH | 8 h |
| MEDIUM | 24 h |
| LOW | 72 h |

## Data model

```mermaid
erDiagram
  USER ||--o{ REFRESH_TOKEN : owns
  USER ||--o{ TICKET : creates
  USER ||--o{ TICKET : is_assigned
  USER ||--o{ COMMENT : writes
  USER ||--o{ ACTIVITY_LOG : acts
  TICKET ||--o{ COMMENT : has
  TICKET ||--o{ ACTIVITY_LOG : has
```

| Table | Purpose | Notable columns |
|---|---|---|
| `users` | Staff and requesters | `email` unique, `role`, `is_active`, `password_hash`, `locale` (`en`/`pt-BR`) |
| `refresh_tokens` | Rotating sessions | `token_hash` unique, `expires_at`, `revoked_at`, `ip`, `user_agent` |
| `tickets` | Requests | `number` autoincrement → `TK-0001`, `status`, `priority`, `category`, `due_at`, `resolved_at`, `closed_at` |
| `comments` | Conversation | `ticket_id`, `author_id`, `body` |
| `activity_logs` | Audit trail | `action`, `from_value`, `to_value`, `metadata` JSON |
| `attachments` | Files on tickets/comments | `ticket_id`, `comment_id`, original/storage name, MIME, size |
| `email_outbox` | Durable notification queue | recipient, subject, text/html, status, attempts, next attempt |
| `app_settings` | Singleton deployment settings | branding plus SMTP host/port/security/encrypted password and sender |
| `mfa_recovery_codes` | One-time MFA recovery codes | `user_id`, SHA-256 `code_hash`, `used_at` |
| `mfa_challenges` | Short-lived login challenges | `user_id`, SHA-256 `token_hash`, `expires_at`, `used_at` |
| `password_reset_tokens` | One-time reset links | `user_id`, SHA-256 `token_hash`, `expires_at`, `used_at` |
| `email_change_tokens` | One-time links sent to a new address | `user_id`, normalized `new_email`, SHA-256 `token_hash`, `expires_at`, `used_at` |

Indexes cover `tickets(status, priority)`, `due_at`, `assigned_to_id`,
`created_by_id`, `comments(ticket_id, created_at)` and
`activity_logs(ticket_id, created_at)`. All identifiers are CUIDs; ticket numbers
are human-readable and independent.

## API surface

Base path `/api/v1`. The OpenAPI document is generated from the same Zod schemas
used for validation and is served at `/api/v1/openapi.json` (Swagger UI at
`/api/v1/docs`). Docs are enabled in development and disabled by default in
production (`ENABLE_API_DOCS`).

| Area | Endpoints |
|---|---|
| Auth | `POST /auth/register` (optional), `/auth/login`, `/auth/mfa/verify`, `/auth/password-reset/request`, `/auth/password-reset/confirm`, `/auth/email-change/request`, `/auth/email-change/confirm`, `/auth/refresh`, `/auth/logout`, `GET /auth/me`, `PATCH /auth/me/locale` |
| MFA | `GET /auth/mfa`, `POST /auth/mfa/setup`, `/auth/mfa/enable`, `/auth/mfa/disable`, `/auth/mfa/recovery-codes` |
| Users | `GET /users`, `POST /users`, `PATCH /users/:id`, `POST /users/:id/password` |
| Branding | `GET /branding`, `GET /branding/logo`, `PUT /branding`, `DELETE /branding/logo` |
| Attachments | `POST /tickets/:id/attachments`, `GET /attachments/:id/download` |
| Email | `GET/PUT /email`, `POST /email/test` |
| Tickets | `GET/POST /tickets`, `GET/PATCH /tickets/:id`, `GET /tickets/stats`, `GET /tickets/export.csv` |
| Collaboration | `GET/POST /tickets/:id/comments`, `GET /tickets/:id/activity` |
| Ops | `GET /health`, `GET /health/ready` |

## Frontend

- React 19 + React Router 7, CSS custom properties, no UI framework.
- Access token lives in module memory; page reload calls `/auth/refresh` and
  restores the session from the httpOnly cookie.
- `RequireAuth` gates the shell; `RequireRole` protects `/dashboard` and the
  admin routes `/admin/users`, `/admin/settings` and `/admin/email`.
- `/account/security` is available to every role: e-mail change (current password
  plus verification at the new address), TOTP enrollment, QR code, recovery codes
  and disable/regenerate actions. `/confirm-email` is public and only exposes the
  one-time token action, never the pending address. Admins without MFA see an
  warning styling in the navigation and a reminder in the dashboard.
- `/forgot-password`, `/reset-password` and `/confirm-email` are public routes;
  the pages read their one-time token from the query string and never submit on
  GET, so link scanners cannot consume it.
- Branding is loaded once from the public `/branding` endpoint; the company name
  and logo flow into the login page, navigation, footer and favicon.
- Attachments are uploaded after the ticket/comment is created; their download
  URLs always point back through the API, never to a public file path.
- All API errors become `ApiError` with status/code, so pages can distinguish
  validation, auth and generic failures.
- Strings live in `src/i18n/en.ts` and `pt-BR.ts`; `I18nProvider`/`useI18n` selects the locale, persists it in `localStorage`, updates `<html lang>` and formats dates/numbers with `Intl`. The API persists the preference in `users.locale` and accepts an optional `locale` in password-reset requests; e-mails are rendered in the recipient locale.
- Tables become labelled cards under 640 px; charts are text + bars, never colour-only.

## Observability

- JSON logs (pino) with `service`, request id, method, URL and status.
- `Authorization`, cookies, passwords and tokens are redacted.
- `/health` is liveness; `/health/ready` verifies the database.
- Docker healthchecks gate the API and web startup; the migrate job must exit 0.

## Testing

| Layer | Tool | Scope |
|---|---|---|
| Unit | Vitest | SLA, status machine, strong passwords, CSV, tokens, TOTP/recovery codes, dashboard helpers |
| API integration | Vitest + Supertest + PostgreSQL | Auth, MFA, password reset, email change, RBAC, ticket lifecycle, comments, audit, CSV, OpenAPI |
| Web components | Vitest + Testing Library | Forms, badges, dashboard, MFA setup/login, reset pages, i18n parity/switch, error/empty states |
| E2E | Playwright (Chromium) | Dashboard filter, requester→admin→requester, RBAC, login validation, TOTP/recovery, password reset and email change through Mailpit |
| Accessibility | axe-core in Chrome + manual keyboard | 17 scripted screens in EN and PT-BR (21 in the accumulated table) |

## Known limits and trade-offs

- Single tenant; no organisation table. A second customer needs a second deployment.
- Logos and attachments live on a local/volume filesystem; multi-replica
  deployments need shared object storage instead.
- The email outbox is processed by a single in-process worker; multiple API
  replicas need a shared queue/worker or a database lock.
- SMTP is outbound only; inbound email, bounce handling and delivery webhooks are out of scope.
- MFA is TOTP only. There is no SMS/passkey option; recovery codes are the only fallback if the authenticator is lost. Password reset does not disable MFA.
- Password-reset delivery depends on SMTP being configured. With no SMTP host the request is acknowledged generically but no message is sent; email-change requests fail with 422 and leave no pending token.
- In-memory rate limits and no shared cache; scale-out requires Redis or edge limits.
- SSO and passkeys are out of v1. Email change requires a working SMTP configuration; access tokens remain valid until expiry (15 min) after the change, while refresh sessions are revoked immediately.
- Bcrypt truncates inputs beyond 72 bytes; the password policy accepts up to 128
  characters (documented in `SECURITY.md`).
- The dashboard computes “needs attention” from two API calls instead of a
  dedicated endpoint; acceptable at small-team volumes.
- CSV export is capped at 5,000 rows and is generated synchronously.

## Decisions

See [`docs/adr/`](adr/) for the decision records behind the modular monolith,
PostgreSQL/Prisma, the session model, the same-origin proxy and single-tenancy.
