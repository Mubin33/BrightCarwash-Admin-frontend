// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, fireEvent, cleanup, act } from "@testing-library/react";

const h = vi.hoisted(() => ({
  auth: { isAuthenticated: true, isLoading: false, user: { id: "1" } as unknown },
  push: vi.fn(),
}));

vi.mock("@/lib/store", () => ({
  useAppSelector: (sel: (s: { auth: typeof h.auth }) => unknown) => sel({ auth: h.auth }),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: h.push }) }));
vi.mock("@/components/shared/Sidebar", () => ({
  Sidebar: ({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) => (
    <div data-testid="sidebar" data-open={String(isOpen)}>
      <button onClick={onClose}>close-sidebar</button>
    </div>
  ),
}));
vi.mock("@/components/shared/Navbar", () => ({
  Navbar: ({ onMenuClick }: { onMenuClick: () => void }) => <button onClick={onMenuClick}>open-menu</button>,
}));
vi.mock("@/components/shared/PermissionGuard", () => ({
  PermissionGuard: ({ children }: { children: React.ReactNode }) => <div data-testid="guard">{children}</div>,
}));

import { DashboardLayout } from "./DashboardLayout";

const setAuth = (a: Partial<typeof h.auth>) => {
  h.auth = { isAuthenticated: true, isLoading: false, user: { id: "1" }, ...a };
};

beforeEach(() => {
  h.push.mockReset();
  setAuth({});
});
afterEach(cleanup);

describe("DashboardLayout", () => {
  it("renders children inside the permission guard for an authenticated user", () => {
    render(<DashboardLayout><p>page</p></DashboardLayout>);
    expect(screen.getByTestId("guard").textContent).toBe("page");
    expect(screen.queryByLabelText("Loading dashboard content")).toBeNull();
    expect(h.push).not.toHaveBeenCalled();
  });

  it("shows the loading skeleton (and no page content) while auth is loading", () => {
    setAuth({ isLoading: true });
    render(<DashboardLayout><p>page</p></DashboardLayout>);
    expect(screen.getByLabelText("Loading dashboard content").getAttribute("aria-busy")).toBe("true");
    expect(screen.queryByText("page")).toBeNull();
    expect(h.push).not.toHaveBeenCalled();
  });

  it("redirects to /login and hides content when unauthenticated", () => {
    setAuth({ isAuthenticated: false, user: null });
    render(<DashboardLayout><p>page</p></DashboardLayout>);
    // ?signin=1 lets the proxy show the sign-in page even if a stale session flag cookie is set
    expect(h.push).toHaveBeenCalledWith("/login?signin=1");
    expect(screen.queryByText("page")).toBeNull();
    expect(screen.getByLabelText("Loading dashboard content")).toBeTruthy();
  });

  it("shows the skeleton when authenticated but the profile is not loaded yet", () => {
    setAuth({ user: null });
    render(<DashboardLayout><p>page</p></DashboardLayout>);
    expect(screen.queryByText("page")).toBeNull();
    expect(h.push).not.toHaveBeenCalled();
  });

  it("opens the sidebar from the navbar and closes it via the sidebar", () => {
    render(<DashboardLayout><p>page</p></DashboardLayout>);
    expect(screen.getByTestId("sidebar").getAttribute("data-open")).toBe("false");
    fireEvent.click(screen.getByText("open-menu"));
    expect(screen.getByTestId("sidebar").getAttribute("data-open")).toBe("true");
    fireEvent.click(screen.getByText("close-sidebar"));
    expect(screen.getByTestId("sidebar").getAttribute("data-open")).toBe("false");
  });

  it("closes the open sidebar when the window grows to desktop width, but not on small widths", () => {
    render(<DashboardLayout><p>page</p></DashboardLayout>);
    fireEvent.click(screen.getByText("open-menu"));
    window.innerWidth = 500;
    act(() => {
      window.dispatchEvent(new Event("resize"));
    });
    expect(screen.getByTestId("sidebar").getAttribute("data-open")).toBe("true");
    window.innerWidth = 1280;
    act(() => {
      window.dispatchEvent(new Event("resize"));
    });
    expect(screen.getByTestId("sidebar").getAttribute("data-open")).toBe("false");
  });

  it("removes the resize listener on unmount", () => {
    const spy = vi.spyOn(window, "removeEventListener");
    const { unmount } = render(<DashboardLayout><p>page</p></DashboardLayout>);
    unmount();
    expect(spy).toHaveBeenCalledWith("resize", expect.any(Function));
    spy.mockRestore();
  });
});
