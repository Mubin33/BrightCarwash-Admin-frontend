// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React from "react";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";

vi.mock("@/hooks/usePermission", () => ({ usePermission: () => true }));

import { TeamsActionConfirm } from "./TeamsActionConfirm";
import type { TeamMember } from "@/types/team";

const member = (o: Partial<TeamMember> = {}): TeamMember => ({
  id: "m1", name: "Jane Doe", username: "jane", email: "jane@example.com", avatar: null,
  status: 1, role: "Staff", roleId: "3", createdAt: "2024-01-01", ...o,
});

function setup(over: Partial<React.ComponentProps<typeof TeamsActionConfirm>> = {}) {
  const onClose = vi.fn();
  const onConfirm = vi.fn().mockResolvedValue(undefined);
  const utils = render(
    <TeamsActionConfirm
      isOpen
      onClose={onClose}
      actionType="block"
      member={member()}
      onConfirm={onConfirm}
      {...over}
    />,
  );
  return { onClose, onConfirm, ...utils };
}

describe("TeamsActionConfirm", () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(cleanup);

  it("renders nothing without a member", () => {
    const { container } = setup({ member: null });
    expect(container.innerHTML).toBe("");
  });

  it.each([
    ["revoke", "Revoke Invitation", "Revoke Invite", /revoke the invitation for/],
    ["block", "Block Member", "Block Member", /want to block/],
    ["unblock", "Unblock Member", "Unblock Member", /want to unblock/],
    ["reset_2fa", "Reset Two-Factor Authentication", "Reset 2FA", /reset the authenticator for/],
    ["custom", "Confirm Action", "Confirm", /proceed with this action/],
  ] as const)("%s shows its own copy", (type, title, confirm, desc) => {
    setup({ actionType: type });
    expect(screen.getAllByText(title).length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: confirm })).toBeTruthy();
    expect(screen.getByText(desc)).toBeTruthy();
  });

  it("confirm calls onConfirm with the member then closes", async () => {
    const { onConfirm, onClose } = setup({ actionType: "revoke" });
    fireEvent.click(screen.getByRole("button", { name: "Revoke Invite" }));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    // Only reset_2fa passes an extra argument
    expect(onConfirm).toHaveBeenCalledWith(expect.objectContaining({ id: "m1" }), undefined);
  });

  it("does not close and logs when onConfirm rejects", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const onConfirm = vi.fn().mockRejectedValue(new Error("nope"));
    const { onClose } = setup({ onConfirm });
    fireEvent.click(screen.getByRole("button", { name: "Block Member" }));
    await waitFor(() => expect(err).toHaveBeenCalled());
    expect(onClose).not.toHaveBeenCalled();
    // The thrown message is shown in the dialog
    expect((await screen.findByRole("alert")).textContent).toBe("nope");
    // internal loading resets so the button is usable again
    await waitFor(() =>
      expect((screen.getByRole("button", { name: "Block Member" }) as HTMLButtonElement).disabled).toBe(false),
    );
    err.mockRestore();
  });

  it.each([
    ["a non-Error value", "boom"],
    ["an Error without a message", new Error("")],
  ])("shows a generic message when onConfirm rejects with %s", async (_label, reason) => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const onConfirm = vi.fn().mockRejectedValue(reason);
    const { onClose } = setup({ onConfirm });
    fireEvent.click(screen.getByRole("button", { name: "Block Member" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Action failed. Please try again.");
    expect(onClose).not.toHaveBeenCalled();
    err.mockRestore();
  });

  it("shows internal loading text while the confirm is pending", async () => {
    let resolve!: () => void;
    const onConfirm = vi.fn(() => new Promise<void>((r) => (resolve = r)));
    setup({ onConfirm });
    fireEvent.click(screen.getByRole("button", { name: "Block Member" }));
    await waitFor(() => expect(screen.getByText("Blocking...")).toBeTruthy());
    resolve();
    await waitFor(() => expect(screen.queryByText("Blocking...")).toBeNull());
  });

  it("an explicit isLoading prop wins, disables Cancel and blocks dismissal", () => {
    const { onClose } = setup({ isLoading: true });
    expect((screen.getByText("Cancel") as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByLabelText("Close modal"));
    expect(onClose).not.toHaveBeenCalled();
  });

  it("can be dismissed when idle (Cancel and header close)", () => {
    const { onClose } = setup();
    fireEvent.click(screen.getByText("Cancel"));
    fireEvent.click(screen.getByLabelText("Close modal"));
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("honours all overrides", () => {
    setup({
      title: "T!", subtitle: "S!", description: "D!", noticeTitle: "NT!", noticeDescription: "ND!",
      confirmText: "Go", loadingText: "Going", confirmVariant: "primary", confirmButtonClassName: "custom-cls",
      icon: <span data-testid="icon">i</span>, iconBgClassName: "bg-custom",
    });
    for (const t of ["T!", "S!", "D!", "NT!", "ND!"]) expect(screen.getByText(t)).toBeTruthy();
    const go = screen.getByRole("button", { name: "Go" });
    expect(go.className).toContain("custom-cls");
    expect(screen.getByTestId("icon").parentElement!.className).toContain("bg-custom");
  });

  it("describes the member by first+last, name, username, email or a generic label", () => {
    setup({ member: member({ first_name: "Ann", last_name: "Lee" }) });
    expect(screen.getByText(/"Ann Lee"/)).toBeTruthy();
    cleanup();
    setup({ member: member({ name: null }) });
    expect(screen.getByText(/"jane"/)).toBeTruthy();
    cleanup();
    setup({ member: member({ name: null, username: null }) });
    expect(screen.getByText(/"jane@example.com"/)).toBeTruthy();
    cleanup();
    setup({ member: member({ name: null, username: null, email: "" }) });
    expect(screen.getByText(/"this member"/)).toBeTruthy();
  });

  it("only reset_2fa asks for the admin's own code", () => {
    setup({ actionType: "block" });
    expect(screen.queryByLabelText("Your authenticator or recovery code")).toBeNull();
  });

  describe("reset_2fa with the admin's own authenticator code (backend #118)", () => {
    const codeInput = () => screen.getByLabelText("Your authenticator or recovery code") as HTMLInputElement;
    const resetButton = () => screen.getByRole("button", { name: "Reset 2FA" });

    it("renders a labelled one-time-code input and the new notice copy", () => {
      setup({ actionType: "reset_2fa" });
      const input = codeInput();
      expect(input.getAttribute("autocomplete")).toBe("one-time-code");
      expect(input.getAttribute("maxlength")).toBe("32");
      expect(input.getAttribute("aria-invalid")).toBe("false");
      expect(input.hasAttribute("aria-describedby")).toBe(false);
      expect(screen.getByText(/removes the member's authenticator and recovery codes and signs them out/)).toBeTruthy();
    });

    it.each(["", "   "])("requires a code (%j) before calling onConfirm", async (value) => {
      const { onConfirm, onClose } = setup({ actionType: "reset_2fa" });
      fireEvent.change(codeInput(), { target: { value } });
      fireEvent.click(resetButton());

      const alert = await screen.findByRole("alert");
      expect(alert.textContent).toBe("Enter your authenticator code or a recovery code.");
      expect(onConfirm).not.toHaveBeenCalled();
      expect(onClose).not.toHaveBeenCalled();
      expect(codeInput().getAttribute("aria-invalid")).toBe("true");
      expect(codeInput().getAttribute("aria-describedby")).toBe(alert.id);
    });

    it("passes the trimmed code to onConfirm, then resets and closes", async () => {
      const { onConfirm, onClose } = setup({ actionType: "reset_2fa" });
      fireEvent.change(codeInput(), { target: { value: " 123456 " } });
      fireEvent.click(resetButton());

      await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
      expect(onConfirm).toHaveBeenCalledWith(expect.objectContaining({ id: "m1" }), { mfaCode: "123456" });
      expect(codeInput().value).toBe("");
    });

    it("submits on Enter and ignores other keys", async () => {
      const { onConfirm, onClose } = setup({ actionType: "reset_2fa" });
      fireEvent.change(codeInput(), { target: { value: "654321" } });
      fireEvent.keyDown(codeInput(), { key: "a" });
      expect(onConfirm).not.toHaveBeenCalled();

      fireEvent.keyDown(codeInput(), { key: "Enter" });
      await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
      expect(onConfirm).toHaveBeenCalledWith(expect.objectContaining({ id: "m1" }), { mfaCode: "654321" });
    });

    it("keeps the dialog open on a thrown error, shows it, clears the code and lets the admin retry", async () => {
      const err = vi.spyOn(console, "error").mockImplementation(() => {});
      const onConfirm = vi
        .fn()
        .mockRejectedValueOnce(new Error("Invalid code. Check your authenticator app and try again."))
        .mockResolvedValueOnce(undefined);
      const { onClose } = setup({ actionType: "reset_2fa", onConfirm });

      fireEvent.change(codeInput(), { target: { value: "000000" } });
      fireEvent.click(resetButton());

      expect((await screen.findByRole("alert")).textContent).toBe(
        "Invalid code. Check your authenticator app and try again.",
      );
      expect(onClose).not.toHaveBeenCalled();
      await waitFor(() => expect(codeInput().disabled).toBe(false));
      expect(codeInput().value).toBe("");

      // Typing again clears the error
      fireEvent.change(codeInput(), { target: { value: "111111" } });
      expect(screen.queryByRole("alert")).toBeNull();
      expect(codeInput().getAttribute("aria-invalid")).toBe("false");

      fireEvent.click(resetButton());
      await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
      expect(onConfirm).toHaveBeenLastCalledWith(expect.objectContaining({ id: "m1" }), { mfaCode: "111111" });
      err.mockRestore();
    });

    it("disables the input while the reset is pending", async () => {
      let resolve!: () => void;
      const onConfirm = vi.fn(() => new Promise<void>((r) => (resolve = r)));
      setup({ actionType: "reset_2fa", onConfirm });
      fireEvent.change(codeInput(), { target: { value: "123456" } });
      fireEvent.click(resetButton());

      await waitFor(() => expect(codeInput().disabled).toBe(true));
      resolve();
      await waitFor(() => expect(codeInput().disabled).toBe(false));
    });

    it("Cancel and the header close clear the code and the error", async () => {
      const { onClose } = setup({ actionType: "reset_2fa" });
      fireEvent.change(codeInput(), { target: { value: "  " } });
      fireEvent.click(resetButton());
      await screen.findByRole("alert");
      fireEvent.change(codeInput(), { target: { value: "99" } });

      fireEvent.click(screen.getByText("Cancel"));
      expect(onClose).toHaveBeenCalledTimes(1);
      expect(codeInput().value).toBe("");

      fireEvent.change(codeInput(), { target: { value: "" } });
      fireEvent.click(resetButton());
      await screen.findByRole("alert");
      fireEvent.click(screen.getByLabelText("Close modal"));
      expect(onClose).toHaveBeenCalledTimes(2);
      expect(screen.queryByRole("alert")).toBeNull();
    });
  });
});
