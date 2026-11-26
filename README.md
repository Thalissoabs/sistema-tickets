# SistemaTickets

Helpdesk ticket management — a production-shaped full-stack application.

**Status:** in development (session 1 — foundation).

## Stack

- **API:** Node.js · TypeScript · Express · Prisma · PostgreSQL
- **Web:** React · Vite · TypeScript · custom CSS
- **Quality:** ESLint · Prettier · Vitest · Supertest · Playwright (e2e)
- **Infra:** Docker Compose · GitHub Actions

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
| GET | `/users` | ADMIN/AGENT | Lists active users (optional `?role=`) |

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
