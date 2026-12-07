// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React from "react";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";

const h = vi.hoisted(() => ({
  apiFetch: vi.fn(),
  toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
  config: { MOCK_MODE: false },
}));

vi.mock("@/lib/api-fetch", () => ({ apiFetch: h.apiFetch }));
vi.mock("react-toastify", () => ({ toast: h.toast }));
vi.mock("@/configs/app.config", () => ({ APP_CONFIG: h.config }));
vi.mock("@/hooks/usePermission", () => ({ usePermission: () => true }));
vi.mock("@/components/ui/FilterDropdown", () => ({
  FilterDropdown: ({ options, value, onChange, label }: {
    options: { value: string; label: string }[];
    value: string;
    onChange: (v: string) => void;
    label: string;
  }) => (
    <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
      {options.map((o) => (
        <option key={o.value} value={o.value}>{o.label}</option>
      ))}
    </select>
  ),
}));

import { AddMemberModal } from "./AddMemberModal";

const roles = [
  { id: "r1", name: "Manager" },
  { id: "r2", name: "Staff" },
];

function setup(props: Partial<React.ComponentProps<typeof AddMemberModal>> = {}) {
  const onClose = vi.fn();
  const onMemberAdded = vi.fn();
  const utils = render(
    <AddMemberModal isOpen onClose={onClose} roles={roles} onMemberAdded={onMemberAdded} {...props} />,
  );
  return { onClose, onMemberAdded, ...utils };
}

function fill(first = "Jane", last = "Doe", email = "jane@example.com") {
  fireEvent.change(screen.getByPlaceholderText("First name"), { target: { value: first } });
  fireEvent.change(screen.getByPlaceholderText("Last name"), { target: { value: last } });
  fireEvent.change(screen.getByPlaceholderText("email@example.com"), { target: { value: email } });
}

const submit = (c: HTMLElement) => fireEvent.submit(c.querySelector("form")!);

describe("AddMemberModal", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.config.MOCK_MODE = false;
  });
  afterEach(cleanup);

  it("renders nothing when closed", () => {
    setup({ isOpen: false });
    expect(screen.queryByText("Add Member")).toBeNull();
  });

  it("warns and does not call the API when required fields are empty", () => {
    const { container, onClose, onMemberAdded } = setup();
    fill("Jane", "", "");
    submit(container);
    expect(h.toast.warning).toHaveBeenCalledWith("Please fill all required fields");
    expect(h.apiFetch).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    expect(onMemberAdded).not.toHaveBeenCalled();
  });

  it("invites staff with the selected role and resets the form", async () => {
    h.apiFetch.mockResolvedValue({ ok: true });
    const { container, onClose, onMemberAdded } = setup();
    fill();
    fireEvent.change(screen.getByLabelText("Select role"), { target: { value: "Staff" } });
    submit(container);
    await waitFor(() => expect(onMemberAdded).toHaveBeenCalledTimes(1));
    expect(h.apiFetch).toHaveBeenCalledWith("/auth/invite-staff", {
      method: "POST",
      body: JSON.stringify({ firstName: "Jane", lastName: "Doe", email: "jane@example.com", role: "Staff" }),
    });
    expect(h.toast.success).toHaveBeenCalledWith("Invitation sent to jane@example.com");
    expect(onClose).toHaveBeenCalledTimes(1);
    expect((screen.getByPlaceholderText("First name") as HTMLInputElement).value).toBe("");
    expect((screen.getByPlaceholderText("email@example.com") as HTMLInputElement).value).toBe("");
    expect((screen.getByLabelText("Select role") as HTMLSelectElement).value).toBe("Manager");
  });

  it("defaults role to the first role", async () => {
    h.apiFetch.mockResolvedValue({ ok: true });
    const { container, onMemberAdded } = setup();
    fill();
    submit(container);
    await waitFor(() => expect(onMemberAdded).toHaveBeenCalled());
    expect(JSON.parse(h.apiFetch.mock.calls[0][1].body).role).toBe("Manager");
  });

  it("sends an empty role when there are no roles", async () => {
    h.apiFetch.mockResolvedValue({ ok: true });
    const { container, onMemberAdded } = setup({ roles: [] });
    fill();
    submit(container);
    await waitFor(() => expect(onMemberAdded).toHaveBeenCalled());
    expect(JSON.parse(h.apiFetch.mock.calls[0][1].body).role).toBe("");
  });

  it("does not call the API in mock mode", async () => {
    h.config.MOCK_MODE = true;
    const { container, onMemberAdded } = setup();
    fill();
    submit(container);
    await waitFor(() => expect(onMemberAdded).toHaveBeenCalled());
    expect(h.apiFetch).not.toHaveBeenCalled();
    expect(h.toast.success).toHaveBeenCalledWith("Invitation sent to jane@example.com");
  });

  it("shows the server message on a failed invite and keeps the modal open", async () => {
    h.apiFetch.mockResolvedValue({ ok: false, json: async () => ({ message: "Email already invited" }) });
    const { container, onClose, onMemberAdded } = setup();
    fill();
    submit(container);
    await waitFor(() => expect(h.toast.error).toHaveBeenCalledWith("Email already invited"));
    expect(onClose).not.toHaveBeenCalled();
    expect(onMemberAdded).not.toHaveBeenCalled();
    expect((screen.getByPlaceholderText("First name") as HTMLInputElement).value).toBe("Jane");
  });

  it.each([
    ["non-JSON body", () => Promise.reject(new Error("bad json"))],
    ["null body", () => Promise.resolve(null)],
    ["object without message", () => Promise.resolve({ code: 1 })],
    ["non-string message", () => Promise.resolve({ message: ["a", "b"] })],
  ])("falls back to a generic error for %s", async (_n, json) => {
    h.apiFetch.mockResolvedValue({ ok: false, json });
    const { container } = setup();
    fill();
    submit(container);
    await waitFor(() => expect(h.toast.error).toHaveBeenCalledWith("Failed to add member"));
  });

  it("uses a generic error when a non-Error is thrown", async () => {
    h.apiFetch.mockRejectedValue("boom");
    const { container } = setup();
    fill();
    submit(container);
    await waitFor(() => expect(h.toast.error).toHaveBeenCalledWith("Failed to add member"));
  });

  it("reports an Error thrown by the network layer", async () => {
    h.apiFetch.mockRejectedValue(new Error("Network down"));
    const { container } = setup();
    fill();
    submit(container);
    await waitFor(() => expect(h.toast.error).toHaveBeenCalledWith("Network down"));
  });

  it("calls onClose from Cancel", () => {
    const { onClose } = setup();
    fireEvent.click(screen.getByText("Cancel"));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
