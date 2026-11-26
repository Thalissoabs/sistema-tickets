# ADR 0008 — TOTP MFA and password reset by e-mail

- Status: accepted
- Date: 2026-11-26

## Context

Passwords alone are a single point of failure. The deployment already has an
outbound SMTP service and an e-mail outbox, so it can deliver a reset link
without adding another provider. MFA must be optional for all roles, with a
visible reminder for administrators, and must not require a paid identity
provider.

## Decision

**MFA.** Use TOTP (RFC 6238, SHA-1, six digits, 30-second period) with an
authenticator app. The secret is encrypted with the same AES-256-GCM key used
for SMTP credentials. Enrollment confirms one code before enabling the factor
and returns eight recovery codes once; only SHA-256 hashes of the normalized
codes are stored. Disabling or regenerating recovery codes requires the password
plus a current TOTP or unused recovery code. Enabling MFA revokes existing
refresh tokens so a pre-MFA session cannot keep rotating tokens without the
factor.

**Login challenge.** A password login on an MFA-enabled account creates an
opaque 32-byte challenge stored as SHA-256 with a five-minute expiry. The API
returns only the challenge token and `mfaRequired`; no access or refresh token is
issued. `POST /auth/mfa/verify` consumes the challenge and accepts a current TOTP
or one unused recovery code, then issues the normal session. A wrong code does
not consume the challenge and is rate-limited.

**Password reset.** `POST /auth/password-reset/request` always returns the same
202 response, whether the address exists, is inactive or is unknown. For active
accounts it invalidates previous unused tokens and creates a 32-byte token,
stored as SHA-256 with a 30-minute expiry, then queues an e-mail through the
existing outbox. The message contains a link with `APP_BASE_URL` and never
contains a password. `POST /auth/password-reset/confirm` consumes the token,
validates the existing password policy, revokes every refresh token and pending
MFA challenge, and leaves MFA enabled.

## Consequences

- SMTP must be configured for reset delivery. If it is missing, the endpoint is
  still generic and no message is sent; this is documented as a deployment
  prerequisite.
- Password reset does not disable MFA. A user who lost both the authenticator
  and recovery codes needs an administrator-assisted reset and re-enrollment.
- `SETTINGS_ENCRYPTION_KEY` becomes critical: rotating or losing it makes MFA
  secrets unreadable and forces re-enrollment. It belongs in the secret store
  and backups.
- TOTP can be replayed inside its drift window. Verification is rate-limited;
  stricter deployments can add a per-time-step counter.
- The outbox is still single-worker. Multiple API replicas need a shared queue or
  database lock, as with ticket notifications.
- Recovery codes and challenges are single-use rows, so no plaintext secret is
  stored in the database. The e-mail outbox temporarily contains the reset link
  (and therefore the token) until the worker sends it; protect database access
  and backups accordingly.
