# ADR 0001 — Modular monolith with a separate SPA

- Status: accepted
- Date: 2026-11-26

## Context

The product targets small support teams. The team is small, the operational
budget is low, and the domain is still changing. Independent services would add
deployment, networking and observability overhead before there is a scaling
problem.

## Decision

Build one API deployable (Express + TypeScript) organised in layers, plus one
static SPA (React/Vite). The API is a modular monolith: domain, application,
HTTP and infrastructure modules with a one-way dependency rule. The SPA is
served by nginx and talks to the API over `/api/v1`.

## Consequences

- One database, one API deployment, one web deployment.
- Domain rules are testable without HTTP or Prisma.
- A module can be extracted later if a real boundary appears, but there is no
  independent scaling today.
- The web and API can be released together; no cross-service versioning.
