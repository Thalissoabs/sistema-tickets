# SistemaTickets

Helpdesk ticket management — self-hosted, bilingual and auditable.

**Status:** v1.0 release candidate — API, SPA, dashboard, admin users, branding, attachments, SMTP notifications, TOTP MFA, password reset, self-service email change, PT-BR/EN, Docker, E2E and CI.

**License:** [Apache-2.0](LICENSE). **Scope:** one deployment per organisation (single-tenant).

## Stack

- **API:** Node.js · TypeScript · Express · Prisma · PostgreSQL
- **Web:** React · Vite · TypeScript · custom CSS
- **Quality:** ESLint · Prettier · Vitest · Supertest · Playwright (e2e)
- **Infra:** Docker Compose · nginx · GitHub Actions

## Documentation

- [`docs/INSTALL.md`](docs/INSTALL.md) — instalação guiada, HTTPS, admin e troubleshooting.
- [`docs/WINDOWS-WSL2.md`](docs/WINDOWS-WSL2.md) — Windows via WSL2/Docker Desktop.
- [`docs/relatorio-tecnico.html`](docs/relatorio-tecnico.html) — relatório técnico consolidado (HTML offline).
- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — components, flows, data model.
- [`docs/MANUTENCAO.md`](docs/MANUTENCAO.md) — module map, invariants, runbooks and change checklist.
- [`docs/FUNCIONALIDADES.md`](docs/FUNCIONALIDADES.md) — feature registry and baseline evidence.
- [`docs/PLANO-FASE-D.md`](docs/PLANO-FASE-D.md) — i18n, identity, audit and reporting plan.
- [`docs/QUALITY-GATE.md`](docs/QUALITY-GATE.md) — mandatory phase gate and evidence.
- [`docs/security/MATRIZ-AUTORIZACAO.md`](docs/security/MATRIZ-AUTORIZACAO.md) — roles and endpoint authorization.
- [`docs/security/AUDITORIA-2026-11-26.md`](docs/security/AUDITORIA-2026-11-26.md) — internal audit, findings and retest.
- [`docs/security/MODELO-AMEACAS.md`](docs/security/MODELO-AMEACAS.md) — STRIDE and trust boundaries.
- [`docs/security/REGISTRO-RISCOS.md`](docs/security/REGISTRO-RISCOS.md) — accepted risks and review triggers.
- [`docs/adr/`](docs/adr/) — architecture decision records.
- [`SECURITY.md`](SECURITY.md) — threat model, controls, review findings.
- [`docs/DEPLOY.md`](docs/DEPLOY.md) — production environment, TLS, backups, rollback.
- [`docs/DEMO.md`](docs/DEMO.md) — five-minute walkthrough and reset.
- [`docs/ACESSIBILIDADE.md`](docs/ACESSIBILIDADE.md) — axe and keyboard evidence.

## Structure

```
SistemaTickets/
├── api/            Express API (domain, http, infra, prisma, tests)
├── web/            React client
├── docs/           architecture and decisions
└── docker-compose.yml
```

## Quick start (Docker)

![Dashboard](docs/screenshots/dashboard.png)

### Requirements

- Linux x86_64/arm64 with Docker Engine and Docker Compose v2.
- Ports **8080** (web), **3002** (API) and **5440** (PostgreSQL) available locally; the installer binds them to `127.0.0.1`.
- 2 vCPU / 2 GB RAM / 10 GB free disk is a practical starting point for the demo; size production for your own volume and retention.
- Internet access to pull the base images and, for `--https`, the Caddy image.

### Demo in one command

```bash
git clone <repository-url> SistemaTickets
cd SistemaTickets
./install.sh --demo
```

The installer creates an untracked `.env` with fresh secrets, starts the stack, runs migrations and seeds demo data. Open http://localhost:8080 and see [`docs/DEMO.md`](docs/DEMO.md) for the seed accounts. Mailpit is at http://localhost:8025.

### Production

```bash
./install.sh
```

It asks for the first ADMIN, writes a `chmod 600` `.env`, builds/migrates and runs a smoke test. If you provide a DNS name, it can configure HTTPS with Caddy:

```bash
./install.sh --domain helpdesk.example.com --https
```

Before exposing the service, read the full checklist in [`docs/INSTALL.md`](docs/INSTALL.md) and [`docs/DEPLOY.md`](docs/DEPLOY.md): DNS, TLS, SMTP, backups, MFA, proxy trust and restore drill.

### Manual Compose (advanced)

```bash
cp .env.example .env   # demo defaults; edit secrets before any public use
docker compose up -d --build
docker compose run --rm seed          # demo only; omit in production
# production admin:
docker compose run --rm -e ADMIN_EMAIL=admin@example.com \
  -e ADMIN_PASSWORD='use-a-strong-password' create-admin
```

### Development

```bash
cp api/.env.example api/.env
docker compose up -d db
cd api && npm install
npx prisma migrate dev
npm run prisma:seed
npm run dev
```

