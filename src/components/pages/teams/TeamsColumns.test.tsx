// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React from "react";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";

vi.mock("@/components/ui/ActionsDropdown", () => ({
  ActionsDropdown: ({ items }: {
    items: { label: string; onClick: () => void; disabled?: boolean; permission?: string }[];
  }) => (
    <ul>
      {items.map((i) => (
        <li key={i.label}>
          <button data-perm={i.permission} data-disabled={String(!!i.disabled)} onClick={i.onClick}>
            {i.label}
          </button>
        </li>
      ))}
    </ul>
  ),
}));

import { createTeamsColumns } from "./TeamsColumns";
import { PERMISSIONS } from "@/lib/permissions";
import type { TeamMember, TeamRole } from "@/types/team";

const roles: TeamRole[] = [
  { id: "1", name: "Super Admin" },
  { id: "2", name: "Admin" },
  { id: "3", name: "Staff" },
];

const member = (o: Partial<TeamMember> = {}): TeamMember => ({
  id: "m1", name: "Jane Doe", username: "jane", email: "jane@example.com", avatar: null,
  status: 1, role: "Staff", roleId: "3", createdAt: "2024-01-01", ...o,
});

function build(over: Partial<Parameters<typeof createTeamsColumns>[0]> = {}) {
  const fns = {
    onEditRole: vi.fn(),
    onToggleBlock: vi.fn(),
    onResendInvite: vi.fn(),
    onRevokedInvite: vi.fn(),
    onReset2fa: vi.fn(),
  };
  const cols = createTeamsColumns({
    ...fns,
    currentUserId: "me",
    currentUserRole: "Admin",
    roles,
    ...over,
  });
  const cell = (key: string, row: TeamMember) => {
    const col = cols.find((c) => c.key === key)!;
    return col.render!(row);
  };
  return { cols, fns, cell };
}

const rendered = (node: React.ReactNode) => render(<>{node}</>);
const btn = (label: string) => screen.getByText(label) as HTMLButtonElement;

