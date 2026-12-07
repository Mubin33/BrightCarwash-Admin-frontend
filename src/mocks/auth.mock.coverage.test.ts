import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  mockLogin,
  mockGetProfile,
  mockLogout,
  mockForgotPassword,
  mockVerifyOtp,
  mockResetPassword,
  mockChangePassword,
} from "./auth.mock";

const EMAIL = "mock.admin@example.com";
const PASSWORD = "Mock@123!";

// refresh_token is optional on LoginResponse (the BFF keeps it out of the browser), but the
// mock backend still issues one, so a missing token is a test failure.
function decode(token: string | undefined) {
  if (!token) throw new Error("expected a token");
  return JSON.parse(atob(token.split(".")[1]));
}

beforeEach(() => mockLogout());
afterEach(() => vi.useRealTimers());

describe("mockLogin", () => {
  it("returns a bearer authorization with decodable access and refresh tokens", () => {
    const res = mockLogin(EMAIL, PASSWORD);
    expect(res.success).toBe(true);
    expect(res.authorization.type).toBe("bearer");
    expect(res.roles).toEqual(["Admin"]);
    const access = decode(res.authorization.access_token);
    expect(access).toMatchObject({ email: EMAIL, roles: ["Admin"] });
    expect(access.exp).toBeGreaterThan(access.iat);
    const refresh = decode(res.authorization.refresh_token);
    expect(refresh.type).toBe("refresh");
  });

  it("issues a different refresh token (unique jti) on every login", () => {
    const a = decode(mockLogin(EMAIL, PASSWORD).authorization.refresh_token).jti;
    const b = decode(mockLogin(EMAIL, PASSWORD).authorization.refresh_token).jti;
    expect(a).not.toBe(b);
  });

  it.each([
    [EMAIL, "wrong"],
    ["other@example.com", PASSWORD],
    ["", ""],
  ])("rejects bad credentials (%s / %s)", (e, p) => {
    expect(() => mockLogin(e, p)).toThrow("Invalid email or password");
  });
});

describe("mockGetProfile", () => {
  it("refuses an unauthenticated caller", () => {
    expect(() => mockGetProfile()).toThrow("Unauthorized");
  });

  it("returns the profile after login and refuses again after logout", () => {
    mockLogin(EMAIL, PASSWORD);
    const p = mockGetProfile();
    expect(p.success).toBe(true);
    expect(p.data.email).toBe(EMAIL);
    expect(p.data.roleUsers[0].role.name).toBe("Admin");
    mockLogout();
    expect(() => mockGetProfile()).toThrow("Unauthorized");
  });

  it("rejects an expired token", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
    mockLogin(EMAIL, PASSWORD);
    vi.setSystemTime(new Date("2026-01-09T00:00:00Z"));
    expect(() => mockGetProfile()).toThrow("Token expired");
  });
});

describe("password reset mocks", () => {
  it("verifyOtp fails when no code was issued or the code is wrong", () => {
    expect(() => mockVerifyOtp(EMAIL, "123456")).toThrow("Invalid OTP");
    mockForgotPassword(EMAIL);
    expect(() => mockVerifyOtp(EMAIL, "000000")).toThrow("Invalid OTP");
    expect(() => mockVerifyOtp(EMAIL, "123456")).not.toThrow();
  });

  it("forgotPassword issues nothing for an unknown email", () => {
    mockForgotPassword("someone@example.com");
    expect(() => mockVerifyOtp("someone@example.com", "123456")).toThrow("Invalid OTP");
  });

  it("resetPassword consumes the code so it cannot be reused", () => {
    mockForgotPassword(EMAIL);
    expect(() => mockResetPassword(EMAIL, "bad", "New@12345")).toThrow("Invalid OTP");
    expect(() => mockResetPassword(EMAIL, "123456", "New@12345")).not.toThrow();
    expect(() => mockResetPassword(EMAIL, "123456", "New@12345")).toThrow("Invalid OTP");
  });
});

describe("mockChangePassword", () => {
  it("requires the current password", () => {
    expect(() => mockChangePassword("wrong", "New@12345")).toThrow("Current password is incorrect");
    expect(() => mockChangePassword(PASSWORD, "New@12345")).not.toThrow();
  });
});