```bash
cd web
cp .env.example .env
npm install
npm run dev
```

Web: http://localhost:5173 · API: http://localhost:3001

### E2E

```bash
cd web
npx playwright install chromium
npm run e2e                    # expects the compose stack on :8080
E2E_BASE_URL=http://localhost:5173 npm run e2e   # or the Vite dev server
```

The suite covers the staff dashboard, the requester → admin → requester flow
(create, assign, status change, comment), admin user management, company
branding, attachments, SMTP settings and a real test email through Mailpit,
TOTP enrollment/login/recovery, password reset through Mailpit, self-service email
change through Mailpit, PT-BR/EN switching, role-based access and login validation.

### Frontend

- Staff dashboard at `/dashboard`: totals, overdue count, average resolution,
  status breakdown with links, response targets and the next deadlines.
- Admin area: `/admin/users` (create, edit role, activate/deactivate, reset
  password), `/admin/settings` (company name and logo) and `/admin/email`
  (SMTP server, sender, test email and notification toggle).
- Company branding is public: name and logo appear on the sign-in page,
  navigation, footer and favicon.
- Ticket and comment attachments: up to five files per ticket, 10 MB each, with
  a download protected by the ticket's permissions.
- Email notifications for ticket creation, comments, status changes and
  assignments, queued with retries. Notification e-mails link to the ticket and
  never embed the files.
- Optional TOTP MFA for every role, with a QR enrollment flow and eight
  single-use recovery codes. Admins without MFA get a reminder in the navigation
  and dashboard.
- Self-service password reset by e-mail: a one-time link expires in 30 minutes,
  always gets a generic response and revokes active refresh sessions. The reset
  and ticket notification e-mails follow the recipient locale.
- Self-service email change: the account owner confirms the current password, a
  one-time link goes to the new address and expires in 30 minutes. The old
  address is alerted and refresh sessions are revoked after confirmation.
- PT-BR and English interface, selected from the sign-in/header language control;
  the choice persists and updates `<html lang>` and `Intl` date formatting.
- Ticket list and detail, comments, history, role-aware actions, CSV export.
- Tables become labelled cards below 640 px; keyboard navigation and focus
  states are covered.
- Automated axe-core audit and manual keyboard checks are documented in
  [`docs/ACESSIBILIDADE.md`](docs/ACESSIBILIDADE.md).

### Demo accounts

| Role | Email | Password |
|---|---|---|
| Admin | `admin@tickets.local` | `admin12345` |
| Agent | `agent@tickets.local` | `agent12345` |
| Requester | `requester@tickets.local` | `requester12345` |

These are seed-only credentials; never reuse them outside local development.
They intentionally bypass the strong password policy. Any password created or
changed through the API requires 12+ characters with uppercase, lowercase, a
number and a symbol.

## Scripts (api)

| Script | What it does |
|---|---|
| `npm run dev` | Start with tsx watch |
| `npm run build` | Compile to `dist/` |
| `npm run lint` | ESLint |
| `npm run typecheck` | `tsc --noEmit` |
| `npm test` | Unit tests (Vitest) |
| `npm run prisma:migrate` | Prisma migrate dev |
| `npm run prisma:seed` | Seed demo data |
| `npm run admin:create` | Create/reset an admin from `ADMIN_EMAIL` / `ADMIN_PASSWORD` |

## API (v1)

Base: `http://localhost:3001/api/v1`

| Method | Path | Auth | What it does |
|---|---|---|---|
| POST | `/auth/register` | public | Creates a REQUESTER |
| POST | `/auth/login` | public | Returns access token + refresh cookie |
| POST | `/auth/refresh` | cookie | Rotates the refresh token |
| POST | `/auth/logout` | cookie | Revokes the refresh token |
| GET | `/auth/me` | Bearer | Current user |
| PATCH | `/auth/me/locale` | Bearer | Updates the current user language (`en` or `pt-BR`) |
| POST | `/users` | ADMIN | Creates a user with any role |
| GET | `/users` | ADMIN/AGENT | Lists active users; admins can add `?includeInactive=true` |
| PATCH | `/users/:id` | ADMIN | Updates name, role or active state |
| POST | `/users/:id/password` | ADMIN | Resets the password and revokes sessions |

### Branding

| Method | Path | Auth | What it does |
|---|---|---|---|
| GET | `/branding` | public | Company name and logo metadata |
| GET | `/branding/logo` | public | Logo bytes (PNG, JPEG or WebP) |
| PUT | `/branding` | ADMIN | Updates the name and/or uploads a logo (multipart, ≤2 MB) |
| DELETE | `/branding/logo` | ADMIN | Removes the logo |

### Attachments and e-mail

