# SistemaTickets

Helpdesk ticket management — a production-shaped full-stack application.

**Status:** v1 complete — API, SPA, dashboard, admin users, company branding, attachments, SMTP notifications, Docker, E2E and CI.

## Stack

- **API:** Node.js · TypeScript · Express · Prisma · PostgreSQL
- **Web:** React · Vite · TypeScript · custom CSS
- **Quality:** ESLint · Prettier · Vitest · Supertest · Playwright (e2e)
- **Infra:** Docker Compose · nginx · GitHub Actions

## Documentation

- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — components, flows, data model.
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

## Getting started

```bash
cp api/.env.example api/.env
docker compose up -d db
cd api && npm install
npx prisma migrate dev --name init
npm run prisma:seed
npm run dev
```

API: http://localhost:3001 · health: `GET /health`

### Web

```bash
cd web
cp .env.example .env
npm install
npm run dev
```

Web: http://localhost:5173

### Docker

The full stack (Postgres, migration job, API and nginx-served web) runs with:

```bash
docker compose up -d --build
docker compose run --rm seed   # demo users + tickets, first run only
```

- Web: http://localhost:8080
- API: http://localhost:3002
- Mailpit: http://localhost:8025 (SMTP on port 1025, for local delivery tests)
- Migrations run automatically in the `migrate` service before the API starts.
- The API stores uploaded logos and attachments in the `uploads_data` volume; back it up with the database.
- Override host ports with `DB_PORT`, `API_PORT` and `WEB_PORT`.
- The compose file uses a local development JWT secret, HTTP cookies,
  public registration and API docs for the demo; production settings are in
  [`docs/DEPLOY.md`](docs/DEPLOY.md).
- If the local dev database is already using port 5439, run the stack under a
  separate project and port to avoid sharing the volume:
  `DB_PORT=5440 docker compose -p sistema-tickets-stack up -d --build`.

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
role-based access and login validation.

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
- Ticket list and detail, comments, history, role-aware actions, CSV export.
- Tables become labelled cards below 640 px; keyboard navigation and focus
  states are covered.
- Automated axe-core audit and manual keyboard checks are documented in
  [`docs/ACESSIBILIDADE.md`](docs/ACESSIBILIDADE.md).

### Demo accounts

| Role | Email | Password |
|---|---|---|
| Admin | `admin@tickets.local` | `Admin123!` |
| Agent | `agent@tickets.local` | `Agent123!` |
| Requester | `requester@tickets.local` | `Requester123!` |

These are seed-only credentials; never reuse them outside local development.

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

Integration tests run against a **separate database** (`tickets_test`) so demo data is never touched:

```bash
docker exec sistema-tickets-db createdb -U tickets tickets_test   # once
npm test
```

The suite applies migrations automatically before running.

Web tests and E2E:

```bash
cd web
npm test          # 24 component/unit tests
npm run e2e       # 6 Playwright flows (compose stack required)
```

Current evidence: **85 API tests**, **24 web tests**, **6 E2E flows**, axe clean
on 12 screens (`docs/ACESSIBILIDADE.md`).
