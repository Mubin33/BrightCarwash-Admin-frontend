import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";
import { POST as login } from "./login/route";
import { POST as verify } from "./login/2fa/verify/route";
import { POST as confirm } from "./login/2fa/enroll/confirm/route";
import { POST as skip } from "./login/2fa/enroll/skip/route";
import { POST as disable } from "./2fa/disable/route";
import { POST as forget } from "./2fa/trusted-devices/forget/route";
import {
  clearTrustedDeviceCookie,
  proxyTrustedDeviceReset,
  setTrustedDeviceCookie,
  toClientBody,
} from "@/lib/bff/auth-bff";
import {
  DEVICE_PROOF_COOKIE,
  DEVICE_PROOF_COOKIE_PATH,
  DEVICE_PROOF_MAX_AGE_SECONDS,
  REFRESH_COOKIE,
  SESSION_COOKIE,
  TRUSTED_DEVICE_COOKIE,
  TRUSTED_DEVICE_COOKIE_PATH,
  TRUSTED_DEVICE_MAX_AGE_SECONDS,
} from "@/lib/bff/session-cookies";

const ORIGIN = "https://admin.example.com";
const BACKEND = "https://api.example.com/api";
const SECRET = "s".repeat(64);
const THIRTY_DAYS = 2592000;

function req(
  path: string,
  init: { body?: unknown; rawBody?: string; headers?: Record<string, string>; cookie?: string } = {},
): NextRequest {
  const headers: Record<string, string> = {
    host: "admin.example.com",
    origin: ORIGIN,
    "user-agent": "TestBrowser/1.0",
    "x-forwarded-for": "203.0.113.7",
    ...init.headers,
  };
  if (init.cookie) headers.cookie = init.cookie;
  const body = init.rawBody ?? (init.body === undefined ? undefined : JSON.stringify(init.body));
  return new NextRequest(`${ORIGIN}${path}`, { method: "POST", headers, body });
}

function backendReply(status: number, body: unknown, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
}

function setCookies(res: Response): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of res.headers.getSetCookie()) out[line.split("=")[0]] = line;
  return out;
}

