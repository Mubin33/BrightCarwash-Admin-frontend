// @vitest-environment jsdom
import React from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { Provider } from "react-redux";
import { configureStore } from "@reduxjs/toolkit";

const h = vi.hoisted(() => ({
  replace: vi.fn(),
  push: vi.fn(),
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
  resetCaches: vi.fn(),
  svc: {
    login: vi.fn(),
    getProfile: vi.fn(),
    verify2fa: vi.fn(),
    resend2fa: vi.fn(),
    logout: vi.fn(),
  },
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: h.replace, push: h.push }),
}));
vi.mock("react-toastify", () => ({ toast: h.toast }));
// The service is faked, but the hard-lock helpers stay real so the login error mapping is exercised.
vi.mock("@/services/auth.service", async (orig) => {
  const actual = await orig<typeof import("@/services/auth.service")>();
  return {
    ...h.svc,
    isHardLocked: actual.isHardLocked,
    HARD_LOCKED_MESSAGE: actual.HARD_LOCKED_MESSAGE,
  };
});
vi.mock("@/lib/store", async () => {
  const rr = await import("react-redux");
  return {
    useAppDispatch: rr.useDispatch,
    useAppSelector: rr.useSelector,
    resetAllApiCaches: h.resetCaches,
  };
});
// auth-client is real: the access token lives only in its module memory (F-07).

import authReducer from "@/store/slices/authSlice";
import { clearTokens, getAccessToken, setAccessToken } from "@/lib/auth-client";
import { useAuth } from "./useAuth";

function setup() {
  const store = configureStore({ reducer: { auth: authReducer } });
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <Provider store={store}>{children}</Provider>
  );
  const hook = renderHook(() => useAuth(), { wrapper });
  return { store, ...hook };
}

const dashProfile = {
  id: "u1",
  email: "admin@example.com",
  role: "Admin",
  permissions: ["dashboard:view"],
};
const okAuth = (extra: Record<string, unknown> = {}) => ({
  authorization: { access_token: "AT", ...extra },
});

let assign: ReturnType<typeof vi.fn>;
let search = "";

