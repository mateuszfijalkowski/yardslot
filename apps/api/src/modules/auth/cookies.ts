import type { CookieOptions, Response } from 'express';

/**
 * Ciasteczka sesji (ADR 0009):
 * - `ys_at`   – access token (JWT), httpOnly, wysyłany do całego `/api`,
 * - `ys_rt`   – refresh token, httpOnly, wysyłany WYŁĄCZNIE do `/api/v1/auth` (mniejsza ekspozycja),
 * - `ys_csrf` – token CSRF, czytelny dla JS (front kopiuje go do nagłówka `X-CSRF-Token`).
 * Wszystkie `SameSite=Lax`; `Secure` w produkcji.
 */
export const ACCESS_COOKIE = 'ys_at';
export const REFRESH_COOKIE = 'ys_rt';
export const CSRF_COOKIE = 'ys_csrf';
export const CSRF_HEADER = 'x-csrf-token';

const ACCESS_PATH = '/api';
const REFRESH_PATH = '/api/v1/auth';
const CSRF_PATH = '/';

export interface IssuedTokens {
  accessToken: string;
  accessTokenExpiresAt: Date;
  refreshToken: string;
  refreshTokenExpiresAt: Date;
  csrfToken: string;
}

function base(secure: boolean): CookieOptions {
  return { secure, sameSite: 'lax' };
}

export function setAuthCookies(res: Response, tokens: IssuedTokens, secure: boolean): void {
  res.cookie(ACCESS_COOKIE, tokens.accessToken, {
    ...base(secure),
    httpOnly: true,
    path: ACCESS_PATH,
    expires: tokens.accessTokenExpiresAt,
  });
  res.cookie(REFRESH_COOKIE, tokens.refreshToken, {
    ...base(secure),
    httpOnly: true,
    path: REFRESH_PATH,
    expires: tokens.refreshTokenExpiresAt,
  });
  res.cookie(CSRF_COOKIE, tokens.csrfToken, {
    ...base(secure),
    httpOnly: false,
    path: CSRF_PATH,
    expires: tokens.refreshTokenExpiresAt,
  });
}

export function clearAuthCookies(res: Response, secure: boolean): void {
  res.clearCookie(ACCESS_COOKIE, { ...base(secure), httpOnly: true, path: ACCESS_PATH });
  res.clearCookie(REFRESH_COOKIE, { ...base(secure), httpOnly: true, path: REFRESH_PATH });
  res.clearCookie(CSRF_COOKIE, { ...base(secure), httpOnly: false, path: CSRF_PATH });
}
