import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";
import { POST as login } from "./login/route";
import { POST as verify } from "./login/2fa/verify/route";
import { POST as confirm } from "./login/2fa/enroll/confirm/route";
import { POST as refresh } from "./refresh/route";
import { POST as logout } from "./logout/route";
import {
  BFF_NOT_CONFIGURED_MESSAGE,
  backendBaseUrl,
  callBackend,
  clientIp,
  clearSessionCookies,
  hasValidCsrfToken,
  isSameOrigin,
  readJsonBody,
  toClientBody,
} from "@/lib/bff/auth-bff";
import {
  CSRF_COOKIE,
  CSRF_HEADER,
  REFRESH_COOKIE,
  REFRESH_COOKIE_PATH,
  SESSION_COOKIE,
} from "@/lib/bff/session-cookies";

const ORIGIN = "https://admin.example.com";
const CSRF = "c".repeat(64);
const BACKEND = "https://api.example.com/api";
const SECRET = "s".repeat(64);
const CLIENT_IP = "203.0.113.7";

function hmac(ip: string, ua: string, time: string, secret = SECRET): string {
  return createHmac("sha256", secret).update(`${ip}|${ua}|${time}`).digest("hex");
}

function req(
  path: string,
  init: {
    body?: unknown;
    rawBody?: string;
    headers?: Record<string, string>;
    cookie?: string;
    csrf?: boolean;
  } = {},
): NextRequest {
  const headers: Record<string, string> = {
    host: "admin.example.com",
    origin: ORIGIN,
    "user-agent": "TestBrowser/1.0",
    "x-forwarded-for": `${CLIENT_IP}, 10.1.1.1`,
    ...init.headers,
  };
  // The refresh route is cookie-authenticated, so its requests carry a matching CSRF token
  // unless a test turns it off.
  const withCsrf = init.csrf ?? path === "/api/auth/refresh";
  if (withCsrf) headers[CSRF_HEADER] = CSRF;
  const cookies = [init.cookie, withCsrf ? `${CSRF_COOKIE}=${CSRF}` : ""].filter(Boolean);
  if (cookies.length) headers.cookie = cookies.join("; ");
  const body = init.rawBody ?? (init.body === undefined ? undefined : JSON.stringify(init.body));
  return new NextRequest(`${ORIGIN}${path}`, { method: "POST", headers, body });
}

function backendReply(status: number, body: unknown, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
}

/** Parses every Set-Cookie header into name -> attributes. */
function setCookies(res: Response): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of res.headers.getSetCookie()) {
    out[line.split("=")[0]] = line;
  }
  return out;
}

