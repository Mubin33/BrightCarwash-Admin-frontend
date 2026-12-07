// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";

vi.mock("@/hooks/usePermission", () => ({ usePermission: () => true }));

import { DepositDropdown, DEPOSIT_STATUS_OPTIONS } from "./DepositDropdown";
import { contrastRatio } from "@/lib/contrast";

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

describe("DepositDropdown", () => {
  it("exposes the four status options", () => {
    expect(DEPOSIT_STATUS_OPTIONS.map((o) => o.value)).toEqual(["PAID", "PENDING", "REFUNDED", "NONE"]);
  });

  it("shows the current status with the prefix", () => {
    render(<DepositDropdown currentStatus="PAID" onSelect={vi.fn()} />);
    expect(screen.getByText("Deposit: Paid")).toBeTruthy();
  });

  it("normalises case and whitespace and can hide the prefix", () => {
    render(<DepositDropdown currentStatus="  pending " onSelect={vi.fn()} showPrefix={false} />);
    expect(screen.getByText("Pending")).toBeTruthy();
  });

  it("treats a missing or unknown status as None", () => {
    const { unmount } = render(<DepositDropdown onSelect={vi.fn()} />);
    expect(screen.getByText("Deposit: None")).toBeTruthy();
    unmount();
    render(<DepositDropdown currentStatus="weird" onSelect={vi.fn()} />);
    expect(screen.getByText("Deposit: None")).toBeTruthy();
  });

  it("lists options, highlights the selected one and reports a selection", () => {
    const onSelect = vi.fn();
    const { container } = render(<DepositDropdown currentStatus="PAID" onSelect={onSelect} />);
    fireEvent.click(trigger(container));
    const items = Array.from(portal()!.querySelectorAll("button"));
    expect(items.map((i) => i.textContent)).toEqual(["Paid", "Pending", "Refunded", "None"]);
    expect(items[0].className).toContain("bg-[#0098E8]");
    expect(items[1].className).not.toContain("bg-[#0098E8]");
    fireEvent.click(items[2]);
    expect(onSelect).toHaveBeenCalledWith("REFUNDED");
    expect(portal()).toBeNull();
  });

  it("toggles closed and closes on outside click only", () => {
    const { container } = render(<DepositDropdown currentStatus="PAID" onSelect={vi.fn()} />);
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
      const { container } = render(<DepositDropdown onSelect={vi.fn()} />);
      fireEvent.click(trigger(container));
      return portal()!.style;
    };
    // 4 options * 32 + 8 = 136
    it("opens below the trigger", () => {
      const s = open({ top: 100, bottom: 120, left: 50 });
      expect(s.top).toBe("122px");
      expect(s.left).toBe("50px");
      expect(s.width).toBe("140px");
      expect(s.maxHeight).toBe("136px");
    });
    it("flips above when cramped at the bottom", () => {
      expect(open({ top: 700, bottom: 720, left: 50 }).top).toBe("562px");
    });
    it("clamps a flipped menu to the top padding", () => {
      expect(open({ top: 10, bottom: 760, left: 50 }).top).toBe("4px");
    });
    it("clamps a non-flipped menu into the viewport", () => {
      expect(open({ top: 0, bottom: 750, left: 50 }).top).toBe("628px");
    });
    it("clamps horizontally on both edges", () => {
      expect(open({ top: 100, bottom: 120, left: -30 }).left).toBe("4px");
      cleanup();
      expect(open({ top: 100, bottom: 120, left: 2000 }).left).toBe("880px");
    });
  });
});

describe("DepositDropdown contrast (#176)", () => {
  const hex = (rgb: string) =>
    "#" + (rgb.match(/\d+/g) ?? []).slice(0, 3).map((n) => Number(n).toString(16).padStart(2, "0")).join("");

  it.each(["PAID", "PENDING", "REFUNDED", "NONE"])("%s label is readable on its tinted background", (status) => {
    const { container } = render(<DepositDropdown currentStatus={status} onSelect={vi.fn()} />);
    const chip = container.querySelector("div.cursor-pointer") as HTMLElement;
    const option = DEPOSIT_STATUS_OPTIONS.find((o) => o.value === status)!;
    const tint = [1, 3, 5].map((i) => Math.round(255 * 0.88 + parseInt(option.color.slice(i, i + 2), 16) * 0.12));
    const bg = "#" + tint.map((v) => v.toString(16).padStart(2, "0")).join("");
    expect(contrastRatio(hex(chip.style.color), bg)).toBeGreaterThanOrEqual(4.5);
  });
});
