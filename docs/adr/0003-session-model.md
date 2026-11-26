# ADR 0003 — Access token in memory, rotating refresh cookie

- Status: accepted
- Date: 2026-11-26

## Context

The SPA needs a session that survives reloads without putting long-lived
credentials where JavaScript can read them. Local storage is convenient but
turns any XSS into a permanent account takeover.

## Decision

- Issue a 15-minute HS256 access JWT and keep it **only in module memory**.
- Issue an opaque 7-day refresh token in an `HttpOnly`, `SameSite=Lax` cookie
  scoped to `/api/v1/auth`.
- Rotate the refresh token on every refresh; store only its SHA-256 hash.
- Treat reuse of a rotated token as compromise and revoke the user's whole token
  family.
- Reload the user (active flag and role) on each authenticated request.

## Consequences

- A reload calls `/auth/refresh` and restores the session; no token in
  `localStorage` or `sessionStorage`.
- XSS can still act within the 15-minute access-token window, but cannot exfiltrate
  the refresh token.
- Refresh requests are cookie-authenticated, so CSRF is mitigated by `SameSite=Lax`
  and the narrow cookie path; state-changing endpoints use the Bearer token.
- Reuse detection requires a database write on every refresh; acceptable at this
  scale.
