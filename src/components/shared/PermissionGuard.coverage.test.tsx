// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";

const h = vi.hoisted(() => ({
  state: { auth: { user: null as unknown, isLoading: false } },
  pathname: "/dashboard",
  back: vi.fn(),
}));

vi.mock("@/lib/store", () => ({
  useAppSelector: (sel: (s: typeof h.state) => unknown) => sel(h.state),
}));
vi.mock("next/navigation", () => ({
  usePathname: () => h.pathname,
  useRouter: () => ({ back: h.back }),
}));
vi.mock("next/link", () => ({
  default: ({ href, children, className }: { href: string; children: React.ReactNode; className?: string }) => (
    <a href={href} className={className}>{children}</a>
  ),
}));

import { PermissionGuard } from "./PermissionGuard";
import { PERMISSIONS } from "@/lib/permissions";

type U = { role?: string; roles?: string[]; permissions: string[] };
const staff = (...permissions: string[]): U => ({ role: "Staff", permissions });

function renderAt(pathname: string, user: U | null, isLoading = false) {
  h.pathname = pathname;
  h.state = { auth: { user, isLoading } };
  return render(
    <PermissionGuard>
      <p>PROTECTED CONTENT</p>
    </PermissionGuard>,
  );
}
const allowed = () => screen.queryByText("PROTECTED CONTENT") !== null;
const denied = () => screen.queryByText("Access Restricted") !== null;

beforeEach(() => h.back.mockReset());
afterEach(cleanup);

describe("PermissionGuard - loading / unauthenticated", () => {
  it("renders nothing while auth is loading", () => {
    const { container } = renderAt("/dashboard", staff("dashboard:view"), true);
    expect(container.innerHTML).toBe("");
  });
  it("renders nothing when there is no user", () => {
    const { container } = renderAt("/dashboard", null);
    expect(container.innerHTML).toBe("");
  });
});

// [pathname, permission that grants access, role]
const routes: Array<[string, string, string?]> = [
  ["/dashboard", PERMISSIONS.dashboard.view],
  ["/dashboard/extra", PERMISSIONS.dashboard.view],
  ["/reports", PERMISSIONS.report.stage],
  ["/reports/x", PERMISSIONS.report.campaign],
  ["/leads", PERMISSIONS.lead.read],
  ["/leads/42", PERMISSIONS.lead.read],
  ["/payments", PERMISSIONS.payment_transaction.read],
  ["/teams", PERMISSIONS.member.read],
  ["/teams/roles", PERMISSIONS.role.read],
  ["/templates/select", PERMISSIONS.template.read],
  ["/campaigns", PERMISSIONS.campaign.read],
  ["/campaigns/create/editor", PERMISSIONS.campaign.read],
  ["/marketing/campaigns", PERMISSIONS.campaign.read],
  ["/marketing/email-list/create", PERMISSIONS.mail_management.view_logs],
  ["/marketing/lead-groups", PERMISSIONS.lead_group.read],
  ["/marketing/queries", "quote:read"],
  ["/activity-log", PERMISSIONS.activity_log.read],
  ["/ai-chatbox/campaigns", PERMISSIONS.chatbot_campaign.read],
  ["/ai-chatbox", "chatbot-session:read", "Manager"],
  ["/ai-chatbox/knowledge", "knowledge-base:read"],
  ["/ai-chatbox/knowledge/doc", "knowledge-base:read"],
  ["/website-cms/testimonials", PERMISSIONS.testimonial.read],
  ["/website-cms/news-blog/create", PERMISSIONS.news_and_events.read],
  ["/website-cms/gallery", PERMISSIONS.gallery.read],
  ["/website-cms/faq", PERMISSIONS.faq.read],
  ["/website-cms/wash-with-purpose", PERMISSIONS.section.read],
  ["/website-cms/hero-section", PERMISSIONS.section.read],
  ["/website-cms/business-hours", PERMISSIONS.section.read],
  ["/settings/business-hours", PERMISSIONS.section.read],
];

