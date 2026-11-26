# Demo script

A short walkthrough for a reviewer or a customer. The Docker stack is the
recommended path because it exercises nginx, the API and PostgreSQL together.

## Setup

```bash
./install.sh --demo
```

O instalador cria o `.env` com segredos locais, sobe o perfil `demo` (inclui
Mailpit) e roda o seed. Para uma stack já instalada, os comandos manuais são:

```bash
docker compose up -d --build
docker compose run --rm seed
```

Open **http://localhost:8080**. Mailpit (local SMTP inbox) is at
**http://localhost:8025**; the SMTP host from inside the compose network is
`mailpit`, port `1025`.

| Role | Email | Password |
|---|---|---|
| Admin | `admin@tickets.local` | `admin12345` |
| Agent | `agent@tickets.local` | `agent12345` |
| Requester | `requester@tickets.local` | `requester12345` |

These are demo-only credentials. Never use them in a real deployment. They
intentionally bypass the strong password policy; passwords created or changed
through the API require 12+ characters with uppercase, lowercase, a number and a
symbol.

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
3. Set **Status** to **In progress**, assign **Agent**, click **Save changes**.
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

## 8 — Optional: two-factor authentication

1. Sign in as **admin** and open **Enable MFA** in the navigation.
2. Scan the QR code with an authenticator app (or copy the manual secret).
3. Enter the current six-digit code and confirm.
4. Save the eight recovery codes shown once; they are not displayed again.
5. Sign out and sign in again: the password is followed by the authenticator
   code. Use a recovery code to prove the fallback works.

**Expected:** the code is required after the password; a recovery code works
once and is then consumed; the admin navigation stops showing the MFA reminder.

## 9 — Password reset

1. Sign out and open **Forgot your password?** on the login page.
2. Submit the requester's e-mail.
3. In Mailpit, open the reset message and follow the link.
4. Choose a new password, then sign in with it; the old password and old refresh
   session must fail.

**Expected:** the request shows the same generic confirmation for known and
unknown addresses; the link is single-use and expires after 30 minutes; the
reset does not disable MFA if it was enabled.

## 10 — Language

1. On the sign-in page, change **Language** to **Português (Brasil)**.
2. Reload the page.

**Expected:** the interface, dates and validation messages are in Portuguese;
the choice survives the reload. The e-mail templates for the recipient's locale
are also localized (the reset test above uses the current UI locale).

## 11 — Email change

1. Sign in as a user and open **Security**.
2. In **Email address**, enter a new address and the current password; submit.
3. Open the new address in Mailpit and follow the confirmation link.
4. Sign in again with the new address.

**Expected:** the old address remains active until confirmation; the link is
single-use and expires after 30 minutes; the old address receives a notice; the
old refresh session no longer rotates.

## Reset the demo

```bash
docker compose down -v
./install.sh --demo --force --non-interactive
```

O `down -v` também apaga uploads, branding, SMTP e todos os dados. O instalador
recria o `.env` (reaproveitando os segredos existentes), migra e roda o seed.

## Talking points

- **Architecture:** modular monolith with a domain layer; one API, one database,
  one static SPA. See `docs/ARCHITECTURE.md`.
- **Security:** short-lived access token in memory, rotating httpOnly refresh
  cookie with reuse detection, RBAC and requester isolation, production defaults
  that disable public registration and API docs. See `SECURITY.md`.
- **Quality gates:** 105 API tests, 35 web tests, 10 Playwright flows, axe
  audit clean on 17 scripted screens in EN + PT-BR, Docker healthchecks and a CI
  pipeline with an E2E job.
- **Operations:** one-shot migration job, health endpoints, documented backup and
  rollback. See `docs/DEPLOY.md`.
- **Scope honesty:** single-tenant by design; SSO and inbound e-mail are not in
  v1. MFA is TOTP-only and email-dependent flows require SMTP.
