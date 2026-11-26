# ADR 0007 — Attachments, SMTP settings and the outbox

- Status: accepted
- Date: 2026-11-26

## Context

Support conversations need screenshots, PDFs and Office documents, not only
text. The same deployment must also notify requesters and agents by e-mail.
Attachments are private to a ticket; SMTP credentials are deployment secrets;
an SMTP outage must not fail a ticket operation.

## Decision

**Attachments.** Store files under `<UPLOAD_DIR>/attachments` with generated
names. Keep metadata (ticket, optional comment, uploader, original name, MIME,
size) in `attachments`. Validate the bytes by magic bytes, accept PDF/PNG/JPEG/
WebP/DOCX/XLSX/PPTX/TXT/CSV, cap each file at 10 MB and each ticket at five
files. Downloads go through `GET /attachments/:id/download`, which re-checks the
ticket access rule; no file is served from a public path. SVG and executables are
rejected, and files are sent with `Content-Disposition: attachment` and
`nosniff`.

**SMTP.** Store host, port, security mode, username, sender and the encrypted
password in the singleton `app_settings` row. The password is encrypted with
AES-256-GCM using `SETTINGS_ENCRYPTION_KEY` and is never returned by the API.
The admin page has a **Send test email** action that sends only to the logged-in
admin. Notifications are inserted into `email_outbox` and a single in-process
worker sends them with exponential retries; the worker only runs in
`server.ts`, so API tests do not start it.

**Notification policy.** A requester receives a creation confirmation, status
changes and staff comments. An assignee receives assignment and requester
comments. Unassigned requester comments notify active admins/agents. Messages
contain a ticket link and never embed attachment bytes. Mailpit is the local
SMTP sink; production uses a real relay.

## Consequences

- Database and uploads volume must be backed up together. The API and worker
  share the same PostgreSQL database and volume.
- A malicious PDF/OOXML is still a client-side risk; the app forces download but
  does not scan for malware. Add AV scanning before high-assurance deployment.
- The outbox worker is single-process. Multiple API replicas need a shared queue
  or a database lock; the current single-host deployment is explicit.
- SMTP configuration is an ADMIN capability, including choosing the target
  host; restrict the admin role accordingly.
- The e-mail test validates SMTP connectivity, not SPF/DKIM/reputation. Those
  remain operational responsibilities documented in `docs/DEPLOY.md`.
