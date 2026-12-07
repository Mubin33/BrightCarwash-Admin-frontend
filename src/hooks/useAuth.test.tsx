// @vitest-environment jsdom
import { renderHook, act } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import axiosInstance from "@/lib/axios-instance";
import bffClient from "@/lib/bff-client";
import { clearTokens, getAccessToken } from "@/lib/auth-client";
import { filterItemsByPermission } from "@/components/shared/Sidebar";
import { toast } from "react-toastify";
import { useAuth } from "./useAuth";

vi.mock("@/lib/axios-instance", () => ({
  default: { post: vi.fn(), get: vi.fn() },
}));

// Sign-in and 2fa/verify go through the same-origin auth BFF (F-07)
vi.mock("@/lib/bff-client", () => ({
  default: { post: vi.fn() },
}));

const replace = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace, prefetch: vi.fn(), back: vi.fn() }),
}));

const dispatch = vi.fn();
vi.mock("@/lib/store", () => ({
  useAppDispatch: () => dispatch,
  useAppSelector: (select: (s: { auth: { user: null; isAuthenticated: boolean; isLoading: boolean } }) => unknown) =>
    select({ auth: { user: null, isAuthenticated: false, isLoading: false } }),
  resetAllApiCaches: vi.fn(),
}));

vi.mock("@/components/shared/Sidebar", () => ({
  filterItemsByPermission: vi.fn(() => []),
}));

vi.mock("react-toastify", () => ({
  toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() },
}));

const post = vi.mocked(bffClient.post);
const get = vi.mocked(axiosInstance.get);

describe("useAuth.login MFA branches (#97)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    post.mockReset();
    localStorage.clear();
    clearTokens();
  });

  it("returns the enrollment step without storing any token", async () => {
    post.mockResolvedValueOnce({
      data: {
        success: true,
        message: "Set up your authenticator app to finish signing in",
        mfa_enrollment_required: true,
        method: "totp",
        enrollment_token: "enroll-tok",
        expires_in: 900,
      },
    });
    const { result } = renderHook(() => useAuth());

    let outcome: Awaited<ReturnType<ReturnType<typeof useAuth>["login"]>> | undefined;
    await act(async () => {
      outcome = await result.current.login({ email: "  staff@example.com ", password: "pw" });
    });

    expect(outcome).toMatchObject({
      success: false,
      mfaEnrollmentRequired: true,
      enrollmentToken: "enroll-tok",
      expiresIn: 900,
      challenge: { mfaEnrollmentRequired: true, enrollmentToken: "enroll-tok", method: "totp" },
    });
    expect(getAccessToken()).toBeNull();
    expect(replace).not.toHaveBeenCalled();
  });

  it("sends only email and password, never a two_factor_trust token", async () => {
    localStorage.setItem("two_factor_trust:staff@example.com", "old-trust-token");
    post.mockResolvedValueOnce({
      data: { success: true, mfa_enrollment_required: true, method: "totp", enrollment_token: "enroll-tok" },
    });
    const { result } = renderHook(() => useAuth());

    await act(async () => {
      await result.current.login({ email: "  staff@example.com ", password: "pw" });
    });

    expect(post).toHaveBeenCalledWith("/api/auth/login", { email: "staff@example.com", password: "pw" });
  });

  it("returns the code step for an enrolled account", async () => {
    post.mockResolvedValueOnce({
      data: { success: true, mfa_required: true, method: "totp", challenge_token: "challenge-tok", expires_in: 300 },
    });
    const { result } = renderHook(() => useAuth());

    let outcome: Awaited<ReturnType<ReturnType<typeof useAuth>["login"]>> | undefined;
    await act(async () => {
      outcome = await result.current.login({ email: "staff@example.com", password: "pw" });
    });

    expect(outcome).toMatchObject({
      success: false,
      mfaRequired: true,
      challengeToken: "challenge-tok",
      expiresIn: 300,
      challenge: { mfaRequired: true, challengeToken: "challenge-tok", challenge_token: "challenge-tok" },
    });
    expect(getAccessToken()).toBeNull();
  });

  it("treats an enrollment response without a token as an error", async () => {
    post.mockResolvedValueOnce({ data: { success: true, mfa_enrollment_required: true, method: "totp" } });
    const { result } = renderHook(() => useAuth());

    let outcome: Awaited<ReturnType<ReturnType<typeof useAuth>["login"]>> | undefined;
    await act(async () => {
      outcome = await result.current.login({ email: "staff@example.com", password: "pw" });
    });

    expect(outcome).toEqual({ success: false, error: "Unexpected login response format" });
  });

  it("no longer accepts the old email OTP response shape", async () => {
    post.mockResolvedValueOnce({
      data: { success: true, two_factor_required: true, method: "email_otp", challenge_token: "old" },
    });
    const { result } = renderHook(() => useAuth());

    let outcome: Awaited<ReturnType<ReturnType<typeof useAuth>["login"]>> | undefined;
    await act(async () => {
      outcome = await result.current.login({ email: "staff@example.com", password: "pw" });
    });

    expect(outcome).toEqual({ success: false, error: "Unexpected login response format" });
  });
});

