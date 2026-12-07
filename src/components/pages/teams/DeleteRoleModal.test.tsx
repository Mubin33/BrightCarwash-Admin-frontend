// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React from "react";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";

vi.mock("@/hooks/usePermission", () => ({ usePermission: () => true }));

import { DeleteRoleModal } from "./DeleteRoleModal";

function setup(over: Partial<React.ComponentProps<typeof DeleteRoleModal>> = {}) {
  const onClose = vi.fn();
  const onConfirm = vi.fn().mockResolvedValue(undefined);
  const utils = render(
    <DeleteRoleModal
      isOpen
      onClose={onClose}
      role={{ id: "r1", name: "Manager" }}
      memberCount={0}
      onConfirm={onConfirm}
      isLoading={false}
      {...over}
    />,
  );
  return { onClose, onConfirm, ...utils };
}

describe("DeleteRoleModal", () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(cleanup);

  it("renders nothing without a role", () => {
    const { container } = setup({ role: null });
    expect(container.innerHTML).toBe("");
  });

  it("with no members shows no assigned-members warning and confirms", () => {
    const { onConfirm } = setup();
    expect(screen.queryByText("Notice regarding assigned members:")).toBeNull();
    expect(screen.getByText("0 members assigned")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Delete Role" }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("uses singular wording for one member", () => {
    setup({ memberCount: 1 });
    expect(screen.getByText("Notice regarding assigned members:")).toBeTruthy();
    expect(screen.getByText(/There is currently 1 member assigned to this role\./)).toBeTruthy();
    expect(screen.getByText("1 member assigned")).toBeTruthy();
  });

  it("uses plural wording for several members and unknown role colour", () => {
    setup({ memberCount: 3, role: { id: "x", name: "Custom" } });
    expect(screen.getByText(/There are currently 3 members assigned to this role\./)).toBeTruthy();
    expect(screen.getByText("3 members assigned")).toBeTruthy();
  });

  it("closes through Cancel and header close when idle", () => {
    const { onClose } = setup();
    fireEvent.click(screen.getByText("Cancel"));
    fireEvent.click(screen.getByLabelText("Close modal"));
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("cannot be dismissed while the deletion is loading", () => {
    const { onClose } = setup({ isLoading: true });
    fireEvent.click(screen.getByLabelText("Close modal"));
    expect(onClose).not.toHaveBeenCalled();
    expect((screen.getByText("Cancel") as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText("Deleting...")).toBeTruthy();
  });
});

describe("DeleteRoleModal contrast (#176)", () => {
  it("uses the muted token for the subtitle and the member count", () => {
    setup({ memberCount: 2 });
    expect(screen.getByText("2 members assigned").parentElement?.className).toContain("text-muted");
    expect(document.body.innerHTML).not.toContain("text-[#777980]");
  });
});
