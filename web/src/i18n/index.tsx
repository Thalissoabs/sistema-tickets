import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { en } from "./en";
import type { TranslationKey } from "./en";
import { ptBR } from "./pt-BR";

export type Locale = "en" | "pt-BR";

export const SUPPORTED_LOCALES: readonly Locale[] = ["en", "pt-BR"];

const STORAGE_KEY = "sistema-tickets.locale";
const dictionaries: Record<Locale, Record<TranslationKey, string>> = {
  en,
  "pt-BR": ptBR,
};

export function isLocale(value: unknown): value is Locale {
  return value === "en" || value === "pt-BR";
}

function detectInitialLocale(): Locale {
  if (typeof window === "undefined") return "en";

  const fromQuery = new URLSearchParams(window.location.search).get("lang");
  if (isLocale(fromQuery)) return fromQuery;

  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (isLocale(stored)) return stored;
  } catch {
    // Storage can be disabled by the browser; fall back to the navigator.
  }

  const languages = window.navigator.languages?.length
    ? window.navigator.languages
    : [window.navigator.language];
  if (languages.some((language) => language.toLowerCase().startsWith("pt"))) return "pt-BR";
  return "en";
}

function applyLocale(locale: Locale): void {
  if (typeof document !== "undefined") {
    document.documentElement.lang = locale;
  }
  try {
    window.localStorage.setItem(STORAGE_KEY, locale);
  } catch {
    // The UI can still switch for this session if storage is unavailable.
  }
}

let activeLocale: Locale = detectInitialLocale();

export function getLocale(): Locale {
  return activeLocale;
}

export function setActiveLocale(locale: Locale): void {
  activeLocale = locale;
  applyLocale(locale);
}

export function translate(
  locale: Locale,
  key: TranslationKey,
  vars?: Record<string, string | number>,
): string {
  const template = dictionaries[locale][key] ?? en[key] ?? key;
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (_, name: string) => String(vars[name] ?? `{${name}}`));
}

export function t(key: TranslationKey, vars?: Record<string, string | number>): string {
  return translate(activeLocale, key, vars);
}

interface I18nContextValue {
  locale: Locale;
  setLocale: (locale: Locale) => void;
  t: (key: TranslationKey, vars?: Record<string, string | number>) => string;
}

const I18nContext = createContext<I18nContextValue | undefined>(undefined);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(() => activeLocale);

  useEffect(() => {
    applyLocale(locale);
  }, [locale]);

  const setLocale = useCallback((next: Locale) => {
    setActiveLocale(next);
    setLocaleState(next);
  }, []);

  const value = useMemo<I18nContextValue>(
    () => ({
      locale,
      setLocale,
      t: (key, vars) => translate(locale, key, vars),
    }),
    [locale, setLocale],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  const context = useContext(I18nContext);
  if (!context) throw new Error("useI18n must be used inside I18nProvider");
  return context;
}

export type { TranslationKey };
