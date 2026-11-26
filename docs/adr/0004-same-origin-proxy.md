# ADR 0004 — Same-origin nginx proxy for the Docker stack

- Status: accepted
- Date: 2026-11-26

## Context

Serving the SPA and API from different origins requires CORS configuration and
careful cookie rules. For a small deployment, fewer moving parts are safer.

## Decision

In Docker, nginx serves the built SPA and proxies `/api/` to `api:3001`. The web
build uses `VITE_API_URL=/api/v1`, so browser requests are same-origin. The API
trusts exactly one proxy hop (`TRUST_PROXY=1`) so rate limits see the client IP
from `X-Forwarded-For`.

In local development, Vite (`:5173`) and the API (`:3001`) remain separate and
CORS allows only the Vite origin.

## Consequences

- No CORS in the deployed topology and the refresh cookie is same-site by
  construction.
- nginx owns static caching, compression and security headers; the API keeps its
  own CSP for Swagger UI.
- Proxy headers are a trust boundary: deploying without a proxy must set
  `TRUST_PROXY=0`, and adding another proxy requires increasing the hop count.
- The Docker topology differs slightly from `npm run dev`; E2E runs against the
  Docker stack to cover the real path.
