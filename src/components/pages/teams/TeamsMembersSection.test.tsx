// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React from "react";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";

const h = vi.hoisted(() => ({ granted: new Set<string>() }));

vi.mock("@/hooks/usePermission", () => ({
  usePermission: (p: string) => h.granted.has(p),
}));
vi.mock("@/components/ui/Icon", () => ({ Icon: ({ name }: { name: string }) => <i data-icon={name} /> }));
vi.mock("@/components/ui/ActionsDropdown", () => ({
  ActionsDropdown: ({ items }: { items: { label: string; onClick: () => void }[] }) => (
    <div>
      {items.map((i) => (
        <button key={i.label} onClick={i.onClick}>{i.label}</button>
      ))}
    </div>
  ),
}));

import { TeamsMembersSection } from "./TeamsMembersSection";
import { PERMISSIONS } from "@/lib/permissions";
import type { TeamMember } from "@/types/team";

const m = (o: Partial<TeamMember> = {}): TeamMember => ({
  id: "m1", name: "Jane Doe", username: null, email: "jane@example.com", avatar: null,
  status: 1, role: "Staff", roleId: "3", createdAt: "2024-01-01", ...o,
});

type Props = React.ComponentProps<typeof TeamsMembersSection>;
function setup(over: Partial<Props> = {}) {
  const fns = {
    onSearchChange: vi.fn(), onPageChange: vi.fn(), onEditRole: vi.fn(), onToggleBlock: vi.fn(),
    onResendInvite: vi.fn(), onRevokedInvite: vi.fn(), onReset2fa: vi.fn(), onAddMember: vi.fn(),
  };
  const props: Props = {
    members: [m(), m({ id: "m2", name: "Bob Ray", email: "bob@example.com", isActive: false, status: 2 })],
    roles: [{ id: "3", name: "Staff" }],
    searchQuery: "ja",
    currentPage: 2,
    currentUserId: "me",
    currentUserRole: "Admin",
    meta: { totalItems: 12, totalPages: 3, currentPage: 2 },
    isFetching: false,
    ...fns,
    ...over,
  };
  render(<TeamsMembersSection {...props} />);
  return fns;
}

