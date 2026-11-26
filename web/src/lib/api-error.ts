import { ApiError } from "../api/client";
import { t } from "../i18n";
import type { TranslationKey } from "../i18n";
import { en } from "../i18n/en";

const ERROR_KEYS: Record<string, TranslationKey> = {
  BAD_REQUEST: "errors.BAD_REQUEST",
  UNAUTHORIZED: "errors.UNAUTHORIZED",
  FORBIDDEN: "errors.FORBIDDEN",
  NOT_FOUND: "errors.NOT_FOUND",
  CONFLICT: "errors.CONFLICT",
  VALIDATION_ERROR: "errors.VALIDATION_ERROR",
  UNPROCESSABLE_ENTITY: "errors.UNPROCESSABLE_ENTITY",
  RATE_LIMITED: "errors.RATE_LIMITED",
  PAYLOAD_TOO_LARGE: "errors.PAYLOAD_TOO_LARGE",
  UPLOAD_ERROR: "errors.UPLOAD_ERROR",
  INVALID_JSON: "errors.INVALID_JSON",
  UPSTREAM_ERROR: "errors.UPSTREAM_ERROR",
  INTERNAL_ERROR: "errors.INTERNAL_ERROR",
  UNKNOWN: "errors.UNKNOWN",
};

/**
 * Translates a stable API error code. Server messages are not shown directly,
 * because they are intentionally English-only and may contain implementation
 * details. Callers provide a context-specific fallback key.
 */
export function apiErrorMessage(caught: unknown, fallback: string): string {
  if (caught instanceof ApiError) {
    const key = ERROR_KEYS[caught.code];
    if (key) return t(key);
  }
  return Object.prototype.hasOwnProperty.call(en, fallback)
    ? t(fallback as TranslationKey)
    : fallback;
}
