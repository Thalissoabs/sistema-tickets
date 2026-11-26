import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import * as api from "../api/client";
import { ApiError } from "../api/client";
import { useAuth } from "../auth/AuthContext";
import { t } from "../i18n/en";
import { formatDateTime } from "../lib/format";
import type { EmailSettings, EmailSettingsInput } from "../types";

type SecureMode = EmailSettings["secure"];

export function AdminEmailPage() {
  const { user } = useAuth();
  const [settings, setSettings] = useState<EmailSettings | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [host, setHost] = useState("");
  const [port, setPort] = useState("587");
  const [secure, setSecure] = useState<SecureMode>("starttls");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [clearPassword, setClearPassword] = useState(false);
  const [fromName, setFromName] = useState("");
  const [fromEmail, setFromEmail] = useState("");
  const [replyTo, setReplyTo] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  function applySettings(next: EmailSettings): void {
    setSettings(next);
    setEnabled(next.enabled);
    setHost(next.host);
    setPort(String(next.port));
    setSecure(next.secure);
    setUsername(next.username);
    setFromName(next.fromName);
    setFromEmail(next.fromEmail);
    setReplyTo(next.replyTo);
    setPassword("");
    setClearPassword(false);
  }

  useEffect(() => {
    let active = true;
    api
      .getEmailSettings()
      .then((loaded) => {
        if (active) applySettings(loaded);
      })
      .catch((caught) => {
        if (active) {
          setError(caught instanceof ApiError ? caught.message : t("email.loadError"));
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setSaving(true);
    setError(null);
    setNotice(null);

    const input: EmailSettingsInput = {
      enabled,
      host: host.trim(),
      port: Number(port),
      secure,
      username: username.trim(),
      fromName: fromName.trim(),
      fromEmail: fromEmail.trim(),
      replyTo: replyTo.trim(),
      clearPassword,
      ...(password.length > 0 ? { password } : {}),
    };

    try {
      const updated = await api.updateEmailSettings(input);
      applySettings(updated);
      setNotice(t("email.saved"));
    } catch (caught) {
      setError(caught instanceof ApiError && caught.status < 500 ? caught.message : t("email.error"));
    } finally {
      setSaving(false);
    }
  }

  async function handleTest(): Promise<void> {
    setTesting(true);
    setError(null);
    setNotice(null);
    try {
      const result = await api.sendTestEmail();
      setNotice(t("email.testSent", { email: result.to }));
      applySettings(await api.getEmailSettings());
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : t("email.testFailed"));
    } finally {
      setTesting(false);
    }
  }

  if (loading) {
    return (
      <div className="page-center" role="status" aria-live="polite">
        <span className="spinner" aria-hidden="true" />
        <p>{t("email.loading")}</p>
      </div>
    );
  }

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h1>{t("email.title")}</h1>
          <p className="muted">{t("email.subtitle")}</p>
        </div>
      </div>

      <section className="panel">
        <form className="form" onSubmit={handleSubmit}>
          <div className="field field--check">
            <label htmlFor="email-enabled">
              <input
                id="email-enabled"
                type="checkbox"
                checked={enabled}
                onChange={(event) => setEnabled(event.target.checked)}
              />
              <span>
                {t("email.enabled")}
                <span className="form__hint">{t("email.enabledHint")}</span>
              </span>
            </label>
          </div>

          <div className="form__row">
            <div className="field">
              <label htmlFor="email-host">{t("email.host")}</label>
              <input
                id="email-host"
                value={host}
                onChange={(event) => setHost(event.target.value)}
                placeholder={t("email.hostPlaceholder")}
                maxLength={255}
              />
            </div>
            <div className="field field--port">
              <label htmlFor="email-port">{t("email.port")}</label>
              <input
                id="email-port"
                type="number"
                min={1}
                max={65535}
                value={port}
                onChange={(event) => setPort(event.target.value)}
              />
            </div>
          </div>

          <div className="field">
            <label htmlFor="email-security">{t("email.security")}</label>
            <select
              id="email-security"
              value={secure}
              onChange={(event) => setSecure(event.target.value as SecureMode)}
            >
              <option value="starttls">{t("email.security.starttls")}</option>
              <option value="ssl">{t("email.security.ssl")}</option>
              <option value="none">{t("email.security.none")}</option>
            </select>
          </div>

          <div className="form__row">
            <div className="field">
              <label htmlFor="email-username">{t("email.username")}</label>
              <input
                id="email-username"
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                maxLength={255}
                autoComplete="username"
              />
              <p className="form__hint">{t("email.usernameHint")}</p>
            </div>
            <div className="field">
              <label htmlFor="email-password">{t("email.password")}</label>
              <input
                id="email-password"
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                maxLength={500}
                autoComplete="new-password"
              />
              <p className="form__hint">
                {settings?.passwordConfigured
                  ? t("email.passwordConfigured")
                  : t("email.passwordEmpty")}
              </p>
            </div>
          </div>

          {settings?.passwordConfigured ? (
            <div className="field field--check">
              <label htmlFor="email-clear-password">
                <input
                  id="email-clear-password"
                  type="checkbox"
                  checked={clearPassword}
                  onChange={(event) => setClearPassword(event.target.checked)}
                />
                {t("email.clearPassword")}
              </label>
            </div>
          ) : null}

          <div className="form__row">
            <div className="field">
              <label htmlFor="email-from-name">{t("email.fromName")}</label>
              <input
                id="email-from-name"
                value={fromName}
                onChange={(event) => setFromName(event.target.value)}
                maxLength={120}
              />
            </div>
            <div className="field">
              <label htmlFor="email-from-email">{t("email.fromEmail")}</label>
              <input
                id="email-from-email"
                type="email"
                value={fromEmail}
                onChange={(event) => setFromEmail(event.target.value)}
                maxLength={254}
              />
            </div>
          </div>

          <div className="field">
            <label htmlFor="email-reply-to">{t("email.replyTo")}</label>
            <input
              id="email-reply-to"
              type="email"
              value={replyTo}
              onChange={(event) => setReplyTo(event.target.value)}
              maxLength={254}
            />
            <p className="form__hint">{t("email.replyToHint")}</p>
          </div>

          {error ? (
            <p className="form__error" role="alert">
              {error}
            </p>
          ) : null}
          {notice ? (
            <p className="form__success" role="status">
              {notice}
            </p>
          ) : null}

          <div className="email-test">
            <div>
              <strong>{t("email.test")}</strong>
              <p className="form__hint">
                {t("email.testHint", { email: user?.email ?? "" })}
              </p>
              <p className="form__hint">
                {settings?.lastTestAt
                  ? t("email.lastTest", {
                      when: formatDateTime(settings.lastTestAt),
                    }) +
                    " · " +
                    (settings.lastTestOk ? t("email.lastTestOk") : t("email.lastTestFailed"))
                  : t("email.neverTested")}
              </p>
              {settings?.lastTestError ? (
                <p className="form__hint email-test__error">{settings.lastTestError}</p>
              ) : null}
            </div>
            <button
              type="button"
              className="button button--secondary"
              onClick={() => void handleTest()}
              disabled={testing || saving}
            >
              {testing ? t("email.testing") : t("email.test")}
            </button>
          </div>

          <div className="form__actions">
            <button type="submit" className="button button--primary" disabled={saving || testing}>
              {saving ? t("email.saving") : t("email.save")}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
