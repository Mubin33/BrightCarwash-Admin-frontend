import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import {
  CSRF_COOKIE,
  CSRF_HEADER,
  REFRESH_COOKIE,
  REFRESH_COOKIE_PATH,
  SESSION_COOKIE,
  SESSION_MAX_AGE_SECONDS,
  CHALLENGE_ANSWER_MAX_LENGTH,
  DEVICE_PROOF_COOKIE,
  DEVICE_PROOF_COOKIE_PATH,
  DEVICE_PROOF_MAX_AGE_SECONDS,
  DEVICE_PROOF_MAX_LENGTH,
  TRUSTED_DEVICE_COOKIE,
  TRUSTED_DEVICE_COOKIE_PATH,
  TRUSTED_DEVICE_MAX_AGE_SECONDS,
  TRUSTED_DEVICE_TOKEN_MAX_LENGTH,
} from "@/lib/bff/session-cookies";

/**
 * Same-origin auth BFF (F-07, #122). The browser signs in through /api/auth/* on the dashboard
 * origin. These handlers call the NestJS backend server to server, keep the refresh token in an
 * HttpOnly cookie scoped to /api/auth/refresh, and return only the access token to the page.
 */

const BACKEND_TIMEOUT_MS = 15000;
const MAX_BODY_BYTES = 16 * 1024;

/** Server-side base URL. API_BASE_URL (server only) wins, else the public one. Both end in /api. */
export function backendBaseUrl(): string {
  return (process.env.API_BASE_URL || process.env.NEXT_PUBLIC_API_BASE_URL || "").replace(/\/+$/, "");
}

export const BFF_NOT_CONFIGURED_MESSAGE =
  "Sign-in is not configured: BFF_SHARED_SECRET is missing on the dashboard server.";
const MAX_CLIENT_UA_LENGTH = 1024;

/**
 * The browser's IP as the platform saw it: the first X-Forwarded-For hop, else X-Real-IP. On
 * Vercel both are set by the platform. A self-hosted deployment must have its proxy overwrite
 * (not append to) these headers, or a client could choose its own value.
 */
export function clientIp(req: NextRequest): string | null {
  const first = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  if (first) return first;
  return req.headers.get("x-real-ip")?.trim() || null;
}

/** Hex HMAC-SHA256(secret, `${ip}|${ua}|${time}`): the backend checks it in constant time. */
export function signClientContext(secret: string, ip: string, ua: string, time: string): string {
  return createHmac("sha256", secret).update(`${ip}|${ua}|${time}`).digest("hex");
}

/**
 * Signed X-Client-IP / X-Client-UA headers, so the backend's sign-in limits, IP blocks, session
 * IP and MFA bindings see the browser instead of this server. Empty when no client IP is known
 * (the backend then falls back to the connection address). Returns null when the secret is not
 * set: production must refuse to sign in then (fail closed); other environments go unsigned.
 */
export function clientContextHeaders(
  req: NextRequest,
  nowMs = Date.now(),
): Record<string, string> | null {
  const secret = process.env.BFF_SHARED_SECRET;
  if (!secret) return null;
  const ip = clientIp(req);
  if (!ip) return {};
  const ua = (req.headers.get("user-agent") ?? "").slice(0, MAX_CLIENT_UA_LENGTH);
  const time = String(Math.floor(nowMs / 1000));
  return {
    "X-Client-IP": ip,
    "X-Client-UA": ua,
    "X-BFF-Time": time,
    "X-BFF-Signature": signClientContext(secret, ip, ua, time),
  };
}

function cookieSecure(): boolean {
  return process.env.NODE_ENV !== "development";
}

function noStore(res: NextResponse): NextResponse {
  res.headers.set("Cache-Control", "no-store");
  return res;
}

export function json(body: unknown, status = 200): NextResponse {
  return noStore(NextResponse.json(body, { status }));
}

/** Origins from BFF_ALLOWED_ORIGINS (comma separated, e.g. https://admin.example.com). */
export function allowedOrigins(): string[] {
  return (process.env.BFF_ALLOWED_ORIGINS ?? "")
    .split(",")
    .map((value) => value.trim().replace(/\/+$/, ""))
    .filter(Boolean);
}

