import { afterEach, describe, expect, it, vi } from "vitest";

// Each test loads a fresh copy: the token and the purge-once flags are module state.
async function load() {
  vi.resetModules();
  return import("@/lib/auth-client");
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("auth-client: in-memory access token (F-07)", () => {
  it("starts signed out", async () => {
    const m = await load();
    expect(m.getAccessToken()).toBeNull();
    expect(m.isAuthenticated()).toBe(false);
  });

  it("keeps the token in memory and clears it", async () => {
    const m = await load();
    m.setAccessToken("abc");
    expect(m.getAccessToken()).toBe("abc");
    expect(m.isAuthenticated()).toBe(true);
    m.clearTokens();
    expect(m.getAccessToken()).toBeNull();
    expect(m.isAuthenticated()).toBe(false);
  });

  it.each([[""], [null], [undefined]])("treats %j as no token", async (value) => {
    const m = await load();
    m.setAccessToken("abc");
    m.setAccessToken(value as string | null | undefined);
    expect(m.getAccessToken()).toBeNull();
  });

  it("never writes the token to a cookie or to storage", async () => {
    const cookieSetter = vi.fn();
    const doc = {};
    Object.defineProperty(doc, "cookie", { get: () => "", set: cookieSetter });
    vi.stubGlobal("document", doc);
    const setItem = vi.fn();
    vi.stubGlobal("localStorage", { setItem });
    vi.stubGlobal("sessionStorage", { setItem });

    const m = await load();
    m.setAccessToken("secret");
    expect(cookieSetter).not.toHaveBeenCalled();
    expect(setItem).not.toHaveBeenCalled();
  });
});

describe("purgeLegacyTokenCookies", () => {
  function stubCookies(initial: string) {
    const writes: string[] = [];
    const doc = {};
    Object.defineProperty(doc, "cookie", {
      get: () => initial,
      set: (v: string) => void writes.push(v),
    });
    vi.stubGlobal("document", doc);
    return writes;
  }

  it("expires the old script-readable token cookies once per page load", async () => {
    const writes = stubCookies("theme=dark; accessToken=a.b.c; refreshToken=d.e.f");
    const m = await load();
    m.purgeLegacyTokenCookies();
    m.purgeLegacyTokenCookies();
    expect(writes).toEqual([
      "accessToken=; path=/; max-age=0; SameSite=Lax",
      "refreshToken=; path=/; max-age=0; SameSite=Lax",
    ]);
  });

  it("writes nothing when no old cookie is present", async () => {
    const writes = stubCookies("theme=dark; myaccessToken=x");
    const m = await load();
    m.purgeLegacyTokenCookies();
    expect(writes).toEqual([]);
  });

  it("does nothing without a document (server render)", async () => {
    const m = await load();
    expect(() => m.purgeLegacyTokenCookies()).not.toThrow();
  });
});
