// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React from "react";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";

const h = vi.hoisted(() => ({
  toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
  unwrap: vi.fn(),
  update: vi.fn(),
  loading: false,
}));

vi.mock("react-toastify", () => ({ toast: h.toast }));
vi.mock("@/hooks/usePermission", () => ({ usePermission: () => true }));
vi.mock("@/services/team.api", () => ({
  useUpdateMemberRoleMutation: () => [h.update, { isLoading: h.loading }],
}));
vi.mock("@/components/ui/FilterDropdown", () => ({
  FilterDropdown: ({ options, value, onChange, label }: {
    options: { value: string; label: string }[];
    value: string;
    onChange: (v: string) => void;
    label: string;
  }) => (
    <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">--</option>
      {options.map((o) => (
        <option key={o.value} value={o.value}>{o.label}</option>
      ))}
    </select>
  ),
}));

import { EditMemberRoleModal } from "./EditMemberRoleModal";
import type { TeamMember } from "@/types/team";

const member = (o: Partial<TeamMember> = {}): TeamMember => ({
  id: "m1", name: "Jane Doe", username: null, email: "jane@example.com", avatar: null,
  status: 1, role: "Staff", roleId: "r2", createdAt: "2024-01-01", ...o,
});
const roles = [
  { id: "r1", name: "Manager" },
  { id: "r2", name: "Staff" },
];

function setup(m: TeamMember | null = member()) {
  const onClose = vi.fn();
  const utils = render(<EditMemberRoleModal isOpen onClose={onClose} member={m} roles={roles} />);
  return { onClose, ...utils };
}

describe("EditMemberRoleModal", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.loading = false;
    h.unwrap.mockResolvedValue({});
    h.update.mockReturnValue({ unwrap: h.unwrap });
  });
  afterEach(cleanup);

  it("shows member name in title and current role preselected", () => {
    setup();
    expect(screen.getByText("Edit Role — Jane Doe")).toBeTruthy();
    expect((screen.getByLabelText("Select role") as HTMLSelectElement).value).toBe("Staff");
  });

  it("title falls back to email, then empty", () => {
    setup(member({ name: null }));
    expect(screen.getByText("Edit Role — jane@example.com")).toBeTruthy();
    cleanup();
    setup(null);
    expect(screen.getByRole("heading").textContent?.trim()).toBe("Edit Role —");
  });

  it("saves the newly selected role", async () => {
    const { onClose } = setup();
    fireEvent.change(screen.getByLabelText("Select role"), { target: { value: "Manager" } });
    fireEvent.click(screen.getByText("Save"));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(h.update).toHaveBeenCalledWith({ id: "m1", roleNames: ["Manager"] });
    expect(h.toast.success).toHaveBeenCalledWith("Role updated to Manager");
  });

  it("shows an error and stays open when the update fails", async () => {
    h.unwrap.mockRejectedValue(new Error("403"));
    const { onClose } = setup();
    fireEvent.click(screen.getByText("Save"));
    await waitFor(() => expect(h.toast.error).toHaveBeenCalledWith("Failed to update role"));
    expect(onClose).not.toHaveBeenCalled();
  });

  it("does nothing when no member is selected", () => {
    setup(null);
    fireEvent.click(screen.getByText("Save"));
    expect(h.update).not.toHaveBeenCalled();
  });

  it("does nothing when no role is selected", () => {
    setup();
    fireEvent.change(screen.getByLabelText("Select role"), { target: { value: "" } });
    fireEvent.click(screen.getByText("Save"));
    expect(h.update).not.toHaveBeenCalled();
    expect(h.toast.success).not.toHaveBeenCalled();
  });

  it("shows loading text and Cancel closes", () => {
    h.loading = true;
    const { onClose } = setup();
    expect(screen.getByText("Saving…")).toBeTruthy();
    fireEvent.click(screen.getByText("Cancel"));
    expect(onClose).toHaveBeenCalled();
  });
});