describe("useAuth sign-in through the BFF (F-07) and hard lock", () => {
  const HARD_LOCKED = "Your account is locked. Contact an administrator to reset your authenticator.";
  const profileResponse = {
    data: {
      data: {
        id: "u1",
        email: "staff@example.com",
        roleUsers: [{ role: { id: "r1", name: "Staff" } }, { role: { id: "r2", name: "Admin" } }],
        permissions: ["lead:read"],
      },
    },
  };

  beforeEach(() => {
    vi.clearAllMocks();
    post.mockReset();
    get.mockReset();
    localStorage.clear();
    sessionStorage.clear();
    clearTokens();
  });

  type LoginOutcome = Awaited<ReturnType<ReturnType<typeof useAuth>["login"]>>;
  async function login(): Promise<LoginOutcome | undefined> {
    const { result } = renderHook(() => useAuth());
    let outcome: LoginOutcome | undefined;
    await act(async () => {
      outcome = await result.current.login({ email: "staff@example.com", password: "pw" });
    });
    return outcome;
  }

  it("keeps only the access token, in memory, and passes every role to the nav filter", async () => {
    post.mockResolvedValueOnce({
      data: { success: true, authorization: { type: "bearer", access_token: "AT-1" }, roles: ["Staff", "Admin"] },
    });
    get.mockResolvedValueOnce(profileResponse);

    const outcome = await login();

    expect(outcome).toMatchObject({ success: true, user: { id: "u1", roles: ["Staff", "Admin"] } });
    expect(getAccessToken()).toBe("AT-1");
    // Nothing script-readable is written
    expect(document.cookie).not.toContain("AT-1");
    expect(localStorage.length).toBe(0);
    expect(filterItemsByPermission).toHaveBeenCalledWith(
      expect.any(Array),
      ["lead:read"],
      "Staff",
      ["Staff", "Admin"],
    );
    expect(replace).toHaveBeenCalledWith("/dashboard");
    expect(toast.success).toHaveBeenCalledWith("Login successful");
  });

  it.each([
    ["status 423", { status: 423, data: { message: "Account locked by MFA policy" } }],
    ["code MFA_ACCOUNT_HARD_LOCKED", { status: 401, data: { code: "MFA_ACCOUNT_HARD_LOCKED", message: "Locked" } }],
  ])("shows the hard-lock message on %s instead of the server text", async (_label, response) => {
    sessionStorage.setItem("k", "v");
    post.mockRejectedValueOnce({ message: "Request failed", response });

    const outcome = await login();

    expect(outcome).toEqual({ success: false, error: HARD_LOCKED });
    expect(toast.error).toHaveBeenCalledWith(HARD_LOCKED);
    expect(getAccessToken()).toBeNull();
    expect(sessionStorage.length).toBe(0);
    expect(replace).not.toHaveBeenCalled();
  });

  it("keeps the server message for errors that are not a hard lock", async () => {
    post.mockRejectedValueOnce({ response: { status: 401, data: { message: "Invalid credentials" } } });

    const outcome = await login();

    expect(outcome).toEqual({ success: false, error: "Invalid credentials" });
  });

  it("verifyMfa stores the BFF access token in memory and clears it when verification fails", async () => {
    const { result } = renderHook(() => useAuth());
    post.mockResolvedValueOnce({ data: { success: true, authorization: { type: "bearer", access_token: "AT-2" } } });
    get.mockResolvedValueOnce(profileResponse);

    await act(async () => {
      await result.current.verifyMfa("challenge-tok", "123456");
    });
    expect(post).toHaveBeenCalledWith("/api/auth/login/2fa/verify", { challenge_token: "challenge-tok", code: "123456" });
    expect(getAccessToken()).toBe("AT-2");

    const err = { response: { status: 423, data: { code: "MFA_ACCOUNT_HARD_LOCKED" } } };
    post.mockRejectedValueOnce(err);
    await act(async () => {
      await expect(result.current.verifyMfa("challenge-tok", "000000")).rejects.toBe(err);
    });
    expect(getAccessToken()).toBeNull();
  });
});