describe("TeamsMembersSection", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.granted = new Set([PERMISSIONS.staff.invite]);
  });
  afterEach(cleanup);

  it("renders members, search value and pagination", () => {
    setup();
    expect(screen.getByText("Teams")).toBeTruthy();
    expect(screen.getByText("Jane Doe")).toBeTruthy();
    expect(screen.getByText("Bob Ray")).toBeTruthy();
    expect((screen.getByPlaceholderText(/Search by first name/) as HTMLInputElement).value).toBe("ja");
    expect(screen.getByText("Page 2 of 3")).toBeTruthy();
  });

  it("shows the empty state", () => {
    setup({ members: [] });
    expect(screen.getByText("No data available")).toBeTruthy();
  });

  it("shows the fetching overlay only while fetching", () => {
    const { container } = render(<div />);
    cleanup();
    setup({ isFetching: true });
    expect(document.querySelector(".animate-spin")).toBeTruthy();
    cleanup();
    setup({ isFetching: false });
    expect(document.querySelector(".animate-spin")).toBeNull();
    expect(container).toBeTruthy();
  });

  it("Add Member is hidden without staff.invite permission", () => {
    h.granted = new Set();
    const f = setup();
    expect(screen.queryByText(/Add Member/)).toBeNull();
    expect(f.onAddMember).not.toHaveBeenCalled();
  });

  it("Add Member calls onAddMember when permitted", () => {
    const f = setup();
    fireEvent.click(screen.getByText(/Add Member/));
    expect(f.onAddMember).toHaveBeenCalledTimes(1);
  });

  it("search via Enter key resets to page 1", () => {
    const f = setup();
    const input = screen.getByPlaceholderText(/Search by first name/);
    fireEvent.change(input, { target: { value: "bob" } });
    fireEvent.keyDown(input, { key: "a" });
    expect(f.onSearchChange).not.toHaveBeenCalled();
    fireEvent.keyDown(input, { key: "Enter" });
    expect(f.onSearchChange).toHaveBeenCalledWith("bob");
    expect(f.onPageChange).toHaveBeenCalledWith(1);
  });

  it("search via the search button", () => {
    const f = setup();
    const input = screen.getByPlaceholderText(/Search by first name/);
    fireEvent.change(input, { target: { value: "x" } });
    fireEvent.click(input.parentElement!.querySelector("button")!);
    expect(f.onSearchChange).toHaveBeenCalledWith("x");
    expect(f.onPageChange).toHaveBeenCalledWith(1);
  });

  it("passes edit role and resend invite straight through", () => {
    const f = setup();
    fireEvent.click(screen.getAllByText("Edit Role")[0]);
    expect(f.onEditRole).toHaveBeenCalledWith(expect.objectContaining({ id: "m1" }));
    fireEvent.click(screen.getByText("Resend Invite"));
    expect(f.onResendInvite).toHaveBeenCalledWith(expect.objectContaining({ id: "m2" }));
  });

  it("changing page calls onPageChange", () => {
    const f = setup();
    fireEvent.click(screen.getByText("3"));
    expect(f.onPageChange).toHaveBeenCalledWith(3);
  });

  it("block goes through a confirmation and only then calls onToggleBlock", async () => {
    const f = setup();
    fireEvent.click(screen.getByText("Block"));
    expect(f.onToggleBlock).not.toHaveBeenCalled();
    expect(screen.getByText("Confirm blocking member access")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Block Member" }));
    await waitFor(() => expect(f.onToggleBlock).toHaveBeenCalledWith(expect.objectContaining({ id: "m1" })));
    await waitFor(() => expect(screen.queryByText("Confirm blocking member access")).toBeNull());
  });

  it("unblock uses onToggleBlock after confirmation", async () => {
    const f = setup({ members: [m({ isActive: true, status: 0 })] });
    fireEvent.click(screen.getByText("Unblock"));
    fireEvent.click(screen.getByRole("button", { name: "Unblock Member" }));
    await waitFor(() => expect(f.onToggleBlock).toHaveBeenCalledTimes(1));
  });

  it("revoke invite goes through confirmation and calls onRevokedInvite", async () => {
    const f = setup();
    fireEvent.click(screen.getByText("Revoked Invite"));
    expect(f.onRevokedInvite).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Revoke Invite" }));
    await waitFor(() => expect(f.onRevokedInvite).toHaveBeenCalledWith(expect.objectContaining({ id: "m2" })));
    expect(f.onToggleBlock).not.toHaveBeenCalled();
  });

  it("reset 2FA goes through confirmation and passes the admin's code to onReset2fa", async () => {
    const f = setup();
    fireEvent.click(screen.getByText("Reset 2FA"));
    fireEvent.change(screen.getByLabelText("Your authenticator or recovery code"), {
      target: { value: "123456" },
    });
    fireEvent.click(screen.getAllByRole("button", { name: "Reset 2FA" }).pop()!);
    await waitFor(() =>
      expect(f.onReset2fa).toHaveBeenCalledWith(expect.objectContaining({ id: "m1" }), "123456"),
    );
    await waitFor(() => expect(screen.queryByText("Confirm resetting member's 2FA state")).toBeNull());
  });

  it("reset 2FA keeps the dialog open and shows the error when onReset2fa throws", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const f = setup({ onReset2fa: vi.fn().mockRejectedValue(new Error("Invalid code. Try again.")) });
    fireEvent.click(screen.getByText("Reset 2FA"));
    fireEvent.change(screen.getByLabelText("Your authenticator or recovery code"), {
      target: { value: "000000" },
    });
    fireEvent.click(screen.getAllByRole("button", { name: "Reset 2FA" }).pop()!);

    expect((await screen.findByRole("alert")).textContent).toBe("Invalid code. Try again.");
    expect(screen.getByText("Confirm resetting member's 2FA state")).toBeTruthy();
    expect(f.onToggleBlock).not.toHaveBeenCalled();
    err.mockRestore();
  });

  it("reset 2FA confirmation without a handler is a safe no-op", async () => {
    const f = setup({ onReset2fa: undefined });
    fireEvent.click(screen.getByText("Reset 2FA"));
    fireEvent.change(screen.getByLabelText("Your authenticator or recovery code"), {
      target: { value: "123456" },
    });
    const confirmBtn = screen.getAllByRole("button", { name: "Reset 2FA" }).pop()!;
    fireEvent.click(confirmBtn);
    await waitFor(() => expect(screen.queryByText("Confirm resetting member's 2FA state")).toBeNull());
    expect(f.onToggleBlock).not.toHaveBeenCalled();
  });

  it("cancelling the confirmation performs nothing", () => {
    const f = setup();
    fireEvent.click(screen.getByText("Block"));
    fireEvent.click(screen.getByText("Cancel"));
    expect(screen.queryByText("Confirm blocking member access")).toBeNull();
    expect(f.onToggleBlock).not.toHaveBeenCalled();
  });

  // jsdom does no layout, so this checks the classes that let the toolbar fit a 390 px screen
  // (the browser-level check is the Playwright small-screen journey).
  it("lets the toolbar wrap and the search box shrink on a small screen", () => {
    setup();
    const searchBox = screen.getByPlaceholderText("Search by first name, last name or email");
    const searchWrapper = searchBox.parentElement!;
    const controls = searchWrapper.parentElement!;
    const toolbar = controls.parentElement!;

    expect(toolbar.className).toContain("flex-wrap");
    expect(controls.className).toContain("w-full");
    expect(controls.className).toContain("sm:w-auto");
    expect(searchWrapper.className).toContain("min-w-0");
    expect(searchWrapper.className).toContain("flex-1");
    expect(searchWrapper.className).not.toMatch(/(^|\s)min-w-65(\s|$)/);
  });
});
