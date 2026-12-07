// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React from "react";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";

vi.mock("@/components/pages/teams/AddMemberModal", () => ({
  AddMemberModal: (p: { isOpen: boolean; roles: unknown[]; onClose: () => void; onMemberAdded: () => void }) => (
    <div data-testid="add" data-open={String(p.isOpen)} data-roles={p.roles.length}>
      <button onClick={p.onClose}>add-close</button>
      <button onClick={p.onMemberAdded}>add-done</button>
    </div>
  ),
}));
vi.mock("@/components/pages/teams/CreateRoleModal", () => ({
  CreateRoleModal: (p: { isOpen: boolean; onClose: () => void; onRoleCreated: () => void }) => (
    <div data-testid="create" data-open={String(p.isOpen)}>
      <button onClick={p.onClose}>create-close</button>
      <button onClick={p.onRoleCreated}>create-done</button>
    </div>
  ),
}));
vi.mock("@/components/pages/teams/EditPermissionsModal", () => ({
  EditPermissionsModal: (p: {
    isOpen: boolean; role: { name: string }; allPermissions: unknown[]; selectedPermissions: string[];
    onClose: () => void; onSave: (...a: unknown[]) => void;
  }) => (
    <div data-testid="perms" data-open={String(p.isOpen)} data-role={p.role.name}
      data-all={p.allPermissions.length} data-sel={p.selectedPermissions.join(",")}>
      <button onClick={p.onClose}>perms-close</button>
      <button onClick={() => p.onSave("r", ["x"])}>perms-save</button>
    </div>
  ),
}));

import { TeamsModals } from "./TeamsModals";

function setup(over: Partial<React.ComponentProps<typeof TeamsModals>> = {}) {
  const fns = {
    onAddMemberClose: vi.fn(), onCreateRoleClose: vi.fn(), onEditRoleClose: vi.fn(),
    onMemberAdded: vi.fn(), onRoleCreated: vi.fn(), onSavePermissions: vi.fn(),
  };
  render(
    <TeamsModals
      addMemberOpen={false}
      createRoleOpen={false}
      editRole={null}
      roles={[{ id: "1", name: "Staff" }]}
      permissions={[{ id: "p", name: "a:read", module: "a" }]}
      rolePermissions={["p"]}
      {...fns}
      {...over}
    />,
  );
  return fns;
}

describe("TeamsModals", () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(cleanup);

  it("renders add/create modals closed and no permissions modal without a role", () => {
    setup();
    expect(screen.getByTestId("add").dataset.open).toBe("false");
    expect(screen.getByTestId("create").dataset.open).toBe("false");
    expect(screen.queryByTestId("perms")).toBeNull();
  });

  it("opens add and create modals and wires callbacks", () => {
    const f = setup({ addMemberOpen: true, createRoleOpen: true });
    expect(screen.getByTestId("add").dataset.open).toBe("true");
    expect(screen.getByTestId("add").dataset.roles).toBe("1");
    expect(screen.getByTestId("create").dataset.open).toBe("true");
    fireEvent.click(screen.getByText("add-close"));
    fireEvent.click(screen.getByText("add-done"));
    fireEvent.click(screen.getByText("create-close"));
    fireEvent.click(screen.getByText("create-done"));
    expect(f.onAddMemberClose).toHaveBeenCalled();
    expect(f.onMemberAdded).toHaveBeenCalled();
    expect(f.onCreateRoleClose).toHaveBeenCalled();
    expect(f.onRoleCreated).toHaveBeenCalled();
  });

  it("mounts the permissions modal only when a role is being edited", () => {
    const f = setup({ editRole: { id: "9", name: "Manager" } });
    const el = screen.getByTestId("perms");
    expect(el.dataset.open).toBe("true");
    expect(el.dataset.role).toBe("Manager");
    expect(el.dataset.all).toBe("1");
    expect(el.dataset.sel).toBe("p");
    fireEvent.click(screen.getByText("perms-close"));
    fireEvent.click(screen.getByText("perms-save"));
    expect(f.onEditRoleClose).toHaveBeenCalled();
    expect(f.onSavePermissions).toHaveBeenCalledWith("r", ["x"]);
  });
});
