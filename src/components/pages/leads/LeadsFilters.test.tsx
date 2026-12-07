// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";

vi.mock("@/components/ui/FilterDropdown", () => ({ FilterDropdown: () => <div /> }));
vi.mock("@/components/ui/LimitSelector", () => ({ LimitSelector: () => <div /> }));

import { LeadsFilters } from "./LeadsFilters";

afterEach(cleanup);

function setup(overrides: Partial<React.ComponentProps<typeof LeadsFilters>> = {}) {
  const props = {
    searchQuery: "",
    onSearchChange: vi.fn(),
    onSearchSubmit: vi.fn(),
    onClearAll: vi.fn(),
    sourceFilter: "",
    onSourceChange: vi.fn(),
    priorityFilter: "",
    onPriorityChange: vi.fn(),
    uniqueSources: [],
    uniquePriority: [],
    ...overrides,
  };
  render(<LeadsFilters {...props} />);
  return props;
}

describe("LeadsFilters", () => {
  it("clears the search by itself when the text is removed", () => {
    const p = setup();
    const input = screen.getByPlaceholderText("Search leads...");
    fireEvent.change(input, { target: { value: "sam" } });
    expect(p.onSearchSubmit).not.toHaveBeenCalled();
    fireEvent.change(input, { target: { value: "" } });
    expect(p.onSearchChange).toHaveBeenCalledWith("");
    expect(p.onSearchSubmit).toHaveBeenCalledTimes(1);
  });

  it("hides the clear button when no filter is active", () => {
    setup();
    expect(screen.queryByText("Clear filters")).toBeNull();
  });

  it("clears every filter and the typed text from the clear button", () => {
    const p = setup({ sourceFilter: "Web" });
    const input = screen.getByPlaceholderText("Search leads...") as HTMLInputElement;
    fireEvent.change(input, { target: { value: "sam" } });
    fireEvent.click(screen.getByText("Clear filters"));
    expect(p.onClearAll).toHaveBeenCalledTimes(1);
    expect(input.value).toBe("");
  });
});
