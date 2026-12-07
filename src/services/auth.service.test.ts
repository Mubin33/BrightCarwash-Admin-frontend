import { describe, it, expect, vi, beforeEach } from "vitest";
import { AxiosHeaders } from "axios";
import axiosInstance from "@/lib/axios-instance";
import bffClient from "@/lib/bff-client";
import { clearTokens, getAccessToken, setAccessToken } from "@/lib/auth-client";
import { restoreSession } from "@/lib/token-refresh";
import {
  confirmEnrollment,
  groupSecret,
  HARD_LOCKED_MESSAGE,
  isHardLocked,
  login,
  logout,
  MFA_ACCOUNT_HARD_LOCKED,
  parseMfaError,
  startEnrollment,
  verifyMfa,
} from "./auth.service";

vi.mock("@/lib/axios-instance", () => ({
  default: { post: vi.fn(), get: vi.fn() },
}));

// The same-origin auth BFF (F-07) and the session restore are boundaries here
vi.mock("@/lib/bff-client", () => ({
  default: { post: vi.fn() },
}));
vi.mock("@/lib/token-refresh", () => ({
  restoreSession: vi.fn(),
}));

function httpError(
  status: number,
  data: Record<string, unknown> = {},
  headers?: unknown,
): unknown {
  return { message: `Request failed with status code ${status}`, response: { status, data, headers } };
}

const EXPIRED = "Sign-in session expired. Please enter your password again.";

