import { useState } from "react";
import type { FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ApiError, resetPassword } from "../api/client";
import { apiErrorMessage } from "../lib/api-error";
import { useBranding } from "../branding/BrandingContext";
import { BrandMark } from "../components/BrandMark";
import { LanguageSwitcher } from "../components/LanguageSwitcher";
import { t } from "../i18n";

export function ResetPasswordPage() {
  const { branding } = useBranding();
  const [searchParams] = useSearchParams();
  const token = searchParams.get("token") ?? "";
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (password !== confirm) {
      setError(t("passwordReset.mismatch"));
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await resetPassword(token, password);
      setDone(true);
    } catch (caught) {
      setError(
        caught instanceof ApiError && caught.status === 422
          ? t("passwordReset.invalid")
          : apiErrorMessage(caught, "common.error"),
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="auth">
      <div className="auth__panel">
        <div className="brand brand--dark">
          <BrandMark />
          <span className="brand__text">
            <strong>{branding.companyName}</strong>
            <small>{t("app.tagline")}</small>
          </span>
        </div>

        <div className="auth__language">
          <LanguageSwitcher />
        </div>

        {!token ? (
          <>
            <h1>{t("passwordReset.invalidTitle")}</h1>
            <p className="muted">{t("passwordReset.invalidBody")}</p>
            <Link to="/forgot-password" className="button button--primary button--block">
              {t("passwordReset.requestAgain")}
            </Link>
          </>
        ) : done ? (
          <>
            <h1>{t("passwordReset.doneTitle")}</h1>
            <p className="muted">{t("passwordReset.doneBody")}</p>
            <Link to="/login" className="button button--primary button--block">
              {t("passwordReset.backToLogin")}
            </Link>
          </>
        ) : (
          <>
            <h1>{t("passwordReset.newTitle")}</h1>
            <p className="muted">{t("passwordReset.newSubtitle")}</p>

            <form className="form" onSubmit={handleSubmit}>
              <div className="field">
                <label htmlFor="new-password">{t("passwordReset.newPassword")}</label>
                <input
                  id="new-password"
                  name="password"
                  type="password"
                  autoComplete="new-password"
                  minLength={12}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  required
                />
                <p className="form__hint">{t("passwordReset.passwordHint")}</p>
              </div>

              <div className="field">
                <label htmlFor="confirm-password">{t("passwordReset.confirmPassword")}</label>
                <input
                  id="confirm-password"
                  name="confirm-password"
                  type="password"
                  autoComplete="new-password"
                  minLength={12}
                  value={confirm}
                  onChange={(event) => setConfirm(event.target.value)}
                  required
                />
              </div>

              {error ? (
                <p className="form__error" role="alert">
                  {error}
                </p>
              ) : null}

              <button
                type="submit"
                className="button button--primary button--block"
                disabled={submitting}
              >
                {submitting ? t("passwordReset.confirmSubmitting") : t("passwordReset.confirmSubmit")}
              </button>
            </form>
          </>
        )}
      </div>
    </main>
  );
}