const tokenBody = {
  success: true,
  authorization: {
    type: "bearer",
    access_token: "acc.ess.token",
    refresh_token: "ref.resh.token",
    device_proof: "dev.ice.proof",
  },
  roles: ["Admin"],
};

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  vi.stubEnv("API_BASE_URL", "");
  vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", `${BACKEND}/`);
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("BFF_SHARED_SECRET", SECRET);
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("sign-in routes", () => {
  it.each([
    ["login", login, "/auth/login"],
    ["2fa verify", verify, "/auth/login/2fa/verify"],
    ["enroll confirm", confirm, "/auth/login/2fa/enroll/confirm"],
  ])(
    "%s: stores the refresh token in HttpOnly cookies and returns only the access token",
    async (_name, handler, backendPath) => {
      fetchMock.mockResolvedValue(backendReply(201, { ...tokenBody, recovery_codes: ["a-b"] }));

      const res = await handler(req("/api/auth/x", { body: { challenge_token: "t", code: "123456" } }));

      expect(fetchMock).toHaveBeenCalledTimes(1);
      const [url, init] = fetchMock.mock.calls[0];
      expect(url).toBe(`${BACKEND}${backendPath}`);
      expect(init.method).toBe("POST");
      expect(JSON.parse(init.body)).toEqual({ challenge_token: "t", code: "123456" });
      // MFA challenge and enrollment tokens are bound to the browser User-Agent
      expect(init.headers["User-Agent"]).toBe("TestBrowser/1.0");

      expect(res.status).toBe(201);
      expect(res.headers.get("cache-control")).toBe("no-store");
      const body = await res.json();
      expect(body.authorization).toEqual({ type: "bearer", access_token: "acc.ess.token" });
      expect(JSON.stringify(body)).not.toContain("ref.resh.token");
      expect(JSON.stringify(body)).not.toContain("dev.ice.proof");
      expect(body.recovery_codes).toEqual(["a-b"]);

      const cookies = setCookies(res);
      const rt = cookies[REFRESH_COOKIE].toLowerCase();
      expect(rt).toContain(`${REFRESH_COOKIE}=ref.resh.token`);
      expect(rt).toContain("httponly");
      expect(rt).toContain("secure");
      expect(rt).toContain("samesite=strict");
      expect(rt).toContain(`path=${REFRESH_COOKIE_PATH}`);
      const session = cookies[SESSION_COOKIE].toLowerCase();
      expect(session).toContain(`${SESSION_COOKIE}=1`);
      expect(session).toContain("httponly");
      expect(session).toContain("samesite=lax");
      expect(session).toContain("path=/");
    },
  );

  it("passes an MFA challenge through without cookies", async () => {
    const challenge = { success: true, mfa_required: true, challenge_token: "c", expires_in: 300 };
    fetchMock.mockResolvedValue(backendReply(201, challenge));

    const res = await login(req("/api/auth/login", { body: { email: "a@b.c", password: "x" } }));

    expect(res.status).toBe(201);
    expect(await res.json()).toEqual(challenge);
    expect(res.headers.getSetCookie()).toEqual([]);
  });

  it.each([
    [400, { message: "Invalid code", attempts_remaining: 2 }],
    [401, { code: "MFA_CHALLENGE_INVALID", message: "x" }],
    [423, { code: "MFA_ACCOUNT_HARD_LOCKED", message: "locked" }],
  ])("passes a %i error body through unchanged", async (status, data) => {
    fetchMock.mockResolvedValue(backendReply(status, data));
    const res = await verify(req("/api/auth/login/2fa/verify", { body: { code: "1" } }));
    expect(res.status).toBe(status);
    expect(await res.json()).toEqual(data);
    expect(res.headers.getSetCookie()).toEqual([]);
  });

  it("forwards Retry-After on 429", async () => {
    fetchMock.mockResolvedValue(backendReply(429, { retry_after: 120 }, { "retry-after": "120" }));
    const res = await verify(req("/api/auth/login/2fa/verify", { body: { code: "1" } }));
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBe("120");
  });

  it("refuses a token response without a refresh token", async () => {
    fetchMock.mockResolvedValue(
      backendReply(201, { authorization: { access_token: "only" } }),
    );
    const res = await login(req("/api/auth/login", { body: { email: "a" } }));
    expect(res.status).toBe(502);
    expect(res.headers.getSetCookie()).toEqual([]);
  });

  it("refuses a cross-site request before calling the backend", async () => {
    const res = await login(
      req("/api/auth/login", { body: { email: "a" }, headers: { origin: "https://evil.example" } }),
    );
    expect(res.status).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    ["not JSON", "{"],
    ["an array", "[1]"],
    ["a string", '"x"'],
    ["too large", JSON.stringify({ x: "a".repeat(17 * 1024) })],
  ])("rejects a body that is %s", async (_label, rawBody) => {
    const res = await login(req("/api/auth/login", { rawBody }));
    expect(res.status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("answers 502 when the backend is unreachable", async () => {
    fetchMock.mockRejectedValue(new TypeError("fetch failed"));
    const res = await login(req("/api/auth/login", { body: { email: "a" } }));
    expect(res.status).toBe(502);
    expect((await res.json()).message).toMatch(/temporarily unavailable/);
  });
});

describe("POST /api/auth/refresh", () => {
  it("sends the cookie to the backend as refresh_token and rotates it", async () => {
    fetchMock.mockResolvedValue(
      backendReply(201, { authorization: { access_token: "new.acc", refresh_token: "new.ref" } }),
    );

    const res = await refresh(
      req("/api/auth/refresh", { cookie: `${REFRESH_COOKIE}=old.ref; other=1` }),
    );

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(`${BACKEND}/auth/refresh-tokens`);
    expect(init.headers.Cookie).toBe("refresh_token=old.ref");
    expect(init.body).toBeUndefined();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ access_token: "new.acc" });
    expect(setCookies(res)[REFRESH_COOKIE]).toContain(`${REFRESH_COOKIE}=new.ref`);
  });

  it("keeps the current refresh token when the backend does not rotate it", async () => {
    fetchMock.mockResolvedValue(backendReply(201, { authorization: { access_token: "a" } }));
    const res = await refresh(req("/api/auth/refresh", { cookie: `${REFRESH_COOKIE}=same.ref` }));
    expect(setCookies(res)[REFRESH_COOKIE]).toContain(`${REFRESH_COOKIE}=same.ref`);
  });

  it("stores the rotated token from the backend's Set-Cookie when the body has none", async () => {
    // An unsigned or mismatched BFF_SHARED_SECRET gives the cookie-only response. Keeping the
    // consumed token here made the next reload replay it and end the session.
    fetchMock.mockResolvedValue(
      backendReply(201, { authorization: { access_token: "a" } }, {
        "set-cookie": "refresh_token=rotated.tok; Path=/api/auth/refresh-tokens; HttpOnly",
      }),
    );
    const res = await refresh(req("/api/auth/refresh", { cookie: `${REFRESH_COOKIE}=old.ref` }));
    expect(setCookies(res)[REFRESH_COOKIE]).toContain(`${REFRESH_COOKIE}=rotated.tok`);
  });

  it("answers 401 NO_SESSION without calling the backend when there is no cookie", async () => {
    const res = await refresh(req("/api/auth/refresh"));
    expect(res.status).toBe(401);
    expect((await res.json()).code).toBe("NO_SESSION");
    expect(fetchMock).not.toHaveBeenCalled();
    expect(setCookies(res)[SESSION_COOKIE]).toContain("Max-Age=0");
  });

  it.each([401, 403])("clears both cookies on a refused refresh (%i)", async (status) => {
    fetchMock.mockResolvedValue(
      backendReply(status, { code: "MFA_REAUTH_REQUIRED", message: "Please sign in again." }),
    );
    const res = await refresh(req("/api/auth/refresh", { cookie: `${REFRESH_COOKIE}=r` }));
    expect(res.status).toBe(status);
    expect(await res.json()).toEqual({
      code: "MFA_REAUTH_REQUIRED",
      message: "Please sign in again.",
    });
    const cookies = setCookies(res);
    expect(cookies[REFRESH_COOKIE]).toContain("Max-Age=0");
    expect(cookies[SESSION_COOKIE]).toContain("Max-Age=0");
  });

  it("keeps the cookies on a transient failure", async () => {
    fetchMock.mockResolvedValue(backendReply(503, { message: "down" }));
    const res = await refresh(req("/api/auth/refresh", { cookie: `${REFRESH_COOKIE}=r` }));
    expect(res.status).toBe(503);
    expect(res.headers.getSetCookie()).toEqual([]);
  });

  it("maps a success without an access token to 502", async () => {
    fetchMock.mockResolvedValue(backendReply(201, {}));
    const res = await refresh(req("/api/auth/refresh", { cookie: `${REFRESH_COOKIE}=r` }));
    expect(res.status).toBe(502);
    expect(res.headers.getSetCookie()).toEqual([]);
  });

  it("refuses a cross-site call", async () => {
    const res = await refresh(
      req("/api/auth/refresh", { cookie: `${REFRESH_COOKIE}=r`, headers: { origin: "https://evil.example" } }),
    );
    expect(res.status).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("POST /api/auth/logout", () => {
  it("revokes the session with the access token and clears the cookies", async () => {
    fetchMock.mockResolvedValue(backendReply(201, { success: true }));
    const res = await logout(
      req("/api/auth/logout", { body: { sessionId: "s-1" }, headers: { authorization: "Bearer a.b.c" } }),
    );
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(`${BACKEND}/auth/logout`);
    expect(init.headers.Authorization).toBe("Bearer a.b.c");
    expect(JSON.parse(init.body)).toEqual({ sessionId: "s-1" });
    expect(res.status).toBe(200);
    const cookies = setCookies(res);
    expect(cookies[REFRESH_COOKIE]).toContain("Max-Age=0");
    expect(cookies[SESSION_COOKIE]).toContain("Max-Age=0");
  });

  it("sends an empty body when no session id is given", async () => {
    fetchMock.mockResolvedValue(backendReply(201, {}));
    await logout(req("/api/auth/logout", { rawBody: "", headers: { authorization: "Bearer t" } }));
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({});
  });

  it("clears the cookies without a backend call when there is no bearer token", async () => {
    const res = await logout(req("/api/auth/logout", { headers: { authorization: "Basic x" } }));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(res.status).toBe(200);
    expect(setCookies(res)[SESSION_COOKIE]).toContain("Max-Age=0");
  });

  it("still clears the cookies when the backend fails", async () => {
    fetchMock.mockRejectedValue(new Error("down"));
    const res = await logout(req("/api/auth/logout", { headers: { authorization: "Bearer t" } }));
    expect(res.status).toBe(200);
    expect(setCookies(res)[REFRESH_COOKIE]).toContain("Max-Age=0");
  });

  it("refuses a cross-site call", async () => {
    const res = await logout(req("/api/auth/logout", { headers: { origin: "https://evil.example" } }));
    expect(res.status).toBe(403);
  });
});

describe("auth-bff helpers", () => {
  it("backendBaseUrl prefers the server-only API_BASE_URL and trims slashes", () => {
    vi.stubEnv("API_BASE_URL", "http://nest:4000/api//");
    expect(backendBaseUrl()).toBe("http://nest:4000/api");
    vi.stubEnv("API_BASE_URL", "");
    vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", "");
    expect(backendBaseUrl()).toBe("");
  });

  it("callBackend answers 500 when no backend URL is configured", async () => {
    vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", "");
    const r = await callBackend(req("/x"), "/auth/login", { body: {} });
    expect(r.status).toBe(500);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("callBackend forwards Accept-Language, omits a missing User-Agent and tolerates non-JSON", async () => {
    fetchMock.mockResolvedValue(new Response("not json", { status: 500 }));
    const request = new NextRequest(`${ORIGIN}/x`, {
      method: "POST",
      headers: { "accept-language": "en-US" },
    });
    const r = await callBackend(request, "/auth/x");
    const headers = fetchMock.mock.calls[0][1].headers;
    expect(headers["Accept-Language"]).toBe("en-US");
    expect(headers["User-Agent"]).toBeUndefined();
    expect(headers["Content-Type"]).toBeUndefined();
    expect(r).toEqual({ status: 500, data: {}, retryAfter: null });
  });

  it("callBackend treats a JSON null body as empty", async () => {
    fetchMock.mockResolvedValue(new Response("null", { status: 200 }));
    expect((await callBackend(req("/x"), "/auth/x")).data).toEqual({});
  });

  it.each([
    [{ origin: ORIGIN, host: "admin.example.com" }, true],
    [{ origin: ORIGIN, "x-forwarded-host": "admin.example.com", host: "internal:3000" }, true],
    [{ origin: "https://evil.example", host: "admin.example.com" }, false],
    [{ origin: "not a url", host: "admin.example.com" }, false],
    [{ origin: ORIGIN }, false],
    [{ origin: "null", host: "admin.example.com" }, false],
    [{ referer: `${ORIGIN}/settings`, host: "admin.example.com" }, true],
    [{ referer: "https://evil.example/page", host: "admin.example.com" }, false],
    [{ referer: "not a url", host: "admin.example.com" }, false],
    [{ "sec-fetch-site": "same-origin" }, false],
    [{ "sec-fetch-site": "none" }, false],
    [{ host: "admin.example.com" }, false],
    [{}, false],
  ])("isSameOrigin(%j) is %s", (headers, expected) => {
    const request = new NextRequest(`${ORIGIN}/x`, { method: "POST", headers });
    // NextRequest derives no host header on its own in tests unless given
    if (!("host" in headers)) request.headers.delete("host");
    expect(isSameOrigin(request)).toBe(expected);
  });

  it("toClientBody leaves bodies without authorization alone and drops a top-level refresh_token", () => {
    expect(toClientBody({ mfa_required: true })).toEqual({ mfa_required: true });
    expect(
      toClientBody({ refresh_token: "x", authorization: { access_token: "a" } }),
    ).toEqual({ authorization: { type: "bearer", access_token: "a" } });
  });

  it("readJsonBody rejects a declared Content-Length over the limit", async () => {
    const request = req("/x", { body: { a: 1 }, headers: { "content-length": "999999" } });
    expect(await readJsonBody(request)).toBeNull();
  });

  it("uses non-Secure cookies only in development", () => {
    vi.stubEnv("NODE_ENV", "development");
    const res = NextResponse.json({});
    clearSessionCookies(res);
    expect(res.headers.getSetCookie().join(";").toLowerCase()).not.toContain("secure");
  });
});

describe("signed client IP and User-Agent (shared-IP fix)", () => {
  it.each([
    ["login", () => login(req("/api/auth/login", { body: { email: "a" } }))],
    ["refresh", () => refresh(req("/api/auth/refresh", { cookie: `${REFRESH_COOKIE}=r` }))],
    ["logout", () => logout(req("/api/auth/logout", { headers: { authorization: "Bearer t" } }))],
  ])("%s sends X-Client-IP/UA with a valid HMAC over ip|ua|time", async (_name, call) => {
    vi.spyOn(Date, "now").mockReturnValue(1_800_000_000_500);
    fetchMock.mockResolvedValue(
      backendReply(201, { authorization: { access_token: "a", refresh_token: "r" } }),
    );

    await call();

    const headers = fetchMock.mock.calls[0][1].headers;
    expect(headers["X-Client-IP"]).toBe(CLIENT_IP);
    expect(headers["X-Client-UA"]).toBe("TestBrowser/1.0");
    expect(headers["X-BFF-Time"]).toBe("1800000000");
    expect(headers["X-BFF-Signature"]).toBe(hmac(CLIENT_IP, "TestBrowser/1.0", "1800000000"));
    vi.restoreAllMocks();
  });

  it("falls back to X-Real-IP and signs an empty User-Agent", async () => {
    fetchMock.mockResolvedValue(backendReply(201, {}));
    const request = new NextRequest(`${ORIGIN}/x`, {
      method: "POST",
      headers: { "x-real-ip": " 198.51.100.4 " },
    });
    await callBackend(request, "/auth/x");
    const headers = fetchMock.mock.calls[0][1].headers;
    expect(headers["X-Client-IP"]).toBe("198.51.100.4");
    expect(headers["X-Client-UA"]).toBe("");
    expect(headers["X-BFF-Signature"]).toBe(hmac("198.51.100.4", "", headers["X-BFF-Time"]));
  });

  it("caps the signed User-Agent at 1024 characters", async () => {
    fetchMock.mockResolvedValue(backendReply(201, {}));
    await callBackend(req("/x", { headers: { "user-agent": "u".repeat(2000) } }), "/auth/x");
    expect(fetchMock.mock.calls[0][1].headers["X-Client-UA"]).toHaveLength(1024);
  });

  it("sends no client headers when the client IP is unknown", async () => {
    fetchMock.mockResolvedValue(backendReply(201, {}));
    await callBackend(new NextRequest(`${ORIGIN}/x`, { method: "POST" }), "/auth/x");
    const headers = fetchMock.mock.calls[0][1].headers;
    expect(headers["X-Client-IP"]).toBeUndefined();
    expect(headers["X-BFF-Signature"]).toBeUndefined();
  });

  it("clientIp takes the first X-Forwarded-For hop", () => {
    const request = new NextRequest(`${ORIGIN}/x`, {
      headers: { "x-forwarded-for": " 192.0.2.1 , 10.0.0.1", "x-real-ip": "10.9.9.9" },
    });
    expect(clientIp(request)).toBe("192.0.2.1");
    expect(clientIp(new NextRequest(`${ORIGIN}/x`))).toBeNull();
  });

  describe("BFF_SHARED_SECRET missing", () => {
    beforeEach(() => {
      vi.stubEnv("BFF_SHARED_SECRET", "");
      vi.spyOn(console, "error").mockImplementation(() => {});
    });
    afterEach(() => {
      vi.restoreAllMocks();
    });

    it("production sign-in fails closed with a clear 500 and no backend call", async () => {
      const res = await login(req("/api/auth/login", { body: { email: "a" } }));
      expect(res.status).toBe(500);
      expect((await res.json()).message).toBe(BFF_NOT_CONFIGURED_MESSAGE);
      expect(fetchMock).not.toHaveBeenCalled();
      expect(console.error).toHaveBeenCalledWith(BFF_NOT_CONFIGURED_MESSAGE);
    });

    it("production refresh fails closed but keeps the session cookies", async () => {
      const res = await refresh(req("/api/auth/refresh", { cookie: `${REFRESH_COOKIE}=r` }));
      expect(res.status).toBe(500);
      expect(fetchMock).not.toHaveBeenCalled();
      expect(res.headers.getSetCookie()).toEqual([]);
    });

    it("production logout still clears the cookies", async () => {
      const res = await logout(req("/api/auth/logout", { headers: { authorization: "Bearer t" } }));
      expect(res.status).toBe(200);
      expect(fetchMock).not.toHaveBeenCalled();
      expect(setCookies(res)[SESSION_COOKIE]).toContain("Max-Age=0");
    });

    it("outside production calls the backend unsigned", async () => {
      vi.stubEnv("NODE_ENV", "development");
      fetchMock.mockResolvedValue(backendReply(201, {}));
      await callBackend(req("/x"), "/auth/x");
      const headers = fetchMock.mock.calls[0][1].headers;
      expect(headers["X-Client-IP"]).toBeUndefined();
      expect(headers["X-BFF-Signature"]).toBeUndefined();
    });
  });
});

describe("Origin and CSRF protection on state-changing routes", () => {
  const signInRoutes = [
    ["login", login, "/api/auth/login"],
    ["2fa verify", verify, "/api/auth/login/2fa/verify"],
    ["enroll confirm", confirm, "/api/auth/login/2fa/enroll/confirm"],
    ["logout", logout, "/api/auth/logout"],
  ] as const;

  it.each(signInRoutes)("%s refuses a foreign Origin", async (_name, handler, path) => {
    const res = await handler(req(path, { body: {}, headers: { origin: "https://evil.example" } }));
    expect(res.status).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each(signInRoutes)("%s refuses a call with no Origin and no Referer", async (_name, handler, path) => {
    const request = req(path, { body: {} });
    request.headers.delete("origin");
    const res = await handler(request);
    expect(res.status).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("accepts a call that has only a matching Referer", async () => {
    fetchMock.mockResolvedValue(backendReply(401, { message: "bad" }));
    const request = req("/api/auth/login", { body: { email: "a" }, headers: { referer: `${ORIGIN}/login` } });
    request.headers.delete("origin");
    expect((await login(request)).status).toBe(401);
  });

  it("uses BFF_ALLOWED_ORIGINS when set, ignoring the request host", () => {
    vi.stubEnv("BFF_ALLOWED_ORIGINS", " https://admin.example.com/ , https://staging.example.com");
    expect(isSameOrigin(req("/x", { headers: { host: "internal:3000" } }))).toBe(true);
    expect(
      isSameOrigin(req("/x", { headers: { origin: "https://staging.example.com", host: "internal:3000" } })),
    ).toBe(true);
    expect(
      isSameOrigin(req("/x", { headers: { origin: "https://evil.example", host: "evil.example" } })),
    ).toBe(false);
  });

  it("allows a local development origin through the request host", () => {
    expect(
      isSameOrigin(req("/x", { headers: { origin: "http://localhost:3000", host: "localhost:3000" } })),
    ).toBe(true);
  });

  describe("refresh CSRF token", () => {
    const cookie = `${REFRESH_COOKIE}=old.ref`;

    it("refuses a call with no CSRF token and clears the session cookies", async () => {
      const res = await refresh(req("/api/auth/refresh", { cookie, csrf: false }));
      expect(res.status).toBe(403);
      expect(fetchMock).not.toHaveBeenCalled();
      const cookies = setCookies(res);
      expect(cookies[REFRESH_COOKIE]).toContain("Max-Age=0");
      expect(cookies[CSRF_COOKIE]).toContain("Max-Age=0");
    });

    it("refuses a header without the cookie, a cookie without the header and a mismatch", async () => {
      const headerOnly = req("/api/auth/refresh", { cookie, csrf: false, headers: { [CSRF_HEADER]: CSRF } });
      const cookieOnly = req("/api/auth/refresh", { cookie: `${cookie}; ${CSRF_COOKIE}=${CSRF}`, csrf: false });
      const mismatch = req("/api/auth/refresh", {
        cookie: `${cookie}; ${CSRF_COOKIE}=${CSRF}`,
        csrf: false,
        headers: { [CSRF_HEADER]: "d".repeat(64) },
      });
      const shorter = req("/api/auth/refresh", {
        cookie: `${cookie}; ${CSRF_COOKIE}=${CSRF}`,
        csrf: false,
        headers: { [CSRF_HEADER]: "c" },
      });
      for (const request of [headerOnly, cookieOnly, mismatch, shorter]) {
        expect(hasValidCsrfToken(request)).toBe(false);
        expect((await refresh(request)).status).toBe(403);
      }
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it("keeps the same CSRF token when it rotates the refresh token", async () => {
      fetchMock.mockResolvedValue(
        backendReply(201, { authorization: { access_token: "a", refresh_token: "new.ref" } }),
      );
      const res = await refresh(req("/api/auth/refresh", { cookie }));
      const csrf = setCookies(res)[CSRF_COOKIE];
      expect(csrf).toContain(`${CSRF_COOKIE}=${CSRF}`);
      expect(csrf).not.toContain("HttpOnly");
      expect(csrf).toContain("SameSite=strict");
    });

    it("reads the rotated token from the body and ignores a cookie the backend also sets", async () => {
      fetchMock.mockResolvedValue(
        backendReply(
          201,
          { authorization: { access_token: "a", refresh_token: "body.ref" } },
          { "set-cookie": "refresh_token=backend.cookie; Path=/; HttpOnly" },
        ),
      );
      const res = await refresh(req("/api/auth/refresh", { cookie }));
      expect(setCookies(res)[REFRESH_COOKIE]).toContain(`${REFRESH_COOKIE}=body.ref`);
      expect(res.headers.getSetCookie().join(";")).not.toContain("backend.cookie");
    });
  });

  it("sign-in issues a fresh random CSRF cookie next to the session cookies", async () => {
    fetchMock.mockResolvedValue(backendReply(201, tokenBody));
    const first = await login(req("/api/auth/login", { body: { email: "a" } }));
    const second = await login(req("/api/auth/login", { body: { email: "a" } }));
    const a = setCookies(first)[CSRF_COOKIE];
    const b = setCookies(second)[CSRF_COOKIE];
    expect(a).toMatch(new RegExp(`${CSRF_COOKIE}=[0-9a-f]{64};`));
    expect(a).not.toBe(b);
  });
});
