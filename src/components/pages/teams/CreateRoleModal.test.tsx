// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React from "react";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";

const h = vi.hoisted(() => ({
  apiFetch: vi.fn(),
  toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
  config: { MOCK_MODE: false },
  perm: vi.fn(),
}));

vi.mock("@/lib/api-fetch", () => ({ apiFetch: h.apiFetch }));
vi.mock("react-toastify", () => ({ toast: h.toast }));
vi.mock("@/configs/app.config", () => ({ APP_CONFIG: h.config }));
vi.mock("@/hooks/usePermission", () => ({ usePermission: (p: unknown) => h.perm(p) }));

import { CreateRoleModal } from "./CreateRoleModal";

function setup() {
  const onClose = vi.fn();
  const onRoleCreated = vi.fn();
  const utils = render(<CreateRoleModal isOpen onClose={onClose} onRoleCreated={onRoleCreated} />);
  return { onClose, onRoleCreated, ...utils };
}
const type = (v: string) =>
  fireEvent.change(screen.getByPlaceholderText("e.g. Marketing"), { target: { value: v } });
const submit = (c: HTMLElement) => fireEvent.submit(c.querySelector("form")!);

describe("CreateRoleModal", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.config.MOCK_MODE = false;
    h.perm.mockReturnValue(true);
  });
  afterEach(cleanup);

  it("creates a role via the API", async () => {
    h.apiFetch.mockResolvedValue({ ok: true });
    const { container, onClose, onRoleCreated } = setup();
    type("Night-Shift Lead");
    submit(container);
    await waitFor(() => expect(onRoleCreated).toHaveBeenCalledTimes(1));
    expect(h.apiFetch).toHaveBeenCalledWith("/admin/role", {
      method: "POST",
      body: JSON.stringify({ name: "Night-Shift Lead" }),
    });
    expect(h.toast.success).toHaveBeenCalledWith('Role "Night-Shift Lead" created');
    expect(onClose).toHaveBeenCalled();
    expect((screen.getByPlaceholderText("e.g. Marketing") as HTMLInputElement).value).toBe("");
  });

  it("creates without API in mock mode", async () => {
    h.config.MOCK_MODE = true;
    const { container, onRoleCreated } = setup();
    type("Marketing");
    submit(container);
    await waitFor(() => expect(onRoleCreated).toHaveBeenCalled());
    expect(h.apiFetch).not.toHaveBeenCalled();
  });

  it("denies creation without the role.create permission (no API call, no button)", () => {
    h.perm.mockReturnValue(false);
    const { container, onRoleCreated } = setup();
    expect(screen.queryByText("Create")).toBeNull();
    type("Marketing");
    submit(container);
    expect(h.apiFetch).not.toHaveBeenCalled();
    expect(h.toast.warning).not.toHaveBeenCalled();
    expect(onRoleCreated).not.toHaveBeenCalled();
  });

  it("rejects blank names", () => {
    const { container } = setup();
    type("   ");
    submit(container);
    expect(h.toast.warning).toHaveBeenCalledWith("Role name is required");
    expect(h.apiFetch).not.toHaveBeenCalled();
  });

  it.each(["Admin1", "Ops<script>", "a_b", "x;DROP"])("rejects invalid characters in %s", (name) => {
    const { container } = setup();
    type(name);
    submit(container);
    expect(h.toast.warning).toHaveBeenCalledWith(
      "Role name can only contain letters, spaces, and hyphens",
    );
    expect(h.apiFetch).not.toHaveBeenCalled();
  });

  it("shows an error when the API responds not ok", async () => {
    h.apiFetch.mockResolvedValue({ ok: false });
    const { container, onClose, onRoleCreated } = setup();
    type("Marketing");
    submit(container);
    await waitFor(() => expect(h.toast.error).toHaveBeenCalledWith("Failed to create role"));
    expect(onClose).not.toHaveBeenCalled();
    expect(onRoleCreated).not.toHaveBeenCalled();
  });

  it("shows an error when the request throws", async () => {
    h.apiFetch.mockRejectedValue(new Error("x"));
    const { container } = setup();
    type("Marketing");
    submit(container);
    await waitFor(() => expect(h.toast.error).toHaveBeenCalledWith("Failed to create role"));
  });

  it("Cancel calls onClose", () => {
    const { onClose } = setup();
    fireEvent.click(screen.getByText("Cancel"));
    expect(onClose).toHaveBeenCalled();
  });
});