/** The caller's origin: the Origin header, else the origin of the Referer. Null when neither. */
function callerOrigin(req: NextRequest): string | null {
  const origin = req.headers.get("origin");
  if (origin) return origin;
  const referer = req.headers.get("referer");
  if (!referer) return null;
  try {
    return new URL(referer).origin;
  } catch {
    return null;
  }
}

/**
 * Refuses cross-site calls. Every state-changing BFF call must carry an Origin (or Referer) that
 * matches the dashboard: one of BFF_ALLOWED_ORIGINS when it is set, else the request's own host
 * (which also covers local development). A call with neither header is refused.
 */
export function isSameOrigin(req: NextRequest): boolean {
  const origin = callerOrigin(req);
  if (!origin) return false;
  let parsed: URL;
  try {
    parsed = new URL(origin);
  } catch {
    return false;
  }
  const allowed = allowedOrigins();
  if (allowed.length > 0) return allowed.includes(parsed.origin);
  const host = req.headers.get("x-forwarded-host") || req.headers.get("host");
  return !!host && parsed.host === host;
}

function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

/** Double-submit check: the CSRF header must equal the CSRF cookie, and both must be present. */
export function hasValidCsrfToken(req: NextRequest): boolean {
  const cookie = req.cookies.get(CSRF_COOKIE)?.value;
  const header = req.headers.get(CSRF_HEADER);
  return !!cookie && !!header && safeEqual(cookie, header);
}

