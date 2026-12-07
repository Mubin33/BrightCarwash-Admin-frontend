// @vitest-environment jsdom
import React from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, cleanup, waitFor, act } from "@testing-library/react";
import { Provider } from "react-redux";

const h = vi.hoisted(() => ({
  restoreSession: vi.fn(),
  getProfile: vi.fn(),
  resetCaches: vi.fn(),
}));

// Boundaries: the BFF session restore (F-07) and the profile request
vi.mock("@/lib/token-refresh", () => ({ restoreSession: h.restoreSession }));
vi.mock("@/services/auth.service", () => ({ getProfile: h.getProfile }));
// A small store with the real auth reducer, instead of the app store with every API slice
vi.mock("@/lib/store", async () => {
  const { configureStore } = await import("@reduxjs/toolkit");
  const rr = await import("react-redux");
  const authReducer = (await import("@/store/slices/authSlice")).default;
  const store = configureStore({ reducer: { auth: authReducer } });
  return {
    store,
    useAppDispatch: rr.useDispatch,
    useAppSelector: rr.useSelector,
    resetAllApiCaches: h.resetCaches,
  };
});

import { AuthProvider } from "./AuthProvider";
import { store } from "@/lib/store";
import * as authClient from "@/lib/auth-client";
import { clearAuth, setLoading } from "@/store/slices/authSlice";

class FakeChannel {
  onmessage: ((e: MessageEvent) => void) | null = null;
  postMessage() {}
  close() {}
}

function renderProvider() {
  return render(
    <Provider store={store}>
      <AuthProvider>
        <p>app</p>
      </AuthProvider>
    </Provider>,
  );
}

const profile = { id: "u1", email: "admin@example.com", role: "Admin", permissions: ["dashboard:view"] };

function deferred<T>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

beforeEach(() => {
  h.restoreSession.mockReset();
  h.getProfile.mockReset();
  h.resetCaches.mockReset();
  vi.stubGlobal("BroadcastChannel", FakeChannel);
  localStorage.clear();
  sessionStorage.clear();
  // Back to the app's initial state: no token in memory, auth still loading
  authClient.clearTokens();
  store.dispatch(clearAuth());
  store.dispatch(setLoading(true));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  document.cookie = "accessToken=; path=/; max-age=0";
  document.cookie = "refreshToken=; path=/; max-age=0";
});

describe("AuthProvider session start (F-07)", () => {
  // Must stay the first render in this file: the purge runs once per page load (module state).
  it("purges the legacy token cookies and two-factor trust entries on mount", async () => {
    document.cookie = "accessToken=old-at; path=/";
    document.cookie = "refreshToken=old-rt; path=/";
    localStorage.setItem("two_factor_trust:a@example.com", "x");
    h.restoreSession.mockResolvedValue(null);

    renderProvider();

    expect(document.cookie).not.toMatch(/accessToken=|refreshToken=/);
    expect(localStorage.getItem("two_factor_trust:a@example.com")).toBeNull();
    await waitFor(() => expect(store.getState().auth.isLoading).toBe(false));
  });

  it("uses an access token already in memory without calling the BFF, then loads the profile once", async () => {
    authClient.setAccessToken("AT");
    h.getProfile.mockResolvedValue(profile);

    renderProvider();

    await waitFor(() => expect(store.getState().auth.user).toEqual(profile));
    expect(h.restoreSession).not.toHaveBeenCalled();
    expect(h.getProfile).toHaveBeenCalledTimes(1);
    expect(store.getState().auth).toMatchObject({ isAuthenticated: true, isLoading: false });
  });

  it("restores the session after a reload, then loads the profile", async () => {
    const restore = deferred<string | null>();
    h.restoreSession.mockImplementation(() => restore.promise);
    h.getProfile.mockResolvedValue(profile);

    renderProvider();

    // Stays loading while the BFF refresh is in flight, and does not fetch the profile yet
    expect(h.restoreSession).toHaveBeenCalledTimes(1);
    expect(store.getState().auth).toMatchObject({ isLoading: true, isAuthenticated: false });
    expect(h.getProfile).not.toHaveBeenCalled();

    await act(async () => {
      // Like the real restoreSession, the token goes into memory before it resolves
      authClient.setAccessToken("AT-restored");
      restore.resolve("AT-restored");
    });

    await waitFor(() => expect(store.getState().auth.user).toEqual(profile));
    expect(store.getState().auth.isAuthenticated).toBe(true);
    expect(h.getProfile).toHaveBeenCalledTimes(1);
  });

  it("resolves to the signed-out state when there is no session to restore", async () => {
    h.restoreSession.mockResolvedValue(null);

    renderProvider();

    await waitFor(() => expect(store.getState().auth.isLoading).toBe(false));
    expect(store.getState().auth).toMatchObject({ user: null, isAuthenticated: false });
    expect(h.getProfile).not.toHaveBeenCalled();
  });

  it("ignores a restore that finishes after unmount", async () => {
    const restore = deferred<string | null>();
    h.restoreSession.mockImplementation(() => restore.promise);

    const { unmount } = renderProvider();
    unmount();
    await act(async () => {
      restore.resolve(null);
    });

    // clearAuth was never dispatched, so the state is still the pending one
    expect(store.getState().auth.isLoading).toBe(true);
  });

  it("signs out locally when the profile request is refused (401/403)", async () => {
    authClient.setAccessToken("AT");
    sessionStorage.setItem("k", "v");
    h.getProfile.mockRejectedValue({ response: { status: 401 } });

    renderProvider();

    await waitFor(() => expect(h.resetCaches).toHaveBeenCalledTimes(1));
    expect(authClient.getAccessToken()).toBeNull();
    expect(sessionStorage.length).toBe(0);
    expect(store.getState().auth).toMatchObject({ user: null, isAuthenticated: false, isLoading: false });
  });

  it("keeps the session on a transient profile error", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    authClient.setAccessToken("AT");
    h.getProfile.mockRejectedValue({ response: { status: 503 } });

    renderProvider();

    await waitFor(() => expect(store.getState().auth.isLoading).toBe(false));
    expect(authClient.getAccessToken()).toBe("AT");
    expect(store.getState().auth.isAuthenticated).toBe(true);
    expect(h.resetCaches).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
});
