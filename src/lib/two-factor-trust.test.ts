// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from "vitest";

/*
 * Email OTP 2FA and its "remember this device" token were removed (backend #97). The dashboard no
 * longer reads or writes `two_factor_trust`; it only purges what older builds left in localStorage.
 */
async function loadAuthClient() {
  vi.resetModules();
  return import("@/lib/auth-client");
}

describe("purgeLegacyTwoFactorTrust", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("removes every two_factor_trust key and leaves other keys alone", async () => {
    localStorage.setItem("two_factor_trust:alice@example.com", "alice-token");
    localStorage.setItem("two_factor_trust:bob@example.com", "bob-token");
    localStorage.setItem("two_factor_trust", "bare-key");
    localStorage.setItem("savedTemplates", "[]");

    const { purgeLegacyTwoFactorTrust } = await loadAuthClient();
    purgeLegacyTwoFactorTrust();

    expect(localStorage.getItem("two_factor_trust:alice@example.com")).toBeNull();
    expect(localStorage.getItem("two_factor_trust:bob@example.com")).toBeNull();
    expect(localStorage.getItem("two_factor_trust")).toBeNull();
    expect(localStorage.getItem("savedTemplates")).toBe("[]");
  });

  it("runs only once per page load", async () => {
    const { purgeLegacyTwoFactorTrust } = await loadAuthClient();
    purgeLegacyTwoFactorTrust();

    localStorage.setItem("two_factor_trust:late@example.com", "late-token");
    purgeLegacyTwoFactorTrust();

    expect(localStorage.getItem("two_factor_trust:late@example.com")).toBe("late-token");
  });

  it("does not throw when localStorage is unavailable", async () => {
    const { purgeLegacyTwoFactorTrust } = await loadAuthClient();
    const spy = vi.spyOn(Object, "keys").mockImplementationOnce(() => {
      throw new Error("SecurityError");
    });

    expect(() => purgeLegacyTwoFactorTrust()).not.toThrow();
    spy.mockRestore();
  });

  it("no longer exports the email OTP trust helpers", async () => {
    const mod = await loadAuthClient();

    expect(mod).not.toHaveProperty("getTwoFactorTrust");
    expect(mod).not.toHaveProperty("setTwoFactorTrust");
    expect(mod).not.toHaveProperty("clearTwoFactorTrust");
  });
});
