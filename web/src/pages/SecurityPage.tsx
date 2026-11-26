import { useEffect, useState } from "react";
import { toDataURL } from "qrcode";
import type { FormEvent } from "react";
import {
  disableMfa,
  enableMfa,
  getMfaStatus,
  regenerateRecoveryCodes,
  requestEmailChange,
  setupMfa,
  ApiError,
} from "../api/client";
import { useAuth } from "../auth/AuthContext";
import type { MfaSetup, MfaStatus } from "../types";
import { t } from "../i18n";
import { apiErrorMessage } from "../lib/api-error";

type Action = "disable" | "regenerate" | null;

export function SecurityPage() {
  const { user, refreshUser } = useAuth();
  const [status, setStatus] = useState<MfaStatus | null>(null);
  const [setup, setSetup] = useState<MfaSetup | null>(null);
  const [qrCode, setQrCode] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [action, setAction] = useState<Action>(null);
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [newEmail, setNewEmail] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [emailBusy, setEmailBusy] = useState(false);
  const [emailNotice, setEmailNotice] = useState<string | null>(null);
  const [emailError, setEmailError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void getMfaStatus()
      .then((current) => {
        if (active) setStatus(current);
      })
      .catch(() => {
        if (active) setError(t("security.loadError"));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!setup) {
      setQrCode(null);
      return;
    }
    let active = true;
    void toDataURL(setup.otpauthUrl, { margin: 1, width: 220 })
      .then((dataUrl) => {
        if (active) setQrCode(dataUrl);
      })
      .catch(() => {
        if (active) setQrCode(null);
      });
    return () => {
      active = false;
    };
  }, [setup]);

  function resetMessages(): void {
    setError(null);
    setNotice(null);
  }

  async function handleEmailChange(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setEmailError(null);
    setEmailNotice(null);
    setEmailBusy(true);
    try {
      await requestEmailChange(newEmail.trim(), currentPassword);
      setNewEmail("");
      setCurrentPassword("");
      setEmailNotice(t("accountEmail.sent"));
    } catch (caught) {
      if (caught instanceof ApiError && caught.status === 401) {
        setEmailError(t("accountEmail.passwordError"));
      } else if (caught instanceof ApiError && caught.code === "CONFLICT") {
        setEmailError(t("accountEmail.inUse"));
      } else {
        setEmailError(apiErrorMessage(caught, "accountEmail.error"));
      }
    } finally {
      setEmailBusy(false);
    }
  }

  async function startSetup(): Promise<void> {
    resetMessages();
    setBusy(true);
    try {
      const current = await setupMfa();
      setSetup(current);
      setCode("");
    } catch (caught) {
      setError(apiErrorMessage(caught, "security.error"));
    } finally {
      setBusy(false);
    }
  }

  async function handleEnable(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!setup) return;
    resetMessages();
    setBusy(true);
    try {
      const codes = await enableMfa(setup.secret, code.trim());
      setRecoveryCodes(codes);
      setStatus({ enabled: true, recoveryCodesRemaining: codes.length });
      setSetup(null);
      setCode("");
      await refreshUser();
      setNotice(t("security.enabled"));
    } catch (caught) {
      setError(apiErrorMessage(caught, "security.error"));
    } finally {
      setBusy(false);
    }
  }

  async function handleDisable(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    resetMessages();
    setBusy(true);
    try {
      await disableMfa(password, code.trim());
      setPassword("");
      setCode("");
      setAction(null);
      setStatus({ enabled: false, recoveryCodesRemaining: 0 });
      await refreshUser();
      setNotice(t("security.disabled"));
    } catch (caught) {
      setError(apiErrorMessage(caught, "security.error"));
    } finally {
      setBusy(false);
    }
  }

  async function handleRegenerate(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    resetMessages();
    setBusy(true);
    try {
      const codes = await regenerateRecoveryCodes(password, code.trim());
      setRecoveryCodes(codes);
      setPassword("");
      setCode("");
      setAction(null);
      setStatus((current) =>
        current ? { ...current, recoveryCodesRemaining: codes.length } : current,
      );
      setNotice(t("security.regenerated"));
    } catch (caught) {
      setError(apiErrorMessage(caught, "security.error"));
    } finally {
      setBusy(false);
    }
  }

  function downloadCodes(): void {
    if (!recoveryCodes) return;
    const content = [
      t("security.recoveryCodes"),
      "",
      ...recoveryCodes,
      "",
      t("security.recoveryCodesHint"),
    ].join("\n");
    const url = URL.createObjectURL(new Blob([content], { type: "text/plain" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "sistema-tickets-recovery-codes.txt";
    link.click();
    URL.revokeObjectURL(url);
  }

  if (loading) {
    return (
      <div className="page-center" role="status" aria-live="polite">
        <span className="spinner" aria-hidden="true" />
        <p>{t("common.loading")}</p>
      </div>
    );
  }

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h1>{t("security.title")}</h1>
          <p className="muted">{t("security.subtitle")}</p>
        </div>
      </div>

      {notice ? (
        <p className="notice" role="status">
          {notice}
        </p>
      ) : null}
      {error ? (
        <p className="form__error" role="alert">
          {error}
        </p>
      ) : null}

      <section className="panel">
        <div className="panel__head">
          <div>
            <h2>{t("accountEmail.title")}</h2>
            <p>{t("accountEmail.subtitle")}</p>
          </div>
        </div>

        <p className="form__hint">{t("accountEmail.current", { email: user?.email ?? "" })}</p>

        <form className="form" onSubmit={handleEmailChange}>
          <div className="form__row">
            <div className="field">
              <label htmlFor="account-new-email">{t("accountEmail.newEmail")}</label>
              <input
                id="account-new-email"
                type="email"
                autoComplete="email"
                value={newEmail}
                onChange={(event) => setNewEmail(event.target.value)}
                required
              />
            </div>
            <div className="field">
              <label htmlFor="account-current-password">{t("accountEmail.currentPassword")}</label>
              <input
                id="account-current-password"
                type="password"
                autoComplete="current-password"
                value={currentPassword}
                onChange={(event) => setCurrentPassword(event.target.value)}
                required
              />
              <p className="form__hint">{t("accountEmail.passwordHint")}</p>
            </div>
          </div>

          {emailNotice ? (
            <p className="form__success" role="status">
              {emailNotice}
            </p>
          ) : null}
          {emailError ? (
            <p className="form__error" role="alert">
              {emailError}
            </p>
          ) : null}

          <div className="form__actions">
            <button
              type="submit"
              className="button button--primary"
              disabled={emailBusy || !newEmail.trim() || !currentPassword}
            >
              {emailBusy ? t("accountEmail.sending") : t("accountEmail.submit")}
            </button>
          </div>
        </form>
      </section>

      <section className="panel">
        <div className="panel__head">
          <div>
            <h2>{t("security.mfaTitle")}</h2>
            <p>{t("security.mfaSubtitle")}</p>
          </div>
          <span className={`badge ${status?.enabled ? "badge--active" : "badge--inactive"}`}>
            {status?.enabled ? t("security.enabledBadge") : t("security.disabledBadge")}
          </span>
        </div>

        {status?.enabled ? (
          <div className="mfa-status">
            <p>{t("security.enabledBody")}</p>
            <p className="form__hint">
              {t("security.recoveryRemaining", {
                count: status.recoveryCodesRemaining,
              })}
            </p>
            {status.recoveryCodesRemaining === 0 ? (
              <p className="callout callout--warning">{t("security.noRecoveryCodes")}</p>
            ) : null}

            {action === null ? (
              <div className="mfa-actions">
                <button
                  type="button"
                  className="button button--secondary"
                  onClick={() => {
                    resetMessages();
                    setAction("regenerate");
                  }}
                >
                  {t("security.regenerate")}
                </button>
                <button
                  type="button"
                  className="button button--danger"
                  onClick={() => {
                    resetMessages();
                    setAction("disable");
                  }}
                >
                  {t("security.disable")}
                </button>
              </div>
            ) : (
              <form
                className="form mfa-form"
                onSubmit={action === "disable" ? handleDisable : handleRegenerate}
              >
                <h3>{action === "disable" ? t("security.disableTitle") : t("security.regenerateTitle")}</h3>
                <p className="form__hint">
                  {action === "disable" ? t("security.disableHint") : t("security.regenerateHint")}
                </p>
                <div className="field">
                  <label htmlFor="mfa-current-password">{t("auth.password")}</label>
                  <input
                    id="mfa-current-password"
                    type="password"
                    autoComplete="current-password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    required
                  />
                </div>
                <div className="field">
                  <label htmlFor="mfa-current-code">{t("security.currentCode")}</label>
                  <input
                    id="mfa-current-code"
                    type="text"
                    autoComplete="one-time-code"
                    value={code}
                    onChange={(event) => setCode(event.target.value)}
                    placeholder="000000"
                    required
                  />
                  <p className="form__hint">{t("security.currentCodeHint")}</p>
                </div>
                <div className="mfa-actions">
                  <button type="submit" className="button button--primary" disabled={busy}>
                    {busy
                      ? t("security.saving")
                      : action === "disable"
                        ? t("security.disableSubmit")
                        : t("security.regenerateSubmit")}
                  </button>
                  <button
                    type="button"
                    className="button button--ghost"
                    onClick={() => {
                      setAction(null);
                      setPassword("");
                      setCode("");
                    }}
                  >
                    {t("users.cancel")}
                  </button>
                </div>
              </form>
            )}
          </div>
        ) : setup ? (
          <div className="mfa-setup">
            <p>{t("security.setupHint")}</p>
            <div className="mfa-setup__grid">
              {qrCode ? (
                <img className="mfa-qr" src={qrCode} alt={t("security.qrAlt")} width={220} height={220} />
              ) : (
                <div className="mfa-qr mfa-qr--placeholder" aria-hidden="true" />
              )}
              <div className="stack stack--tight">
                <p className="form__hint">{t("security.secretHint")}</p>
                <div className="mfa-secret-row">
                  <code className="mfa-secret" id="mfa-secret">
                    {setup.secret}
                  </code>
                  <button
                    type="button"
                    className="button button--ghost button--small"
                    onClick={() => {
                      const copy = navigator.clipboard?.writeText(setup.secret) ?? Promise.resolve();
                      void copy.then(() => {
                        setNotice(t("security.copied"));
                        window.setTimeout(() => setNotice(null), 2000);
                      });
                    }}
                  >
                    {t("security.copySecret")}
                  </button>
                </div>
                <p className="form__hint">{t("security.manualHint")}</p>
                <p className="form__hint">{t("security.recoveryWillShow")}</p>
              </div>
            </div>

            <form className="form mfa-form" onSubmit={handleEnable}>
              <div className="field">
                <label htmlFor="mfa-enable-code">{t("security.codeLabel")}</label>
                <input
                  id="mfa-enable-code"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  value={code}
                  onChange={(event) => setCode(event.target.value)}
                  placeholder="000000"
                  maxLength={6}
                  required
                />
              </div>
              <div className="mfa-actions">
                <button type="submit" className="button button--primary" disabled={busy || code.trim().length !== 6}>
                  {busy ? t("security.saving") : t("security.enableSubmit")}
                </button>
                <button
                  type="button"
                  className="button button--ghost"
                  onClick={() => {
                    setSetup(null);
                    setCode("");
                  }}
                >
                  {t("users.cancel")}
                </button>
              </div>
            </form>
          </div>
        ) : (
          <div className="mfa-status">
            <p>{t("security.disabledBody")}</p>
            <button type="button" className="button button--primary" onClick={() => void startSetup()} disabled={busy}>
              {busy ? t("security.saving") : t("security.enable")}
            </button>
          </div>
        )}
      </section>

      {recoveryCodes ? (
        <section className="panel recovery-panel">
          <h2>{t("security.recoveryTitle")}</h2>
          <p>{t("security.recoveryCodesHint")}</p>
          <ol className="recovery-codes">
            {recoveryCodes.map((value) => (
              <li key={value}>
                <code>{value}</code>
              </li>
            ))}
          </ol>
          <div className="mfa-actions">
            <button type="button" className="button button--secondary" onClick={downloadCodes}>
              {t("security.downloadCodes")}
            </button>
            <button type="button" className="button button--ghost" onClick={() => setRecoveryCodes(null)}>
              {t("security.savedCodes")}
            </button>
          </div>
        </section>
      ) : null}
    </div>
  );
}