describe("parseMfaError", () => {
  describe("back to the password step", () => {
    it("401 MFA_CHALLENGE_INVALID", () => {
      const parsed = parseMfaError(httpError(401, { code: "MFA_CHALLENGE_INVALID", message: "Challenge expired" }));
      expect(parsed).toMatchObject({ backToPassword: true, message: EXPIRED, status: 401, code: "MFA_CHALLENGE_INVALID" });
    });

    it("401 LOGIN_CHALLENGE_INVALID", () => {
      const parsed = parseMfaError(httpError(401, { code: "LOGIN_CHALLENGE_INVALID" }));
      expect(parsed).toMatchObject({ backToPassword: true, message: EXPIRED, code: "LOGIN_CHALLENGE_INVALID" });
    });

    it('401 "Second factor required" without a code (case-insensitive)', () => {
      const parsed = parseMfaError(httpError(401, { message: "Second factor required. Please sign in again." }));
      expect(parsed).toMatchObject({ backToPassword: true, message: EXPIRED, status: 401 });

      expect(parseMfaError(httpError(401, { message: "second FACTOR required" })).backToPassword).toBe(true);
    });

    it('does not treat "Second factor required" on another status as expired', () => {
      const parsed = parseMfaError(httpError(400, { message: "Second factor required" }));
      expect(parsed.backToPassword).toBe(false);
      expect(parsed.message).toBe("Second factor required");
    });

    it("does not treat a plain 401 as expired", () => {
      const parsed = parseMfaError(httpError(401, { message: "Invalid token" }));
      expect(parsed).toMatchObject({ backToPassword: false, message: "Invalid token", status: 401 });
    });
  });

  describe("400 wrong code", () => {
    it("shows the remaining attempts (plural)", () => {
      const parsed = parseMfaError(httpError(400, { message: "Invalid code", attempts_remaining: 4 }));
      expect(parsed).toMatchObject({
        backToPassword: false,
        message: "Invalid code, 4 tries left.",
        attemptsRemaining: 4,
        status: 400,
      });
    });

    it("uses the singular for one attempt and still reports zero", () => {
      expect(parseMfaError(httpError(400, { attempts_remaining: 1 })).message).toBe("Invalid code, 1 try left.");
      expect(parseMfaError(httpError(400, { attempts_remaining: 0 })).message).toBe("Invalid code, 0 tries left.");
    });
  });

  describe("429 lockout", () => {
    it("uses retry_after from the body", () => {
      const parsed = parseMfaError(httpError(429, { retry_after: 600 }));
      expect(parsed).toMatchObject({
        backToPassword: false,
        status: 429,
        retryAfter: 600,
        message: "Too many attempts. Try again in 10 minutes.",
      });
    });

    it("uses the singular minute and rounds seconds up", () => {
      expect(parseMfaError(httpError(429, { retry_after: 45 }))).toMatchObject({
        retryAfter: 45,
        message: "Too many attempts. Try again in 1 minute.",
      });
      expect(parseMfaError(httpError(429, { retry_after: 61 })).message).toBe(
        "Too many attempts. Try again in 2 minutes.",
      );
    });

    it("prefers the body over the Retry-After header", () => {
      const parsed = parseMfaError(httpError(429, { retry_after: 120 }, { "retry-after": "900" }));
      expect(parsed.retryAfter).toBe(120);
    });

    it("falls back to the Retry-After header (plain object, lower-case key)", () => {
      const parsed = parseMfaError(httpError(429, {}, { "retry-after": "180" }));
      expect(parsed).toMatchObject({ retryAfter: 180, message: "Too many attempts. Try again in 3 minutes." });
    });

    it("reads the Retry-After header from AxiosHeaders", () => {
      const headers = new AxiosHeaders({ "Retry-After": "300" });
      expect(parseMfaError(httpError(429, {}, headers)).retryAfter).toBe(300);
    });

    it("accepts Retry-After as an HTTP date", () => {
      const inTwoMinutes = new Date(Date.now() + 120_000).toUTCString();
      const parsed = parseMfaError(httpError(429, {}, { "retry-after": inTwoMinutes }));
      expect(parsed.retryAfter).toBeGreaterThanOrEqual(118);
      expect(parsed.retryAfter).toBeLessThanOrEqual(121);
    });

    it("defaults to 60 seconds when neither body nor header is usable", () => {
      expect(parseMfaError(httpError(429, {})).retryAfter).toBe(60);
      expect(parseMfaError(httpError(429, { retry_after: 0 }, { "retry-after": "soon" })).retryAfter).toBe(60);
      expect(parseMfaError(httpError(429, {}, { "retry-after": "Thu, 01 Jan 1970 00:00:00 GMT" })).retryAfter).toBe(60);
      expect(parseMfaError(httpError(429, {}, { "retry-after": "0" })).retryAfter).toBe(60);
    });

    it("takes the lockout over attempts_remaining", () => {
      const parsed = parseMfaError(httpError(429, { retry_after: 60, attempts_remaining: 0 }));
      expect(parsed.message).toBe("Too many attempts. Try again in 1 minute.");
      expect(parsed.attemptsRemaining).toBeUndefined();
    });
  });

  it("503 fails closed with a temporary-unavailable message", () => {
    const parsed = parseMfaError(httpError(503, { message: "Service Unavailable" }));
    expect(parsed).toMatchObject({
      backToPassword: false,
      status: 503,
      message: "Sign-in is temporarily unavailable. Please try again later.",
    });
  });

  it("joins array validation messages", () => {
    const parsed = parseMfaError(httpError(400, { message: ["code must be a string", "code should not be empty"] }));
    expect(parsed).toMatchObject({
      backToPassword: false,
      message: "code must be a string, code should not be empty",
    });
  });

  describe("unknown errors", () => {
    it("uses the Error message when there is no response (network error)", () => {
      expect(parseMfaError(new Error("Network Error"))).toEqual({
        message: "Network Error",
        backToPassword: false,
        status: undefined,
        code: undefined,
      });
    });

    it("falls back to a generic message for anything else", () => {
      const generic = "Verification failed. Please check your code.";
      expect(parseMfaError(undefined).message).toBe(generic);
      expect(parseMfaError(null).message).toBe(generic);
      expect(parseMfaError({}).message).toBe(generic);
      expect(parseMfaError({ response: { status: 500, data: {} } })).toMatchObject({
        message: generic,
        backToPassword: false,
        status: 500,
      });
    });
  });
});

describe("groupSecret", () => {
  it("groups the base32 secret in fours for typing", () => {
    expect(groupSecret("JBSWY3DPEHPK3PXP")).toBe("JBSW Y3DP EHPK 3PXP");
    expect(groupSecret("ABCDEF")).toBe("ABCD EF");
    expect(groupSecret("")).toBe("");
  });
});

const LOCKED = "Your account is locked. Contact an administrator to reset your authenticator.";

