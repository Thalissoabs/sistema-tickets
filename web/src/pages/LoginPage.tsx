import { useState } from "react";
import type { FormEvent } from "react";
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { useBranding } from "../branding/BrandingContext";
import { ApiError } from "../api/client";
import { t } from "../i18n";
import { BrandMark } from "../components/BrandMark";
import { LanguageSwitcher } from "../components/LanguageSwitcher";

export function LoginPage() {
  const { user, loading, signIn, verifyMfa } = useAuth();
  const { branding } = useBranding();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const emailChanged = searchParams.get("emailChanged") === "1";
  const from = (location.state as { from?: string } | null)?.from ?? "/";

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [challengeToken, setChallengeToken] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [useRecoveryCode, setUseRecoveryCode] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!loading && user) return <Navigate to={from} replace />;

  function errorMessage(caught: unknown, mfaStep = false): string {
    if (caught instanceof ApiError && caught.status === 429) return t("auth.rateLimited");
    if (mfaStep) return t("auth.mfaInvalid");
    if (caught instanceof ApiError && caught.status === 401) return t("auth.invalid");
    return t("common.error");
  }

  async function handlePasswordSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const result = await signIn(email.trim(), password);
      if (result.mfaRequired) {
        setChallengeToken(result.challengeToken);
        setCode("");
        return;
      }
      navigate(from, { replace: true });
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleMfaSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!challengeToken) return;
    setSubmitting(true);
    setError(null);
    try {
      await verifyMfa(challengeToken, code.trim());
      navigate(from, { replace: true });
    } catch (caught) {
      setError(errorMessage(caught, true));
    } finally {
      setSubmitting(false);
    }
  }

  function startOver(): void {
    setChallengeToken(null);
    setCode("");
    setUseRecoveryCode(false);
    setError(null);
    setPassword("");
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

        {challengeToken ? (
          <>
            <h1>{t("auth.mfaTitle")}</h1>
            <p className="muted">{t("auth.mfaSubtitle", { email: email.trim() })}</p>

            <form className="form" onSubmit={handleMfaSubmit}>
              <div className="field">
                <label htmlFor="mfa-code">
                  {useRecoveryCode ? t("auth.recoveryCode") : t("auth.mfaCode")}
                </label>
                <input
                  id="mfa-code"
                  name="mfa-code"
                  type="text"
                  inputMode={useRecoveryCode ? "text" : "numeric"}
                  autoComplete="one-time-code"
                  autoFocus
                  value={code}
                  onChange={(event) => setCode(event.target.value)}
                  placeholder={useRecoveryCode ? "ABCDE-12345" : "000000"}
                  maxLength={useRecoveryCode ? 11 : 6}
                  required
                />
                <p className="form__hint">
                  {useRecoveryCode ? t("auth.recoveryHint") : t("auth.mfaHint")}
                </p>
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
                {submitting ? t("auth.mfaSubmitting") : t("auth.mfaSubmit")}
              </button>

              <div className="auth__links">
                <button
                  type="button"
                  className="link-button"
                  onClick={() => {
                    setUseRecoveryCode((current) => !current);
                    setCode("");
                    setError(null);
                  }}
                >
                  {useRecoveryCode ? t("auth.useAuthenticator") : t("auth.useRecoveryCode")}
                </button>
                <button type="button" className="link-button" onClick={startOver}>
                  {t("auth.startOver")}
                </button>
              </div>
            </form>
          </>
        ) : (
          <>
            <h1>{t("auth.title")}</h1>
            <p className="muted">{t("auth.subtitle")}</p>

            {emailChanged ? (
              <p className="form__success" role="status">
                {t("auth.emailChanged")}
              </p>
            ) : null}

            <form className="form" onSubmit={handlePasswordSubmit}>
              <div className="field">
                <label htmlFor="email">{t("auth.email")}</label>
                <input
                  id="email"
                  name="email"
                  type="email"
                  autoComplete="username"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  required
                />
              </div>

              <div className="field">
                <label htmlFor="password">{t("auth.password")}</label>
                <input
                  id="password"
                  name="password"
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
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
                {submitting ? t("auth.submitting") : t("auth.submit")}
              </button>

              <div className="auth__links">
                <Link to="/forgot-password" className="link-button">
                  {t("auth.forgotPassword")}
                </Link>
              </div>
            </form>
          </>
        )}

        <p className="auth__hint">
          {t("auth.demoHint")}
        </p>
      </div>
    </main>
  );
}
