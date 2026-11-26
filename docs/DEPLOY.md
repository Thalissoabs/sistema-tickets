# Deployment

This is the checklist for a real deployment. The compose defaults are for local
development; they use HTTP, a known JWT secret and enable demo flags. Do not copy
them to the internet unchanged.

## Production environment

| Variable | Required | Production value |
|---|---|---|
| `NODE_ENV` | yes | `production` |
| `DATABASE_URL` | yes | PostgreSQL URL with a strong password |
| `JWT_SECRET` | yes | ≥32 random chars, unique per deployment (`openssl rand -base64 48`) |
| `JWT_EXPIRES_IN` | no | `15m` |
| `REFRESH_TOKEN_DAYS` | no | `7` |
| `CORS_ORIGINS` | yes | `https://helpdesk.example.com` |
| `COOKIE_SECURE` | yes | `true` |
| `TRUST_PROXY` | yes | number of proxies in front of the API (`1` for web nginx only, `2` for edge TLS + web nginx) |
| `LOGIN_RATE_LIMIT_MAX` | no | `5` (raise only with a shared limiter) |
| `ENABLE_API_DOCS` | no | `false` |
| `ALLOW_PUBLIC_REGISTRATION` | no | `false` (enable only for self-service signup) |
| `UPLOAD_DIR` | no | `/app/uploads` (must match the mounted volume) |
| `APP_BASE_URL` | yes | Public web origin used in e-mail links (e.g. `https://helpdesk.example.com`) |
| `SETTINGS_ENCRYPTION_KEY` | yes | Random value for encrypting SMTP passwords; keep stable across restarts |
| `LOG_LEVEL` | no | `info` |
| `SEED_*` | no | never set in production |

`COOKIE_SECURE=true` requires HTTPS; without it the browser silently drops the
refresh cookie and users cannot stay signed in.

## Option A — Docker Compose on one host

1. Provision the host and a DNS name; install Docker Engine + Compose.
2. Put the repository or the built images on the host. Build with a version tag:
   ```bash
   docker compose build
   ```
3. Create a production override (do not commit secrets):
   ```yaml
   # compose.prod.yml
   services:
     api:
       environment:
         NODE_ENV: production
         JWT_SECRET: ${JWT_SECRET}
         CORS_ORIGINS: https://helpdesk.example.com
         COOKIE_SECURE: "true"
         TRUST_PROXY: 2          # edge TLS proxy + web nginx
         ENABLE_API_DOCS: "false"
         ALLOW_PUBLIC_REGISTRATION: "false"
     # Do not publish 8080 on 0.0.0.0. Either bind it to 127.0.0.1 for a
     # host-level TLS proxy, or attach an edge proxy to the compose network.
   ```
4. Export `JWT_SECRET` from a secret store, then run migrations:
   ```bash
   docker compose -f docker-compose.yml -f compose.prod.yml up -d db
   docker compose -f docker-compose.yml -f compose.prod.yml run --rm migrate
   ```
5. Create the first admin (never run the demo seed in production):
   ```bash
   ADMIN_EMAIL=admin@example.com \
   ADMIN_PASSWORD='use-a-long-unique-password' \
   ADMIN_NAME='Support Admin' \
   docker compose -f docker-compose.yml -f compose.prod.yml run --rm create-admin
   ```
6. Start the API and web, then put Caddy/Traefik/ALB in front for TLS:
   ```bash
   docker compose -f docker-compose.yml -f compose.prod.yml up -d api web
   ```
7. Verify from inside the host:
   ```bash
   curl -fsS http://127.0.0.1:3002/health/ready
   curl -fsS http://127.0.0.1:8080/ >/dev/null
   ```

If TLS terminates directly in the web nginx (no edge proxy), keep
`TRUST_PROXY=1`. If you add another proxy layer, increase it; a wrong value makes
rate limiting use the proxy IP or trust a spoofed header.

## Option B — Native Node + managed PostgreSQL

1. Build the API (`npm ci && npx prisma generate && npm run build`) and the web
   (`npm ci && npm run build`).
2. Serve `web/dist` with nginx and proxy `/api/` to the API; use the same proxy
   headers as `web/nginx.conf`.
3. Run `npx prisma migrate deploy` from the release directory before starting.
4. Create the admin with `ADMIN_EMAIL=... ADMIN_PASSWORD=... npm run admin:create`.
5. Run the API under systemd/PM2 with the environment table above.

## TLS and reverse proxy

- Terminate TLS at the edge and redirect HTTP → HTTPS.
- Send `Host`, `X-Real-IP`, `X-Forwarded-For` and `X-Forwarded-Proto`.
- Add HSTS at the TLS terminator (`Strict-Transport-Security: max-age=31536000;
  includeSubDomains`) once HTTPS is confirmed.
- Keep `/health` and the database port private; publish only 443.
- The web nginx already sends `X-Content-Type-Options`, `X-Frame-Options: DENY`,
  `Referrer-Policy` and `Permissions-Policy`.
- Swagger (`/api/v1/docs`) is disabled in production; if you enable it
  temporarily, it needs the API CSP and unpkg access.

