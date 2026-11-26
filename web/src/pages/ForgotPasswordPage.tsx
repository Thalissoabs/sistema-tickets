import { useState } from "react";
import type { FormEvent } from "react";
import { Link } from "react-router-dom";
import { requestPasswordReset } from "../api/client";
import { apiErrorMessage } from "../lib/api-error";
import { useBranding } from "../branding/BrandingContext";
import { BrandMark } from "../components/BrandMark";
import { LanguageSwitcher } from "../components/LanguageSwitcher";
import { getLocale, t } from "../i18n";

export function ForgotPasswordPage() {
  const { branding } = useBranding();
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await requestPasswordReset(email.trim(), getLocale());
      setSent(true);
    } catch (caught) {
      setError(
        apiErrorMessage(caught, "common.error"),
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

        {sent ? (
          <>
            <h1>{t("passwordReset.checkTitle")}</h1>
            <p className="muted">{t("passwordReset.checkBody")}</p>
            <p className="form__hint">{t("passwordReset.checkHint")}</p>
            <Link to="/login" className="button button--primary button--block">
              {t("passwordReset.backToLogin")}
            </Link>
          </>
        ) : (
          <>
            <h1>{t("passwordReset.title")}</h1>
            <p className="muted">{t("passwordReset.subtitle")}</p>

            <form className="form" onSubmit={handleSubmit}>
              <div className="field">
                <label htmlFor="reset-email">{t("auth.email")}</label>
                <input
                  id="reset-email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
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
                {submitting ? t("passwordReset.submitting") : t("passwordReset.submit")}
              </button>

              <div className="auth__links">
                <Link to="/login" className="link-button">
                  {t("passwordReset.backToLogin")}
                </Link>
              </div>
            </form>
          </>
        )}
      </div>
    </main>
  );
}
