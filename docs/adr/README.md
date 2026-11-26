# Architecture decision records

| ADR | Decision |
|---|---|
| [0001](0001-modular-monolith.md) | Modular monolith with a separate SPA |
| [0002](0002-postgresql-prisma.md) | PostgreSQL and Prisma |
| [0003](0003-session-model.md) | Access token in memory + rotating refresh cookie |
| [0004](0004-same-origin-proxy.md) | Same-origin nginx proxy in Docker |
| [0005](0005-single-tenant.md) | Single-tenant deployment |
| [0006](0006-branding-assets.md) | Branding assets on a local volume |
| [0007](0007-attachments-and-email.md) | Attachments, SMTP settings and the outbox |
| [0008](0008-mfa-password-reset.md) | TOTP MFA and password reset by e-mail |
| [0009](0009-i18n-locale.md) | PT-BR/EN locale selection and localized e-mail |
| [0010](0010-email-change.md) | Self-service account email change |

Format: context → decision → consequences. New decisions should add a numbered
file and update this table; superseding an ADR means adding a new one rather than
rewriting history.
