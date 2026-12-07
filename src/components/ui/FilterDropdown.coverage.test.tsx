// @vitest-environment jsdom
import { describe, it, test, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";

vi.mock("@/hooks/usePermission", () => ({ usePermission: () => true }));

import { FilterDropdown } from "./FilterDropdown";
import { LimitSelector } from "./LimitSelector";

const options = [
  { value: "in_progress", label: "in_progress" },
  { value: "done", label: "Done" },
  { value: "__create_new_stage__", label: "Create stage" },
];

function mockRect(r: Partial<DOMRect>) {
  return vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({
    top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0, x: 0, y: 0, toJSON: () => ({}), ...r,
  } as DOMRect);
}
const menu = () => document.querySelector(".adm-glass-dropdown-menu") as HTMLElement | null;

beforeEach(() => {
  Object.defineProperty(window, "innerHeight", { value: 768, configurable: true, writable: true });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("FilterDropdown", () => {
  it("shows the label when nothing is selected and opens/closes on click", () => {
    mockRect({ top: 100, bottom: 130, left: 20, width: 200 });
    render(<FilterDropdown label="Status" options={options} value="" onChange={vi.fn()} />);
    expect(menu()).toBeNull();
    // Hold on to the trigger: once open, the menu has its own "Status" (clear) option button.
    const triggerBtn = screen.getByRole("button", { name: "Status" });
    fireEvent.click(triggerBtn);
    expect(menu()).not.toBeNull();
    // opens below the trigger
    expect(menu()!.style.top).toBe("134px");
    expect(menu()!.style.left).toBe("20px");
    expect(menu()!.style.minWidth).toBe("160px");
    expect(menu()!.className).toContain("adm-dropdown-scrollable");
    fireEvent.click(triggerBtn);
    expect(menu()).toBeNull();
  });

  it("shows the selected option label with underscores replaced", () => {
    render(<FilterDropdown label="Status" options={options} value="in_progress" onChange={vi.fn()} />);
    expect(screen.getByText("in progress")).toBeTruthy();
  });

  it("falls back to the label when the value matches no option", () => {
    render(<FilterDropdown label="Status" options={options} value="missing" onChange={vi.fn()} />);
    expect(screen.getByText("Status")).toBeTruthy();
  });

  it("selecting an option calls onChange and closes; the label entry clears", () => {
    const onChange = vi.fn();
    render(<FilterDropdown label="Status" options={options} value="done" onChange={onChange} />);
    fireEvent.click(screen.getByText("Done"));
    fireEvent.click(screen.getByText("in progress"));
    expect(onChange).toHaveBeenLastCalledWith("in_progress");
    expect(menu()).toBeNull();
    fireEvent.click(screen.getByText("Done"));
    fireEvent.click(menu()!.querySelectorAll("button")[0]);
    expect(onChange).toHaveBeenLastCalledWith("");
    expect(menu()).toBeNull();
  });

  it("highlights the selected option and the create-new entry", () => {
    render(<FilterDropdown label="Status" options={options} value="done" onChange={vi.fn()} />);
    fireEvent.click(screen.getByText("Done"));
    const items = menu()!.querySelectorAll("button");
    expect(items[0].className).toContain("text-[#1B1B1B]");
    expect(items[2].className).toContain("bg-[#0098E8]");
    expect(items[3].className).toContain("text-[#0098E8]");
  });

  it("highlights the 'all' entry when no value is selected", () => {
    render(<FilterDropdown label="Status" options={options} value="" onChange={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Status" }));
    expect(menu()!.querySelectorAll("button")[0].className).toContain("bg-[#0098E8]");
  });

  it("flips upwards when there is no room below", () => {
    mockRect({ top: 650, bottom: 700, left: 5, width: 100 });
    render(<FilterDropdown label="S" options={options} value="" onChange={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "S" }));
    expect(menu()!.style.bottom).toBe("122px");
    expect(menu()!.style.top).toBe("");
    expect(menu()!.style.maxHeight).toBe("360px");
  });

  it("supports fullWidth, offset, non-scrollable and custom button classes", () => {
    mockRect({ top: 100, bottom: 130, left: 20, width: 240 });
    const { container } = render(
      <FilterDropdown label="S" options={options} value="done" onChange={vi.fn()} fullWidth dropdownOffsetX={-10} scrollable={false} buttonClassName="mybtn" className="outer" maxHeight={100} />,
    );
    expect(container.firstElementChild!.className).toContain("w-full");
    expect(container.firstElementChild!.className).toContain("outer");
    fireEvent.click(screen.getByText("Done"));
    expect(menu()!.style.width).toBe("240px");
    expect(menu()!.style.left).toBe("10px");
    expect(menu()!.style.maxHeight).toBe("100px");
    expect(menu()!.className).not.toContain("adm-dropdown-scrollable");
    expect(screen.getAllByText("Done")[0].closest("button")!.className).toContain("mybtn");
  });

  it("closes on an outside mousedown but not inside the trigger or the menu", () => {
    render(
      <div>
        <FilterDropdown label="S" options={options} value="" onChange={vi.fn()} />
        <p>outside</p>
      </div>,
    );
    fireEvent.mouseDown(screen.getByText("outside")); // closed: no-op
    const triggerBtn = screen.getByRole("button", { name: "S" });
    fireEvent.click(triggerBtn);
    fireEvent.mouseDown(triggerBtn);
    expect(menu()).not.toBeNull();
    fireEvent.mouseDown(menu()!);
    expect(menu()).not.toBeNull();
    fireEvent.mouseDown(screen.getByText("outside"));
    expect(menu()).toBeNull();
  });
});

describe("LimitSelector", () => {
  it("shows the current limit and emits numeric changes", () => {
    const onLimitChange = vi.fn();
    render(<LimitSelector limit={20} onLimitChange={onLimitChange} />);
    fireEvent.click(screen.getByRole("button", { name: "20" }));
    fireEvent.click(screen.getByText("50"));
    expect(onLimitChange).toHaveBeenCalledWith(50);
  });

  it("accepts custom options", () => {
    const onLimitChange = vi.fn();
    render(<LimitSelector limit={5} onLimitChange={onLimitChange} options={[{ value: "5", label: "5" }, { value: "15", label: "15" }]} />);
    fireEvent.click(screen.getByRole("button", { name: "5" }));
    fireEvent.click(screen.getByText("15"));
    expect(onLimitChange).toHaveBeenCalledWith(15);
  });

  // Picking the "Show" (clear) entry keeps the current limit instead of emitting a page size of 0
  test("never emits an invalid page size of 0", () => {
    const onLimitChange = vi.fn();
    render(<LimitSelector limit={10} onLimitChange={onLimitChange} />);
    fireEvent.click(screen.getByRole("button", { name: "10" }));
    fireEvent.click(screen.getByText("Show"));
    expect(onLimitChange).not.toHaveBeenCalled();
  });
});
