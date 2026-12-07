"use client";

import { LEGACY_TOKEN_COOKIES } from "@/lib/bff/session-cookies";

/*
 * F-07 (#122): the access token lives only in this module's memory, never in localStorage or
 * a script-readable cookie. The refresh token never reaches the page at all: the same-origin BFF
 * (src/app/api/auth/*) keeps it in an HttpOnly cookie. After a reload the token is restored with
 * one call to /api/auth/refresh (see restoreSession in token-refresh.ts).
 */
let accessToken: string | null = null;

export function getAccessToken(): string | null {
  return accessToken;
}

export function setAccessToken(token: string | null | undefined): void {
  accessToken = typeof token === "string" && token ? token : null;
}

export function clearTokens(): void {
  accessToken = null;
}

export function isAuthenticated(): boolean {
  return !!accessToken;
}

/*
 * Before the BFF the dashboard wrote `accessToken` and `refreshToken` cookies with
 * document.cookie. Expire any that a browser still holds, once per page load.
 */
let legacyCookiesPurged = false;

export function purgeLegacyTokenCookies(): void {
  if (legacyCookiesPurged || typeof document === "undefined") return;
  legacyCookiesPurged = true;
  for (const name of LEGACY_TOKEN_COOKIES) {
    if (new RegExp(`(?:^|; )${name}=`).test(document.cookie)) {
      document.cookie = `${name}=; path=/; max-age=0; SameSite=Lax`;
    }
  }
}

/*
 * The email OTP "remember this device" tokens are gone (backend #97 removed `two_factor_trust`).
 * Browsers that used the old flow may still hold them in localStorage, keyed
 * `two_factor_trust:<email>`. They are useless now, so remove them once per page load.
 */
export const LEGACY_TWO_FACTOR_TRUST_PREFIX = "two_factor_trust";

let legacyTrustPurged = false;

export function purgeLegacyTwoFactorTrust(): void {
  if (legacyTrustPurged || typeof window === "undefined") return;
  legacyTrustPurged = true;
  try {
    Object.keys(window.localStorage)
      .filter((k) => k.startsWith(LEGACY_TWO_FACTOR_TRUST_PREFIX))
      .forEach((k) => window.localStorage.removeItem(k));
  } catch {
    // localStorage can be unavailable (privacy mode, blocked storage): nothing to purge then
  }
}
