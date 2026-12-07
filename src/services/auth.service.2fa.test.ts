import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/axios-instance", () => ({ default: { get: vi.fn(), post: vi.fn() } }));
vi.mock("@/lib/bff-client", () => ({ default: { post: vi.fn() } }));
vi.mock("@/lib/token-refresh", () => ({ restoreSession: vi.fn() }));
vi.mock("@/lib/auth-client", () => ({
  getAccessToken: vi.fn(),
  clearTokens: vi.fn(),
  setAccessToken: vi.fn(),
}));

import axiosInstance from "@/lib/axios-instance";
import bffClient from "@/lib/bff-client";
import { getAccessToken } from "@/lib/auth-client";
import { restoreSession } from "@/lib/token-refresh";
import {
  confirmEnableTwoFactor,
  confirmEnrollment,
  disableTwoFactor,
  forgetTrustedDevices,
  getTwoFactorStatus,
  skipEnrollment,
  startEnableTwoFactor,
  verifyMfa,
} from "./auth.service";

const apiPost = vi.mocked(axiosInstance.post);
const apiGet = vi.mocked(axiosInstance.get);
const bffPost = vi.mocked(bffClient.post);
const accessToken = vi.mocked(getAccessToken);
const restore = vi.mocked(restoreSession);

const httpError = (status: number) => ({ message: `status ${status}`, response: { status } });

beforeEach(() => vi.resetAllMocks());

describe("remember this device", () => {
  it("verifyMfa sends remember_device: true only when asked", async () => {
    bffPost.mockResolvedValue({ data: { success: true } });
    await verifyMfa("ch", " 123456 ", true);
    expect(bffPost).toHaveBeenLastCalledWith("/api/auth/login/2fa/verify", {
      challenge_token: "ch",
      code: "123456",
      remember_device: true,
    });

    await verifyMfa("ch", "123456", false);
    expect(bffPost).toHaveBeenLastCalledWith("/api/auth/login/2fa/verify", {
      challenge_token: "ch",
      code: "123456",
    });
    expect(bffPost.mock.calls[1][1]).not.toHaveProperty("remember_device");

    await verifyMfa("ch", "123456");
    expect(bffPost.mock.calls[2][1]).not.toHaveProperty("remember_device");
  });

  it("confirmEnrollment sends remember_device: true only when asked", async () => {
    bffPost.mockResolvedValue({ data: { success: true, recovery_codes: ["a"] } });
    await expect(confirmEnrollment("en", " 654321 ", true)).resolves.toEqual({
      success: true,
      recovery_codes: ["a"],
    });
    expect(bffPost).toHaveBeenLastCalledWith("/api/auth/login/2fa/enroll/confirm", {
      enrollment_token: "en",
      code: "654321",
      remember_device: true,
    });

    await confirmEnrollment("en", "654321");
    expect(bffPost).toHaveBeenLastCalledWith("/api/auth/login/2fa/enroll/confirm", {
      enrollment_token: "en",
      code: "654321",
    });
  });
});

describe("skipEnrollment", () => {
  it("posts the enrollment token to the BFF skip route and returns the sign-in body", async () => {
    bffPost.mockResolvedValue({ data: { success: true, authorization: { access_token: "a" } } });
    await expect(skipEnrollment("en-token")).resolves.toEqual({
      success: true,
      authorization: { access_token: "a" },
    });
    expect(bffPost).toHaveBeenCalledWith("/api/auth/login/2fa/enroll/skip", {
      enrollment_token: "en-token",
    });
  });

  it("lets errors reach the caller", async () => {
    const err = httpError(401);
    bffPost.mockRejectedValue(err);
    await expect(skipEnrollment("x")).rejects.toBe(err);
  });
});

