// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import React from "react";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";

vi.mock("@/hooks/usePermission", () => ({ usePermission: () => true }));
vi.mock("@/components/ui/Icon", () => ({
  Icon: ({ name, color }: { name: string; color?: string }) => <i data-icon={name} data-color={color} />,
}));
vi.mock("@/components/ui/FilterDropdown", () => ({
  FilterDropdown: (p: { label: string; options: { value: string; label: string }[]; value: string; onChange: (v: string) => void }) => (
    <div data-testid={p.label} data-value={p.value}>
      {p.options.map((o) => (
        <button key={o.value} onClick={() => p.onChange(o.value)}>
          {p.label}:{o.label}
        </button>
      ))}
    </div>
  ),
}));

import { NewsFilters } from "./NewsFilters";

const base = () => ({
  searchInput: "wax",
  onSearchChange: vi.fn(),
  onSearchSubmit: vi.fn(),
  onSearchKeyDown: vi.fn(),
  statusFilter: "true",
  onStatusChange: vi.fn(),
  categoryFilter: "c1",
  onCategoryChange: vi.fn(),
  categories: [
    { id: "c1", name: "Tips" },
    { id: "c2", name: "News" },
  ],
  sortFilter: "created_at_asc",
  onSortChange: vi.fn(),
  viewMode: "grid" as const,
  onViewModeChange: vi.fn(),
});

describe("NewsFilters", () => {
  afterEach(cleanup);

  it("search input reflects value and reports changes / key presses / submit", () => {
    const p = base();
    render(<NewsFilters {...p} />);
    const input = screen.getByPlaceholderText("Search posts...") as HTMLInputElement;
    expect(input.value).toBe("wax");
    fireEvent.change(input, { target: { value: "foam" } });
    expect(p.onSearchChange).toHaveBeenCalledWith("foam");
    fireEvent.keyDown(input, { key: "Enter" });
    expect(p.onSearchKeyDown).toHaveBeenCalledTimes(1);
    fireEvent.click(document.querySelector("[data-icon=search]")!.closest("button")!);
    expect(p.onSearchSubmit).toHaveBeenCalledTimes(1);
  });

  it("status dropdown offers Published=true and Draft=false", () => {
    const p = base();
    render(<NewsFilters {...p} />);
    expect(screen.getByTestId("All Status").getAttribute("data-value")).toBe("true");
    fireEvent.click(screen.getByText("All Status:Published"));
    expect(p.onStatusChange).toHaveBeenCalledWith("true");
    fireEvent.click(screen.getByText("All Status:Draft"));
    expect(p.onStatusChange).toHaveBeenCalledWith("false");
  });

  it("category dropdown is built from categories", () => {
    const p = base();
    render(<NewsFilters {...p} />);
    fireEvent.click(screen.getByText("All Categories:News"));
    expect(p.onCategoryChange).toHaveBeenCalledWith("c2");
    expect(screen.getByTestId("All Categories").getAttribute("data-value")).toBe("c1");
  });

  it("sort dropdown offers newest and oldest", () => {
    const p = base();
    render(<NewsFilters {...p} />);
    fireEvent.click(screen.getByText("Sort by:Newest"));
    expect(p.onSortChange).toHaveBeenCalledWith("created_at_desc");
    fireEvent.click(screen.getByText("Sort by:Oldest"));
    expect(p.onSortChange).toHaveBeenCalledWith("created_at_asc");
  });

  it("view toggle reports the chosen mode and highlights the active one (grid)", () => {
    const p = base();
    render(<NewsFilters {...p} />);
    expect(document.querySelector("[data-icon=grid]")!.getAttribute("data-color")).toBe("#1B1B1B");
    expect(document.querySelector("[data-icon=list]")!.getAttribute("data-color")).toBe("#777980");
    fireEvent.click(document.querySelector("[data-icon=list]")!.closest("button")!);
    expect(p.onViewModeChange).toHaveBeenCalledWith("list");
    fireEvent.click(document.querySelector("[data-icon=grid]")!.closest("button")!);
    expect(p.onViewModeChange).toHaveBeenCalledWith("grid");
  });

  it("highlights the list icon in list mode", () => {
    const p = { ...base(), viewMode: "list" as const };
    render(<NewsFilters {...p} />);
    expect(document.querySelector("[data-icon=list]")!.getAttribute("data-color")).toBe("#1B1B1B");
    expect(document.querySelector("[data-icon=grid]")!.getAttribute("data-color")).toBe("#777980");
  });
});
