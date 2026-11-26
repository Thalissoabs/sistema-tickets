import { useEffect, useRef, useState } from "react";
import type { ChangeEvent, FormEvent } from "react";
import { ApiError, removeBrandingLogo, updateBranding } from "../api/client";
import { useBranding } from "../branding/BrandingContext";
import { t } from "../i18n/en";

const MAX_BYTES = 2 * 1024 * 1024;
const ALLOWED = new Set(["image/png", "image/jpeg", "image/webp"]);

export function AdminSettingsPage() {
  const { branding, refreshBranding } = useBranding();
  const [companyName, setCompanyName] = useState(branding.companyName);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setCompanyName(branding.companyName);
  }, [branding.companyName]);

  useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview);
    };
  }, [preview]);

  function clearFile(): void {
    setFile(null);
    setPreview(null);
    if (inputRef.current) inputRef.current.value = "";
  }

  function handleFileChange(event: ChangeEvent<HTMLInputElement>): void {
    const selected = event.target.files?.[0] ?? null;
    setError(null);
    setNotice(null);

    if (!selected) {
      clearFile();
      return;
    }
    if (!ALLOWED.has(selected.type)) {
      setError(t("branding.invalidType"));
      clearFile();
      return;
    }
    if (selected.size > MAX_BYTES) {
      setError(t("branding.tooLarge"));
      clearFile();
      return;
    }

    if (preview) URL.revokeObjectURL(preview);
    setFile(selected);
    setPreview(URL.createObjectURL(selected));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setSaving(true);
    setError(null);
    setNotice(null);

    try {
      const formData = new FormData();
      formData.append("companyName", companyName.trim());
      if (file) formData.append("logo", file);

      const updated = await updateBranding(formData);
      setCompanyName(updated.companyName);
      clearFile();
      await refreshBranding();
      setNotice(t("branding.saved"));
    } catch (caught) {
      setError(caught instanceof ApiError && caught.status < 500 ? caught.message : t("branding.error"));
    } finally {
      setSaving(false);
    }
  }

  async function handleRemove(): Promise<void> {
    setRemoving(true);
    setError(null);
    setNotice(null);
    try {
      await removeBrandingLogo();
      clearFile();
      await refreshBranding();
      setNotice(t("branding.removed"));
    } catch (caught) {
      setError(caught instanceof ApiError && caught.status < 500 ? caught.message : t("branding.error"));
    } finally {
      setRemoving(false);
    }
  }

  const logoSrc = preview ?? branding.logoUrl;

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h1>{t("branding.title")}</h1>
          <p className="muted">{t("branding.subtitle")}</p>
        </div>
      </div>

      <section className="panel">
        <form className="form" onSubmit={handleSubmit}>
          <div className="field">
            <label htmlFor="branding-name">{t("branding.companyName")}</label>
            <input
              id="branding-name"
              value={companyName}
              onChange={(event) => setCompanyName(event.target.value)}
              minLength={2}
              maxLength={80}
              required
            />
            <p className="form__hint">{t("branding.companyNameHint")}</p>
          </div>

          <div className="brand-editor">
            <div className="brand-editor__preview">
              <span className="field__label">{t("branding.preview")}</span>
              <div className={`brand-editor__frame${logoSrc ? " brand-editor__frame--image" : ""}`}>
                {logoSrc ? (
                  <img src={logoSrc} alt={t("branding.logoAlt")} />
                ) : (
                  <span className="brand__mark" aria-hidden="true">
                    ST
                  </span>
                )}
              </div>
              {!logoSrc ? <p className="muted">{t("branding.noLogo")}</p> : null}
            </div>

            <div className="brand-editor__controls">
              <div className="field">
                <label htmlFor="branding-logo">{t("branding.logo")}</label>
                <input
                  ref={inputRef}
                  id="branding-logo"
                  type="file"
                  className="sr-only"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleFileChange}
                  aria-describedby="branding-logo-hint"
                />
                <div className="file-picker">
                  <label htmlFor="branding-logo" className="button button--secondary button--small">
                    {t("branding.choose")}
                  </label>
                  <span className="file-picker__name">{file?.name ?? t("branding.noFile")}</span>
                </div>
                <p id="branding-logo-hint" className="form__hint">
                  {t("branding.logoHint")}
                </p>
              </div>
            </div>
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

          <div className="form__actions form__actions--split">
            {branding.logoUrl ? (
              <button
                type="button"
                className="button button--danger"
                onClick={() => void handleRemove()}
                disabled={removing || saving}
              >
                {removing ? t("branding.removing") : t("branding.remove")}
              </button>
            ) : (
              <span />
            )}
            <button type="submit" className="button button--primary" disabled={saving || removing}>
              {saving ? t("branding.saving") : t("branding.save")}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
