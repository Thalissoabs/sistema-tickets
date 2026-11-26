import { getAccessToken, updateMyLocale } from "../api/client";
import { t, useI18n } from "../i18n";
import type { Locale } from "../i18n";

export function LanguageSwitcher() {
  const { locale, setLocale } = useI18n();

  function change(next: Locale): void {
    setLocale(next);
    if (getAccessToken()) {
      void updateMyLocale(next).catch(() => {
        // The local preference still applies; the server sync can retry on the next login.
      });
    }
  }

  return (
    <label className="language-switcher">
      <span className="sr-only">{t("language.label")}</span>
      <select
        value={locale}
        onChange={(event) => change(event.target.value as Locale)}
        aria-label={t("language.label")}
      >
        <option value="en">{t("language.en")}</option>
        <option value="pt-BR">{t("language.ptBR")}</option>
      </select>
    </label>
  );
}
