// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React from "react";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";

const h = vi.hoisted(() => ({ allowed: new Set<string>(), asked: [] as string[] }));

vi.mock("@/hooks/usePermission", () => ({
  usePermission: (p: string) => {
    h.asked.push(p);
    return h.allowed.has(p);
  },
}));
vi.mock("@/components/ui/Icon", () => ({ Icon: () => <i /> }));

import { NewsHeader } from "./NewsHeader";

describe("NewsHeader", () => {
  beforeEach(() => {
    h.allowed = new Set(["news-and-events-category:create", "news-and-events:create"]);
    h.asked = [];
  });
  afterEach(cleanup);

  it("fires the matching callbacks", () => {
    const onCategoryClick = vi.fn();
    const onAddClick = vi.fn();
    render(<NewsHeader onCategoryClick={onCategoryClick} onAddClick={onAddClick} />);
    expect(screen.getByText("News & Blog")).toBeTruthy();
    fireEvent.click(screen.getByText("Manage Categories"));
    expect(onCategoryClick).toHaveBeenCalledTimes(1);
    expect(onAddClick).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("Add New"));
    expect(onAddClick).toHaveBeenCalledTimes(1);
  });

  it("checks the category-create and news-create permissions", () => {
    render(<NewsHeader onCategoryClick={vi.fn()} onAddClick={vi.fn()} />);
    expect(h.asked).toContain("news-and-events-category:create");
    expect(h.asked).toContain("news-and-events:create");
  });

  it("hides both buttons without permission", () => {
    h.allowed = new Set();
    render(<NewsHeader onCategoryClick={vi.fn()} onAddClick={vi.fn()} />);
    expect(screen.queryByText("Manage Categories")).toBeNull();
    expect(screen.queryByText("Add New")).toBeNull();
  });

  it("hides only the button whose permission is missing", () => {
    h.allowed = new Set(["news-and-events:create"]);
    render(<NewsHeader onCategoryClick={vi.fn()} onAddClick={vi.fn()} />);
    expect(screen.queryByText("Manage Categories")).toBeNull();
    expect(screen.getByText("Add New")).toBeTruthy();
  });
});
