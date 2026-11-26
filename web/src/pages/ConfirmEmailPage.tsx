import { useState } from "react";
import type { FormEvent } from "react";
import { useSearchParams } from "react-router-dom";
import { ApiError, confirmEmailChange } from "../api/client";
import { useBranding } from "../branding/BrandingContext";
import { BrandMark } from "../components/BrandMark";
import { LanguageSwitcher } from "../components/LanguageSwitcher";
import { t } from "../i18n";
import { apiErrorMessage } from "../lib/api-error";

export function ConfirmEmailPage() {
  const { branding } = useBranding();
  const [searchParams] = useSearchParams();
  const token = searchParams.get("token") ?? "";
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await confirmEmailChange(token);
      setDone(true);
    } catch (caught) {
      setError(
        caught instanceof ApiError && (caught.status === 422 || caught.status === 409)
          ? caught.status === 409
            ? t("accountEmail.inUse")
            : t("confirmEmail.invalid")
          : apiErrorMessage(caught, "confirmEmail.error"),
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
            <h1>{t("confirmEmail.invalidTitle")}</h1>
            <p className="muted">{t("confirmEmail.invalidBody")}</p>
            <a href="/login" className="button button--primary button--block">
              {t("confirmEmail.backToLogin")}
            </a>
          </>
        ) : done ? (
          <>
            <h1>{t("confirmEmail.doneTitle")}</h1>
            <p className="muted">{t("confirmEmail.doneBody")}</p>
            <a href="/login?emailChanged=1" className="button button--primary button--block">
              {t("confirmEmail.backToLogin")}
            </a>
          </>
        ) : (
          <>
            <h1>{t("confirmEmail.title")}</h1>
            <p className="muted">{t("confirmEmail.subtitle")}</p>

            <form className="form" onSubmit={handleSubmit}>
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
                {submitting ? t("confirmEmail.submitting") : t("confirmEmail.submit")}
              </button>
            </form>
          </>
        )}
      </div>
    </main>
  );
}
