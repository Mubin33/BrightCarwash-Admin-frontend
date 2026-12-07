// @vitest-environment jsdom
import { describe, it, test, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";

const h = vi.hoisted(() => ({
  pathname: "/dashboard" as string,
  state: { auth: { user: null as unknown, isLoading: false } },
  logout: vi.fn(),
  logo: undefined as string | undefined,
}));

vi.mock("react-redux", () => ({
  useSelector: (sel: (s: typeof h.state) => unknown) => sel(h.state),
}));
vi.mock("next/navigation", () => ({ usePathname: () => h.pathname }));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ logout: h.logout }) }));
vi.mock("@/services/settings.api", () => ({
  useGetBusinessProfileQuery: () => ({ data: h.logo === undefined ? undefined : { logo: h.logo } }),
}));
vi.mock("next/image", () => ({
  default: ({ src, alt }: { src: string; alt: string }) => <img src={src} alt={alt} />,
}));
vi.mock("next/link", () => ({
  default: ({ href, children, onClick, className }: { href: string; children: React.ReactNode; onClick?: () => void; className?: string }) => (
    <a href={href} onClick={onClick} className={className}>{children}</a>
  ),
}));

import { Sidebar, filterItemsByPermission } from "./Sidebar";
import type { NavItem } from "@/types/navigation";
import { PERMISSIONS } from "@/lib/permissions";

type U = { role?: string; roles?: string[]; permissions: string[] };

const everything: U = {
  role: "Admin",
  permissions: [
    PERMISSIONS.dashboard.view, PERMISSIONS.lead.read, PERMISSIONS.payment_transaction.read, PERMISSIONS.campaign.read,
    PERMISSIONS.mail_management.view_logs, PERMISSIONS.lead_group.read, PERMISSIONS.member.read, PERMISSIONS.section.read,
    PERMISSIONS.testimonial.read, PERMISSIONS.news_and_events.read, PERMISSIONS.gallery.read, PERMISSIONS.faq.read,
    "chatbot-session:read", "knowledge-base:read", PERMISSIONS.chatbot_campaign.read, "report:*", PERMISSIONS.activity_log.read,
    "quote:read",
  ],
};
const dashboardOnly: U = { role: "Staff", permissions: ["dashboard:view"] };

function setup(opts: { user?: U | null; isLoading?: boolean; pathname?: string; isOpen?: boolean } = {}) {
  h.state = { auth: { user: opts.user === undefined ? everything : opts.user, isLoading: opts.isLoading ?? false } };
  h.pathname = opts.pathname ?? "/dashboard";
  const onClose = vi.fn();
  const utils = render(<Sidebar isOpen={opts.isOpen ?? false} onClose={onClose} />);
  return { onClose, ...utils };
}
const link = (label: string) => screen.getByText(label).closest("a");

beforeEach(() => {
  h.logout.mockReset();
  h.logo = undefined;
  vi.unstubAllEnvs();
});
afterEach(cleanup);

describe("filterItemsByPermission", () => {
  const item = (id: string, permission?: string | string[], subItems?: NavItem[]): NavItem => ({
    id, label: id, icon: "i", href: `/${id}`, permission, subItems,
  });

  it("keeps permitted items and drops forbidden ones", () => {
    const out = filterItemsByPermission([item("a", "a:read"), item("b", "b:read"), item("c")], ["a:read"]);
    expect(out.map((i) => i.id)).toEqual(["a", "c"]);
  });

  it("keeps a parent when at least one sub item survives (even if the parent itself is not permitted)", () => {
    const out = filterItemsByPermission([item("p", "p:read", [item("s1", "s1:read"), item("s2", "s2:read")])], ["s2:read"]);
    expect(out).toHaveLength(1);
    expect(out[0].subItems!.map((i) => i.id)).toEqual(["s2"]);
  });

  it("drops a parent when every sub item is filtered out, or when it starts with none", () => {
    expect(filterItemsByPermission([item("p", undefined, [item("s", "s:read")])], [])).toEqual([]);
    expect(filterItemsByPermission([item("p", undefined, [])], [])).toEqual([]);
  });

  it("honours the role bypass", () => {
    const out = filterItemsByPermission([item("a", "a:read")], [], "SuperAdmin");
    expect(out.map((i) => i.id)).toEqual(["a"]);
  });

  it("honours the role bypass held through the secondary roles list, including sub items", () => {
    const out = filterItemsByPermission([item("p", undefined, [item("s", "s:read")])], [], "Staff", ["SuperAdmin"]);
    expect(out.map((i) => i.id)).toEqual(["p"]);
    expect(out[0].subItems!.map((i) => i.id)).toEqual(["s"]);
  });
});

