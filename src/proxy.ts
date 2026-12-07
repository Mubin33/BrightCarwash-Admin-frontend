/**
 * Edge Proxy & Routing Guard (AUTH-013)
 *
 * NOTE: This proxy acts as a client-facing UX routing guard.
 * It reads the HttpOnly session flag cookie set by the auth BFF (src/app/api/auth/*) to redirect
 * signed-out users away from admin routes. No token is readable here or in the page (F-07).
 * Cryptographic verification of JWT signatures, permissions, and PII protection
 * is strictly enforced server-side by backend API controllers upon every API request.
 */
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { buildCsp } from "@/lib/security-headers";
import { LEGACY_TOKEN_COOKIES, SESSION_COOKIE } from "@/lib/bff/session-cookies";
import { loginRedirectPath } from "@/lib/login-redirect";

const PUBLIC_PATHS = [
  "/",
  "/login",
  "/forgot-password",
  "/verify-otp",
  "/reset-password",
  "/set-password",
  "/auth/set-password",
  "/signup",
];

// Invitation links (#200). They must open whoever is signed in on this browser: an admin often
// opens a new member's link in the browser they invited them from. Sending a signed-in browser to
// the dashboard here would leave the new member with no way to set a password.
const INVITATION_PATHS = ["/set-password", "/auth/set-password"];

const PROTECTED_PREFIXES = [
  "/dashboard",
  "/leads",
  "/campaigns",
  "/marketing",
  "/teams",
  "/templates",
  "/notifications",
  "/ai-chatbox",
  "/payments",
  "/reports",
  "/settings",
  "/website-cms",
  "/activity-log",
];

function checkIsAuthenticated(request: NextRequest): boolean {
  // Set and cleared only by the BFF, alongside the HttpOnly refresh cookie. A stale flag is
  // harmless: the page's session restore then fails and the user lands on the sign-in page.
  return request.cookies.get(SESSION_COOKIE)?.value === "1";
}

// The old client wrote these with document.cookie. Expire them on the next page response.
function purgeLegacyTokenCookies(request: NextRequest, response: NextResponse): NextResponse {
  for (const name of LEGACY_TOKEN_COOKIES) {
    if (request.cookies.has(name)) {
      response.cookies.set(name, "", { path: "/", maxAge: 0 });
    }
  }
  return response;
}

// A fresh nonce per request lets the App Router's inline scripts run under a script-src
// without 'unsafe-inline' (#122). Static HTML cannot carry a nonce, so the root layout
// renders per request.
function nextWithCsp(request: NextRequest): NextResponse {
  const nonce = btoa(crypto.randomUUID());
  const policy = buildCsp({ nonce });
  const requestHeaders = new Headers(request.headers);
  // Overwrite incoming values: a client must never choose the trusted nonce.
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", policy);
  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("Content-Security-Policy", policy);
  // A cached page must not reuse another request's nonce.
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const isAuthenticated = checkIsAuthenticated(request);
  const isPublicPath = PUBLIC_PATHS.includes(pathname);
  const isProtectedPath = PROTECTED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );

  // The client sends the user to /login with one of these when its session restore failed. The
  // session flag may still be set (for example the backend was briefly unreachable), so let the
  // sign-in page load instead of bouncing back to the dashboard in a loop.
  const signInRequested = ["signin", "expired", "reauth"].some((key) =>
    request.nextUrl.searchParams.has(key)
  );

  const isInvitationPath = INVITATION_PATHS.includes(pathname);

  // If already authenticated and trying to access login/auth pages, redirect to dashboard
  if (isAuthenticated && isPublicPath && pathname !== "/" && !signInRequested && !isInvitationPath) {
    return NextResponse.redirect(new URL("/dashboard", request.url));
  }

  // If visiting root "/" while authenticated, redirect to dashboard
  if (isAuthenticated && pathname === "/") {
    return NextResponse.redirect(new URL("/dashboard", request.url));
  }

  // If unauthenticated and trying to access protected admin pages, redirect to login
  if (!isAuthenticated && isProtectedPath) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("redirect", loginRedirectPath(pathname));
    return purgeLegacyTokenCookies(request, NextResponse.redirect(loginUrl));
  }

  return purgeLegacyTokenCookies(request, nextWithCsp(request));
}

export const config = {
  // Every page and RSC request, so each response gets its own CSP nonce. Static files and
  // images are left out: they need no CSP and must stay cacheable.
  matcher: ["/((?!api/|_next/static/|_next/image|favicon.ico|icons/|images/|video/).*)"],
};
