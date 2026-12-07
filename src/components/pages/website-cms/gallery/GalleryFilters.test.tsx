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

import { GalleryFilters } from "./GalleryFilters";

function setup(over: Partial<React.ComponentProps<typeof GalleryFilters>> = {}) {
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
  render(<GalleryFilters {...props} />);
  return props;
}

describe("GalleryFilters", () => {
  afterEach(cleanup);

  it("reports typing, Enter key and search-button click", () => {
    const p = setup({ searchInput: "car" });
    const input = screen.getByPlaceholderText("Search gallery…") as HTMLInputElement;
    expect(input.value).toBe("car");
    fireEvent.change(input, { target: { value: "wax" } });
    expect(p.onSearchChange).toHaveBeenCalledWith("wax");
    fireEvent.keyDown(input, { key: "Enter" });
    expect(p.onSearchKeyDown).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByTestId("icon-search").closest("button")!);
    expect(p.onSearchSubmit).toHaveBeenCalledTimes(1);
  });

  it("offers Published/Draft status and Newest/Oldest sort options", () => {
    const p = setup({ statusFilter: "true", sortFilter: "created_at_asc" });
    const status = screen.getByLabelText("All Status") as HTMLSelectElement;
    const sort = screen.getByLabelText("Sort by") as HTMLSelectElement;
    expect(status.value).toBe("true");
    expect(sort.value).toBe("created_at_asc");
    expect(Array.from(status.options).map((o) => o.textContent)).toEqual(["-", "Published", "Draft"]);
    expect(Array.from(sort.options).map((o) => o.textContent)).toEqual(["-", "Newest", "Oldest"]);
    fireEvent.change(status, { target: { value: "false" } });
    expect(p.onStatusChange).toHaveBeenCalledWith("false");
    fireEvent.change(sort, { target: { value: "created_at_desc" } });
    expect(p.onSortChange).toHaveBeenCalledWith("created_at_desc");
  });

  it("highlights the grid icon and switches mode via the toggles (grid mode)", () => {
    const p = setup({ viewMode: "grid" });
    expect(screen.getByTestId("icon-grid").getAttribute("data-color")).toBe("#1B1B1B");
    expect(screen.getByTestId("icon-list").getAttribute("data-color")).toBe("#777980");
    fireEvent.click(screen.getByTestId("icon-list").closest("button")!);
    expect(p.onViewModeChange).toHaveBeenCalledWith("list");
    fireEvent.click(screen.getByTestId("icon-grid").closest("button")!);
    expect(p.onViewModeChange).toHaveBeenCalledWith("grid");
  });

  it("highlights the list icon in list mode", () => {
    setup({ viewMode: "list" });
    expect(screen.getByTestId("icon-grid").getAttribute("data-color")).toBe("#777980");
    expect(screen.getByTestId("icon-list").getAttribute("data-color")).toBe("#1B1B1B");
  });
});
