import type { Response } from "express";
import { config } from "../infra/config.js";

export const REFRESH_COOKIE = "st_refresh";
export const REFRESH_COOKIE_PATH = "/api/v1/auth";

/**
 * Refresh cookies are scoped to the auth routes so they are not attached to
 * ordinary API calls. SameSite=Lax still allows the top-level SPA flow while
 * blocking cross-site POSTs that could trigger a refresh/CSRF chain.
 */
export function setRefreshCookie(res: Response, token: string, expiresAt: Date): void {
  res.cookie(REFRESH_COOKIE, token, {
    httpOnly: true,
    secure: config.cookieSecure,
    sameSite: "lax",
    path: REFRESH_COOKIE_PATH,
    expires: expiresAt,
  });
}

/**
 * Clears with the same attributes used to set the cookie; a mismatched path
 * would leave the browser holding a stale refresh token.
 */
export function clearRefreshCookie(res: Response): void {
  res.clearCookie(REFRESH_COOKIE, {
    httpOnly: true,
    secure: config.cookieSecure,
    sameSite: "lax",
    path: REFRESH_COOKIE_PATH,
  });
}
