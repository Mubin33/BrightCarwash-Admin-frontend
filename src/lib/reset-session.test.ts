// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from "vitest";
import { clearResetSession, isEnrollmentRequiredError, RESET_SESSION_KEYS } from "./reset-session";

describe("reset-session", () => {
  beforeEach(() => {
    sessionStorage.clear();
  });

  it("clears every forgot-password key and nothing else", () => {
    RESET_SESSION_KEYS.forEach((k) => sessionStorage.setItem(k, "x"));
    sessionStorage.setItem("other", "keep");

    clearResetSession();

    RESET_SESSION_KEYS.forEach((k) => expect(sessionStorage.getItem(k)).toBeNull());
    expect(sessionStorage.getItem("other")).toBe("keep");
  });

  it("does not throw when sessionStorage is unavailable", () => {
    const spy = vi.spyOn(Storage.prototype, "removeItem").mockImplementation(() => {
      throw new Error("SecurityError");
    });
    expect(() => clearResetSession()).not.toThrow();
    spy.mockRestore();
  });

  it("recognises only the 403 MFA_ENROLLMENT_REQUIRED_CONTACT_ADMIN error", () => {
    const code = "MFA_ENROLLMENT_REQUIRED_CONTACT_ADMIN";
    expect(isEnrollmentRequiredError({ response: { status: 403, data: { code } } })).toBe(true);
    expect(isEnrollmentRequiredError({ response: { status: 400, data: { code } } })).toBe(false);
    expect(isEnrollmentRequiredError({ response: { status: 403, data: { code: "OTHER" } } })).toBe(false);
    expect(isEnrollmentRequiredError({ response: { status: 403 } })).toBe(false);
    expect(isEnrollmentRequiredError(new Error("Network Error"))).toBe(false);
    expect(isEnrollmentRequiredError(null)).toBe(false);
    expect(isEnrollmentRequiredError(undefined)).toBe(false);
  });
});
