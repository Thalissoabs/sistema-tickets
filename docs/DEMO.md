# Demo script

A short walkthrough for a reviewer or a customer. The Docker stack is the
recommended path because it exercises nginx, the API and PostgreSQL together.

## Setup

```bash
docker compose up -d --build
docker compose run --rm seed
```

Open **http://localhost:8080**. Mailpit (local SMTP inbox) is at
**http://localhost:8025**; the SMTP host from inside the compose network is
`mailpit`, port `1025`.

| Role | Email | Password |
|---|---|---|
| Admin | `admin@tickets.local` | `Admin123!` |
| Agent | `agent@tickets.local` | `Agent123!` |
| Requester | `requester@tickets.local` | `Requester123!` |

These are demo-only credentials. Never use them in a real deployment.

## 1 — Staff overview

1. Sign in as **admin**.
2. Click **Dashboard**.
3. Point out the four KPIs, the status breakdown and the response targets.
4. Click the **Open** status row.

**Expected:** the list opens at `/tickets?status=OPEN`, the status filter is
already set and only open tickets are listed.

## 2 — Admin area

1. Still as **admin**, click **Users**.
2. Create a user, edit their role, deactivate them and reset a password.
3. Open **Settings**, change the company name and upload a square logo.
4. Open **Email**, enable notifications, use host `mailpit`, port `1025`,
   security **No encryption**, sender `support@example.test`, save, then
   **Send test email**.

**Expected:** the name and logo update immediately in the header, footer,
sign-in page and favicon. Deactivated users can no longer sign in. The test
message arrives in Mailpit at http://localhost:8025.

## 3 — A requester opens a ticket

1. Sign out and sign in as **requester**.
2. The heading is **My tickets** and the table shows only this requester's tickets.
3. Click **New ticket**, fill a title and description, choose **High**, attach a
   PDF or image, submit.
4. Open the ticket and open the attachment; add another file in the
   **Attachments** panel.

**Expected:** the new ticket detail opens with reference `TK-000N`, status
**Open**, the SLA due date calculated from High (8 hours), and the file
available only to people with access to the ticket. Notification e-mails link
to the ticket and never embed the file.

## 4 — Staff triage and reply

1. Sign out, sign in as **admin**.
2. Search for the title from step 3 and open it.
3. Set **Status** to **In progress**, assign **Support Agent**, click **Save changes**.
4. Write a comment and click **Add comment**.

**Expected:** the header badge changes, the history records both changes, and the
comment appears in the conversation. The comment is visibly marked as visible to
the requester.

## 5 — The requester sees the answer

1. Sign out and sign in as **requester**.
2. Open the same ticket.

**Expected:** status **In progress** and the staff comment are visible. There is no
staff **Actions** panel; requesters cannot change status, priority or assignee.

## 6 — Access control

1. Still as **requester**, try `http://localhost:8080/dashboard`.

**Expected:** redirect to **My tickets**; the navigation has no **Dashboard** link.

## 7 — Phone and keyboard

1. Open DevTools → device toolbar → 390 × 844.
2. Reload the ticket list.

**Expected:** the table becomes labelled cards; the title has its own row; nothing
is clipped horizontally.

3. Back at desktop width, press **Tab** once and **Enter**.

**Expected:** “Skip to content” appears, moves focus to `#main`, and the next Tab
enters the page content. Focus rings stay visible.

## Reset the demo

```bash
# Docker project used by this walkthrough
DB_PORT=5440 API_PORT=3002 WEB_PORT=8080 \
  docker compose -p sistema-tickets-e2e down -v
DB_PORT=5440 API_PORT=3002 WEB_PORT=8080 \
  docker compose -p sistema-tickets-e2e up -d
docker compose -p sistema-tickets-e2e run --rm seed
```

The first run applies migrations automatically and the seed recreates the three
users plus five tickets. `down -v` also clears uploads, branding and the SMTP
configuration.

## Talking points

- **Architecture:** modular monolith with a domain layer; one API, one database,
  one static SPA. See `docs/ARCHITECTURE.md`.
- **Security:** short-lived access token in memory, rotating httpOnly refresh
  cookie with reuse detection, RBAC and requester isolation, production defaults
  that disable public registration and API docs. See `SECURITY.md`.
- **Quality gates:** 85 API tests, 24 web tests, 6 Playwright flows, axe audit
  clean on 12 screens, Docker healthchecks and a CI pipeline with an E2E job.
- **Operations:** one-shot migration job, health endpoints, documented backup and
  rollback. See `docs/DEPLOY.md`.
- **Scope honesty:** single-tenant by design; self-service password reset, MFA,
  SSO and inbound e-mail are not in v1.
