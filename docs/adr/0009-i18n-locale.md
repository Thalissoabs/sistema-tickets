# ADR 0009 — Locale selection and localized transactional e-mail

- Status: accepted
- Date: 2026-11-26

## Context

The UI, API error messages and transactional e-mails were English-only. The
product needs Brazilian Portuguese and English, with a switch that survives a
reload and with e-mails that match the recipient's language. Translating only
the React tree would leave API errors and the password-reset message in English.

## Decision

**UI.** Keep two typed dictionaries, `en` and `pt-BR`, with parity enforced by
`ptBR satisfies Record<TranslationKey, string>`. `I18nProvider` owns the active
locale, persists it in `localStorage`, updates `<html lang>` and formats dates
and relative times with `Intl`. The initial locale comes from `?lang=`, then
storage, then the browser languages; the fallback is English. The selector is
available on public auth pages and in the authenticated header.

**API errors.** The API returns stable `error.code` values. The frontend maps
codes to translated messages through `lib/api-error.ts`; server messages remain
English for logs and diagnostics and are not shown directly.

**E-mail.** `users.locale` stores the recipient preference. `PATCH
/auth/me/locale` updates it. Password-reset requests accept an optional `locale`
(the current UI), falling back to the stored preference. Ticket notifications
render subject, greeting, body and status labels in the recipient locale;
`email_outbox` stores the rendered message, so the worker remains locale-agnostic.

**Scope.** User-entered ticket titles, descriptions and comments are never
translated. Attachments and stored HTML are not language-specific. Adding a
third language requires a new dictionary and a `SupportedLocale` update.

## Consequences

- Dictionaries must stay in parity; a test compares their keys.
- Adding or changing a visible string requires both dictionaries, or the key
  parity test fails.
- The reset request is public; the optional locale is validated against a closed
  enum and cannot inject template content.
- E-mail locale is a preference, not a security boundary. Changing it does not
  alter authorization or token lifetime.
- `users.locale` is a nullable-compatible migration with default `en`, so existing
  rows remain valid.
- Windows treats `Docs` and `docs` as the same directory; the HTML report lives
  under the existing `docs/relatorio-tecnico.html` path rather than a separate case-only
  directory.
