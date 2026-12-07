// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React from "react";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";

vi.mock("@/hooks/usePermission", () => ({ usePermission: () => true }));

import { BlockMemberModal } from "./BlockMemberModal";
import type { TeamMember } from "@/types/team";

const member = (o: Partial<TeamMember> = {}): TeamMember => ({
  id: "1", name: "Jane Doe", username: "jane", email: "jane@example.com", avatar: null,
  status: 1, role: "Manager", roleId: "r", createdAt: "2024-01-01", ...o,
});

function setup(m: TeamMember | null, extra: Partial<React.ComponentProps<typeof BlockMemberModal>> = {}) {
  const onClose = vi.fn();
  const onConfirm = vi.fn().mockResolvedValue(undefined);
  const utils = render(
    <BlockMemberModal isOpen onClose={onClose} member={m} onConfirm={onConfirm} isLoading={false} {...extra} />,
  );
  return { onClose, onConfirm, ...utils };
}

describe("BlockMemberModal", () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(cleanup);

  it("renders nothing without a member", () => {
    const { container } = setup(null);
    expect(container.innerHTML).toBe("");
  });

  it("shows block wording for an active member and confirms", () => {
    const { onConfirm } = setup(member());
    expect(screen.getByText("Block Team Member")).toBeTruthy();
    expect(screen.getByText("Confirm member status restriction")).toBeTruthy();
    expect(screen.getByText("Active")).toBeTruthy();
    expect(screen.getByText("Jane Doe")).toBeTruthy();
    fireEvent.click(screen.getByText("Block Member"));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("shows unblock wording for a blocked member", () => {
    setup(member({ status: 0 }));
    expect(screen.getByText("Unblock Team Member")).toBeTruthy();
    expect(screen.getByText("Restore member access")).toBeTruthy();
    expect(screen.getByText("Blocked")).toBeTruthy();
    expect(screen.getByText("Unblock Member")).toBeTruthy();
  });

  it("uses first+last name when present, then name, username, fallback", () => {
    setup(member({ first_name: "Ann", last_name: "Lee" }));
    expect(screen.getByText("Ann Lee")).toBeTruthy();
    cleanup();
    setup(member({ name: null }));
    expect(screen.getByText("jane")).toBeTruthy();
    cleanup();
    setup(member({ name: null, username: null }));
    expect(screen.getByText("Team Member")).toBeTruthy();
  });

  it("falls back to the Staff style for unknown roles", () => {
    setup(member({ role: "Custom" }));
    expect(screen.getByText("Custom").className).toContain("8A5A00");
    cleanup();
    setup(member({ role: "Admin" }));
    expect(screen.getByText("Admin").className).toContain("FF4345");
  });

  it("closes via Cancel and via the header close button when not loading", () => {
    const { onClose } = setup(member());
    fireEvent.click(screen.getByText("Cancel"));
    fireEvent.click(screen.getByLabelText("Close modal"));
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("blocks dismissal while loading", () => {
    const { onClose } = setup(member(), { isLoading: true });
    fireEvent.click(screen.getByLabelText("Close modal"));
    expect(onClose).not.toHaveBeenCalled();
    expect((screen.getByText("Cancel") as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText("Blocking...")).toBeTruthy();
  });

  it("shows Unblocking... text while loading an unblock", () => {
    setup(member({ status: 0 }), { isLoading: true });
    expect(screen.getByText("Unblocking...")).toBeTruthy();
  });
});