describe("hard lock (423 MFA_ACCOUNT_HARD_LOCKED)", () => {
  it("exports the code and the message", () => {
    expect(MFA_ACCOUNT_HARD_LOCKED).toBe("MFA_ACCOUNT_HARD_LOCKED");
    expect(HARD_LOCKED_MESSAGE).toBe(LOCKED);
  });

  it("parseMfaError maps 423 to a hard lock with no way back or retry", () => {
    expect(parseMfaError(httpError(423, { message: "Locked", attempts_remaining: 0 }))).toEqual({
      message: LOCKED,
      backToPassword: false,
      hardLocked: true,
      status: 423,
      code: undefined,
    });
  });

  it("parseMfaError maps the code on any status, ahead of expiry and lockout handling", () => {
    expect(parseMfaError(httpError(401, { code: MFA_ACCOUNT_HARD_LOCKED, message: "Second factor required" }))).toEqual({
      message: LOCKED,
      backToPassword: false,
      hardLocked: true,
      status: 401,
      code: MFA_ACCOUNT_HARD_LOCKED,
    });
    const parsed = parseMfaError(httpError(429, { code: MFA_ACCOUNT_HARD_LOCKED, retry_after: 60 }));
    expect(parsed.hardLocked).toBe(true);
    expect(parsed.retryAfter).toBeUndefined();
  });

  it("parseMfaError leaves hardLocked unset for other errors", () => {
    expect(parseMfaError(httpError(400, { attempts_remaining: 2 })).hardLocked).toBeUndefined();
    expect(parseMfaError(new Error("Network Error")).hardLocked).toBeUndefined();
  });

  it.each<[string, unknown, boolean]>([
    ["status 423", httpError(423), true],
    ["the code on another status", httpError(403, { code: MFA_ACCOUNT_HARD_LOCKED }), true],
    ["a different code", httpError(401, { code: "MFA_CODE_INVALID" }), false],
    ["a 429 lockout", httpError(429, { retry_after: 30 }), false],
    ["a response without data", { response: { status: 400 } }, false],
    ["a network error", new Error("Network Error"), false],
    ["null", null, false],
    ["undefined", undefined, false],
  ])("isHardLocked: %s -> %s", (_label, err, expected) => {
    expect(isHardLocked(err)).toBe(expected);
  });
});

describe("sign-in requests (F-07: BFF for anything that returns tokens)", () => {
  const bffPost = vi.mocked(bffClient.post);
  const apiPost = vi.mocked(axiosInstance.post);

  beforeEach(() => {
    bffPost.mockReset();
    apiPost.mockReset();
  });

  it("login posts the credentials to the BFF", async () => {
    bffPost.mockResolvedValueOnce({ data: { success: true, mfa_required: true } });
    await expect(login({ email: "a@example.com", password: "pw" })).resolves.toEqual({
      success: true,
      mfa_required: true,
    });
    expect(bffPost).toHaveBeenCalledWith("/api/auth/login", { email: "a@example.com", password: "pw" });
    expect(apiPost).not.toHaveBeenCalled();
  });

  it("verifyMfa posts the trimmed code to the BFF", async () => {
    bffPost.mockResolvedValueOnce({ data: { success: true } });
    await verifyMfa("challenge", " 123456 ");
    expect(bffPost).toHaveBeenCalledWith("/api/auth/login/2fa/verify", { challenge_token: "challenge", code: "123456" });
  });

  it("confirmEnrollment posts the trimmed code to the BFF", async () => {
    bffPost.mockResolvedValueOnce({ data: { success: true } });
    await confirmEnrollment("enroll", " 654321 ");
    expect(bffPost).toHaveBeenCalledWith("/api/auth/login/2fa/enroll/confirm", {
      enrollment_token: "enroll",
      code: "654321",
    });
  });

  it("startEnrollment returns no tokens, so it still goes straight to the API", async () => {
    apiPost.mockResolvedValueOnce({ data: { secret: "S" } });
    await expect(startEnrollment("enroll")).resolves.toEqual({ secret: "S" });
    expect(apiPost).toHaveBeenCalledWith("/auth/login/2fa/enroll/start", { enrollment_token: "enroll" });
    expect(bffPost).not.toHaveBeenCalled();
  });
});