describe("PermissionGuard - mapped routes", () => {
  it.each(routes)("%s: allows a user holding %s", (path, perm, role) => {
    renderAt(path, { role: role ?? "Staff", permissions: [perm] });
    expect(allowed()).toBe(true);
    expect(denied()).toBe(false);
  });

  it.each(routes)("%s: denies a user holding only an unrelated permission", (path, _perm, role) => {
    // PERMISSIONS.lead.view_all grants none of the routes above
    renderAt(path, { role: role ?? "Staff", permissions: [PERMISSIONS.lead.view_all] });
    expect(allowed()).toBe(false);
    expect(denied()).toBe(true);
    expect(screen.getByText("403 Forbidden")).toBeTruthy();
  });

  // A-31: chatbot routes need the chatbot service permission of the page, whatever the role name.
  it("denies the chats to an Admin without chatbot-session:read", () => {
    renderAt("/ai-chatbox", { role: "Admin", permissions: [PERMISSIONS.dashboard.view, "chatbot-dashboard:view"] });
    expect(allowed()).toBe(false);
    expect(denied()).toBe(true);
    expect(screen.getByText("chatbot-session:read")).toBeTruthy();
  });

  it("does not let chatbot-session:read open the Knowledge or Campaigns pages", () => {
    renderAt("/ai-chatbox/knowledge", { role: "Manager", permissions: ["chatbot-session:read"] });
    expect(allowed()).toBe(false);
    cleanup();
    renderAt("/ai-chatbox/campaigns", { role: "Manager", permissions: ["chatbot-session:read", "chatbot_campaign:create"] });
    expect(allowed()).toBe(false);
  });

  it("lets a SuperAdmin through every protected route", () => {
    for (const [path] of routes) {
      renderAt(path, { role: "SuperAdmin", permissions: [] });
      expect(allowed()).toBe(true);
      cleanup();
    }
  });

  it("honours wildcard permissions", () => {
    renderAt("/leads", staff("lead:*"));
    expect(allowed()).toBe(true);
  });
});

describe("PermissionGuard - access denied view", () => {
  it("lists the required permission(s) without wildcard entries", () => {
    renderAt("/reports", staff(PERMISSIONS.lead.view_all));
    const required = screen.getByText((_, el) => el?.tagName === "SPAN" && el.className.includes("font-semibold text-gray-800"));
    expect(required.textContent).toBe(
      [PERMISSIONS.report.stage, PERMISSIONS.report.campaign, PERMISSIONS.report.member].join(" or "),
    );
  });

  it("shows a single required permission as is", () => {
    renderAt("/leads", staff(PERMISSIONS.dashboard.view));
    expect(screen.getByText(PERMISSIONS.lead.read)).toBeTruthy();
  });

  it("offers a way back to the dashboard only to users who can see it", () => {
    renderAt("/leads", staff(PERMISSIONS.dashboard.view));
    expect(screen.getByText("Back to Dashboard").closest("a")!.getAttribute("href")).toBe("/dashboard");
    cleanup();
    renderAt("/leads", staff(PERMISSIONS.lead.view_all));
    expect(screen.queryByText("Back to Dashboard")).toBeNull();
  });

  it("Go Back navigates back", () => {
    renderAt("/leads", staff(PERMISSIONS.lead.view_all));
    fireEvent.click(screen.getByText("Go Back"));
    expect(h.back).toHaveBeenCalledTimes(1);
  });
});

// /notifications is a mapped route since #169 (needs notification:read); main covers it in
// src/components/shared/notification-permission.test.tsx, so it is no longer in the unmapped lists below.
describe("PermissionGuard - unmapped routes", () => {
  it.each(["/settings", "/settings/security", "/totally/unknown"])(
    "%s: allows a user with dashboard access",
    (path) => {
      renderAt(path, staff(PERMISSIONS.dashboard.view));
      expect(allowed()).toBe(true);
    },
  );

  it.each(["/settings"])("%s: denies a user with no dashboard/administrative access", (path) => {
    renderAt(path, staff(PERMISSIONS.lead.view_all));
    expect(allowed()).toBe(false);
    expect(denied()).toBe(true);
    expect(screen.getByText("dashboard:view")).toBeTruthy();
  });

  it("denies an empty role with no permissions", () => {
    renderAt("/settings", { role: "", permissions: [] });
    expect(allowed()).toBe(false);
  });

  it("allows '*' and 'all' wildcard holders and SuperAdmins", () => {
    renderAt("/settings", staff("*"));
    expect(allowed()).toBe(true);
    cleanup();
    renderAt("/settings", staff("all"));
    expect(allowed()).toBe(true);
    cleanup();
    renderAt("/settings", { role: "SuperAdmin", permissions: [] });
    expect(allowed()).toBe(true);
  });
});

describe("PermissionGuard - A-30 Queries needs quote:read", () => {
  it("denies /marketing/queries to a user with dashboard access but no quote:read", () => {
    renderAt("/marketing/queries", staff(PERMISSIONS.dashboard.view));
    expect(allowed()).toBe(false);
    expect(denied()).toBe(true);
    expect(screen.getByText("quote:read")).toBeTruthy();
  });
});