| Method | Path | Auth | What it does |
|---|---|---|---|
| POST | `/tickets/:id/attachments` | ticket access | Uploads up to 5 files (10 MB each) to a ticket or comment |
| GET | `/attachments/:id/download` | ticket access | Downloads a file with the original name |
| GET | `/email` | ADMIN | SMTP settings; the password is never returned |
| PUT | `/email` | ADMIN | Updates SMTP settings; the password is encrypted at rest |
| POST | `/email/test` | ADMIN | Sends a test message to the logged-in admin |

### Account security

| Method | Path | Auth | What it does |
|---|---|---|---|
| GET | `/auth/mfa` | user | Returns MFA status and recovery-code count |
| POST | `/auth/mfa/setup` | user | Creates a TOTP secret and otpauth URL |
| POST | `/auth/mfa/enable` | user | Verifies the first code and returns recovery codes once |
| POST | `/auth/mfa/verify` | public | Completes an MFA challenge with a TOTP or recovery code |
| POST | `/auth/mfa/disable` | user | Disables MFA with password + current factor |
| POST | `/auth/mfa/recovery-codes` | user | Replaces recovery codes |
| POST | `/auth/password-reset/request` | public | Sends a generic reset response and queues the link; optional `locale` localizes the e-mail |
| POST | `/auth/password-reset/confirm` | public | Consumes a one-time token and sets a new password |
| POST | `/auth/email-change/request` | user | Verifies the current password and sends a one-time link to the new address |
| POST | `/auth/email-change/confirm` | public | Confirms the new address, alerts the old one and revokes refresh sessions |

### Tickets

| Method | Path | Auth | What it does |
|---|---|---|---|
| POST | `/tickets` | any | Creates a ticket; SLA due date comes from priority |
| GET | `/tickets` | any | Paginated list (`page`, `pageSize`, `status`, `priority`, `category`, `assignedToId`, `q`, `sort`, `order`) |
| GET | `/tickets/:id` | any | Ticket detail (requesters only see their own) |
| PATCH | `/tickets/:id` | ADMIN/AGENT | Status, priority, assignee, title, description, category |
| GET | `/tickets/stats` | ADMIN/AGENT | Counts by status, overdue, average resolution time |
| GET | `/tickets/export.csv` | ADMIN/AGENT | CSV export with the same filters |
| GET | `/tickets/:id/comments` | any (own) | Comments in chronological order |
| POST | `/tickets/:id/comments` | any (own) | Adds a comment; closed tickets reject with 409 |
| GET | `/tickets/:id/activity` | any (own) | Audit timeline with actor and before/after values |

- OpenAPI 3.0 document: `GET /api/v1/openapi.json` · interactive reference:
  `GET /api/v1/docs` (enabled in development and the compose demo; disabled by
  default in production).
- `POST /auth/register` is opt-in in production (`ALLOW_PUBLIC_REGISTRATION`).

- Requesters see **only their own** tickets; asking for someone else's returns **404** (does not leak existence).
- Status follows `OPEN → IN_PROGRESS → RESOLVED → CLOSED`; `RESOLVED → IN_PROGRESS` reopens. Anything else is **409** with the allowed transitions.
- `CLOSED` is immutable; assignment only accepts active AGENT/ADMIN users (422 otherwise).
- Changing priority recalculates `dueAt` from the ticket's creation time.
- Every creation and mutation writes an `activity_logs` row.

- Access token: JWT, 15 minutes, sent as `Authorization: Bearer <token>`.
- Refresh token: opaque, `httpOnly` cookie scoped to `/api/v1/auth`, rotated on every use. Reuse of a rotated token revokes the whole session family.
- Errors always return `{ error: { code, message, details? }, requestId }`.

## Tests

Integration tests use a **dedicated PostgreSQL** at `localhost:5439` and database
`tickets_test`, not the demo database. Start a disposable test container:

```bash
docker run -d --rm --name sistema-tickets-test-db \
  -e POSTGRES_USER=tickets -e POSTGRES_PASSWORD=tickets \
  -e POSTGRES_DB=tickets_test -p 127.0.0.1:5439:5432 postgres:16-alpine
cd api && npm test
```

The suite applies migrations automatically before running. Do not point this
container at the demo volume.

Web tests and E2E:

```bash
cd web
npm test          # 35 component/unit tests
npm run e2e       # 10 Playwright flows (compose stack required)
```

Current evidence: **105 API tests**, **35 web tests**, **10 E2E flows**, axe clean
on 17 scripted screens (21 in the accumulated table, `docs/ACESSIBILIDADE.md`).

## License

Apache License 2.0 — see [LICENSE](LICENSE). The license does not grant permission to use the project's name, logo or trademarks beyond customary descriptive use.

## Scope and limits

- Single-tenant: one deployment serves one organisation.
- SMTP is outbound only; inbound e-mail-to-ticket, customer portal, SSO/passkeys and multi-tenancy are out of scope for v1.
- Internal audit and test evidence are documented; they are not a substitute for an independent pentest or compliance certification.
- The demo compose is not a production configuration. Use `install.sh` and the checklist, not a public port with default secrets.
