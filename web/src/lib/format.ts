import { getLocale } from "../i18n";
import type { Locale } from "../i18n";

const dateFormatters = new Map<Locale, Intl.DateTimeFormat>();
const relativeFormatters = new Map<Locale, Intl.RelativeTimeFormat>();

function intlLocale(locale: Locale): string {
  return locale === "pt-BR" ? "pt-BR" : "en-IE";
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return "-";
  const locale = getLocale();
  let formatter = dateFormatters.get(locale);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(intlLocale(locale), {
      dateStyle: "medium",
      timeStyle: "short",
    });
    dateFormatters.set(locale, formatter);
  }
  return formatter.format(new Date(value));
}

export function formatRelative(value: string): string {
  const diffMs = new Date(value).getTime() - Date.now();
  const minutes = Math.round(diffMs / 60_000);
  const locale = getLocale();
  let relative = relativeFormatters.get(locale);
  if (!relative) {
    relative = new Intl.RelativeTimeFormat(intlLocale(locale), { numeric: "auto" });
    relativeFormatters.set(locale, relative);
  }
  if (Math.abs(minutes) < 60) return relative.format(minutes, "minute");
  const hours = Math.round(minutes / 60);
  if (Math.abs(hours) < 24) return relative.format(hours, "hour");
  const days = Math.round(hours / 24);
  return relative.format(days, "day");
}

export function isOverdue(dueAt: string, status: string): boolean {
  if (status === "RESOLVED" || status === "CLOSED") return false;
  return new Date(dueAt).getTime() < Date.now();
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}