## Database and file backups

Take a database backup **before every migration** and keep an off-host copy.
Logos and ticket attachments live on the uploads volume, so back it up in the
same run.

```bash
# Compose: database
docker compose exec -T db pg_dump -U tickets -d tickets -Fc > "tickets-$(date +%F-%H%M).dump"

# Compose: uploads volume
docker run --rm -v sistema-tickets_uploads_data:/data -v "$PWD":/backup alpine \
  tar czf "/backup/uploads-$(date +%F-%H%M).tgz" -C /data .

# Managed PostgreSQL
pg_dump "$DATABASE_URL" -Fc -f "tickets-$(date +%F-%H%M).dump"
```

For a native deployment, archive `UPLOAD_DIR` with the same retention as the
database. The volume name depends on the Compose project (`-p`), so check
`docker volume ls` first. Attachments are stored under `<UPLOAD_DIR>/attachments`;
the logo sits at the volume root.

## SMTP and notifications

Configure SMTP at **Admin → Email**. The password is encrypted with
`SETTINGS_ENCRYPTION_KEY` and never returned by the API. Use **Send test email**
before enabling notifications; the test goes to the logged-in admin.

- **Production:** real SMTP relay with STARTTLS/SSL; allow outbound TCP to the
  chosen port. Do not expose Mailpit (ports 1025/8025) on the public host.
- **Local/demo:** the compose stack includes Mailpit at http://localhost:8025
  (SMTP `mailpit:1025` inside the network). It has no authentication.
- The API queues mail in `email_outbox` and retries failed deliveries with
  exponential backoff. A single API process runs the worker; multiple replicas
  need a shared queue or a database lock.
- Notification messages contain a ticket link, not the attachment bytes.

Restore drill (on a separate database, never first on production):

```bash
createdb -h HOST -U USER tickets_restore
pg_restore -h HOST -U USER -d tickets_restore --clean --if-exists backup.dump
psql -h HOST -U USER -d tickets_restore -c "select count(*) from tickets;"
```

Retention: daily backups for 30 days, weekly for 12 weeks, and one restore test
per quarter. Encrypt backups at rest.

## Release and rollback

1. Backup the database.
2. Build and tag images with the commit SHA.
3. Run `migrate` (forward-only).
4. Start the new API/web containers.
5. Run the smoke checks below.
6. Keep the previous image tag until the next release.

Rollback is a previous image plus, if the migration is not backward compatible,
the pre-release database backup. Prisma migrations are forward-only; never edit
`schema_migrations` by hand. A failed migration should be diagnosed from the job
logs and resolved with `prisma migrate resolve` only after understanding the state.

## Smoke checks

```bash
BASE=https://helpdesk.example.com
curl -fsS "$BASE/" >/dev/null
curl -fsS -o /dev/null -w '%{http_code}\n' "$BASE/api/v1/tickets"          # 401
curl -fsS -o /dev/null -w '%{http_code}\n' "$BASE/api/v1/docs"             # 404
curl -fsS -H 'content-type: application/json' \
  -d '{"email":"admin@example.com","password":"…"}' "$BASE/api/v1/auth/login" \
  | head -c 40
```

Then in a browser: sign in, open the dashboard, open a ticket, add a comment, and
confirm the refresh cookie survives a page reload.

## Routine maintenance

- Remove expired/revoked refresh tokens monthly:
  ```sql
  DELETE FROM refresh_tokens
  WHERE expires_at < now() - interval '30 days'
     OR revoked_at < now() - interval '30 days';
  ```
- Review 5xx rates and `/health/ready` failures; ship logs to a central store.
- Alert on disk usage (database, backups) and on repeated 429s.
- Keep the audit log according to the customer's retention policy; it is the
  record of ticket changes.
- Rotate the JWT secret only with a session revocation plan: all access tokens
  become invalid immediately; refresh tokens remain valid until revoked.

## Go-live checklist

- [ ] Strong unique `JWT_SECRET` and database password in a secret store
- [ ] `COOKIE_SECURE=true` and HTTPS verified
- [ ] `TRUST_PROXY` matches the real proxy chain
- [ ] `CORS_ORIGINS` contains only the production origin
- [ ] `ENABLE_API_DOCS=false` and `ALLOW_PUBLIC_REGISTRATION=false`
- [ ] Admin created with `create-admin`; demo seed not run
- [ ] Company name/logo configured in `/admin/settings` (optional)
- [ ] SMTP configured and test e-mail received (if notifications are enabled)
- [ ] `APP_BASE_URL` uses the public HTTPS origin; `SETTINGS_ENCRYPTION_KEY` stored safely
- [ ] Mailpit is not exposed in production
- [ ] Migrations applied and recorded
- [ ] Backup taken and a restore drill completed
- [ ] Only 443 exposed; API/DB ports private
- [ ] Healthchecks and log shipping working
- [ ] Uploads volume mounted and included in backups
- [ ] Smoke checks and browser flow passed
- [ ] Security review in `SECURITY.md` acknowledged
