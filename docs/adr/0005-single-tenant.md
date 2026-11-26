# ADR 0005 — Single-tenant deployment

- Status: accepted
- Date: 2026-11-26

## Context

The target customer is one small business or one union department. Multi-tenancy
would require an organisation model, tenant-aware queries, per-tenant branding
and stronger isolation testing before the first customer.

## Decision

One deployment serves one organisation. There is no `tenant_id`; every user and
ticket belongs to the deployment. Branding and settings, when added, will be
deployment-wide rows rather than per-tenant configuration.

## Consequences

- Queries and authorization stay simple; a missing tenant filter cannot leak data
  across customers because there is only one customer per database.
- Each customer needs its own database, backups and upgrade window.
- Onboarding is a deployment, not a signup.
- If multi-tenancy becomes necessary, it is a schema and authorization migration,
  not a configuration flag; the decision must be revisited explicitly.
