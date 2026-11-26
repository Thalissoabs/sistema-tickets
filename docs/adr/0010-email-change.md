# ADR 0010 — Self-service account email change

- Status: accepted
- Date: 2026-11-26

## Context

The sign-in identity is the email address. The admin user editor deliberately
does not expose it, and the API schema does not accept it. Users needed a way to
change their own address without letting an administrator silently take over an
account or letting an unverified address become the login.

## Decision

**Request.** `POST /auth/email-change/request` requires a valid access token and
the current password. The new address is normalized (trim + lowercase) and must
differ from the current one and be free. A 32-byte opaque token is generated;
only its SHA-256 hash is stored in `email_change_tokens`, with a 30-minute expiry.
Any previous unused token for the user is removed. The request returns `202`
without revealing whether the address exists to an attacker who does not already
control the session.

**Verification.** The link is sent to the **new** address through the durable
outbox (`transactional: true`, so it works with ticket notifications disabled).
The old address remains active until the link is used. The link points to
`/confirm-email?token=...`; the page does not confirm on GET, because mail
scanners and link previews issue GET requests. The user must press the button,
which sends the token in a POST.

**Confirmation.** `POST /auth/email-change/confirm` consumes the token in a
transaction, checks the address is still free, updates `users.email`, revokes all
refresh tokens, deletes pending MFA challenges and password-reset tokens, removes
other pending email-change tokens, and queues a notice to the old address. A
unique conflict rolls the transaction back and leaves the token usable.

**Session behavior.** The refresh cookie is revoked immediately. An already
issued access token remains valid until its 15-minute expiry because the API does
not maintain an access-token denylist; the UI sends the user back to login after
confirmation. This matches the password-reset session behavior and is documented
as a limit, not hidden.

**Scope.** The admin user editor still cannot edit email addresses. Users can
change their own only. There is no username, no email alias and no inbound mail.
SMTP must be configured; without it the request returns `422` and no token is
left pending.

## Consequences

- A compromised session alone is not enough: the current password is required.
- A compromised old mailbox cannot complete a change; the token goes to the new
  address.
- The old mailbox is alerted after the change, which helps detect an account
  takeover.
- The token is single-use and expires, but delivery depends on the outbox worker
  and SMTP; the request fails honestly when delivery is not configured.
- Access tokens issued before the change live for at most 15 minutes. If immediate
  global revocation becomes a requirement, add a session/token version claim
  rather than pretending the current behavior is instantaneous.
- The endpoint is rate-limited (`EMAIL_CHANGE_RATE_LIMIT_MAX`, default 5 per 15
  minutes) and is covered by API integration tests and a Mailpit E2E flow.
