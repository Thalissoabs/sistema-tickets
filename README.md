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
