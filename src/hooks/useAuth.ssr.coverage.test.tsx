// @vitest-environment node
import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

const h = vi.hoisted(() => ({
  replace: vi.fn(),
  push: vi.fn(),
  dispatch: vi.fn(),
  svc: { login: vi.fn(), getProfile: vi.fn(), verify2fa: vi.fn(), resend2fa: vi.fn(), logout: vi.fn() },
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: h.replace, push: h.push }) }));
vi.mock("react-toastify", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock("@/services/auth.service", () => h.svc);
vi.mock("@/lib/auth-client", () => ({
  clearTokens: vi.fn(),
  setAccessToken: vi.fn(),
}));
vi.mock("@/lib/store", () => ({
  useAppDispatch: () => h.dispatch,
  useAppSelector: (sel: (s: unknown) => unknown) =>
    sel({ auth: { user: null, isAuthenticated: false, isLoading: false } }),
  resetAllApiCaches: vi.fn(),
}));

import { setAccessToken } from "@/lib/auth-client";
import { useAuth } from "./useAuth";

function capture() {
  let api!: ReturnType<typeof useAuth>;
  function C() {
    api = useAuth();
    return null;
  }
  renderToStaticMarkup(React.createElement(C));
  return api;
}

describe("useAuth without a window (server environment)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("logout falls back to router.push('/login') and cleans up despite no sessionStorage", async () => {
    const api = capture();
    h.svc.logout.mockResolvedValue(undefined);
    await api.logout();
    expect(h.push).toHaveBeenCalledWith("/login");
    expect(h.dispatch).toHaveBeenCalled();
  });

  it("login skips the redirect lookup and routes by permission", async () => {
    const api = capture();
    h.svc.login.mockResolvedValue({ authorization: { access_token: "a" } });
    h.svc.getProfile.mockResolvedValue({ id: "1", email: "a@example.com", role: "Admin", permissions: ["dashboard:view"] });
    const out = await api.login({ email: "a@example.com", password: "pw" });
    expect(out.success).toBe(true);
    expect(setAccessToken).toHaveBeenCalledWith("a");
    expect(h.replace).toHaveBeenCalledWith("/dashboard");
  });
});