describe("createTeamsColumns", () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(cleanup);

  it("defines member, role, status and actions columns", () => {
    const { cols } = build();
    expect(cols.map((c) => c.key)).toEqual(["name", "role", "status", "actions"]);
    expect(cols[3].className).toBe("w-12");
  });

  describe("member column", () => {
    it("prefers first + last name", () => {
      const { cell } = build();
      rendered(cell("name", member({ first_name: "Ann", last_name: "Lee" })));
      expect(screen.getByText("Ann Lee")).toBeTruthy();
      expect(screen.getByText("jane@example.com")).toBeTruthy();
    });
    it("falls back to name, username, then dash", () => {
      const { cell } = build();
      rendered(cell("name", member()));
      expect(screen.getByText("Jane Doe")).toBeTruthy();
      cleanup();
      rendered(cell("name", member({ name: null })));
      expect(screen.getByText("jane")).toBeTruthy();
      cleanup();
      rendered(cell("name", member({ name: null, username: null })));
      expect(screen.getByText("—")).toBeTruthy();
    });
  });

  describe("role column", () => {
    it("uses the role colours, defaulting to Staff for unknown roles", () => {
      const { cell } = build();
      rendered(cell("role", member({ role: "Manager" })));
      expect(screen.getByText("Manager").className).toContain("006F1F");
      cleanup();
      rendered(cell("role", member({ role: "Mystery" })));
      expect(screen.getByText("Mystery").className).toContain("8A5A00");
    });
  });

  describe("status column", () => {
    it("Active when isActive true and status 1", () => {
      const { cell } = build();
      rendered(cell("status", member({ isActive: true, status: 1 })));
      expect(screen.getByText("Active").className).toContain("006F1F");
    });
    it("Block when active but status is not 1", () => {
      const { cell } = build();
      rendered(cell("status", member({ isActive: true, status: 0 })));
      expect(screen.getByText("Block").className).toContain("FF4345");
    });
    it("Invited when isActive is false even if status is 1", () => {
      const { cell } = build();
      rendered(cell("status", member({ isActive: false, status: 1 })));
      expect(screen.getByText("Invited").className).toContain("8A5A00");
    });
    it("reads is_active when isActive is absent", () => {
      const { cell } = build();
      rendered(cell("status", member({ is_active: false, status: 1 })));
      expect(screen.getByText("Invited")).toBeTruthy();
      cleanup();
      rendered(cell("status", member({ is_active: true, status: 1 })));
      expect(screen.getByText("Active")).toBeTruthy();
    });
    it("derives activity from status when no flags exist", () => {
      const { cell } = build();
      rendered(cell("status", member({ status: 1 })));
      expect(screen.getByText("Active")).toBeTruthy();
      cleanup();
      rendered(cell("status", member({ status: 0 })));
      expect(screen.getByText("Invited")).toBeTruthy();
    });
  });

  describe("actions column", () => {
    it("Edit Role is gated by member.roles_update", () => {
      const { cell, fns } = build();
      rendered(cell("actions", member()));
      expect(btn("Edit Role").dataset.perm).toBe(PERMISSIONS.member.roles_update);
      fireEvent.click(btn("Edit Role"));
      expect(fns.onEditRole).toHaveBeenCalledWith(expect.objectContaining({ id: "m1" }));
    });

    it("active member: Block (permission member.block) and Reset 2FA are offered, no invite actions", () => {
      const { cell } = build();
      rendered(cell("actions", member({ status: 1 })));
      expect(btn("Block").dataset.perm).toBe(PERMISSIONS.member.block);
      expect(btn("Block").dataset.disabled).toBe("false");
      expect(btn("Reset 2FA").dataset.perm).toBe(PERMISSIONS.member.two_factor_reset);
      expect(screen.queryByText("Resend Invite")).toBeNull();
      expect(screen.queryByText("Revoked Invite")).toBeNull();
    });

    it("active but blocked member shows Unblock with member.unblock permission", () => {
      const { cell } = build();
      rendered(cell("actions", member({ isActive: true, status: 0 })));
      expect(btn("Unblock").dataset.perm).toBe(PERMISSIONS.member.unblock);
    });

    it("block routes through onActionConfirm('block') when provided", () => {
      const onActionConfirm = vi.fn();
      const { cell, fns } = build({ onActionConfirm });
      const row = member();
      rendered(cell("actions", row));
      fireEvent.click(btn("Block"));
      expect(onActionConfirm).toHaveBeenCalledWith("block", row);
      expect(fns.onToggleBlock).not.toHaveBeenCalled();
    });

    it("unblock routes through onActionConfirm('unblock') when provided", () => {
      const onActionConfirm = vi.fn();
      const { cell } = build({ onActionConfirm });
      const row = member({ isActive: true, status: 0 });
      rendered(cell("actions", row));
      fireEvent.click(btn("Unblock"));
      expect(onActionConfirm).toHaveBeenCalledWith("unblock", row);
    });

    it("block falls back to onToggleBlock without onActionConfirm", () => {
      const { cell, fns } = build();
      const row = member();
      rendered(cell("actions", row));
      fireEvent.click(btn("Block"));
      expect(fns.onToggleBlock).toHaveBeenCalledWith(row);
    });

    it("reset 2FA via onActionConfirm, via onReset2fa, or no-op when neither exists", () => {
      const onActionConfirm = vi.fn();
      let b = build({ onActionConfirm });
      let row = member();
      rendered(b.cell("actions", row));
      fireEvent.click(btn("Reset 2FA"));
      expect(onActionConfirm).toHaveBeenCalledWith("reset_2fa", row);
      expect(b.fns.onReset2fa).not.toHaveBeenCalled();
      cleanup();

      b = build();
      row = member();
      rendered(b.cell("actions", row));
      fireEvent.click(btn("Reset 2FA"));
      expect(b.fns.onReset2fa).toHaveBeenCalledWith(row);
      cleanup();

      b = build({ onReset2fa: undefined });
      rendered(b.cell("actions", member()));
      expect(() => fireEvent.click(btn("Reset 2FA"))).not.toThrow();
    });

    it("forbids blocking / resetting 2FA for yourself", () => {
      const { cell } = build({ currentUserId: "m1" });
      rendered(cell("actions", member({ id: "m1" })));
      expect(btn("Block").dataset.disabled).toBe("true");
      expect(btn("Reset 2FA").dataset.disabled).toBe("true");
    });

    it("compares ids as strings when detecting self", () => {
      const { cell } = build({ currentUserId: "42" });
      rendered(cell("actions", member({ id: "42" })));
      expect(btn("Block").dataset.disabled).toBe("true");
    });

    it("forbids blocking a Super Admin (named by roles list) and any Admin", () => {
      const { cell } = build();
      rendered(cell("actions", member({ role: "Super Admin" })));
      expect(btn("Block").dataset.disabled).toBe("true");
      cleanup();
      rendered(cell("actions", member({ role: "Admin" })));
      expect(btn("Block").dataset.disabled).toBe("true");
      expect(btn("Reset 2FA").dataset.disabled).toBe("true");
    });

    it("works when no super-admin role exists in the roles list", () => {
      const { cell } = build({ roles: [{ id: "3", name: "Staff" }] });
      rendered(cell("actions", member({ role: "Super Admin" })));
      expect(btn("Block").dataset.disabled).toBe("false");
    });

    it("recognises superuser spelling variants as super admin", () => {
      const { cell } = build({ roles: [{ id: "9", name: "Super_User" }] });
      rendered(cell("actions", member({ role: "Super_User" })));
      expect(btn("Block").dataset.disabled).toBe("true");
    });

    it("invited member: resend and revoke are offered, gated by staff.invite; no block actions", () => {
      const { cell, fns } = build();
      const row = member({ isActive: false, status: 2 });
      rendered(cell("actions", row));
      expect(btn("Resend Invite").dataset.perm).toBe(PERMISSIONS.staff.invite);
      expect(btn("Revoked Invite").dataset.perm).toBe(PERMISSIONS.staff.invite);
      expect(screen.queryByText("Block")).toBeNull();
      expect(screen.queryByText("Reset 2FA")).toBeNull();
      fireEvent.click(btn("Resend Invite"));
      expect(fns.onResendInvite).toHaveBeenCalledWith(row);
      fireEvent.click(btn("Revoked Invite"));
      expect(fns.onRevokedInvite).toHaveBeenCalledWith(row);
    });

    it("revoke is routed through onActionConfirm('revoke') when provided", () => {
      const onActionConfirm = vi.fn();
      const { cell, fns } = build({ onActionConfirm });
      const row = member({ is_active: false });
      rendered(cell("actions", row));
      fireEvent.click(btn("Revoked Invite"));
      expect(onActionConfirm).toHaveBeenCalledWith("revoke", row);
      expect(fns.onRevokedInvite).not.toHaveBeenCalled();
    });
  });
});