describe("signed-in 2FA settings calls (direct to the API)", () => {
  it("getTwoFactorStatus unwraps data.data", async () => {
    const status = { enabled: true, recovery_codes_remaining: 8, setup_skipped: false };
    apiGet.mockResolvedValue({ data: { success: true, data: status } });
    await expect(getTwoFactorStatus()).resolves.toEqual(status);
    expect(apiGet).toHaveBeenCalledWith("/auth/2fa/status");
  });

  it("startEnableTwoFactor posts the current password and returns the setup", async () => {
    const setup = { success: true, method: "totp", secret: "S", otpauth_uri: "o", qr_code_data_url: "d" };
    apiPost.mockResolvedValue({ data: setup });
    await expect(startEnableTwoFactor("Correct#Pass123")).resolves.toEqual(setup);
    expect(apiPost).toHaveBeenCalledWith("/auth/2fa/enable/start", { password: "Correct#Pass123" });
  });

  it("startEnableTwoFactor passes a wrong-password 401 on as is", async () => {
    const err = { response: { status: 401, data: { code: "MFA_PASSWORD_INCORRECT" } } };
    apiPost.mockRejectedValue(err);
    await expect(startEnableTwoFactor("nope")).rejects.toBe(err);
  });

  it("confirmEnableTwoFactor posts the trimmed code and returns the recovery codes", async () => {
    apiPost.mockResolvedValue({ data: { success: true, recovery_codes: ["a", "b"] } });
    await expect(confirmEnableTwoFactor(" 042913 ")).resolves.toEqual({
      success: true,
      recovery_codes: ["a", "b"],
    });
    expect(apiPost).toHaveBeenCalledWith("/auth/2fa/enable/confirm", { code: "042913" });
  });
});

describe("disableTwoFactor and forgetTrustedDevices (through the BFF)", () => {
  it("disable sends the trimmed code with the Bearer token", async () => {
    accessToken.mockReturnValue("tok");
    bffPost.mockResolvedValue({ data: { success: true, message: "off" } });
    await expect(disableTwoFactor(" 042913 ")).resolves.toEqual({ success: true, message: "off" });
    expect(bffPost).toHaveBeenCalledWith(
      "/api/auth/2fa/disable",
      { code: "042913" },
      { headers: { Authorization: "Bearer tok" } },
    );
  });

  it("forget sends an empty body with the Bearer token", async () => {
    accessToken.mockReturnValue("tok");
    bffPost.mockResolvedValue({ data: { success: true } });
    await forgetTrustedDevices();
    expect(bffPost).toHaveBeenCalledWith(
      "/api/auth/2fa/trusted-devices/forget",
      {},
      { headers: { Authorization: "Bearer tok" } },
    );
  });

  it("sends no Authorization header when there is no access token", async () => {
    accessToken.mockReturnValue(null);
    bffPost.mockResolvedValue({ data: { success: true } });
    await forgetTrustedDevices();
    expect(bffPost).toHaveBeenCalledWith("/api/auth/2fa/trusted-devices/forget", {}, { headers: undefined });
  });

  it("retries once with a refreshed token after a 401", async () => {
    accessToken.mockReturnValue("old");
    restore.mockResolvedValue("fresh");
    bffPost
      .mockRejectedValueOnce(httpError(401))
      .mockResolvedValueOnce({ data: { success: true, message: "off" } });

    await expect(disableTwoFactor("123456")).resolves.toEqual({ success: true, message: "off" });
    expect(bffPost).toHaveBeenCalledTimes(2);
    expect(bffPost.mock.calls[1]).toEqual([
      "/api/auth/2fa/disable",
      { code: "123456" },
      { headers: { Authorization: "Bearer fresh" } },
    ]);
  });

  it("rethrows the second error when the retry also fails", async () => {
    accessToken.mockReturnValue("old");
    restore.mockResolvedValue("fresh");
    const second = httpError(400);
    bffPost.mockRejectedValueOnce(httpError(401)).mockRejectedValueOnce(second);
    await expect(disableTwoFactor("1")).rejects.toBe(second);
    expect(bffPost).toHaveBeenCalledTimes(2);
  });

  it("rethrows the original 401 when the session cannot be restored", async () => {
    accessToken.mockReturnValue("old");
    const original = httpError(401);
    bffPost.mockRejectedValue(original);

    restore.mockResolvedValueOnce(null);
    await expect(disableTwoFactor("1")).rejects.toBe(original);

    restore.mockRejectedValueOnce(new Error("refresh failed"));
    await expect(forgetTrustedDevices()).rejects.toBe(original);
    expect(bffPost).toHaveBeenCalledTimes(2);
  });

  it.each([
    ["a 400", httpError(400)],
    ["a 429", httpError(429)],
    ["a network error without a response", new Error("Network Error")],
  ])("does not retry %s", async (_label, err) => {
    accessToken.mockReturnValue("tok");
    bffPost.mockRejectedValue(err);
    await expect(disableTwoFactor("1")).rejects.toBe(err);
    expect(restore).not.toHaveBeenCalled();
    expect(bffPost).toHaveBeenCalledTimes(1);
  });
});
