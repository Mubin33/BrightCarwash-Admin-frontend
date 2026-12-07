// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React from "react";
import { render, screen, cleanup, act, waitFor } from "@testing-library/react";

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any

const h = vi.hoisted(() => {
  const unwrapOf = () => vi.fn();
  return {
    granted: new Set<string>(),
    toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
    user: { id: "me", role: "Admin" } as Any,
    dispatch: vi.fn(),
    initiate: vi.fn(),
    main: {} as Any,
    first: {} as Any,
    roles: {} as Any,
    perms: [] as Any[],
    rolePerms: [] as string[],
    roleQueryArgs: [] as Any[],
    mqArgs: [] as Any[],
    refetchMembers: vi.fn(),
    refetchRoles: vi.fn(),
    block: vi.fn(),
    unblock: vi.fn(),
    resend: vi.fn(),
    revoke: vi.fn(),
    reset2fa: vi.fn(),
    delRole: vi.fn(),
    savePerms: vi.fn(),
    cap: {} as Any,
    unwrapOf,
  };
});

vi.mock("react-toastify", () => ({ toast: h.toast }));
vi.mock("react-redux", () => ({
  useSelector: (fn: (s: unknown) => unknown) => fn({ auth: { user: h.user } }),
}));
vi.mock("@/lib/store", () => ({ useAppDispatch: () => h.dispatch }));
vi.mock("@/hooks/usePermission", () => ({ usePermission: (p: string) => h.granted.has(p) }));
vi.mock("@/hooks/useTeamPermissions", () => ({
  useTeamPermissions: () => ({ handleSavePermissions: h.savePerms }),
}));
vi.mock("@/services/team.api", async (importOriginal) => ({
  // The real error mapper, so the dialog gets the same messages as in the app
  reset2faErrorMessage: (await importOriginal<typeof import("@/services/team.api")>()).reset2faErrorMessage,
  teamApi: { endpoints: { getTeamMembers: { initiate: (...a: unknown[]) => h.initiate(...a) } } },
  useGetTeamMembersQuery: (args: Any, opts: Any) => {
    h.mqArgs.push({ args, opts });
    return args.limit === 100 ? h.first : { ...h.main, refetch: h.refetchMembers };
  },
  useGetTeamRolesQuery: () => ({ ...h.roles, refetch: h.refetchRoles }),
  useGetPermissionsQuery: () => ({ data: h.perms }),
  useGetRoleByIdQuery: (name: string, opts: Any) => {
    h.roleQueryArgs.push({ name, opts });
    return { data: opts.skip ? undefined : h.rolePerms };
  },
  useBlockMemberMutation: () => [h.block],
  useUnblockMemberMutation: () => [h.unblock],
  useResendInviteMutation: () => [h.resend],
  useRevokedInviteMutation: () => [h.revoke],
  useResetMember2faMutation: () => [h.reset2fa],
  useDeleteRoleMutation: () => [h.delRole],
}));
vi.mock("@/components/pages/teams/TeamsMembersSection", () => ({
  TeamsMembersSection: (p: Any) => {
    h.cap.members = p;
    return <div data-testid="members-section" />;
  },
}));
vi.mock("@/components/pages/teams/TeamsRolesSection", () => ({
  TeamsRolesSection: (p: Any) => {
    h.cap.roles = p;
    return <div data-testid="roles-section" />;
  },
}));
vi.mock("@/components/pages/teams/TeamsModals", () => ({
  TeamsModals: (p: Any) => {
    h.cap.modals = p;
    return <div data-testid="modals" />;
  },
}));
vi.mock("@/components/pages/teams/EditMemberRoleModal", () => ({
  EditMemberRoleModal: (p: Any) => {
    h.cap.editMember = p;
    return <div data-testid="edit-member" data-open={String(p.isOpen)} />;
  },
}));

import { TeamsContent } from "./TeamsContent";
import { PERMISSIONS } from "@/lib/permissions";

const mem = (o: Any = {}) => ({
  id: "m1", name: "Jane Doe", username: "jane", email: "jane@example.com", avatar: null,
  status: 1, role: "Staff", roleId: "3", createdAt: "2024-01-01", ...o,
});

function grant(...p: string[]) {
  h.granted = new Set(p);
}
const ALL = [
  PERMISSIONS.member.read, PERMISSIONS.role.read, PERMISSIONS.role.create, PERMISSIONS.role.update,
  PERMISSIONS.role.delete, PERMISSIONS.permission.read,
];

