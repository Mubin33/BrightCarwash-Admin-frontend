// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import React from "react";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";

vi.mock("@/hooks/usePermission", () => ({ usePermission: () => true }));
vi.mock("@/components/ui/Icon", () => ({
  Icon: ({ name, color }: { name: string; color?: string }) => (
    <i data-testid={`icon-${name}`} data-color={color} />
  ),
}));
vi.mock("@/components/ui/FilterDropdown", () => ({
  FilterDropdown: ({ options, value, onChange, label }: {
    options: { value: string; label: string }[];
    value: string;
    onChange: (v: string) => void;
    label: string;
  }) => (
    <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">-</option>
      {options.map((o) => (
        <option key={o.value} value={o.value}>{o.label}</option>
      ))}
    </select>
  ),
}));

import { TestimonialsFilters } from "./TestimonialsFilters";

function setup(over: Partial<React.ComponentProps<typeof TestimonialsFilters>> = {}) {
  const props = {
    searchInput: "",
    onSearchChange: vi.fn(),
    onSearchSubmit: vi.fn(),
    onSearchKeyDown: vi.fn(),
    statusFilter: "",
    onStatusChange: vi.fn(),
    sortFilter: "",
    onSortChange: vi.fn(),
    viewMode: "grid" as "grid" | "list",
    onViewModeChange: vi.fn(),
    ...over,
  };
  render(<TestimonialsFilters {...props} />);
  return props;
}

describe("TestimonialsFilters", () => {
  afterEach(cleanup);

  it("reports typing, Enter key and search-button click", () => {
    const p = setup({ searchInput: "sarah" });
    const input = screen.getByPlaceholderText("Search testimonials…") as HTMLInputElement;
    expect(input.value).toBe("sarah");
    fireEvent.change(input, { target: { value: "john" } });
    expect(p.onSearchChange).toHaveBeenCalledWith("john");
    fireEvent.keyDown(input, { key: "Enter" });
    expect(p.onSearchKeyDown).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByTestId("icon-search").closest("button")!);
    expect(p.onSearchSubmit).toHaveBeenCalledTimes(1);
  });

  it("emits status and sort changes with the listed options", () => {
    const p = setup({ statusFilter: "false" });
    const status = screen.getByLabelText("All Status") as HTMLSelectElement;
    const sort = screen.getByLabelText("Sort by") as HTMLSelectElement;
    expect(status.value).toBe("false");
    expect(Array.from(status.options).map((o) => o.textContent)).toEqual(["-", "Published", "Draft"]);
    const sortLabels = Array.from(sort.options).map((o) => o.textContent);
    expect(sortLabels.length).toBeGreaterThan(1);
    fireEvent.change(status, { target: { value: "true" } });
    expect(p.onStatusChange).toHaveBeenCalledWith("true");
    const second = (sort.options[1] as HTMLOptionElement).value;
    fireEvent.change(sort, { target: { value: second } });
    expect(p.onSortChange).toHaveBeenCalledWith(second);
  });

  it("highlights grid icon and toggles view mode (grid mode)", () => {
    const p = setup({ viewMode: "grid" });
    expect(screen.getByTestId("icon-grid").getAttribute("data-color")).toBe("#1B1B1B");
    expect(screen.getByTestId("icon-list").getAttribute("data-color")).toBe("#777980");
    fireEvent.click(screen.getByTestId("icon-list").closest("button")!);
    expect(p.onViewModeChange).toHaveBeenCalledWith("list");
    fireEvent.click(screen.getByTestId("icon-grid").closest("button")!);
    expect(p.onViewModeChange).toHaveBeenCalledWith("grid");
  });

  it("highlights list icon in list mode", () => {
    setup({ viewMode: "list" });
    expect(screen.getByTestId("icon-grid").getAttribute("data-color")).toBe("#777980");
    expect(screen.getByTestId("icon-list").getAttribute("data-color")).toBe("#1B1B1B");
  });
});