const tokenBody = {
  success: true,
  authorization: { type: "bearer", access_token: "acc", refresh_token: "ref", device_proof: "dp" },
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

const sentBody = () => JSON.parse(fetchMock.mock.calls[0][1].body);

describe("remember-device token on the way in", () => {
  it("adds the cookie token to the password step", async () => {
    fetchMock.mockResolvedValue(backendReply(201, tokenBody));
    await login(
      req("/api/auth/login", {
        body: { email: "a@b.c", password: "x" },
        cookie: `${TRUSTED_DEVICE_COOKIE}=td-token`,
      }),
    );
    expect(sentBody()).toEqual({ email: "a@b.c", password: "x", trusted_device_token: "td-token" });
  });

  it("does not add it to the 2fa verify, enroll confirm or skip steps", async () => {
    fetchMock.mockResolvedValue(backendReply(201, tokenBody));
    for (const handler of [verify, confirm, skip]) {
      fetchMock.mockClear();
      await handler(req("/api/auth/x", { body: { code: "1" }, cookie: `${TRUSTED_DEVICE_COOKIE}=td-token` }));
      expect(sentBody()).toEqual({ code: "1" });
    }
  });

  it("leaves it out when the cookie is missing", async () => {
    fetchMock.mockResolvedValue(backendReply(201, tokenBody));
    await login(req("/api/auth/login", { body: { email: "a" } }));
    expect(sentBody()).toEqual({ email: "a" });
  });

  it("leaves it out when the cookie is longer than 128 characters", async () => {
    fetchMock.mockResolvedValue(backendReply(201, tokenBody));
    await login(
      req("/api/auth/login", {
        body: { email: "a" },
        cookie: `${TRUSTED_DEVICE_COOKIE}=${"t".repeat(129)}`,
      }),
    );
    expect(sentBody()).toEqual({ email: "a" });
  });

  it("accepts a cookie of exactly 128 characters", async () => {
    fetchMock.mockResolvedValue(backendReply(201, tokenBody));
    const token = "t".repeat(128);
    await login(req("/api/auth/login", { body: { email: "a" }, cookie: `${TRUSTED_DEVICE_COOKIE}=${token}` }));
    expect(sentBody().trusted_device_token).toBe(token);
  });

  it("drops a trusted_device_token supplied by the page and uses only the cookie", async () => {
    fetchMock.mockResolvedValue(backendReply(201, tokenBody));
    await login(
      req("/api/auth/login", {
        body: { email: "a", trusted_device_token: "from-page" },
        cookie: `${TRUSTED_DEVICE_COOKIE}=from-cookie`,
      }),
    );
    expect(sentBody().trusted_device_token).toBe("from-cookie");

    fetchMock.mockClear();
    await login(req("/api/auth/login", { body: { email: "a", trusted_device_token: "from-page" } }));
    expect(sentBody()).toEqual({ email: "a" });

    fetchMock.mockClear();
    await verify(req("/api/auth/login/2fa/verify", { body: { code: "1", trusted_device_token: "from-page" } }));
    expect(sentBody()).toEqual({ code: "1" });
  });
});

describe("remember-device token on the way out", () => {
  it.each([
    ["verify", verify],
    ["enroll confirm", confirm],
  ])("%s: stores the token in an HttpOnly cookie and keeps it out of the body", async (_n, handler) => {
    fetchMock.mockResolvedValue(
      backendReply(201, { ...tokenBody, trusted_device_token: "td-secret", trusted_device_expires_in: THIRTY_DAYS }),
    );
    const res = await handler(req("/api/auth/x", { body: { code: "1", remember_device: true } }));

    expect(sentBody()).toEqual({ code: "1", remember_device: true });
    const body = await res.json();
    expect(JSON.stringify(body)).not.toContain("td-secret");
    expect(body.trusted_device_token).toBeUndefined();
    expect(body.trusted_device_expires_in).toBe(THIRTY_DAYS);

    const cookies = setCookies(res);
    expect(cookies[REFRESH_COOKIE]).toBeDefined();
    expect(cookies[SESSION_COOKIE]).toBeDefined();
    const td = cookies[TRUSTED_DEVICE_COOKIE];
    expect(td).toContain(`${TRUSTED_DEVICE_COOKIE}=td-secret`);
    const lower = td.toLowerCase();
    expect(lower).toContain("httponly");
    expect(lower).toContain("secure");
    expect(lower).toContain("samesite=strict");
    expect(lower).toContain(`path=${TRUSTED_DEVICE_COOKIE_PATH}`);
    expect(lower).toContain(`max-age=${THIRTY_DAYS}`);
  });

  it.each([
    ["the backend value", 3600, 3600],
    ["a fractional value rounded down", 3600.9, 3600],
    ["more than 30 days clamped", 99_999_999, THIRTY_DAYS],
    ["a missing value", undefined, THIRTY_DAYS],
    ["zero", 0, THIRTY_DAYS],
    ["a negative value", -5, THIRTY_DAYS],
    ["a non-number", "3600", THIRTY_DAYS],
  ])("Max-Age uses %s", async (_label, expiresIn, expected) => {
    fetchMock.mockResolvedValue(
      backendReply(201, { ...tokenBody, trusted_device_token: "td", trusted_device_expires_in: expiresIn }),
    );
    const res = await verify(req("/api/auth/login/2fa/verify", { body: { code: "1" } }));
    expect(setCookies(res)[TRUSTED_DEVICE_COOKIE].toLowerCase()).toContain(`max-age=${expected}`);
  });

  it.each([
    ["an empty string", ""],
    ["a non-string", 42],
  ])("sets no remember-device cookie for %s", async (_label, token) => {
    fetchMock.mockResolvedValue(backendReply(201, { ...tokenBody, trusted_device_token: token }));
    const res = await verify(req("/api/auth/login/2fa/verify", { body: { code: "1" } }));
    expect(setCookies(res)[TRUSTED_DEVICE_COOKIE]).toBeUndefined();
    expect(setCookies(res)[REFRESH_COOKIE]).toBeDefined();
  });

  it("sets no remember-device cookie when sign-in is not a success", async () => {
    fetchMock.mockResolvedValue(backendReply(400, { message: "Invalid code", trusted_device_token: "x" }));
    const res = await verify(req("/api/auth/login/2fa/verify", { body: { code: "1" } }));
    expect(res.status).toBe(400);
    expect(res.headers.getSetCookie()).toEqual([]);
    expect(JSON.stringify(await res.json())).not.toContain("trusted_device_token");
  });

  it("enroll skip signs in and sets the session cookies", async () => {
    fetchMock.mockResolvedValue(backendReply(201, tokenBody));
    const res = await skip(req("/api/auth/login/2fa/enroll/skip", { body: { enrollment_token: "e" } }));
    expect(fetchMock.mock.calls[0][0]).toBe(`${BACKEND}/auth/login/2fa/enroll/skip`);
    expect(sentBody()).toEqual({ enrollment_token: "e" });
    expect(res.status).toBe(201);
    expect(setCookies(res)[REFRESH_COOKIE]).toBeDefined();
    expect((await res.json()).authorization).toEqual({ type: "bearer", access_token: "acc" });
  });
});

describe("toClientBody and cookie helpers", () => {
  it("strips trusted_device_token even without authorization", () => {
    expect(toClientBody({ mfa_required: true, trusted_device_token: "x" })).toEqual({ mfa_required: true });
  });

  it("strips trusted_device_token alongside authorization", () => {
    expect(
      toClientBody({ trusted_device_token: "x", authorization: { access_token: "a" } }),
    ).toEqual({ authorization: { type: "bearer", access_token: "a" } });
  });

  it("setTrustedDeviceCookie defaults and clamps the lifetime", () => {
    const a = NextResponse.json({});
    setTrustedDeviceCookie(a, "tok");
    const b = NextResponse.json({});
    setTrustedDeviceCookie(b, "tok2", 60);
    expect(a.headers.getSetCookie()[0].toLowerCase()).toContain(`max-age=${TRUSTED_DEVICE_MAX_AGE_SECONDS}`);
    expect(b.headers.getSetCookie()[0].toLowerCase()).toContain("max-age=60");
  });

  it("clearTrustedDeviceCookie expires the cookie on its own path", () => {
    const res = NextResponse.json({});
    clearTrustedDeviceCookie(res);
    const line = res.headers.getSetCookie()[0].toLowerCase();
    expect(line).toContain(`${TRUSTED_DEVICE_COOKIE}=;`);
    expect(line).toContain("max-age=0");
    expect(line).toContain(`path=${TRUSTED_DEVICE_COOKIE_PATH}`);
    expect(line).toContain("httponly");
  });

  it("uses a non-Secure remember-device cookie only in development", () => {
    vi.stubEnv("NODE_ENV", "development");
    const res = NextResponse.json({});
    setTrustedDeviceCookie(res, "tok");
    clearTrustedDeviceCookie(res);
    expect(res.headers.getSetCookie().join(";").toLowerCase()).not.toContain("secure");
  });
});

describe("proxyTrustedDeviceReset routes", () => {
  const bearer = { authorization: "Bearer a.b.c" };

  it("disable: passes the code and Bearer token on, then clears the remember-device cookie", async () => {
    fetchMock.mockResolvedValue(backendReply(201, { success: true, message: "Two-factor authentication is off" }));
    const res = await disable(req("/api/auth/2fa/disable", { body: { code: "042913" }, headers: bearer }));

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(`${BACKEND}/auth/2fa/disable`);
    expect(init.headers.Authorization).toBe("Bearer a.b.c");
    expect(JSON.parse(init.body)).toEqual({ code: "042913" });
    expect(res.status).toBe(201);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({ success: true, message: "Two-factor authentication is off" });
    const td = setCookies(res)[TRUSTED_DEVICE_COOKIE].toLowerCase();
    expect(td).toContain("max-age=0");
    expect(td).toContain(`path=${TRUSTED_DEVICE_COOKIE_PATH}`);
  });

  it("forget: sends no body, then clears the cookie", async () => {
    fetchMock.mockResolvedValue(backendReply(201, { success: true, message: "Remembered devices forgotten" }));
    const res = await forget(req("/api/auth/2fa/trusted-devices/forget", { headers: bearer }));

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(`${BACKEND}/auth/2fa/trusted-devices/forget`);
    expect(init.body).toBeUndefined();
    expect(init.headers.Authorization).toBe("Bearer a.b.c");
    expect(res.status).toBe(201);
    expect(setCookies(res)[TRUSTED_DEVICE_COOKIE]).toContain("Max-Age=0");
  });

  it("keeps the cookie and passes the error through when the backend refuses", async () => {
    fetchMock.mockResolvedValue(backendReply(400, { code: "MFA_NOT_ENABLED", message: "Not enabled" }));
    const res = await disable(req("/api/auth/2fa/disable", { body: { code: "1" }, headers: bearer }));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ code: "MFA_NOT_ENABLED", message: "Not enabled" });
    expect(res.headers.getSetCookie()).toEqual([]);
  });

  it("forwards Retry-After on 429", async () => {
    fetchMock.mockResolvedValue(backendReply(429, { retry_after: 90 }, { "retry-after": "90" }));
    const res = await disable(req("/api/auth/2fa/disable", { body: { code: "1" }, headers: bearer }));
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBe("90");
    expect(res.headers.getSetCookie()).toEqual([]);
  });

  it("answers 502 and keeps the cookie when the backend is unreachable", async () => {
    fetchMock.mockRejectedValue(new TypeError("fetch failed"));
    const res = await forget(req("/api/auth/2fa/trusted-devices/forget", { headers: bearer }));
    expect(res.status).toBe(502);
    expect(res.headers.getSetCookie()).toEqual([]);
  });

  it.each([
    ["disable", disable],
    ["forget", forget],
  ])("%s: refuses a cross-site call before the backend", async (_n, handler) => {
    const res = await handler(req("/api/auth/x", { body: { code: "1" }, headers: { ...bearer, origin: "https://evil.example" } }));
    expect(res.status).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    ["no Authorization header", {}],
    ["a non-Bearer header", { authorization: "Basic abc" }],
    ["an empty Bearer token", { authorization: "Bearer " }],
  ])("%s: answers 401 without calling the backend", async (_label, headers) => {
    const res = await disable(req("/api/auth/2fa/disable", { body: { code: "1" }, headers }));
    expect(res.status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    ["not JSON", "{"],
    ["an array", "[1]"],
    ["empty", ""],
  ])("disable: answers 400 for a body that is %s", async (_label, rawBody) => {
    const res = await disable(req("/api/auth/2fa/disable", { rawBody, headers: bearer }));
    expect(res.status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("proxyTrustedDeviceReset with a body option reads and forwards the JSON object", async () => {
    fetchMock.mockResolvedValue(backendReply(200, { ok: true }));
    const res = await proxyTrustedDeviceReset(
      req("/api/auth/x", { body: { code: "9" }, headers: bearer }),
      "/auth/custom",
      { withBody: true },
    );
    expect(res.status).toBe(200);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ code: "9" });
  });
});

describe("device proof (N-43, #147)", () => {
  it("keeps the backend device proof in its own HttpOnly cookie on the sign-in routes", async () => {
    fetchMock.mockResolvedValue(backendReply(201, tokenBody));
    const res = await login(req("/api/auth/login", { body: { email: "a@b.c", password: "x" } }));
    const line = setCookies(res)[DEVICE_PROOF_COOKIE];
    expect(line).toContain(`${DEVICE_PROOF_COOKIE}=dp`);
    expect(line).toContain("HttpOnly");
    expect(line).toContain("SameSite=strict");
    expect(line).toContain(`Path=${DEVICE_PROOF_COOKIE_PATH}`);
    expect(line).toContain(`Max-Age=${DEVICE_PROOF_MAX_AGE_SECONDS}`);
    // The proof is not handed to the page.
    expect(JSON.stringify(await res.json())).not.toContain("device_proof");
  });

  it("sets it after a 2fa verify too (the full sign-in)", async () => {
    fetchMock.mockResolvedValue(backendReply(201, tokenBody));
    const res = await verify(req("/api/auth/login/2fa/verify", { body: { code: "1" } }));
    expect(setCookies(res)[DEVICE_PROOF_COOKIE]).toContain(`${DEVICE_PROOF_COOKIE}=dp`);
  });

  it("forwards the cookie as device_proof on the password step", async () => {
    fetchMock.mockResolvedValue(backendReply(201, tokenBody));
    await login(
      req("/api/auth/login", {
        body: { email: "a@b.c", password: "x" },
        cookie: `${DEVICE_PROOF_COOKIE}=proof-1`,
      }),
    );
    expect(sentBody()).toEqual({ email: "a@b.c", password: "x", device_proof: "proof-1" });
  });

  it("never takes device_proof from the page body, and leaves it out without a cookie", async () => {
    fetchMock.mockResolvedValue(backendReply(201, tokenBody));
    await login(req("/api/auth/login", { body: { email: "a", device_proof: "forged" } }));
    expect(sentBody()).toEqual({ email: "a" });
  });

  it("leaves out an oversized cookie and does not forward it to the 2fa steps", async () => {
    fetchMock.mockResolvedValue(backendReply(201, tokenBody));
    await login(req("/api/auth/login", { body: { email: "a" }, cookie: `${DEVICE_PROOF_COOKIE}=${"p".repeat(2049)}` }));
    expect(sentBody()).toEqual({ email: "a" });
    fetchMock.mockClear();
    await verify(req("/api/auth/login/2fa/verify", { body: { code: "1" }, cookie: `${DEVICE_PROOF_COOKIE}=proof-1` }));
    expect(sentBody()).toEqual({ code: "1" });
  });

  it("does not set the cookie when the backend sends no proof or the sign-in fails", async () => {
    fetchMock.mockResolvedValue(
      backendReply(201, { ...tokenBody, authorization: { type: "bearer", access_token: "a", refresh_token: "r" } }),
    );
    expect(setCookies(await login(req("/api/auth/login", { body: { email: "a" } })))[DEVICE_PROOF_COOKIE]).toBeUndefined();
    fetchMock.mockResolvedValue(backendReply(401, { message: "no" }));
    expect(setCookies(await login(req("/api/auth/login", { body: { email: "a" } })))[DEVICE_PROOF_COOKIE]).toBeUndefined();
  });
});

describe("login challenge answer (N-43, #147)", () => {
  it("forwards a plain challenge_answer string on the password step", async () => {
    fetchMock.mockResolvedValue(backendReply(201, tokenBody));
    await login(req("/api/auth/login", { body: { email: "a", password: "x", challenge_answer: "tok" } }));
    expect(sentBody()).toEqual({ email: "a", password: "x", challenge_answer: "tok" });
  });

  it("drops an empty, non-string or oversized answer", async () => {
    fetchMock.mockResolvedValue(backendReply(201, tokenBody));
    for (const answer of ["", 5, { a: 1 }, "x".repeat(4097)]) {
      fetchMock.mockClear();
      await login(req("/api/auth/login", { body: { email: "a", challenge_answer: answer } }));
      expect(sentBody()).toEqual({ email: "a" });
    }
  });
});
