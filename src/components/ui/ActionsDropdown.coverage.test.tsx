// @vitest-environment jsdom
import { describe, it, test, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";

const perm = vi.hoisted(() => ({ allowed: new Set<string>(), usePermission: vi.fn() }));
vi.mock("@/hooks/usePermission", () => ({
  // Mirrors hasPermission: a list is allowed when any entry is.
  usePermission: (p: string | string[]) => {
    perm.usePermission(p);
    return Array.isArray(p) ? p.some((x) => perm.allowed.has(x)) : perm.allowed.has(p);
  },
}));

import { ActionsDropdown } from "./ActionsDropdown";

function mockRect(r: Partial<DOMRect>) {
  return vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({
    top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0, x: 0, y: 0, toJSON: () => ({}), ...r,
  } as DOMRect);
}
const portal = () => document.body.querySelector("div.shadow-lg") as HTMLElement | null;
const trigger = (c: HTMLElement) => c.querySelector("div.cursor-pointer") as HTMLElement;

beforeEach(() => {
  Object.defineProperty(window, "innerHeight", { value: 768, configurable: true, writable: true });
  Object.defineProperty(window, "innerWidth", { value: 1024, configurable: true, writable: true });
  perm.allowed = new Set();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const two = () => [
  { label: "Edit", onClick: vi.fn() },
  { label: "Delete", onClick: vi.fn(), variant: "danger" as const },
];

describe("ActionsDropdown", () => {
  it("exposes the trigger as a named button that opens with Enter or Space (A-33)", () => {
    const { container } = render(<ActionsDropdown items={two()} />);
    const btn = screen.getByRole("button", { name: "Actions" });
    expect(btn).toBe(trigger(container));
    expect(btn.getAttribute("aria-expanded")).toBe("false");
    fireEvent.keyDown(btn, { key: "Enter" });
    expect(btn.getAttribute("aria-expanded")).toBe("true");
    fireEvent.keyDown(btn, { key: " " });
    expect(btn.getAttribute("aria-expanded")).toBe("false");
    fireEvent.keyDown(btn, { key: "a" });
    expect(btn.getAttribute("aria-expanded")).toBe("false");
  });

  it("renders nothing for an empty item list", () => {
    const { container } = render(<ActionsDropdown items={[]} />);
    expect(container.innerHTML).toBe("");
  });

  it("opens the menu, runs the clicked action and closes", () => {
    const items = two();
    const { container } = render(<ActionsDropdown items={items} />);
    expect(portal()).toBeNull();
    fireEvent.click(trigger(container));
    expect(screen.getByText("Edit")).toBeTruthy();
    expect(screen.getByText("Delete").className).toContain("text-[#FF4345]");
    expect(screen.getByText("Edit").className).toContain("text-[#1B1B1B]");
    fireEvent.click(screen.getByText("Delete"));
    expect(items[1].onClick).toHaveBeenCalledTimes(1);
    expect(items[0].onClick).not.toHaveBeenCalled();
    expect(portal()).toBeNull();
  });

  it("does not run disabled actions and keeps the menu open", () => {
    const onClick = vi.fn();
    const { container } = render(<ActionsDropdown items={[{ label: "Archive", onClick, disabled: true }]} />);
    fireEvent.click(trigger(container));
    const item = screen.getByText("Archive");
    expect(item.className).toContain("cursor-not-allowed");
    fireEvent.click(item);
    expect(onClick).not.toHaveBeenCalled();
    expect(portal()).not.toBeNull();
  });

  it("toggles closed on a second trigger click", () => {
    const { container } = render(<ActionsDropdown items={two()} />);
    fireEvent.click(trigger(container));
    fireEvent.click(trigger(container));
    expect(portal()).toBeNull();
  });

  it("closes on a document click outside but not inside the trigger or the menu", () => {
    const { container } = render(<ActionsDropdown items={two()} />);
    fireEvent.click(document.body); // closed: no-op
    fireEvent.click(trigger(container));
    fireEvent.click(portal()!);
    expect(portal()).not.toBeNull();
    fireEvent.click(document.body);
    expect(portal()).toBeNull();
  });

  it("hides items the user lacks permission for and shows permitted ones", () => {
    perm.allowed.add("lead:update");
    const { container } = render(
      <ActionsDropdown
        items={[
          { label: "Edit", onClick: vi.fn(), permission: "lead:update" },
          { label: "Delete", onClick: vi.fn(), permission: "lead:delete" },
          { label: "View", onClick: vi.fn() },
        ]}
      />,
    );
    fireEvent.click(trigger(container));
    expect(screen.getByText("Edit")).toBeTruthy();
    expect(screen.getByText("View")).toBeTruthy();
    expect(screen.queryByText("Delete")).toBeNull();
    expect(perm.usePermission).toHaveBeenCalledWith("lead:delete");
  });

  // No trigger (and so no empty menu) when every item is permission-denied
  test("renders no trigger when the user may perform none of the actions", () => {
    const { container } = render(
      <ActionsDropdown items={[{ label: "Delete", onClick: vi.fn(), permission: "lead:delete" }]} />,
    );
    expect(container.innerHTML).toBe("");
  });

  test("renders the trigger when only permission-gated items exist and one is allowed", () => {
    perm.allowed = new Set(["lead:update"]);
    const { container } = render(
      <ActionsDropdown
        items={[
          { label: "Edit", onClick: vi.fn(), permission: "lead:update" },
          { label: "Delete", onClick: vi.fn(), permission: "lead:delete" },
        ]}
      />,
    );
    fireEvent.click(trigger(container));
    expect(screen.getByText("Edit")).toBeTruthy();
    expect(screen.queryByText("Delete")).toBeNull();
  });

  describe("positioning", () => {
    const open = (rect: Partial<DOMRect>) => {
      mockRect(rect);
      const { container } = render(<ActionsDropdown items={two()} />);
      fireEvent.click(trigger(container));
      return portal()!.style;
    };

    it("places the menu below, right-aligned to the trigger", () => {
      const s = open({ top: 100, bottom: 120, right: 500 });
      expect(s.top).toBe("124px");
      expect(s.left).toBe("340px");
      expect(s.width).toBe("160px");
      expect(s.maxHeight).toBe("96px");
      expect(s.position).toBe("fixed");
    });

    it("flips above when there is no room below", () => {
      expect(open({ top: 700, bottom: 720, right: 500 }).top).toBe("600px");
    });

    it("clamps a flipped menu to the top padding", () => {
      expect(open({ top: 10, bottom: 760, right: 500 }).top).toBe("8px");
    });

    it("clamps a non-flipped menu so it stays inside the viewport", () => {
      expect(open({ top: 0, bottom: 750, right: 500 }).top).toBe("664px");
    });

    it("clamps horizontally to both viewport edges", () => {
      expect(open({ top: 100, bottom: 120, right: 50 }).left).toBe("8px");
      cleanup();
      expect(open({ top: 100, bottom: 120, right: 2000 }).left).toBe("856px");
    });
  });
});