describe("logout via the BFF", () => {
  const bffPost = vi.mocked(bffClient.post);
  const restore = vi.mocked(restoreSession);

  function jwt(payload: Record<string, unknown>): string {
    const b64 = btoa(JSON.stringify(payload)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    return `h.${b64}.sig`;
  }
  const inOneHour = () => Math.floor(Date.now() / 1000) + 3600;
  const anHourAgo = () => Math.floor(Date.now() / 1000) - 3600;

  beforeEach(() => {
    bffPost.mockReset();
    restore.mockReset();
    clearTokens();
  });

  it("revokes the session with a live access token and its sessionId, then clears the token", async () => {
    const token = jwt({ sessionId: "s-1", exp: inOneHour() });
    setAccessToken(token);
    bffPost.mockResolvedValueOnce({ data: {} });

    await logout();

    expect(restore).not.toHaveBeenCalled();
    expect(bffPost).toHaveBeenCalledWith(
      "/api/auth/logout",
      { sessionId: "s-1" },
      { headers: { Authorization: `Bearer ${token}` } },
    );
    expect(getAccessToken()).toBeNull();
  });

  it("sends an empty body when the token has no sessionId", async () => {
    const token = jwt({ exp: inOneHour() });
    setAccessToken(token);
    bffPost.mockResolvedValueOnce({ data: {} });

    await logout();

    expect(bffPost).toHaveBeenCalledWith("/api/auth/logout", {}, { headers: { Authorization: `Bearer ${token}` } });
  });

  it("treats a token without exp (or one it cannot decode) as live", async () => {
    setAccessToken(jwt({ sessionId: "s-2" }));
    bffPost.mockResolvedValue({ data: {} });
    await logout();
    expect(restore).not.toHaveBeenCalled();
    expect(bffPost).toHaveBeenLastCalledWith("/api/auth/logout", { sessionId: "s-2" }, expect.any(Object));

    for (const opaque of ["opaque-token", "a..b", "a.!!!.b"]) {
      setAccessToken(opaque);
      await logout();
      expect(restore).not.toHaveBeenCalled();
      expect(bffPost).toHaveBeenLastCalledWith("/api/auth/logout", {}, { headers: { Authorization: `Bearer ${opaque}` } });
    }
  });

  it("restores the session first when the access token has expired, and uses the fresh token", async () => {
    setAccessToken(jwt({ sessionId: "old", exp: anHourAgo() }));
    const fresh = jwt({ sessionId: "s-3", exp: inOneHour() });
    restore.mockResolvedValueOnce(fresh);
    bffPost.mockResolvedValueOnce({ data: {} });

    await logout();

    expect(restore).toHaveBeenCalledTimes(1);
    expect(bffPost).toHaveBeenCalledWith(
      "/api/auth/logout",
      { sessionId: "s-3" },
      { headers: { Authorization: `Bearer ${fresh}` } },
    );
    expect(getAccessToken()).toBeNull();
  });

  it("restores the session when there is no access token at all", async () => {
    const fresh = jwt({ sessionId: "s-4", exp: inOneHour() });
    restore.mockResolvedValueOnce(fresh);
    bffPost.mockResolvedValueOnce({ data: {} });

    await logout();

    expect(restore).toHaveBeenCalledTimes(1);
    expect(bffPost).toHaveBeenCalledWith(
      "/api/auth/logout",
      { sessionId: "s-4" },
      { headers: { Authorization: `Bearer ${fresh}` } },
    );
  });

  it.each([
    ["resolves to null", () => restore.mockResolvedValueOnce(null)],
    ["rejects", () => restore.mockRejectedValueOnce(new Error("refresh failed"))],
  ])("still asks the BFF to clear its cookies without a token when restore %s", async (_label, arrange) => {
    arrange();
    bffPost.mockResolvedValueOnce({ data: {} });

    await logout();

    expect(bffPost).toHaveBeenCalledWith("/api/auth/logout", {}, undefined);
    expect(getAccessToken()).toBeNull();
  });

  it("never throws and always clears the token when the BFF call fails", async () => {
    setAccessToken(jwt({ sessionId: "s-5", exp: inOneHour() }));
    bffPost.mockRejectedValueOnce(new Error("offline"));

    await expect(logout()).resolves.toBeUndefined();
    expect(getAccessToken()).toBeNull();
  });
});
