export const SUPPORTED_LOCALES = ["en", "pt-BR"] as const;

export type SupportedLocale = (typeof SUPPORTED_LOCALES)[number];

/**
 * Narrows an unknown value to a locale the product actually supports.
 */
export function isSupportedLocale(value: unknown): value is SupportedLocale {
  return typeof value === "string" && (SUPPORTED_LOCALES as readonly string[]).includes(value);
}

/**
 * Falls back to English for missing or unknown persisted locales.
 */
export function normalizeLocale(value: unknown): SupportedLocale {
  return isSupportedLocale(value) ? value : "en";
}

/** Locale used by Intl for dates and sorting. */
export function intlLocale(locale: SupportedLocale): string {
  return locale === "pt-BR" ? "pt-BR" : "en-IE";
}
