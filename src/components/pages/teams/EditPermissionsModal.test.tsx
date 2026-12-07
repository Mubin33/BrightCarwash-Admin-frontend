// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React from "react";
import { render, screen, fireEvent, cleanup, act } from "@testing-library/react";

const h = vi.hoisted(() => ({ granted: new Set<string>() }));

vi.mock("@/hooks/usePermission", () => ({
  usePermission: (p: string) => h.granted.has(p),
}));

import { EditPermissionsModal } from "./EditPermissionsModal";
import { PERMISSIONS } from "@/lib/permissions";
import type { Permission, TeamRole } from "@/types/team";

const perms: Permission[] = [
  { id: "a", name: "lead:read", module: "lead" },
  { id: "b", name: "lead:create", module: "lead" },
  { id: "c", name: "lead:delete", module: "lead" },
  { id: "d", name: "user:read", module: "user" },
  { id: "e", name: "user:update", module: "user" },
  { id: "f", name: "misc:run", module: "misc" },
];
const role: TeamRole = { id: "role1", name: "Manager" };

function grantEdit() {
  h.granted = new Set([PERMISSIONS.role.update, PERMISSIONS.permission.read]);
}

type Props = React.ComponentProps<typeof EditPermissionsModal>;
function setup(over: Partial<Props> = {}) {
  const onClose = vi.fn();
  const onSave = vi.fn();
  const props: Props = {
    isOpen: true, onClose, role, allPermissions: perms, selectedPermissions: [], onSave, ...over,
  };
  const utils = render(<EditPermissionsModal {...props} />);
  const again = (p: Partial<Props>) => utils.rerender(<EditPermissionsModal {...props} {...p} />);
  return { ...utils, onClose, onSave, rerender: again };
}

/** returns the checkbox inside the label that contains the given text */
function box(text: string): HTMLInputElement {
  const label = screen.getByText(text).closest("label")!;
  return label.querySelector("input")!;
}
const permBox = (name: string) => box(name);
const moduleBoxes = () => screen.getAllByText("Module All").map((l) => l.closest("label")!.querySelector("input")!);

/** invoke the React onChange prop directly, bypassing the disabled attribute (defence-in-depth path) */
function callProp(el: Element, prop: string) {
  const key = Object.keys(el).find((k) => k.startsWith("__reactProps"))!;
  const props = (el as unknown as Record<string, Record<string, () => void>>)[key];
  act(() => props[prop]());
}

