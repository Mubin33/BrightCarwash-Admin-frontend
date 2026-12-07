// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React from "react";
import { render, screen, fireEvent, cleanup, act } from "@testing-library/react";

const h = vi.hoisted(() => ({ granted: new Set<string>(), prefetch: vi.fn() }));

vi.mock("@/hooks/usePermission", () => ({
  usePermission: (p: string) => h.granted.has(p),
}));
vi.mock("@/components/ui/Icon", () => ({ Icon: ({ name }: { name: string }) => <i data-icon={name} /> }));
vi.mock("@/services/team.api", () => ({
  useLazyGetRoleByIdQuery: () => [h.prefetch],
}));

import { TeamsRolesSection } from "./TeamsRolesSection";
import { PERMISSIONS } from "@/lib/permissions";
import type { TeamMember, TeamRole } from "@/types/team";

const member = (id: string, role: string): TeamMember => ({
  id, name: id, username: null, email: `${id}@example.com`, avatar: null,
  status: 1, role, roleId: role, createdAt: "2024-01-01",
});

const roles: TeamRole[] = [
  { id: "1", name: "Admin" },
  { id: "2", name: "Manager" },
  { id: "3", name: "Custom Role" },
  { id: "4", name: "Super Admin" },
];

function grantAll() {
  h.granted = new Set([
    PERMISSIONS.role.read, PERMISSIONS.role.create, PERMISSIONS.role.update,
    PERMISSIONS.role.delete, PERMISSIONS.permission.read,
  ]);
}

type Props = React.ComponentProps<typeof TeamsRolesSection>;
function setup(over: Partial<Props> = {}) {
  const fns = { onEditPermissions: vi.fn(), onCreateRole: vi.fn(), onDeleteRole: vi.fn() };
  const utils = render(
    <TeamsRolesSection
      roles={roles}
      members={[member("a", "Admin"), member("b", "Admin"), member("c", "Manager")]}
      {...fns}
      {...over}
    />,
  );
  return { ...fns, ...utils };
}

function callProp(el: Element, prop: string) {
  const key = Object.keys(el).find((k) => k.startsWith("__reactProps"))!;
  const props = (el as unknown as Record<string, Record<string, () => void>>)[key];
  act(() => props[prop]());
}

describe("TeamsRolesSection", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    grantAll();
  });
  afterEach(cleanup);

  it("renders nothing without role.read", () => {
    h.granted = new Set([PERMISSIONS.role.create, PERMISSIONS.role.update, PERMISSIONS.role.delete]);
    const { container } = setup();
    expect(container.innerHTML).toBe("");
  });

  it("lists roles with member counts using singular/plural", () => {
    setup();
    expect(screen.getByText("Roles & Permissions")).toBeTruthy();
    expect(screen.getByText("2 members")).toBeTruthy();
    expect(screen.getByText("1 member")).toBeTruthy();
    expect(screen.getAllByText("0 members").length).toBe(2);
    expect(screen.getByText("Custom Role")).toBeTruthy();
  });

  it("super admin row has no edit/delete actions", () => {
    setup();
    // 3 editable roles => 3 edit + 3 delete buttons; Super Admin has none
    expect(screen.getAllByTitle("Edit Permissions")).toHaveLength(3);
    expect(screen.getAllByTitle("Delete Role")).toHaveLength(3);
  });

  it("treats superuser spelling as super admin too", () => {
    setup({ roles: [{ id: "9", name: "super_user" }] });
    expect(screen.queryByTitle("Edit Permissions")).toBeNull();
    expect(screen.queryByTitle("Delete Role")).toBeNull();
  });

  it("Create Role button calls onCreateRole when permitted and is hidden otherwise", () => {
    const f = setup();
    fireEvent.click(screen.getByText(/Create Role/));
    expect(f.onCreateRole).toHaveBeenCalledTimes(1);
    cleanup();
    h.granted.delete(PERMISSIONS.role.create);
    setup();
    expect(screen.queryByText(/Create Role/)).toBeNull();
  });

  it("edit permissions and delete call their handlers with the role", () => {
    const f = setup();
    fireEvent.click(screen.getAllByTitle("Edit Permissions")[1]);
    expect(f.onEditPermissions).toHaveBeenCalledWith(roles[1]);
    fireEvent.click(screen.getAllByTitle("Delete Role")[2]);
    expect(f.onDeleteRole).toHaveBeenCalledWith(roles[2]);
  });

  it("hovering the edit button prefetches the role by name", () => {
    setup();
    fireEvent.mouseEnter(screen.getAllByTitle("Edit Permissions")[0]);
    expect(h.prefetch).toHaveBeenCalledWith("Admin");
  });

  it("without permission.read the edit button is disabled and its handlers refuse to act", () => {
    h.granted.delete(PERMISSIONS.permission.read);
    const f = setup();
    const btn = screen.getAllByTitle("Permission to edit is disabled")[0] as HTMLButtonElement;
    expect(btn.disabled).toBe(true);
    callProp(btn, "onClick");
    callProp(btn, "onMouseEnter");
    expect(f.onEditPermissions).not.toHaveBeenCalled();
    expect(h.prefetch).not.toHaveBeenCalled();
  });

  it("without role.update the edit button is disabled too", () => {
    h.granted.delete(PERMISSIONS.role.update);
    setup();
    expect((screen.getAllByTitle("Permission to edit is disabled")[0] as HTMLButtonElement).disabled).toBe(true);
  });

  it("delete is hidden without role.delete", () => {
    h.granted.delete(PERMISSIONS.role.delete);
    setup();
    expect(screen.queryByTitle("Delete Role")).toBeNull();
    expect(screen.getAllByTitle("Edit Permissions").length).toBe(3);
  });

  it("hides the action column when the user has no mutating permissions", () => {
    h.granted = new Set([PERMISSIONS.role.read]);
    setup();
    expect(screen.queryByText("Action")).toBeNull();
    expect(screen.queryByTitle("Edit Permissions")).toBeNull();
    expect(screen.queryByText(/Create Role/)).toBeNull();
  });

  it("shows the action column with only role.update", () => {
    h.granted = new Set([PERMISSIONS.role.read, PERMISSIONS.role.update]);
    setup();
    expect(screen.getByText("Action")).toBeTruthy();
  });

  it("shows an empty state with the right colspan", () => {
    setup({ roles: [] });
    const cell = screen.getByText("No roles found.");
    expect(cell.getAttribute("colspan")).toBe("3");
    // No records: the pagination bar is hidden (UAT 6 Nov, bugs 2 and 8).
    expect(screen.queryByText("Page 1 of 1")).toBeNull();
    cleanup();
    h.granted = new Set([PERMISSIONS.role.read]);
    setup({ roles: [] });
    expect(screen.getByText("No roles found.").getAttribute("colspan")).toBe("2");
  });

  it("paginates five roles per page", () => {
    const many = Array.from({ length: 7 }, (_, i) => ({ id: `r${i}`, name: `Role ${String.fromCharCode(65 + i)}` }));
    setup({ roles: many });
    expect(screen.getByText("Page 1 of 2")).toBeTruthy();
    expect(screen.getByText("Role E")).toBeTruthy();
    expect(screen.queryByText("Role F")).toBeNull();
    fireEvent.click(screen.getByText("2"));
    expect(screen.getByText("Role F")).toBeTruthy();
    expect(screen.queryByText("Role A")).toBeNull();
  });
});
