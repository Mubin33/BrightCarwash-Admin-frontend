// @vitest-environment jsdom
import { renderHook, act } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import axiosInstance from "@/lib/axios-instance";
import bffClient from "@/lib/bff-client";
import { clearTokens, getAccessToken } from "@/lib/auth-client";
import { useAuth } from "./useAuth";

vi.mock("@/lib/axios-instance", () => ({
  default: { post: vi.fn(), get: vi.fn() },
}));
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

const profileResponse = {
  data: {
    data: {
      id: "u1",
      first_name: "A",
      last_name: "B",
      email: "staff@example.com",
      avatar: null,
      roleUsers: [{ role: { id: "r1", name: "Staff" } }],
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
async function loginWith(response: unknown): Promise<LoginOutcome | undefined> {
  post.mockResolvedValueOnce({ data: response });
  const { result } = renderHook(() => useAuth());
  let outcome: LoginOutcome | undefined;
  await act(async () => {
    outcome = await result.current.login({ email: "staff@example.com", password: "pw" });
  });
  return outcome;
}

describe("useAuth.login optional 2FA (skippable setup)", () => {
  const enrollment = {
    success: true,
    mfa_enrollment_required: true,
    method: "totp",
    enrollment_token: "enroll-tok",
    expires_in: 900,
  };

  it("passes skippable: true on to the setup step", async () => {
    const outcome = await loginWith({ ...enrollment, skippable: true });
    expect(outcome).toMatchObject({
      success: false,
      mfaEnrollmentRequired: true,
      enrollmentToken: "enroll-tok",
      skippable: true,
      challenge: { mfaEnrollmentRequired: true, skippable: true },
    });
    expect(getAccessToken()).toBeNull();
  });

  it.each([
    ["false", { skippable: false }],
    ["missing", {}],
    ["not a boolean", { skippable: "yes" }],
  ])("treats skippable as false when it is %s", async (_label, extra) => {
    const outcome = await loginWith({ ...enrollment, ...extra });
    expect(outcome).toMatchObject({ mfaEnrollmentRequired: true, skippable: false });
  });

  it("passes remember_device_allowed on to the setup and code steps; staff challenges do not have it", async () => {
    const allowed = await loginWith({ ...enrollment, skippable: true, remember_device_allowed: true });
    expect(allowed).toMatchObject({ mfaEnrollmentRequired: true, rememberDeviceAllowed: true });
    const staffSetup = await loginWith(enrollment);
    expect(staffSetup).toMatchObject({ mfaEnrollmentRequired: true, rememberDeviceAllowed: false, skippable: false });

    const code = {
      success: true,
      mfa_required: true,
      method: "totp",
      challenge_token: "chal-tok",
      expires_in: 300,
    };
    expect(await loginWith({ ...code, remember_device_allowed: true })).toMatchObject({
      mfaRequired: true,
      challenge: { rememberDeviceAllowed: true },
    });
    expect(await loginWith(code)).toMatchObject({
      mfaRequired: true,
      challenge: { rememberDeviceAllowed: false },
    });
  });

  it("signs in directly when the backend returns tokens (2FA off and skipped, or remembered)", async () => {
    get.mockResolvedValueOnce(profileResponse);
    const outcome = await loginWith({ success: true, authorization: { type: "bearer", access_token: "AT-9" } });
    expect(outcome).toMatchObject({ success: true });
    expect(getAccessToken()).toBe("AT-9");
  });
});

describe("useAuth remember this device and skip", () => {
  it("verifyMfa sends remember_device only when asked", async () => {
    const { result } = renderHook(() => useAuth());
    post.mockResolvedValue({ data: { success: true, authorization: { type: "bearer", access_token: "AT" } } });
    get.mockResolvedValue(profileResponse);

    await act(async () => {
      await result.current.verifyMfa("ch", "123456", true);
    });
    expect(post).toHaveBeenLastCalledWith("/api/auth/login/2fa/verify", {
      challenge_token: "ch",
      code: "123456",
      remember_device: true,
    });

    await act(async () => {
      await result.current.verifyMfa("ch", "123456");
    });
    expect(post).toHaveBeenLastCalledWith("/api/auth/login/2fa/verify", {
      challenge_token: "ch",
      code: "123456",
    });
  });

  it("confirmEnrollment forwards the remember-device choice", async () => {
    const { result } = renderHook(() => useAuth());
    post.mockResolvedValue({ data: { success: true, recovery_codes: ["a"] } });

    await act(async () => {
      await result.current.confirmEnrollment("en", "123456", true);
    });
    expect(post).toHaveBeenLastCalledWith("/api/auth/login/2fa/enroll/confirm", {
      enrollment_token: "en",
      code: "123456",
      remember_device: true,
    });

    await act(async () => {
      await result.current.confirmEnrollment("en", "123456");
    });
    expect(post).toHaveBeenLastCalledWith("/api/auth/login/2fa/enroll/confirm", {
      enrollment_token: "en",
      code: "123456",
    });
  });

  it("skipEnrollment posts the enrollment token and returns the sign-in body", async () => {
    const { result } = renderHook(() => useAuth());
    const body = { success: true, authorization: { type: "bearer", access_token: "AT-skip" } };
    post.mockResolvedValue({ data: body });

    let res: unknown;
    await act(async () => {
      res = await result.current.skipEnrollment("en-token");
    });
    expect(res).toEqual(body);
    expect(post).toHaveBeenCalledWith("/api/auth/login/2fa/enroll/skip", { enrollment_token: "en-token" });
  });
});
