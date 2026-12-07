// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";

vi.mock("@/hooks/usePermission", () => ({ usePermission: () => true }));

import { Modal } from "./Modal";

let rafCallbacks: Array<() => void> = [];

function makeVisible() {
  Object.defineProperty(HTMLElement.prototype, "offsetWidth", { configurable: true, get: () => 10 });
}
function makeInvisible() {
  delete (HTMLElement.prototype as unknown as Record<string, unknown>).offsetWidth;
}

beforeEach(() => {
  rafCallbacks = [];
  vi.stubGlobal("requestAnimationFrame", (cb: () => void) => {
    rafCallbacks.push(cb);
    return rafCallbacks.length;
  });
  vi.stubGlobal("cancelAnimationFrame", vi.fn());
});
afterEach(() => {
  cleanup();
  makeInvisible();
  vi.unstubAllGlobals();
  document.body.style.overflow = "";
});

const flushRaf = () => {
  const cbs = rafCallbacks;
  rafCallbacks = [];
  cbs.forEach((c) => c());
};

describe("Modal", () => {
  it("renders nothing when closed", () => {
    const { container } = render(<Modal isOpen={false} onClose={vi.fn()} title="T"><p>c</p></Modal>);
    expect(container.innerHTML).toBe("");
    expect(document.body.style.overflow).toBe("");
  });

  it("renders an accessible dialog with title, body and size/glass classes", () => {
    render(
      <Modal isOpen onClose={vi.fn()} title="Hello" size="lg" glass bodyClassName="bb"><p>content</p></Modal>,
    );
    const dialog = screen.getByRole("dialog");
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    expect(dialog.getAttribute("aria-labelledby")).toBe(screen.getByText("Hello").id);
    expect(dialog.className).toContain("max-w-2xl");
    expect(dialog.className).toContain("adm-glass-card");
    expect(screen.getByText("content").parentElement!.className).toContain("bb");
    expect(document.body.style.overflow).toBe("hidden");
  });

  it("uses default size md, solid background and omits aria-labelledby without title", () => {
    render(<Modal isOpen onClose={vi.fn()} title=""><p>c</p></Modal>);
    const dialog = screen.getByRole("dialog");
    expect(dialog.className).toContain("max-w-lg");
    expect(dialog.className).toContain("bg-white");
    expect(dialog.getAttribute("aria-labelledby")).toBeNull();
  });

  it("closes on Escape, on backdrop click and on the close button", () => {
    const onClose = vi.fn();
    const { container } = render(<Modal isOpen onClose={onClose} title="T"><p>c</p></Modal>);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.click(container.querySelector(".adm-modal-overlay")!);
    expect(onClose).toHaveBeenCalledTimes(2);
    fireEvent.click(screen.getByLabelText("Close modal"));
    expect(onClose).toHaveBeenCalledTimes(3);
  });

  it("ignores unrelated keys", () => {
    const onClose = vi.fn();
    render(<Modal isOpen onClose={onClose} title="T"><p>c</p></Modal>);
    fireEvent.keyDown(document, { key: "a" });
    expect(onClose).not.toHaveBeenCalled();
  });

  it("keeps focus on the dialog when Tab is pressed and nothing is focusable", () => {
    render(<Modal isOpen onClose={vi.fn()} title="T"><p>c</p></Modal>);
    const dialog = screen.getByRole("dialog");
    const ev = new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true });
    document.dispatchEvent(ev);
    expect(ev.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(dialog);
  });

  it("traps Tab/Shift+Tab inside the dialog", () => {
    makeVisible();
    render(
      <Modal isOpen onClose={vi.fn()} title="T">
        <input aria-label="first" />
        <button>last</button>
      </Modal>,
    );
    const close = screen.getByLabelText("Close modal");
    const last = screen.getByText("last");
    const dialog = screen.getByRole("dialog");
    const press = (shiftKey: boolean) => {
      const ev = new KeyboardEvent("keydown", { key: "Tab", shiftKey, bubbles: true, cancelable: true });
      document.dispatchEvent(ev);
      return ev;
    };

    // forward from last wraps to first (close button)
    last.focus();
    expect(press(false).defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(close);

    // forward from the middle is left to the browser
    screen.getByLabelText("first").focus();
    expect(press(false).defaultPrevented).toBe(false);

    // shift from first wraps to last
    close.focus();
    expect(press(true).defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(last);

    // shift from the dialog itself wraps to last
    dialog.focus();
    expect(press(true).defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(last);

    // shift from a middle element is left alone
    screen.getByLabelText("first").focus();
    expect(press(true).defaultPrevented).toBe(false);

    // focus outside the dialog is pulled back in
    const outside = document.createElement("button");
    document.body.appendChild(outside);
    outside.focus();
    expect(press(false).defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(close);
    outside.focus();
    expect(press(true).defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(last);
    outside.remove();
  });

  it("moves initial focus to the first input", () => {
    makeVisible();
    render(
      <Modal isOpen onClose={vi.fn()} title="T">
        <button>b</button>
        <input aria-label="field" />
      </Modal>,
    );
    flushRaf();
    expect(document.activeElement).toBe(screen.getByLabelText("field"));
  });

  it("moves initial focus to the first focusable when there is no input", () => {
    makeVisible();
    render(<Modal isOpen onClose={vi.fn()} title="T"><button>b</button></Modal>);
    flushRaf();
    expect(document.activeElement).toBe(screen.getByLabelText("Close modal"));
  });

  it("focuses the dialog when nothing is focusable", () => {
    render(<Modal isOpen onClose={vi.fn()} title="T"><p>c</p></Modal>);
    flushRaf();
    expect(document.activeElement).toBe(screen.getByRole("dialog"));
  });

  it("does not steal focus from a child that already has it", () => {
    makeVisible();
    render(
      <Modal isOpen onClose={vi.fn()} title="T">
        <input aria-label="auto" autoFocus />
      </Modal>,
    );
    expect(document.activeElement).toBe(screen.getByLabelText("auto"));
    flushRaf();
    expect(document.activeElement).toBe(screen.getByLabelText("auto"));
  });

  it("handles the animation frame firing after unmount", () => {
    const { unmount } = render(<Modal isOpen onClose={vi.fn()} title="T"><p>c</p></Modal>);
    const pending = [...rafCallbacks];
    unmount();
    expect(() => pending.forEach((c) => c())).not.toThrow();
  });

  it("restores focus to the opener and the body scroll when closed", () => {
    const opener = document.createElement("button");
    document.body.appendChild(opener);
    opener.focus();
    const { rerender } = render(<Modal isOpen onClose={vi.fn()} title="T"><p>c</p></Modal>);
    expect(document.body.style.overflow).toBe("hidden");
    screen.getByRole("dialog").focus();
    rerender(<Modal isOpen={false} onClose={vi.fn()} title="T"><p>c</p></Modal>);
    expect(document.body.style.overflow).toBe("");
    expect(document.activeElement).toBe(opener);
    opener.remove();
  });

  it("does not try to refocus an opener that left the DOM", () => {
    const opener = document.createElement("button");
    document.body.appendChild(opener);
    opener.focus();
    const spy = vi.spyOn(opener, "focus");
    const { unmount } = render(<Modal isOpen onClose={vi.fn()} title="T"><p>c</p></Modal>);
    spy.mockClear();
    opener.remove();
    unmount();
    expect(spy).not.toHaveBeenCalled();
  });
});