export function setSessionCookies(
  res: NextResponse,
  refreshToken: string,
  csrfToken: string = randomBytes(32).toString("hex"),
): void {
  const secure = cookieSecure();
  res.cookies.set(CSRF_COOKIE, csrfToken, {
    httpOnly: false,
    secure,
    sameSite: "strict",
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
  res.cookies.set(REFRESH_COOKIE, refreshToken, {
    httpOnly: true,
    secure,
    sameSite: "strict",
    path: REFRESH_COOKIE_PATH,
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
  // No secret here: it only tells the proxy route guard that a session exists. Lax so that a
  // link into the dashboard from an email still lands on the page instead of the sign-in screen.
  res.cookies.set(SESSION_COOKIE, "1", {
    httpOnly: true,
    secure,
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
}

export function clearSessionCookies(res: NextResponse): void {
  const secure = cookieSecure();
  res.cookies.set(CSRF_COOKIE, "", {
    httpOnly: false,
    secure,
    sameSite: "strict",
    path: "/",
    maxAge: 0,
  });
  res.cookies.set(REFRESH_COOKIE, "", {
    httpOnly: true,
    secure,
    sameSite: "strict",
    path: REFRESH_COOKIE_PATH,
    maxAge: 0,
  });
  res.cookies.set(SESSION_COOKIE, "", {
    httpOnly: true,
    secure,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
}

/** Stores the remember-device token in an HttpOnly cookie. Seconds are clamped to 30 days. */
export function setTrustedDeviceCookie(
  res: NextResponse,
  token: string,
  expiresInSeconds?: unknown,
): void {
  const seconds =
    typeof expiresInSeconds === "number" && expiresInSeconds > 0
      ? Math.min(Math.floor(expiresInSeconds), TRUSTED_DEVICE_MAX_AGE_SECONDS)
      : TRUSTED_DEVICE_MAX_AGE_SECONDS;
  res.cookies.set(TRUSTED_DEVICE_COOKIE, token, {
    httpOnly: true,
    secure: cookieSecure(),
    sameSite: "strict",
    path: TRUSTED_DEVICE_COOKIE_PATH,
    maxAge: seconds,
  });
}

export function clearTrustedDeviceCookie(res: NextResponse): void {
  res.cookies.set(TRUSTED_DEVICE_COOKIE, "", {
    httpOnly: true,
    secure: cookieSecure(),
    sameSite: "strict",
    path: TRUSTED_DEVICE_COOKIE_PATH,
    maxAge: 0,
  });
}

/** Stores the backend's device proof in its own HttpOnly cookie, scoped to the sign-in routes. */
export function setDeviceProofCookie(res: NextResponse, proof: string): void {
  res.cookies.set(DEVICE_PROOF_COOKIE, proof, {
    httpOnly: true,
    secure: cookieSecure(),
    sameSite: "strict",
    path: DEVICE_PROOF_COOKIE_PATH,
    maxAge: DEVICE_PROOF_MAX_AGE_SECONDS,
  });
}

type Json = Record<string, unknown>;

interface Authorization {
  type?: string;
  access_token?: string;
  refresh_token?: string;
  device_proof?: string;
}

/**
 * Drops the refresh token, device proof and remember-device token so no script ever receives
 * them. The BFF keeps the last one in an HttpOnly cookie.
 */
export function toClientBody(data: Json): Json {
  const rest = { ...data };
  delete rest.trusted_device_token;
  const auth = data.authorization as Authorization | undefined;
  if (!auth || typeof auth !== "object") return rest;
  delete rest.refresh_token;
  return {
    ...rest,
    authorization: { type: auth.type ?? "bearer", access_token: auth.access_token },
  };
}

export interface BackendResult {
  status: number;
  data: Json;
  retryAfter: string | null;
  /** The refresh token from the backend's `refresh_token` Set-Cookie, when it sent one. */
  refreshCookie?: string;
}

/**
 * The backend always rotates the refresh token in a `refresh_token` Set-Cookie, but only puts it in
 * the JSON body when it accepts the signed client-context headers. Without the body copy the BFF
 * would keep the consumed token, and the next reload would replay it (reuse detection ends the
 * session). Read the cookie server side as a fallback; it is never forwarded to the browser.
 */
function readBackendRefreshCookie(res: Response): string | undefined {
  const lines = typeof res.headers.getSetCookie === "function" ? res.headers.getSetCookie() : [];
  for (const line of lines) {
    const pair = line.split(";")[0];
    const eq = pair.indexOf("=");
    if (eq > 0 && pair.slice(0, eq).trim() === "refresh_token") {
      try {
        return decodeURIComponent(pair.slice(eq + 1)) || undefined;
      } catch {
        return undefined;
      }
    }
  }
  return undefined;
}

/** Calls the backend. Network failures and timeouts come back as 502 with a message. */
export async function callBackend(
  req: NextRequest,
  path: string,
  init: { body?: unknown; headers?: Record<string, string> } = {},
): Promise<BackendResult> {
  const base = backendBaseUrl();
  if (!base) {
    return { status: 500, data: { message: "Sign-in is not configured" }, retryAfter: null };
  }
  const clientHeaders = clientContextHeaders(req);
  if (!clientHeaders && process.env.NODE_ENV === "production") {
    // Fail closed: without the secret every admin would share this server's IP for the
    // backend's sign-in limits and IP blocks.
    console.error(BFF_NOT_CONFIGURED_MESSAGE);
    return { status: 500, data: { message: BFF_NOT_CONFIGURED_MESSAGE }, retryAfter: null };
  }
  const headers: Record<string, string> = {
    Accept: "application/json",
    ...init.headers,
    ...clientHeaders,
  };
  if (init.body !== undefined) headers["Content-Type"] = "application/json";
  // MFA challenge and enrollment tokens are bound to the browser's User-Agent.
  const ua = req.headers.get("user-agent");
  if (ua) headers["User-Agent"] = ua;
  const lang = req.headers.get("accept-language");
  if (lang) headers["Accept-Language"] = lang;

  try {
    const res = await fetch(`${base}${path}`, {
      method: "POST",
      headers,
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(BACKEND_TIMEOUT_MS),
    });
    const data = (await res.json().catch(() => ({}))) as Json;
    return {
      status: res.status,
      data: data && typeof data === "object" ? data : {},
      retryAfter: res.headers.get("retry-after"),
      refreshCookie: readBackendRefreshCookie(res),
    };
  } catch {
    return {
      status: 502,
      data: { message: "Sign-in is temporarily unavailable. Please try again later." },
      retryAfter: null,
    };
  }
}

/** Reads a small JSON object body, or returns null. */
export async function readJsonBody(req: NextRequest): Promise<Json | null> {
  const length = Number(req.headers.get("content-length") || "0");
  if (length > MAX_BODY_BYTES) return null;
  try {
    const text = await req.text();
    if (text.length > MAX_BODY_BYTES) return null;
    const parsed: unknown = JSON.parse(text);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Json) : null;
  } catch {
    return null;
  }
}

function withRetryAfter(res: NextResponse, retryAfter: string | null): NextResponse {
  if (retryAfter) res.headers.set("Retry-After", retryAfter);
  return res;
}

/**
 * Shared handler for routes that can end a sign-in: login, 2fa/verify and 2fa/enroll/confirm.
 * A success with tokens sets the cookies and returns the body without the refresh token. MFA
 * challenge bodies and errors are passed through unchanged (status, code, attempts, retry_after).
 */
export async function proxySignIn(req: NextRequest, backendPath: string): Promise<NextResponse> {
  if (!isSameOrigin(req)) return json({ message: "Forbidden" }, 403);
  const parsed = await readJsonBody(req);
  if (!parsed) return json({ message: "Invalid request body" }, 400);

  // The page never supplies the remember-device token: the BFF adds it from its own cookie, and
  // only to the password step. A stale or unusable one is simply left out.
  const body: Json = { ...parsed };
  delete body.trusted_device_token;
  // The device proof likewise comes only from the BFF's own cookie, never from the page.
  delete body.device_proof;
  if (backendPath === "/auth/login") {
    const proof = req.cookies.get(DEVICE_PROOF_COOKIE)?.value;
    if (proof && proof.length <= DEVICE_PROOF_MAX_LENGTH) {
      body.device_proof = proof;
    }
    // The human challenge answer (a Turnstile token) can only come from the browser that solved it.
    // Forward it when it is a plain, bounded string; anything else is dropped.
    const answer = parsed.challenge_answer;
    if (typeof answer === "string" && answer && answer.length <= CHALLENGE_ANSWER_MAX_LENGTH) {
      body.challenge_answer = answer;
    } else {
      delete body.challenge_answer;
    }

    const trusted = req.cookies.get(TRUSTED_DEVICE_COOKIE)?.value;
    if (trusted && trusted.length <= TRUSTED_DEVICE_TOKEN_MAX_LENGTH) {
      body.trusted_device_token = trusted;
    }
  }

  const result = await callBackend(req, backendPath, { body });
  const auth = result.data.authorization as Authorization | undefined;
  const ok = result.status >= 200 && result.status < 300;

  if (ok && auth?.access_token) {
    if (!auth.refresh_token) {
      return json({ message: "Unexpected sign-in response" }, 502);
    }
    const res = json(toClientBody(result.data), result.status);
    setSessionCookies(res, auth.refresh_token);
    if (typeof auth.device_proof === "string" && auth.device_proof) {
      setDeviceProofCookie(res, auth.device_proof);
    }
    const trustedToken = result.data.trusted_device_token;
    if (typeof trustedToken === "string" && trustedToken) {
      setTrustedDeviceCookie(res, trustedToken, result.data.trusted_device_expires_in);
    }
    return res;
  }

  return withRetryAfter(json(toClientBody(result.data), result.status), result.retryAfter);
}

/**
 * Handler for signed-in 2FA actions that must also drop the remembered-device cookie: turning
 * 2FA off and "Forget remembered devices". The caller's access token is passed on as is; a
 * success clears the cookie because the backend has just deleted every remembered device.
 */
export async function proxyTrustedDeviceReset(
  req: NextRequest,
  backendPath: string,
  options: { withBody: boolean },
): Promise<NextResponse> {
  if (!isSameOrigin(req)) return json({ message: "Forbidden" }, 403);
  const authorization = req.headers.get("authorization");
  if (!authorization || !/^Bearer\s+\S+$/i.test(authorization)) {
    return json({ message: "Unauthorized" }, 401);
  }
  let body: Json | undefined;
  if (options.withBody) {
    const parsed = await readJsonBody(req);
    if (!parsed) return json({ message: "Invalid request body" }, 400);
    body = parsed;
  }

  const result = await callBackend(req, backendPath, {
    body,
    headers: { Authorization: authorization },
  });
  const res = withRetryAfter(json(result.data, result.status), result.retryAfter);
  if (result.status >= 200 && result.status < 300) clearTrustedDeviceCookie(res);
  return res;
}
