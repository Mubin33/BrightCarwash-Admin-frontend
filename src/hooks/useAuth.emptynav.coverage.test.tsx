// @vitest-environment jsdom
import React from "react";
import { describe, it, expect, vi } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { Provider } from "react-redux";
import { configureStore } from "@reduxjs/toolkit";

const h = vi.hoisted(() => ({
  replace: vi.fn(),
  svc: { login: vi.fn(), getProfile: vi.fn(), verify2fa: vi.fn(), resend2fa: vi.fn(), logout: vi.fn() },
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: h.replace, push: vi.fn() }) }));
vi.mock("react-toastify", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock("@/services/auth.service", () => h.svc);
vi.mock("@/configs/navigation.config", () => ({ NAVIGATION_CONFIG: [] }));
vi.mock("@/lib/store", async () => {
  const rr = await import("react-redux");
  return { useAppDispatch: rr.useDispatch, useAppSelector: rr.useSelector, resetAllApiCaches: vi.fn() };
});

import authReducer from "@/store/slices/authSlice";
import { useAuth } from "./useAuth";

describe("useAuth - no navigable item", () => {
  it("falls back to /dashboard when the user may open nothing at all", async () => {
    const store = configureStore({ reducer: { auth: authReducer } });
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <Provider store={store}>{children}</Provider>
    );
    const { result } = renderHook(() => useAuth(), { wrapper });
    h.svc.login.mockResolvedValue({ authorization: { access_token: "a", refresh_token: "r" } });
    h.svc.getProfile.mockResolvedValue({ id: "1", email: "n@example.com", role: "Staff", permissions: [] });
    await act(async () => {
      await result.current.login({ email: "n@example.com", password: "pw" });
    });
    expect(h.replace).toHaveBeenCalledWith("/dashboard");
  });
});
