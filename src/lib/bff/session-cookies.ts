/**
 * Cookie names and paths shared by the auth BFF route handlers (src/app/api/auth/**) and the
 * route guard (src/proxy.ts). Plain constants only, so the proxy can import this file.
 *
 * - REFRESH_COOKIE holds the backend refresh token. HttpOnly, Secure, SameSite=Strict and scoped
 *   to the BFF refresh path, so the browser sends it only to POST /api/auth/refresh and no
 *   script can read it (F-07).
 * - SESSION_COOKIE is an HttpOnly "a session exists" flag with no secret in it. The proxy route
 *   guard reads it server-side to decide between the dashboard and the sign-in page.
 */
export const REFRESH_COOKIE = "bs_admin_rt";
export const REFRESH_COOKIE_PATH = "/api/auth/refresh";
export const SESSION_COOKIE = "bs_admin_session";

/**
 * Double-submit CSRF token for the cookie-authenticated BFF route (POST /api/auth/refresh). The
 * cookie is readable by the page on purpose: the page copies it into the CSRF_HEADER, and the
 * route accepts the call only when both match.
 */
export const CSRF_COOKIE = "bs_admin_csrf";
export const CSRF_HEADER = "x-csrf-token";

/** Seven days, the backend's absolute MFA re-authentication limit. */
export const SESSION_MAX_AGE_SECONDS = 7 * 24 * 60 * 60;

/**
 * "Remember this device" token (optional 2FA). The backend sets its own `mfa_trusted_device`
 * cookie, but the BFF talks to it server to server, so the BFF keeps the token in this HttpOnly
 * cookie instead and adds it to the login body. Only the sign-in route needs it (the path also
 * covers /api/auth/login/2fa/*, which ignore it). It never signs anyone in without the password.
 */
export const TRUSTED_DEVICE_COOKIE = "bs_admin_td";
export const TRUSTED_DEVICE_COOKIE_PATH = "/api/auth/login";

/** Thirty days, the backend's remember-device lifetime. */
export const TRUSTED_DEVICE_MAX_AGE_SECONDS = 30 * 24 * 60 * 60;

/** Backend limit on the `trusted_device_token` login field. */
export const TRUSTED_DEVICE_TOKEN_MAX_LENGTH = 128;

/**
 * Device proof (N-43, #147). The backend signs a proof at every full sign-in and exempts a browser
 * that presents it from the account backoff and the site-wide challenge (it never replaces the
 * password). The BFF talks to the backend server to server, so it keeps the proof in this HttpOnly
 * cookie, adds it to the password step, and never lets a script see it. The path also covers the
 * /api/auth/login/2fa/* routes, which ignore it.
 */
export const DEVICE_PROOF_COOKIE = "bs_admin_dp";
export const DEVICE_PROOF_COOKIE_PATH = "/api/auth/login";

/** Thirty days, the backend's device proof lifetime. */
export const DEVICE_PROOF_MAX_AGE_SECONDS = 30 * 24 * 60 * 60;

/** Longest device proof or challenge answer the BFF will forward. */
export const DEVICE_PROOF_MAX_LENGTH = 2048;
export const CHALLENGE_ANSWER_MAX_LENGTH = 4096;

/** Token cookies the old client wrote with document.cookie. Purged on load. */
export const LEGACY_TOKEN_COOKIES = ["accessToken", "refreshToken"] as const;