beforeEach(() => {
  vi.clearAllMocks();
  clearTokens();
  localStorage.clear();
  sessionStorage.clear();
  search = "";
  assign = vi.fn();
  vi.stubGlobal("location", {
    get search() {
      return search;
    },
    assign,
  });
  h.svc.getProfile.mockResolvedValue(dashProfile);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("useAuth - login happy paths", () => {
  it("signs in, stores tokens, sets the user, toasts and goes to /dashboard", async () => {
    const { result, store } = setup();
    let out: unknown;
    h.svc.login.mockResolvedValue(okAuth());
    await act(async () => {
      out = await result.current.login({ email: "admin@example.com", password: "pw" });
    });
    expect(out).toEqual({ success: true, user: dashProfile });
    expect(h.svc.login).toHaveBeenCalledWith({ email: "admin@example.com", password: "pw" });
    expect(getAccessToken()).toBe("AT");
    // The refresh token never reaches the page: nothing is written to cookies or storage
    expect(document.cookie).toBe("");
    expect(localStorage.length).toBe(0);
    expect(store.getState().auth.user).toEqual(dashProfile);
    expect(store.getState().auth.isAuthenticated).toBe(true);
    expect(h.toast.success).toHaveBeenCalledWith("Login successful");
    expect(h.replace).toHaveBeenCalledWith("/dashboard");
    expect(result.current.verify2fa).toBe(result.current.verifyMfa);
  });

  // The email-OTP "remember this device" trust token was removed on main (#179/#180), so the tests that
  // sent and stored `two_factor_trust` were removed here.

  it("honours a safe ?redirect= target over the dashboard", async () => {
    search = "?redirect=%2Fleads%3Fpage%3D2";
    const { result } = setup();
    h.svc.login.mockResolvedValue(okAuth());
    await act(async () => {
      await result.current.login({ email: "a@example.com", password: "pw" });
    });
    expect(h.replace).toHaveBeenCalledWith("/leads?page=2");
  });

  it.each(["//evil.example", "https://evil.example/x", "/\\evil.example", "javascript:alert(1)"])(
    "ignores the unsafe redirect %s (open-redirect guard)",
    async (bad) => {
      search = `?redirect=${encodeURIComponent(bad)}`;
      const { result } = setup();
      h.svc.login.mockResolvedValue(okAuth());
      await act(async () => {
        await result.current.login({ email: "a@example.com", password: "pw" });
      });
      expect(h.replace).toHaveBeenCalledTimes(1);
      expect(h.replace).toHaveBeenCalledWith("/dashboard");
    },
  );

  it("lands on the first permitted nav item when the user cannot see the dashboard", async () => {
    h.svc.getProfile.mockResolvedValue({
      id: "u2",
      email: "s@example.com",
      role: "Staff",
      permissions: ["lead:read"],
    });
    const { result } = setup();
    h.svc.login.mockResolvedValue(okAuth());
    await act(async () => {
      await result.current.login({ email: "s@example.com", password: "pw" });
    });
    expect(h.replace).toHaveBeenCalledWith("/leads");
  });

  it("falls back to the first sub-item when the first visible entry is a group", async () => {
    h.svc.getProfile.mockResolvedValue({
      id: "u3",
      email: "m@example.com",
      role: "Staff",
      permissions: ["campaign:read"],
    });
    const { result } = setup();
    h.svc.login.mockResolvedValue(okAuth());
    await act(async () => {
      await result.current.login({ email: "m@example.com", password: "pw" });
    });
    expect(h.replace).toHaveBeenCalledWith("/marketing/campaigns");
  });

  it("handles a profile with no permissions array", async () => {
    h.svc.getProfile.mockResolvedValue({ id: "u4", email: "n@example.com", role: "Staff" });
    const { result } = setup();
    h.svc.login.mockResolvedValue(okAuth());
    await act(async () => {
      await result.current.login({ email: "n@example.com", password: "pw" });
    });
    // Settings is the only link that needs no permission (Queries needs quote:read, A-30).
    expect(h.replace).toHaveBeenCalledWith("/settings");
  });
});

// The email-OTP challenge (`two_factor_required`, email hint, resend timers) was replaced on main by the
// authenticator-app challenge (`mfa_required`), which main covers in src/hooks/useAuth.test.tsx.

describe("useAuth - login failures (no session may survive)", () => {
  async function failWith(err: unknown) {
    const ctx = setup();
    setAccessToken("STALE");
    sessionStorage.setItem("k", "v");
    h.svc.login.mockRejectedValue(err);
    let out: any;
    await act(async () => {
      out = await ctx.result.current.login({ email: "a@example.com", password: "bad" });
    });
    return { ...ctx, out };
  }

  it("surfaces the server message and wipes tokens, session storage, caches and auth state", async () => {
    const { out, store } = await failWith({
      response: { data: { message: "Invalid credentials" } },
      message: "Request failed",
    });
    expect(out).toEqual({ success: false, error: "Invalid credentials" });
    expect(h.toast.error).toHaveBeenCalledWith("Invalid credentials");
    expect(getAccessToken()).toBeNull();
    expect(sessionStorage.length).toBe(0);
    expect(h.resetCaches).toHaveBeenCalledTimes(1);
    expect(store.getState().auth).toMatchObject({
      user: null,
      isAuthenticated: false,
      isLoading: false,
    });
    expect(h.replace).not.toHaveBeenCalled();
  });

  it("falls back to the error message", async () => {
    const { out } = await failWith(new Error("Network down"));
    expect(out).toEqual({ success: false, error: "Network down" });
  });

  it("falls back to the generic message for an empty error and for null", async () => {
    const a = await failWith({});
    expect(a.out.error).toBe("Login failed. Please check your credentials.");
    const b = await failWith(null);
    expect(b.out.error).toBe("Login failed. Please check your credentials.");
  });

  it("rejects a response that has neither a challenge nor an authorization", async () => {
    const ctx = setup();
    h.svc.login.mockResolvedValue({ something: "else" });
    let out: any;
    await act(async () => {
      out = await ctx.result.current.login({ email: "a@example.com", password: "pw" });
    });
    expect(out).toEqual({ success: false, error: "Unexpected login response format" });
    expect(getAccessToken()).toBeNull();
  });

  it("does not leave tokens behind when the profile fetch fails after tokens were stored", async () => {
    const ctx = setup();
    h.svc.login.mockResolvedValue(okAuth());
    h.svc.getProfile.mockRejectedValue(new Error("profile 500"));
    let out: any;
    await act(async () => {
      out = await ctx.result.current.login({ email: "a@example.com", password: "pw" });
    });
    expect(out).toEqual({ success: false, error: "profile 500" });
    expect(getAccessToken()).toBeNull();
    expect(ctx.store.getState().auth.user).toBeNull();
    expect(h.replace).not.toHaveBeenCalled();
  });

  it("still completes cleanup when sessionStorage.clear throws", async () => {
    const spy = vi.spyOn(Storage.prototype, "clear").mockImplementation(() => {
      throw new Error("blocked");
    });
    try {
      const ctx = setup();
      h.svc.login.mockRejectedValue(new Error("nope"));
      let out: any;
      await act(async () => {
        out = await ctx.result.current.login({ email: "a@example.com", password: "pw" });
      });
      expect(out).toEqual({ success: false, error: "nope" });
      expect(h.resetCaches).toHaveBeenCalled();
    } finally {
      spy.mockRestore();
    }
  });
});

// verify2fa(challenge, code, remember_device), resend2fa and the trust token were removed on main;
// verifyMfa is covered by src/hooks/useAuth.test.tsx.
describe("useAuth - cancelMfa", () => {
  it("cancelMfa tolerates a throwing sessionStorage", () => {
    const spy = vi.spyOn(Storage.prototype, "clear").mockImplementation(() => {
      throw new Error("blocked");
    });
    try {
      const ctx = setup();
      expect(() => act(() => ctx.result.current.cancelMfa())).not.toThrow();
      expect(h.resetCaches).toHaveBeenCalled();
    } finally {
      spy.mockRestore();
    }
  });
});

describe("useAuth - logout", () => {
  class FakeChannel {
    static instances: FakeChannel[] = [];
    posted: unknown[] = [];
    closed = false;
    constructor(public name: string) {
      FakeChannel.instances.push(this);
    }
    postMessage(m: unknown) {
      this.posted.push(m);
    }
    close() {
      this.closed = true;
    }
  }

  beforeEach(() => {
    FakeChannel.instances = [];
    vi.stubGlobal("BroadcastChannel", FakeChannel);
  });

  it("revokes server-side, wipes local state, notifies other tabs and goes to /login", async () => {
    const ctx = setup();
    setAccessToken("AT");
    sessionStorage.setItem("k", "v");
    h.svc.logout.mockResolvedValue(undefined);
    await act(async () => {
      await ctx.result.current.logout();
    });
    expect(h.svc.logout).toHaveBeenCalled();
    expect(getAccessToken()).toBeNull();
    expect(sessionStorage.length).toBe(0);
    expect(h.resetCaches).toHaveBeenCalled();
    expect(ctx.store.getState().auth.isAuthenticated).toBe(false);
    expect(FakeChannel.instances).toHaveLength(1);
    expect(FakeChannel.instances[0].name).toBe("auth_permissions_sync");
    expect(FakeChannel.instances[0].posted).toEqual(["logout"]);
    expect(FakeChannel.instances[0].closed).toBe(true);
    expect(h.toast.info).toHaveBeenCalledWith("Logged out successfully");
    expect(assign).toHaveBeenCalledWith("/login");
  });

  it("still cleans up locally when the server call fails", async () => {
    const ctx = setup();
    setAccessToken("AT");
    h.svc.logout.mockRejectedValue(new Error("offline"));
    await act(async () => {
      await ctx.result.current.logout();
    });
    expect(getAccessToken()).toBeNull();
    expect(assign).toHaveBeenCalledWith("/login");
  });

  it("ignores BroadcastChannel and sessionStorage failures", async () => {
    vi.stubGlobal(
      "BroadcastChannel",
      class {
        constructor() {
          throw new Error("no bc");
        }
      },
    );
    const spy = vi.spyOn(Storage.prototype, "clear").mockImplementation(() => {
      throw new Error("blocked");
    });
    try {
      const ctx = setup();
      h.svc.logout.mockResolvedValue(undefined);
      await act(async () => {
        await ctx.result.current.logout();
      });
      expect(assign).toHaveBeenCalledWith("/login");
      expect(h.toast.info).toHaveBeenCalled();
    } finally {
      spy.mockRestore();
    }
  });

  it("skips broadcasting when BroadcastChannel is unavailable", async () => {
    vi.unstubAllGlobals();
    vi.stubGlobal("location", { get search() { return search; }, assign });
    const saved = (globalThis as any).BroadcastChannel;
    delete (globalThis as any).BroadcastChannel;
    try {
      const ctx = setup();
      h.svc.logout.mockResolvedValue(undefined);
      await act(async () => {
        await ctx.result.current.logout();
      });
      expect(FakeChannel.instances).toHaveLength(0);
      expect(assign).toHaveBeenCalledWith("/login");
    } finally {
      (globalThis as any).BroadcastChannel = saved;
    }
  });
});
