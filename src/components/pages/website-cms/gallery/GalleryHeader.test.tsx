// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React from "react";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";

const h = vi.hoisted(() => ({ perms: new Set<string>() }));

vi.mock("@/hooks/usePermission", () => ({
  usePermission: (p: string) => h.perms.has(p),
}));
vi.mock("@/components/ui/Icon", () => ({
  Icon: ({ name }: { name: string }) => <i data-testid={`icon-${name}`} />,
}));

import { GalleryHeader } from "./GalleryHeader";

describe("GalleryHeader", () => {
  beforeEach(() => {
    h.perms = new Set();
  });
  afterEach(cleanup);

  it("renders the title and an Add New button that fires onAddClick when permitted", () => {
    h.perms.add("gallery:create");
    const onAddClick = vi.fn();
    render(<GalleryHeader onAddClick={onAddClick} />);
    expect(screen.getByRole("heading").textContent).toContain("Gallery");
    const btn = screen.getByRole("button", { name: /Add New/ });
    expect(screen.getByTestId("icon-plus")).toBeTruthy();
    fireEvent.click(btn);
    expect(onAddClick).toHaveBeenCalledTimes(1);
  });

  it("hides the Add New button without gallery:create permission", () => {
    h.perms.add("gallery:read");
    render(<GalleryHeader onAddClick={vi.fn()} />);
    expect(screen.getByRole("heading").textContent).toContain("Gallery");
    expect(screen.queryByRole("button", { name: /Add New/ })).toBeNull();
  });
});