describe("EditPermissionsModal", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    grantEdit();
  });
  afterEach(cleanup);

  it("renders nothing when closed", () => {
    setup({ isOpen: false });
    expect(screen.queryByText("Select All Permissions")).toBeNull();
  });

  it("groups permissions by module and formats names", () => {
    setup();
    expect(screen.getByText("lead")).toBeTruthy();
    expect(screen.getByText("Lead:Read")).toBeTruthy();
    expect(screen.getByText("Misc:Run")).toBeTruthy();
    expect(screen.getAllByText("Module All")).toHaveLength(3);
    expect(screen.getByText("Edit Permissions — Manager")).toBeTruthy();
    expect(screen.getByText("Cancel")).toBeTruthy();
    expect(screen.getByText("Save")).toBeTruthy();
  });

  it("title is blank-safe when role is null", () => {
    setup({ role: null });
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("Edit Permissions — ");
  });

  it("selecting a non-read permission also selects the module's read permission", () => {
    setup();
    fireEvent.click(permBox("Lead:Delete"));
    expect(permBox("Lead:Delete").checked).toBe(true);
    expect(permBox("Lead:Read").checked).toBe(true);
    // read permission is now locked while another module permission is selected
    expect(permBox("Lead:Read").disabled).toBe(true);
    expect(permBox("User:Read").checked).toBe(false);
  });

  it("selecting a non-read permission in a module with no read permission works", () => {
    setup();
    fireEvent.click(permBox("Misc:Run"));
    expect(permBox("Misc:Run").checked).toBe(true);
    fireEvent.click(permBox("Misc:Run"));
    expect(permBox("Misc:Run").checked).toBe(false);
  });

  it("deselecting a non-read permission keeps read and unlocks it", () => {
    setup();
    fireEvent.click(permBox("Lead:Create"));
    fireEvent.click(permBox("Lead:Create"));
    expect(permBox("Lead:Create").checked).toBe(false);
    expect(permBox("Lead:Read").checked).toBe(true);
    expect(permBox("Lead:Read").disabled).toBe(false);
    fireEvent.click(permBox("Lead:Read"));
    expect(permBox("Lead:Read").checked).toBe(false);
    fireEvent.click(permBox("Lead:Read"));
    expect(permBox("Lead:Read").checked).toBe(true);
  });

  it("refuses to drop a read permission while another module permission is still selected", () => {
    setup({ selectedPermissions: ["a"] });
    // both clicks land before React re-renders, so the read checkbox is still enabled for the second one
    act(() => {
      permBox("Lead:Create").click();
      permBox("Lead:Read").click();
    });
    expect(permBox("Lead:Create").checked).toBe(true);
    expect(permBox("Lead:Read").checked).toBe(true);
  });

  it("module-all selects, indeterminate shows for partial, and clears", () => {
    setup();
    const [leadAll] = moduleBoxes();
    fireEvent.click(permBox("Lead:Create"));
    expect(leadAll.indeterminate).toBe(true);
    expect(leadAll.checked).toBe(false);
    fireEvent.click(leadAll);
    expect(leadAll.checked).toBe(true);
    expect(leadAll.indeterminate).toBe(false);
    expect(permBox("Lead:Delete").checked).toBe(true);
    fireEvent.click(leadAll);
    expect(permBox("Lead:Create").checked).toBe(false);
    expect(permBox("Lead:Read").checked).toBe(false);
  });

  it("select-all toggles every permission", () => {
    setup();
    const all = box("Select All Permissions");
    fireEvent.click(all);
    for (const n of ["Lead:Read", "Lead:Create", "User:Update", "Misc:Run"]) expect(permBox(n).checked).toBe(true);
    expect(all.checked).toBe(true);
    fireEvent.click(all);
    expect(all.checked).toBe(false);
    expect(permBox("Misc:Run").checked).toBe(false);
  });

  it("select-all is off when there are no permissions", () => {
    setup({ allPermissions: [] });
    expect(box("Select All Permissions").checked).toBe(false);
  });

  it("normalises newly provided selections by adding the module read permission", () => {
    const { rerender } = setup({ selectedPermissions: [] });
    rerender({ selectedPermissions: ["b", "f", "e"] });
    expect(permBox("Lead:Create").checked).toBe(true);
    expect(permBox("Lead:Read").checked).toBe(true);
    expect(permBox("User:Read").checked).toBe(true);
    expect(permBox("Misc:Run").checked).toBe(true);
    // same contents, different order => no reset of local edits
    fireEvent.click(permBox("Lead:Delete"));
    rerender({ selectedPermissions: ["e", "f", "b"] });
    expect(permBox("Lead:Delete").checked).toBe(true);
    // same length but different contents => reset
    rerender({ selectedPermissions: ["e", "f", "d"] });
    expect(permBox("Lead:Delete").checked).toBe(false);
  });

  it("saves ids and names then closes", () => {
    const { onSave, onClose } = setup();
    fireEvent.click(permBox("User:Update"));
    fireEvent.click(screen.getByText("Save"));
    expect(onSave).toHaveBeenCalledTimes(1);
    const [id, ids, name, names] = onSave.mock.calls[0];
    expect(id).toBe("role1");
    expect([...ids].sort()).toEqual(["d", "e"]);
    expect(name).toBe("Manager");
    expect([...names].sort()).toEqual(["user:read", "user:update"]);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("Save does nothing without a role", () => {
    const { onSave, onClose } = setup({ role: null });
    fireEvent.click(screen.getByText("Save"));
    expect(onSave).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("Cancel closes without saving", () => {
    const { onSave, onClose } = setup();
    fireEvent.click(screen.getByText("Cancel"));
    expect(onClose).toHaveBeenCalled();
    expect(onSave).not.toHaveBeenCalled();
  });

  describe("access control", () => {
    it("without role.update: view only, inputs disabled, no Save button", () => {
      h.granted = new Set([PERMISSIONS.permission.read]);
      const { onSave } = setup({ selectedPermissions: ["a"] });
      expect(screen.getByText("Edit Permissions — Manager (View Only)")).toBeTruthy();
      expect(screen.queryByText("Save")).toBeNull();
      expect(screen.getByText("Close")).toBeTruthy();
      expect(box("Select All Permissions").disabled).toBe(true);
      expect(permBox("Lead:Create").disabled).toBe(true);
      expect(moduleBoxes()[0].disabled).toBe(true);
      expect(onSave).not.toHaveBeenCalled();
    });

    it("without permission.read: also view only", () => {
      h.granted = new Set([PERMISSIONS.role.update]);
      setup();
      expect(screen.getByText(/\(View Only\)/)).toBeTruthy();
      expect(screen.queryByText("Save")).toBeNull();
    });

    it("with no grants at all: read-only", () => {
      h.granted = new Set();
      setup();
      expect(screen.getByText(/\(View Only\)/)).toBeTruthy();
    });

    it("read-only handlers refuse to change the selection even if invoked directly", () => {
      h.granted = new Set();
      setup({ selectedPermissions: ["a"] });
      callProp(box("Select All Permissions"), "onChange");
      callProp(moduleBoxes()[1], "onChange");
      callProp(permBox("Lead:Create"), "onChange");
      expect(permBox("Lead:Read").checked).toBe(true);
      expect(permBox("Lead:Create").checked).toBe(false);
      expect(permBox("User:Read").checked).toBe(false);
      expect(box("Select All Permissions").checked).toBe(false);
    });

    it("super admin role is protected: cannot be edited or saved", () => {
      const { onSave, onClose } = setup({ role: { id: "sa", name: "Super Admin" }, selectedPermissions: ["a"] });
      expect(screen.getByText("Edit Permissions — Super Admin (Protected Role)")).toBeTruthy();
      expect(permBox("Lead:Create").disabled).toBe(true);
      const save = screen.getByText("Save") as HTMLButtonElement;
      expect(save.disabled).toBe(true);
      expect(screen.getByText("Close")).toBeTruthy();
      callProp(save, "onClick");
      expect(onSave).not.toHaveBeenCalled();
      expect(onClose).not.toHaveBeenCalled();
    });

    it.each(["superuser", "Super_User", "SUPER-ADMIN"])("treats %s as a protected role", (name) => {
      setup({ role: { id: "x", name } });
      expect(screen.getByText(/\(Protected Role\)/)).toBeTruthy();
    });
  });
});
