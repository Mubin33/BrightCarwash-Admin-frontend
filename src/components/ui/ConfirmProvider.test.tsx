// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import { act, cleanup, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { ConfirmProvider, useConfirm, type ConfirmFn } from "./ConfirmProvider";

// Button reads the permission store; the dialog buttons carry no permission.
vi.mock("@/hooks/usePermission", () => ({ usePermission: () => true }));

afterEach(cleanup);

function setup() {
  let confirm: ConfirmFn = () => Promise.resolve(false);
  function Grab() {
    confirm = useConfirm();
    return null;
  }
  render(
    <ConfirmProvider>
      <Grab />
    </ConfirmProvider>,
  );
  return (options: Parameters<ConfirmFn>[0]) => {
    let result!: Promise<boolean>;
    act(() => {
      result = confirm(options);
    });
    return result;
  };
}

describe("ConfirmProvider", () => {
  it("shows an in-app dialog and never calls window.confirm", async () => {
    const native = vi.spyOn(window, "confirm");
    const ask = setup();
    const answer = ask({ title: "Delete lead", message: "Are you sure you want to delete this lead?", confirmLabel: "Delete" });

    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(screen.getByText("Delete lead")).toBeTruthy();
    expect(screen.getByText("Are you sure you want to delete this lead?")).toBeTruthy();

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    });
    await expect(answer).resolves.toBe(true);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(native).not.toHaveBeenCalled();
    native.mockRestore();
  });

  it("resolves false on Cancel", async () => {
    const ask = setup();
    const answer = ask({ title: "Delete", message: "Sure?" });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    });
    await expect(answer).resolves.toBe(false);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("resolves false when the dialog is dismissed with Escape", async () => {
    const ask = setup();
    const answer = ask({ title: "Delete", message: "Sure?" });
    await act(async () => {
      fireEvent.keyDown(document, { key: "Escape" });
    });
    await expect(answer).resolves.toBe(false);
  });

  it("uses a neutral confirm button and custom labels for non-destructive actions", async () => {
    const ask = setup();
    const answer = ask({ title: "Launch", message: "Launch now?", tone: "default", confirmLabel: "Launch", cancelLabel: "Not yet" });
    expect(screen.getByRole("button", { name: "Not yet" })).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Launch" }));
    });
    await expect(answer).resolves.toBe(true);
  });

  it("cancels the earlier request when a second one opens", async () => {
    const ask = setup();
    const first = ask({ title: "One", message: "First?" });
    const second = ask({ title: "Two", message: "Second?" });
    await expect(first).resolves.toBe(false);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
    });
    await expect(second).resolves.toBe(true);
  });
});

describe("useConfirm without a provider", () => {
  it("declines, so nothing is ever deleted without an explicit yes", async () => {
    const { result } = renderHook(() => useConfirm());
    await expect(result.current({ title: "Delete", message: "Sure?" })).resolves.toBe(false);
  });
});
