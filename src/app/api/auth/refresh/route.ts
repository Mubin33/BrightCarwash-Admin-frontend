import type { NextRequest } from "next/server";
import {
  callBackend,
  clearSessionCookies,
  hasValidCsrfToken,
  isSameOrigin,
  json,
  setSessionCookies,
} from "@/lib/bff/auth-bff";
import { CSRF_COOKIE, REFRESH_COOKIE } from "@/lib/bff/session-cookies";

/**
 * BFF for POST /auth/refresh-tokens. Sends the HttpOnly refresh cookie to the backend as
 * `Cookie: refresh_token=...`, stores the rotated token and returns only the new access token.
 * A refused refresh (401/403, including MFA_REAUTH_REQUIRED) clears the session cookies; a
 * transient failure keeps them so the next attempt can still succeed.
 *
 * The call is cookie-authenticated, so besides the Origin check it needs the double-submit CSRF
 * token (cookie plus X-CSRF-Token header). A missing or wrong token is a 403 that also clears the
 * session cookies, so a session from before the token existed ends in a clean sign-in. The
 * backend's reply is read from its JSON body only; any cookie the backend sets is not forwarded.
 */
export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) return json({ message: "Forbidden" }, 403);
  if (!hasValidCsrfToken(request)) {
    const res = json({ message: "Forbidden" }, 403);
    clearSessionCookies(res);
    return res;
  }

  const refreshToken = request.cookies.get(REFRESH_COOKIE)?.value;
  if (!refreshToken) {
    const res = json({ code: "NO_SESSION", message: "Please sign in." }, 401);
    clearSessionCookies(res);
    return res;
  }

  const result = await callBackend(request, "/auth/refresh-tokens", {
    headers: { Cookie: `refresh_token=${encodeURIComponent(refreshToken)}` },
  });
  const auth = result.data.authorization as
    | { access_token?: string; refresh_token?: string }
    | undefined;

  if (result.status >= 200 && result.status < 300 && auth?.access_token) {
    const res = json({ access_token: auth.access_token });
    setSessionCookies(
      res,
      auth.refresh_token || result.refreshCookie || refreshToken,
      request.cookies.get(CSRF_COOKIE)?.value,
    );
    return res;
  }

  const body = { code: result.data.code, message: result.data.message };
  if (result.status === 401 || result.status === 403) {
    const res = json(body, result.status);
    clearSessionCookies(res);
    return res;
  }
  return json(body, result.status >= 400 ? result.status : 502);
}
