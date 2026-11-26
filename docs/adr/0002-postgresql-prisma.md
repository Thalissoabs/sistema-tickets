# ADR 0002 — PostgreSQL and Prisma

- Status: accepted
- Date: 2026-11-26

## Context

Tickets, comments, users and audit events are relational and need transactional
consistency. The team wants typed queries and a migration history without
maintaining a hand-written data layer.

## Decision

Use PostgreSQL 16 as the only durable store and Prisma as the ORM/migration
tool. Schema uses snake_case table and column names via `@@map`/`@map`. Complex
aggregations (average resolution time) use parameterised raw SQL when Prisma's
query API is not expressive enough.

## Consequences

- Foreign keys, unique constraints and transactions enforce invariants close to
  the data.
- Migrations are versioned in `api/prisma/migrations` and applied by a one-shot
  `migrate` service before the API starts.
- Prisma's CLI and engine add image size and a dev-only advisory surface; the
  runtime image excludes the CLI and copies the generated client/engine from the
  build stage.
- A future move to another database would require replacing raw SQL and
  rethinking enum/index types.
