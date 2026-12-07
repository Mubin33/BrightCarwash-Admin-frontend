// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";

const h = vi.hoisted(() => ({
  state: { auth: { user: null as unknown, isLoading: false } },
  pathname: "/",
}));

vi.mock("@/lib/store", () => ({
  useAppSelector: (sel: (s: typeof h.state) => unknown) => sel(h.state),
}));
vi.mock("next/navigation", () => ({
  usePathname: () => h.pathname,
  useRouter: () => ({ back: vi.fn() }),
}));
vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a>,
}));
// A synthetic navigation tree so the dynamic NAVIGATION_CONFIG fallback of the guard is exercised.
vi.mock("@/configs/navigation.config", () => ({
  NAVIGATION_CONFIG: [
    {
      title: "T",
      items: [
        { id: "a", label: "A", icon: "i", href: "/alpha", permission: "alpha:read" },
        { id: "b", label: "B", icon: "i", href: "/beta" },
        {
          id: "c",
          label: "C",
          icon: "i",
          href: "",
          subItems: [
            { id: "c1", label: "C1", icon: "i", href: "/grp/one", permission: "grp:one" },
            { id: "c2", label: "C2", icon: "i", href: "/grp/two" },
            { id: "c3", label: "C3", icon: "i", href: "" },
          ],
        },
        {
          id: "d",
          label: "D",
          icon: "i",
          href: "/delta",
          permission: "delta:read",
          subItems: [{ id: "d1", label: "D1", icon: "i", href: "/delta-sub", permission: "delta:sub" }],
        },
      ],
    },
  ],
}));

import { PermissionGuard } from "./PermissionGuard";

function renderAt(pathname: string, permissions: string[]) {
  h.pathname = pathname;
  h.state = { auth: { user: { role: "Staff", permissions }, isLoading: false } };
  return render(
    <PermissionGuard>
      <p>PROTECTED CONTENT</p>
    </PermissionGuard>,
  );
}
const allowed = () => screen.queryByText("PROTECTED CONTENT") !== null;

afterEach(cleanup);

describe("PermissionGuard - navigation-config fallback", () => {
  it("enforces a top-level nav item permission (exact and nested paths)", () => {
    renderAt("/alpha", ["dashboard:view"]);
    expect(allowed()).toBe(false);
    cleanup();
    renderAt("/alpha/child", ["dashboard:view"]);
    expect(allowed()).toBe(false);
    cleanup();
    renderAt("/alpha", ["alpha:read"]);
    expect(allowed()).toBe(true);
    cleanup();
    renderAt("/alpha/child", ["alpha:read"]);
    expect(allowed()).toBe(true);
  });

  it("enforces a sub-item permission under a group with an empty href", () => {
    renderAt("/grp/one", ["dashboard:view"]);
    expect(allowed()).toBe(false);
    cleanup();
    renderAt("/grp/one/deeper", ["dashboard:view"]);
    expect(allowed()).toBe(false);
    cleanup();
    renderAt("/grp/one", ["grp:one"]);
    expect(allowed()).toBe(true);
  });

  it("enforces a sub-item permission when the parent has its own href", () => {
    renderAt("/delta-sub", ["delta:read"]);
    expect(allowed()).toBe(false);
    cleanup();
    renderAt("/delta-sub", ["delta:sub"]);
    expect(allowed()).toBe(true);
  });

  it("enforces the parent permission for the parent's own href", () => {
    renderAt("/delta", ["delta:sub"]);
    expect(allowed()).toBe(false);
    cleanup();
    renderAt("/delta", ["delta:read"]);
    expect(allowed()).toBe(true);
  });

  it("falls back to the basic-access rule for nav items without a permission", () => {
    renderAt("/beta", ["dashboard:view"]);
    expect(allowed()).toBe(true);
    cleanup();
    renderAt("/beta", ["alpha:read"]);
    expect(allowed()).toBe(false);
    cleanup();
    renderAt("/grp/two", ["dashboard:view"]);
    expect(allowed()).toBe(true);
    cleanup();
    renderAt("/grp/two", []);
    expect(allowed()).toBe(false);
  });

  it("falls back to the basic-access rule for paths absent from the tree", () => {
    renderAt("/nowhere", ["dashboard:view"]);
    expect(allowed()).toBe(true);
    cleanup();
    renderAt("/nowhere", ["alpha:read"]);
    expect(allowed()).toBe(false);
  });
});
