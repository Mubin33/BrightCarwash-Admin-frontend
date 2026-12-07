// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";

vi.mock("@/hooks/usePermission", () => ({ usePermission: () => true }));
vi.mock("@/components/ui/Icon", () => ({
  Icon: (p: { name: string; color?: string }) => <span data-testid="icon" data-name={p.name} data-color={p.color} />,
}));

import { PriorityDropdown } from "./PriorityDropdown";

const options = [
  { value: "LOW", label: "Low" },
  { value: "HIGH", label: "High" },
  { value: "CUSTOM", label: "Custom" },
];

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
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("PriorityDropdown", () => {
  it("shows the label of the current priority with its colour", () => {
    const { container } = render(<PriorityDropdown currentPriority="HIGH" options={options} onSelect={vi.fn()} />);
    expect(screen.getByText("High")).toBeTruthy();
    expect(trigger(container).style.color).toBe("rgb(179, 75, 0)");
  });

  it("falls back to the raw value and the LOW style for unknown priorities", () => {
    const { container } = render(<PriorityDropdown currentPriority="MYSTERY" options={options} onSelect={vi.fn()} />);
    expect(screen.getByText("MYSTERY")).toBeTruthy();
    expect(trigger(container).style.color).toBe("rgb(107, 109, 115)");
  });

  it("lists options with icons, highlights the selected one and reports a selection", () => {
    const onSelect = vi.fn();
    const { container } = render(<PriorityDropdown currentPriority="HIGH" options={options} onSelect={onSelect} />);
    fireEvent.click(trigger(container));
    const items = Array.from(portal()!.querySelectorAll("button"));
    expect(items.length).toBe(3);
    expect(items[1].className).toContain("bg-[#0098E8]");
    const icons = portal()!.querySelectorAll("[data-testid=icon]");
    expect(icons[0].getAttribute("data-name")).toBe("arrow-down");
    expect(icons[1].getAttribute("data-color")).toBe("#FFFFFF");
    expect(icons[1].getAttribute("data-name")).toBe("arrow-up");
    expect(icons[2].getAttribute("data-name")).toBe("arrow-down"); // unknown -> LOW
    expect(icons[0].getAttribute("data-color")).toBe("#777980");
    fireEvent.click(items[0]);
    expect(onSelect).toHaveBeenCalledWith("LOW");
    expect(portal()).toBeNull();
  });

  it("toggles and closes on outside click only", () => {
    const { container } = render(<PriorityDropdown currentPriority="LOW" options={options} onSelect={vi.fn()} />);
    fireEvent.click(document.body);
    fireEvent.click(trigger(container));
    fireEvent.click(portal()!);
    expect(portal()).not.toBeNull();
    fireEvent.click(document.body);
    expect(portal()).toBeNull();
    fireEvent.click(trigger(container));
    fireEvent.click(trigger(container));
    expect(portal()).toBeNull();
  });

  describe("positioning", () => {
    const open = (rect: Partial<DOMRect>) => {
      mockRect(rect);
      const { container } = render(<PriorityDropdown currentPriority="LOW" options={options} onSelect={vi.fn()} />);
      fireEvent.click(trigger(container));
      return portal()!.style;
    };
    // 3 options * 36 + 8 = 116
    it("opens below", () => {
      const s = open({ top: 100, bottom: 120, left: 50 });
      expect(s.top).toBe("122px");
      expect(s.maxHeight).toBe("116px");
      expect(s.left).toBe("50px");
    });
    it("flips above when cramped", () => {
      expect(open({ top: 700, bottom: 720, left: 50 }).top).toBe("582px");
    });
    it("clamps a flipped menu to the top padding", () => {
      expect(open({ top: 10, bottom: 760, left: 50 }).top).toBe("4px");
    });
    it("clamps a non-flipped menu into the viewport", () => {
      expect(open({ top: 0, bottom: 750, left: 50 }).top).toBe("648px");
    });
    it("clamps horizontally on both edges", () => {
      expect(open({ top: 100, bottom: 120, left: -30 }).left).toBe("4px");
      cleanup();
      expect(open({ top: 100, bottom: 120, left: 2000 }).left).toBe("880px");
    });
  });
});