describe("Sidebar", () => {
  it("shows a loading skeleton while the profile is unavailable", () => {
    const { container } = setup({ user: null });
    expect(container.querySelector("[aria-busy=true]")).not.toBeNull();
    expect(screen.queryByText("Dashboard")).toBeNull();
    cleanup();
    const second = setup({ user: dashboardOnly, isLoading: true });
    expect(second.container.querySelector("[aria-busy=true]")).not.toBeNull();
    expect(screen.queryByText("Dashboard")).toBeNull();
  });

  it("only offers the sections a restricted user may access", () => {
    setup({ user: dashboardOnly });
    expect(screen.getByText("Dashboard")).toBeTruthy();
    expect(screen.getByText("Settings")).toBeTruthy();
    // Queries needs quote:read (A-30), so no Marketing link is left for this user.
    for (const hidden of ["Leads", "Payments", "Marketing", "Teams", "Website CMS", "AI Chatbox", "Reports", "Activity Log"]) {
      expect(screen.queryByText(hidden)).toBeNull();
    }
  });

  it("A-30: shows no Queries link to a role without quote:read", () => {
    setup({ user: { role: "Manager", permissions: ["dashboard:view", PERMISSIONS.campaign.read] }, pathname: "/marketing/campaigns" });
    expect(screen.getByText("Campaigns")).toBeTruthy();
    expect(screen.queryByText("Queries")).toBeNull();
  });

  it("A-30: shows the Queries link to a role holding quote:read", () => {
    setup({ user: { role: "Manager", permissions: ["dashboard:view", "quote:read"] }, pathname: "/marketing/queries" });
    expect(link("Queries")!.getAttribute("href")).toBe("/marketing/queries");
    expect(screen.queryByText("Campaigns")).toBeNull();
  });

  it("offers everything to a fully permitted admin", () => {
    setup({ user: everything });
    for (const label of ["Dashboard", "Leads", "Payments", "Marketing", "Teams", "Website CMS", "AI Chatbox", "Reports", "Activity Log", "Settings", "MENU", "MANAGEMENT"]) {
      expect(screen.getByText(label)).toBeTruthy();
    }
  });

  // A-31: the chatbot links follow the chatbot service permissions, not the role name.
  it("A-31: shows the chats to a Manager holding chatbot-session:read", () => {
    setup({ user: { role: "Manager", permissions: ["dashboard:view", "chatbot-session:read"] }, pathname: "/ai-chatbox" });
    expect(screen.getByText("AI Chatbox")).toBeTruthy();
    expect(link("All Chats")!.getAttribute("href")).toBe("/ai-chatbox");
    expect(screen.queryByText("Knowledge")).toBeNull();
  });

  it("A-31: hides the chatbot from an Admin without chatbot-session:read", () => {
    setup({ user: { role: "Admin", permissions: ["dashboard:view", "chatbot-dashboard:view"] } });
    expect(screen.queryByText("AI Chatbox")).toBeNull();
  });

  it("A-31: shows only the Knowledge page to a role holding knowledge-base:read", () => {
    setup({ user: { role: "Staff", permissions: ["knowledge-base:read"] }, pathname: "/ai-chatbox/knowledge" });
    expect(link("Knowledge")!.getAttribute("href")).toBe("/ai-chatbox/knowledge");
    expect(screen.queryByText("All Chats")).toBeNull();
  });

  it("marks the active top-level link and navigates with onClose", () => {
    const { onClose } = setup({ pathname: "/leads/5" });
    expect(link("Leads")!.className).toContain("bg-[#B23730]");
    expect(link("Dashboard")!.className).not.toContain("bg-[#B23730]");
    expect(link("Leads")!.getAttribute("href")).toBe("/leads");
    fireEvent.click(link("Payments")!);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("treats /dashboard as an exact match only", () => {
    setup({ pathname: "/dashboard/sub" });
    expect(link("Dashboard")!.className).not.toContain("bg-[#B23730]");
  });

  it("auto-expands the group of the current route and highlights the sub link", () => {
    const { onClose } = setup({ pathname: "/marketing/campaigns" });
    expect(link("Campaigns")!.className).toContain("bg-[#B23730]");
    expect(link("Email Logs")!.className).not.toContain("bg-[#B23730]");
    expect(link("Email Logs")!.getAttribute("href")).toBe("/marketing/email-list");
    fireEvent.click(link("Queries")!);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("expands and collapses a group on click", () => {
    setup({ pathname: "/dashboard" });
    expect(screen.queryByText("Email Logs")).toBeNull();
    fireEvent.click(screen.getByText("Marketing").closest("button")!);
    expect(screen.getByText("Email Logs")).toBeTruthy();
    fireEvent.click(screen.getByText("Marketing").closest("button")!);
    expect(screen.queryByText("Email Logs")).toBeNull();
  });

  it("matches /ai-chatbox exactly but its children by prefix", () => {
    setup({ pathname: "/ai-chatbox" });
    expect(link("All Chats")!.className).toContain("bg-[#B23730]");
    expect(link("Knowledge")!.className).not.toContain("bg-[#B23730]");
    cleanup();
    setup({ pathname: "/ai-chatbox/knowledge/doc" });
    expect(link("All Chats")!.className).not.toContain("bg-[#B23730]");
    expect(link("Knowledge")!.className).toContain("bg-[#B23730]");
  });

  it("expands the matching group when the route changes", () => {
    const { rerender } = setup({ pathname: "/marketing/campaigns" });
    expect(screen.getByText("Email Logs")).toBeTruthy();
    expect(screen.queryByText("FAQ")).toBeNull();
    h.pathname = "/marketing/queries"; // same group: already expanded
    rerender(<Sidebar isOpen={false} onClose={vi.fn()} />);
    expect(link("Queries")!.className).toContain("bg-[#B23730]");
    h.pathname = "/website-cms/faq";
    rerender(<Sidebar isOpen={false} onClose={vi.fn()} />);
    expect(screen.getByText("FAQ")).toBeTruthy();
    expect(screen.getByText("Email Logs")).toBeTruthy();
  });

  it("slides in with a dismissable overlay when open and hides when closed", () => {
    const open = setup({ isOpen: true });
    const overlay = open.container.querySelector(".adm-sidebar-overlay") as HTMLElement;
    expect(open.container.querySelector("aside")!.className).toContain("translate-x-0");
    fireEvent.click(overlay);
    expect(open.onClose).toHaveBeenCalledTimes(1);
    cleanup();
    const closed = setup({ isOpen: false });
    expect(closed.container.querySelector(".adm-sidebar-overlay")).toBeNull();
    expect(closed.container.querySelector("aside")!.className).toContain("-translate-x-full");
  });

  it("logs out through the auth hook", () => {
    setup();
    fireEvent.click(screen.getByText("Log out").closest("button")!);
    expect(h.logout).toHaveBeenCalledTimes(1);
  });

  it("renders the brand logo", () => {
    setup();
    expect(screen.getByAltText("Logo").getAttribute("src")).toBe("/images/logo.png");
  });

  it("copes with a user that only has access through a marketing sub item", () => {
    setup({ user: { role: "Staff", permissions: ["campaign:read"] } });
    expect(screen.getByText("Marketing")).toBeTruthy();
    expect(screen.queryByText("Dashboard")).toBeNull();
  });

  it("copes with a multi-role SuperAdmin whose primary role is not SuperAdmin", () => {
    setup({ user: { role: "Staff", roles: ["SuperAdmin"], permissions: [] } });
    expect(screen.getByText("Settings")).toBeTruthy();
  });

  // The menu checks the secondary `roles` list too, matching PermissionGuard, so a multi-role SuperAdmin sees every entry
  test("shows every menu entry to a SuperAdmin held through the secondary roles list", () => {
    setup({ user: { role: "Staff", roles: ["SuperAdmin"], permissions: [] } });
    expect(screen.getByText("Leads")).toBeTruthy();
  });

  describe("business logo resolution", () => {
    const withLogo = async (logo: string | undefined, env: Record<string, string> = {}) => {
      for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v);
      vi.resetModules();
      h.logo = logo;
      h.state = { auth: { user: everything, isLoading: false } };
      h.pathname = "/dashboard";
      const mod = await import("./Sidebar");
      render(<mod.Sidebar isOpen={false} onClose={vi.fn()} />);
      return screen.getByText("Dashboard");
    };

    it.each([
      ["no logo", undefined, {}],
      ["absolute http url", "http://cdn.example.com/l.png", {}],
      ["absolute https url", "https://cdn.example.com/l.png", {}],
      ["public/storage path without an API base url", "/public/storage/l.png", {}],
      ["public/storage path with an API base url", "/public/storage/l.png", { NEXT_PUBLIC_API_BASE_URL: "https://api.example.com/api/" }],
      ["relative path without a storage url", "l.png", {}],
      ["relative path with a storage url", "l.png", { NEXT_PUBLIC_STORAGE_URL: "https://s.example.com" }],
      ["rooted path with a storage url", "/l.png", { NEXT_PUBLIC_STORAGE_URL: "https://s.example.com" }],
    ] as Array<[string, string | undefined, Record<string, string>]>)("renders the menu for %s", async (_name, logo, env) => {
      const el = await withLogo(logo, env);
      expect(el).toBeTruthy();
      expect(screen.getByAltText("Logo").getAttribute("src")).toBe("/images/logo.png");
    });
  });
});