const act0 = async (fn: () => unknown) => {
  await act(async () => {
    await fn();
  });
};

describe("TeamsContent", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.cap = {};
    h.mqArgs = [];
    h.roleQueryArgs = [];
    h.user = { id: "me", role: "Admin" };
    grant(...ALL);
    h.main = { data: { members: [mem()], meta: { totalItems: 1, totalPages: 1, currentPage: 1 } }, isLoading: false, error: undefined, isFetching: false };
    h.first = { data: { members: [mem()], meta: { totalPages: 1 } } };
    h.roles = { data: [{ id: "r1", name: "Staff" }], isLoading: false, error: undefined };
    h.perms = [{ id: "p", name: "a:read", module: "a" }];
    h.rolePerms = [];
    h.dispatch.mockImplementation((x: unknown) => x);
    window.confirm = vi.fn(() => true);
  });
  afterEach(cleanup);

  describe("states", () => {
    it("shows a skeleton while members are loading", () => {
      h.main = { ...h.main, isLoading: true };
      const { container } = render(<TeamsContent />);
      expect(container.querySelector(".animate-pulse")).toBeTruthy();
      expect(screen.queryByTestId("members-section")).toBeNull();
    });

    it("shows a skeleton while roles are loading", () => {
      h.roles = { ...h.roles, isLoading: true };
      const { container } = render(<TeamsContent />);
      expect(container.querySelector(".animate-pulse")).toBeTruthy();
    });

    it("does not show a skeleton for loading data the user cannot read", () => {
      grant(PERMISSIONS.role.read);
      h.main = { ...h.main, isLoading: true };
      render(<TeamsContent />);
      expect(screen.getByTestId("roles-section")).toBeTruthy();
      grant(PERMISSIONS.member.read);
      cleanup();
      h.main = { ...h.main, isLoading: false };
      h.roles = { ...h.roles, isLoading: true };
      render(<TeamsContent />);
      expect(screen.getByTestId("members-section")).toBeTruthy();
    });

    it("shows a combined error when members fail and roles are unreadable", () => {
      grant(PERMISSIONS.member.read);
      h.main = { ...h.main, error: { status: 500 } };
      render(<TeamsContent />);
      expect(screen.getByText("Failed to load team data.")).toBeTruthy();
    });

    it("shows a combined error when members and roles both fail", () => {
      h.main = { ...h.main, error: { status: 500 } };
      h.roles = { ...h.roles, error: { status: 500 } };
      render(<TeamsContent />);
      expect(screen.getByText("Failed to load team data.")).toBeTruthy();
    });

    it("shows a members-only error but still renders roles", () => {
      h.main = { ...h.main, error: { status: 500 } };
      render(<TeamsContent />);
      expect(screen.getByText("Failed to load team members.")).toBeTruthy();
      expect(screen.getByTestId("roles-section")).toBeTruthy();
      expect(screen.queryByTestId("members-section")).toBeNull();
    });

    it("shows a roles-only error but still renders members", () => {
      h.roles = { ...h.roles, error: { status: 500 } };
      render(<TeamsContent />);
      expect(screen.getByText("Failed to load roles.")).toBeTruthy();
      expect(screen.getByTestId("members-section")).toBeTruthy();
    });

    it("tells users with neither read permission that access is denied and skips queries", () => {
      grant();
      render(<TeamsContent />);
      expect(screen.getByText("You do not have permission to view team members or roles.")).toBeTruthy();
      expect(screen.queryByTestId("members-section")).toBeNull();
      expect(screen.queryByTestId("roles-section")).toBeNull();
      expect(h.mqArgs.every((c) => c.opts.skip === true)).toBe(true);
    });

    it("does not show the denial message when at least one read permission exists", () => {
      grant(PERMISSIONS.member.read);
      render(<TeamsContent />);
      expect(screen.queryByText(/do not have permission/)).toBeNull();
      expect(screen.queryByTestId("roles-section")).toBeNull();
    });

    it("falls back to empty members/meta when no data is returned", () => {
      h.main = { data: undefined, isLoading: false, error: undefined, isFetching: true };
      h.first = {};
      render(<TeamsContent />);
      expect(h.cap.members.members).toEqual([]);
      expect(h.cap.members.meta).toEqual({ totalItems: 0, totalPages: 1, currentPage: 1 });
      expect(h.cap.members.isFetching).toBe(true);
      expect(h.cap.roles.members).toEqual([]);
    });

    it("uses current user id/role, or blanks when signed out", () => {
      render(<TeamsContent />);
      expect(h.cap.members.currentUserId).toBe("me");
      expect(h.cap.members.currentUserRole).toBe("Admin");
      cleanup();
      h.user = null;
      render(<TeamsContent />);
      expect(h.cap.members.currentUserId).toBe("");
      expect(h.cap.members.currentUserRole).toBe("");
    });
  });

  describe("search and paging state", () => {
    it("searching re-queries with the term; empty search sends undefined", () => {
      render(<TeamsContent />);
      expect(h.mqArgs[0].args).toEqual({ search: undefined, page: 1, limit: 5 });
      act(() => h.cap.members.onSearchChange("jan"));
      act(() => h.cap.members.onPageChange(2));
      const last = h.mqArgs.filter((c) => c.args.limit === 5).pop();
      expect(last.args).toEqual({ search: "jan", page: 2, limit: 5 });
    });
  });

  describe("fetching all members for role counts", () => {
    it("does nothing extra with a single page", () => {
      render(<TeamsContent />);
      expect(h.initiate).not.toHaveBeenCalled();
      expect(h.cap.roles.members).toHaveLength(1);
    });

    it("fetches pages 2..N with limit 100 and merges them", async () => {
      h.first = { data: { members: [mem({ id: "a" })], meta: { totalPages: 3 } } };
      const unsub = vi.fn();
      h.initiate.mockImplementation((arg: Any) => ({
        unwrap: () => Promise.resolve({ members: [mem({ id: `p${arg.page}` })] }),
        unsubscribe: unsub,
      }));
      const { unmount } = render(<TeamsContent />);
      await waitFor(() => expect(h.cap.roles.members).toHaveLength(3));
      expect(h.initiate).toHaveBeenCalledWith({ page: 2, limit: 100 }, { subscribe: false, forceRefetch: true });
      expect(h.initiate).toHaveBeenCalledWith({ page: 3, limit: 100 }, { subscribe: false, forceRefetch: true });
      expect(h.cap.roles.members.map((x: Any) => x.id)).toEqual(["a", "p2", "p3"]);
      unmount();
      expect(unsub).toHaveBeenCalledTimes(2);
    });

    it("tolerates subscriptions without unsubscribe on cleanup", () => {
      h.first = { data: { members: [], meta: { totalPages: 2 } } };
      h.initiate.mockReturnValue({ unwrap: () => new Promise(() => {}) });
      const { unmount } = render(<TeamsContent />);
      expect(() => unmount()).not.toThrow();
    });

    it("logs when a page fetch fails", async () => {
      const err = vi.spyOn(console, "error").mockImplementation(() => {});
      h.first = { data: { members: [], meta: { totalPages: 2 } } };
      h.initiate.mockReturnValue({ unwrap: () => Promise.reject(new Error("boom")), unsubscribe: vi.fn() });
      render(<TeamsContent />);
      await waitFor(() => expect(err).toHaveBeenCalledWith("Failed to fetch remaining team members:", expect.any(Error)));
      err.mockRestore();
    });

    it("ignores results and errors after unmount", async () => {
      const err = vi.spyOn(console, "error").mockImplementation(() => {});
      h.first = { data: { members: [], meta: { totalPages: 2 } } };
      let resolve!: (v: Any) => void;
      let reject!: (e: Any) => void;
      h.initiate.mockReturnValueOnce({ unwrap: () => new Promise((r) => (resolve = r)), unsubscribe: vi.fn() });
      const a = render(<TeamsContent />);
      a.unmount();
      await act(async () => resolve({ members: [mem()] }));

      h.initiate.mockReturnValueOnce({ unwrap: () => new Promise((_r, j) => (reject = j)), unsubscribe: vi.fn() });
      const b = render(<TeamsContent />);
      b.unmount();
      await act(async () => reject(new Error("late")));
      expect(err).not.toHaveBeenCalled();
      err.mockRestore();
    });

    it("never fetches extra pages without member.read", () => {
      grant(PERMISSIONS.role.read);
      h.first = { data: { members: [], meta: { totalPages: 4 } } };
      render(<TeamsContent />);
      expect(h.initiate).not.toHaveBeenCalled();
    });
  });

  describe("member actions", () => {
    it("resend invite success / failure", async () => {
      render(<TeamsContent />);
      h.resend.mockReturnValue({ unwrap: () => Promise.resolve() });
      await act0(() => h.cap.members.onResendInvite(mem()));
      expect(h.resend).toHaveBeenCalledWith("jane@example.com");
      expect(h.toast.success).toHaveBeenCalledWith("Invitation resent to jane@example.com");
      h.resend.mockReturnValue({ unwrap: () => Promise.reject(new Error("x")) });
      await act0(() => h.cap.members.onResendInvite(mem()));
      expect(h.toast.error).toHaveBeenCalledWith("Failed to resend invite");
    });

    it("revoke invite success names the member in each fallback order", async () => {
      render(<TeamsContent />);
      h.revoke.mockReturnValue({ unwrap: () => Promise.resolve() });
      await act0(() => h.cap.members.onRevokedInvite(mem({ first_name: "Ann", last_name: "Lee" })));
      expect(h.toast.success).toHaveBeenLastCalledWith("Invite revoked for Ann Lee");
      await act0(() => h.cap.members.onRevokedInvite(mem()));
      expect(h.toast.success).toHaveBeenLastCalledWith("Invite revoked for Jane Doe");
      await act0(() => h.cap.members.onRevokedInvite(mem({ name: null })));
      expect(h.toast.success).toHaveBeenLastCalledWith("Invite revoked for jane");
      await act0(() => h.cap.members.onRevokedInvite(mem({ name: null, username: null })));
      expect(h.toast.success).toHaveBeenLastCalledWith("Invite revoked for jane@example.com");
      await act0(() => h.cap.members.onRevokedInvite(mem({ name: null, username: null, email: "" })));
      expect(h.toast.success).toHaveBeenLastCalledWith("Invite revoked for member");
      expect(h.revoke).toHaveBeenCalledWith("m1");
    });

    it("revoke invite failure", async () => {
      render(<TeamsContent />);
      h.revoke.mockReturnValue({ unwrap: () => Promise.reject(new Error("x")) });
      await act0(() => h.cap.members.onRevokedInvite(mem()));
      expect(h.toast.error).toHaveBeenCalledWith("Failed to revoke invite");
      expect(h.toast.success).not.toHaveBeenCalled();
    });

    it("reset 2FA sends the admin's code and reports the server message or a generated one", async () => {
      render(<TeamsContent />);
      h.reset2fa.mockReturnValue({ unwrap: () => Promise.resolve({ message: "Done!" }) });
      await act0(() => h.cap.members.onReset2fa(mem(), "123456"));
      expect(h.toast.success).toHaveBeenLastCalledWith("Done!");
      expect(h.reset2fa).toHaveBeenCalledWith({ id: "m1", mfaCode: "123456" });

      h.reset2fa.mockReturnValue({ unwrap: () => Promise.resolve(undefined) });
      await act0(() => h.cap.members.onReset2fa(mem({ first_name: "Ann", last_name: "Lee" }), "1"));
      expect(h.toast.success).toHaveBeenLastCalledWith("Two-factor state has been reset for Ann Lee.");
      await act0(() => h.cap.members.onReset2fa(mem(), "1"));
      expect(h.toast.success).toHaveBeenLastCalledWith("Two-factor state has been reset for Jane Doe.");
      await act0(() => h.cap.members.onReset2fa(mem({ name: null }), "1"));
      expect(h.toast.success).toHaveBeenLastCalledWith("Two-factor state has been reset for jane.");
      await act0(() => h.cap.members.onReset2fa(mem({ name: null, username: null }), "1"));
      expect(h.toast.success).toHaveBeenLastCalledWith("Two-factor state has been reset for jane@example.com.");
      await act0(() => h.cap.members.onReset2fa(mem({ name: null, username: null, email: "" }), "1"));
      expect(h.toast.success).toHaveBeenLastCalledWith("Two-factor state has been reset for member.");
    });

    it.each([undefined, "", "   "])("reset 2FA throws without calling the API when the code is %j", async (code) => {
      render(<TeamsContent />);
      await expect(h.cap.members.onReset2fa(mem(), code)).rejects.toThrow(
        "Enter your authenticator code or a recovery code.",
      );
      expect(h.reset2fa).not.toHaveBeenCalled();
      expect(h.toast.success).not.toHaveBeenCalled();
    });

    it("reset 2FA throws the mapped error message for the dialog and never toasts", async () => {
      render(<TeamsContent />);
      const cases: Array<[unknown, string]> = [
        [{ status: 401, code: "MFA_CODE_INVALID" }, "Invalid code. Check your authenticator app and try again."],
        [{ status: 403, data: "Forbidden" }, "Forbidden"],
        [{ message: "Timeout" }, "Timeout"],
        [{}, "Failed to reset 2FA state"],
        [null, "Failed to reset 2FA state"],
      ];
      for (const [reason, message] of cases) {
        h.reset2fa.mockReturnValue({ unwrap: () => Promise.reject(reason) });
        await expect(h.cap.members.onReset2fa(mem(), "000000")).rejects.toThrow(message);
      }
      expect(h.toast.error).not.toHaveBeenCalled();
      expect(h.toast.success).not.toHaveBeenCalled();
    });

    it("toggle block: active (status 1) is blocked, otherwise unblocked", async () => {
      render(<TeamsContent />);
      h.block.mockReturnValue({ unwrap: () => Promise.resolve() });
      h.unblock.mockReturnValue({ unwrap: () => Promise.resolve() });
      await act0(() => h.cap.members.onToggleBlock(mem({ status: 1 })));
      expect(h.block).toHaveBeenCalledWith("m1");
      expect(h.unblock).not.toHaveBeenCalled();
      expect(h.toast.success).toHaveBeenLastCalledWith("jane@example.com blocked");
      await act0(() => h.cap.members.onToggleBlock(mem({ status: 0 })));
      expect(h.unblock).toHaveBeenCalledWith("m1");
      expect(h.toast.success).toHaveBeenLastCalledWith("jane@example.com unblocked");
    });

    it("toggle block failure shows an error", async () => {
      render(<TeamsContent />);
      h.block.mockReturnValue({ unwrap: () => Promise.reject(new Error("403")) });
      await act0(() => h.cap.members.onToggleBlock(mem()));
      expect(h.toast.error).toHaveBeenCalledWith("Action failed");
      expect(h.toast.success).not.toHaveBeenCalled();
    });

    it("add member opens the modal; added refetches members; close hides it", () => {
      render(<TeamsContent />);
      expect(h.cap.modals.addMemberOpen).toBe(false);
      act(() => h.cap.members.onAddMember());
      expect(h.cap.modals.addMemberOpen).toBe(true);
      act(() => h.cap.modals.onMemberAdded());
      expect(h.refetchMembers).toHaveBeenCalledTimes(1);
      act(() => h.cap.modals.onAddMemberClose());
      expect(h.cap.modals.addMemberOpen).toBe(false);
    });

    it("edit member role opens and closes the role modal", () => {
      render(<TeamsContent />);
      expect(screen.getByTestId("edit-member").dataset.open).toBe("false");
      const m = mem();
      act(() => h.cap.members.onEditRole(m));
      expect(h.cap.editMember.member).toBe(m);
      expect(screen.getByTestId("edit-member").dataset.open).toBe("true");
      act(() => h.cap.editMember.onClose());
      expect(screen.getByTestId("edit-member").dataset.open).toBe("false");
    });
  });

  describe("role actions and access control", () => {
    it("create role opens the modal only with role.create", () => {
      render(<TeamsContent />);
      act(() => h.cap.roles.onCreateRole());
      expect(h.cap.modals.createRoleOpen).toBe(true);
      act(() => h.cap.modals.onRoleCreated());
      expect(h.refetchRoles).toHaveBeenCalledTimes(1);
      act(() => h.cap.modals.onCreateRoleClose());
      expect(h.cap.modals.createRoleOpen).toBe(false);
      cleanup();
      grant(PERMISSIONS.member.read, PERMISSIONS.role.read);
      render(<TeamsContent />);
      act(() => h.cap.roles.onCreateRole());
      expect(h.cap.modals.createRoleOpen).toBe(false);
    });

    it("edit permissions needs role.update AND permission.read", () => {
      grant(PERMISSIONS.member.read, PERMISSIONS.role.read, PERMISSIONS.role.update);
      render(<TeamsContent />);
      act(() => h.cap.roles.onEditPermissions({ id: "r1", name: "Staff" }));
      expect(h.cap.modals.editRole).toBeNull();
      expect(h.roleQueryArgs.every((c) => c.opts.skip === true)).toBe(true);
      cleanup();
      grant(PERMISSIONS.member.read, PERMISSIONS.role.read, PERMISSIONS.permission.read);
      render(<TeamsContent />);
      act(() => h.cap.roles.onEditPermissions({ id: "r1", name: "Staff" }));
      expect(h.cap.modals.editRole).toBeNull();
    });

    it("edit permissions with access loads the role's permissions and clears on close", () => {
      h.rolePerms = ["p"];
      render(<TeamsContent />);
      expect(h.cap.modals.rolePermissions).toEqual([]);
      act(() => h.cap.roles.onEditPermissions({ id: "r1", name: "Staff" }));
      expect(h.cap.modals.editRole).toEqual({ id: "r1", name: "Staff" });
      expect(h.roleQueryArgs.pop()).toEqual({ name: "Staff", opts: { skip: false } });
      expect(h.cap.modals.rolePermissions).toEqual(["p"]);
      expect(h.cap.modals.permissions).toEqual(h.perms);
      expect(h.cap.modals.onSavePermissions).toBe(h.savePerms);
      act(() => h.cap.modals.onEditRoleClose());
      expect(h.cap.modals.editRole).toBeNull();
    });

    it("permissions follow later role data and reset when it empties", () => {
      h.rolePerms = ["p"];
      const { rerender } = render(<TeamsContent />);
      act(() => h.cap.roles.onEditPermissions({ id: "r1", name: "Staff" }));
      expect(h.cap.modals.rolePermissions).toEqual(["p"]);
      h.rolePerms = ["p", "q"];
      rerender(<TeamsContent />);
      expect(h.cap.modals.rolePermissions).toEqual(["p", "q"]);
      h.rolePerms = ["p", "z"];
      rerender(<TeamsContent />);
      expect(h.cap.modals.rolePermissions).toEqual(["p", "z"]);
      h.rolePerms = ["z", "p"];
      rerender(<TeamsContent />);
      expect(h.cap.modals.rolePermissions).toEqual(["p", "z"]);
      h.rolePerms = [];
      rerender(<TeamsContent />);
      expect(h.cap.modals.rolePermissions).toEqual([]);
    });

    it("delete role: confirmed success", async () => {
      render(<TeamsContent />);
      h.delRole.mockReturnValue({ unwrap: () => Promise.resolve() });
      await act0(() => h.cap.roles.onDeleteRole({ id: "r1", name: "Staff" }));
      expect(window.confirm).toHaveBeenCalledWith('Delete role "Staff"?');
      expect(h.delRole).toHaveBeenCalledWith("r1");
      expect(h.toast.success).toHaveBeenCalledWith('Role "Staff" deleted');
    });

    it("delete role: declined confirmation does nothing", async () => {
      (window.confirm as Any).mockReturnValue(false);
      render(<TeamsContent />);
      await act0(() => h.cap.roles.onDeleteRole({ id: "r1", name: "Staff" }));
      expect(h.delRole).not.toHaveBeenCalled();
      expect(h.toast.success).not.toHaveBeenCalled();
    });

    it("delete role: failure shows an error", async () => {
      render(<TeamsContent />);
      h.delRole.mockReturnValue({ unwrap: () => Promise.reject(new Error("409")) });
      await act0(() => h.cap.roles.onDeleteRole({ id: "r1", name: "Staff" }));
      expect(h.toast.error).toHaveBeenCalledWith("Failed to delete role");
    });

    it("delete role without role.delete never prompts or calls the API", async () => {
      grant(PERMISSIONS.member.read, PERMISSIONS.role.read, PERMISSIONS.role.update, PERMISSIONS.permission.read);
      render(<TeamsContent />);
      await act0(() => h.cap.roles.onDeleteRole({ id: "r1", name: "Staff" }));
      expect(window.confirm).not.toHaveBeenCalled();
      expect(h.delRole).not.toHaveBeenCalled();
    });

    it("skips roles/permission queries without role.read", () => {
      grant(PERMISSIONS.member.read);
      render(<TeamsContent />);
      expect(screen.queryByTestId("roles-section")).toBeNull();
    });
  });
});
