// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";

const h = vi.hoisted(() => ({
  pathname: "/dashboard" as string,
  user: null as unknown,
}));

vi.mock("@/hooks/usePermission", () => ({ usePermission: () => true }));
vi.mock("next/navigation", () => ({ usePathname: () => h.pathname }));
vi.mock("@/lib/store", () => ({
  useAppSelector: (sel: (s: { auth: { user: unknown } }) => unknown) => sel({ auth: { user: h.user } }),
}));
vi.mock("next/image", () => ({
  default: ({ src, alt, onError }: { src: string; alt: string; onError?: () => void }) => (
    <img src={src} alt={alt} onError={onError} />
  ),
}));
vi.mock("./Notification", () => ({ default: () => <div data-testid="notification" /> }));
// Synthetic nav tree: lets the config-driven title lookup be exercised independently of the static title map.
vi.mock("@/configs/navigation.config", () => ({
  NAVIGATION_CONFIG: [
    {
      title: "T",
      items: [
        { id: "x", label: "ZZ Item", icon: "i", href: "/zz-item" },
        { id: "plain", label: "Plain", icon: "i", href: "/plain" },
        {
          id: "grp",
          label: "Group",
          icon: "i",
          href: "",
          subItems: [
            { id: "s1", label: "ZZ Sub", icon: "i", href: "/zz/sub" },
            { id: "s2", label: "Empty", icon: "i", href: "" },
          ],
        },
      ],
    },
  ],
}));

import { Navbar } from "./Navbar";

const title = () => screen.getByRole("heading", { level: 1 }).textContent;
const setup = (pathname: string, user: unknown = { firstName: "Jane", lastName: "Doe" }, onMenuClick = vi.fn()) => {
  h.pathname = pathname;
  h.user = user;
  const utils = render(<Navbar onMenuClick={onMenuClick} />);
  return { onMenuClick, ...utils };
};

beforeEach(() => {
  h.user = null;
  document.title = "";
});
afterEach(cleanup);

describe("Navbar title resolution", () => {
  it.each([
    ["/", "Welcome back"],
    ["", "Welcome back"],
    ["//", "Welcome back"],
    ["/dashboard", "Dashboard"],
    ["/settings/security", "Security Settings"],
    ["/leads/abc123", "Lead Details"],
    ["/campaigns/abc123", "Campaign Details"],
    ["/zz-item", "ZZ Item"],
    ["/zz/sub", "ZZ Sub"],
    ["/payments/123/receipt", "All Transactions - 123"],
    ["/dashboard/extra", "Extra"],
    ["/unknown-page", "Unknown Page"],
    ["/a/b/some-deep-slug", "Some Deep Slug"],
  ])("%j -> %s", (pathname, expected) => {
    setup(pathname);
    expect(title()).toBe(expected);
  });

  it("syncs the document title", () => {
    setup("/payments");
    expect(document.title).toBe("All Transactions | Bright Car Wash Admin");
  });
});

describe("Navbar user area", () => {
  it("shows the full name and initials when there is no avatar", () => {
    setup("/dashboard");
    expect(screen.getByText("Jane Doe")).toBeTruthy();
    expect(screen.getByText("J")).toBeTruthy();
    expect(screen.getByTestId("notification")).toBeTruthy();
  });

  it("falls back to first name only, then to a generic user", () => {
    const { unmount } = setup("/dashboard", { firstName: "Solo" });
    expect(screen.getByText("Solo")).toBeTruthy();
    unmount();
    setup("/dashboard", null);
    expect(screen.getByText("User")).toBeTruthy();
    expect(screen.getByText("U")).toBeTruthy();
  });

  it("renders the avatar image (avatar_url first, then avatar)", () => {
    const { unmount } = setup("/dashboard", { firstName: "Jane", lastName: "Doe", avatar_url: "https://example.com/a.png", avatar: "https://example.com/b.png" });
    expect(screen.getByAltText("Jane Doe").getAttribute("src")).toBe("https://example.com/a.png");
    unmount();
    setup("/dashboard", { firstName: "Jane", lastName: "Doe", avatar: "https://example.com/b.png" });
    expect(screen.getByAltText("Jane Doe").getAttribute("src")).toBe("https://example.com/b.png");
  });

  it("falls back to initials when the avatar fails to load", () => {
    setup("/dashboard", { firstName: "Jane", lastName: "Doe", avatar_url: "https://example.com/a.png" });
    fireEvent.error(screen.getByAltText("Jane Doe"));
    expect(screen.queryByAltText("Jane Doe")).toBeNull();
    expect(screen.getByText("J")).toBeTruthy();
  });

  it("the menu button triggers onMenuClick", () => {
    const { onMenuClick } = setup("/dashboard");
    fireEvent.click(screen.getByLabelText("Toggle sidebar"));
    expect(onMenuClick).toHaveBeenCalledTimes(1);
  });
});
