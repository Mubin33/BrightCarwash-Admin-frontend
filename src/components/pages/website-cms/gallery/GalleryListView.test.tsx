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

import { GalleryListView } from "./GalleryListView";
import type { GalleryItem } from "@/types/gallery";

const items: GalleryItem[] = [
  { id: "g1", name: "Shiny Car", image: "https://example.com/a.jpg", is_published: true, created_at: "2024-03-15T12:00:00Z", updated_at: "2024-03-15T12:00:00Z" },
  { id: "g2", name: "Dusty Van", image: "https://example.com/b.jpg", is_published: false, created_at: "2024-07-04T12:00:00Z", updated_at: "2024-07-04T12:00:00Z" },
];

function setup() {
  const onEdit = vi.fn();
  const onDelete = vi.fn();
  const utils = render(<GalleryListView items={items} onEdit={onEdit} onDelete={onDelete} />);
  return { onEdit, onDelete, ...utils };
}

describe("GalleryListView", () => {
  beforeEach(() => {
    h.perms = new Set(["gallery:update", "gallery:delete"]);
  });
  afterEach(cleanup);

  it("shows the empty message when there are no items", () => {
    render(<GalleryListView items={[]} onEdit={vi.fn()} onDelete={vi.fn()} />);
    expect(screen.getByText("No gallery items found. Add your first image!")).toBeTruthy();
  });

  it("renders headers, rows, images, status and formatted dates", () => {
    setup();
    for (const t of ["Photo", "Caption", "Status", "Publish Date", "Actions"]) {
      expect(screen.getByText(t)).toBeTruthy();
    }
    expect((screen.getByAltText("Shiny Car") as HTMLImageElement).src).toBe("https://example.com/a.jpg");
    expect(screen.getByText("Published")).toBeTruthy();
    expect(screen.getByText("Draft")).toBeTruthy();
    expect(screen.getByText("Mar 15, 2024")).toBeTruthy();
    expect(screen.getByText("Jul 4, 2024")).toBeTruthy();
  });

  it("edits via row click and Edit button, deletes via Delete without bubbling", () => {
    const { onEdit, onDelete } = setup();
    fireEvent.click(screen.getByText("Shiny Car"));
    expect(onEdit).toHaveBeenCalledWith(items[0]);
    fireEvent.click(screen.getAllByLabelText("Edit")[1]);
    expect(onEdit).toHaveBeenLastCalledWith(items[1]);
    expect(onEdit).toHaveBeenCalledTimes(2);
    fireEvent.click(screen.getAllByLabelText("Delete")[0]);
    expect(onDelete).toHaveBeenCalledWith("g1");
    expect(onEdit).toHaveBeenCalledTimes(2);
  });

  it("without update/delete permission hides Actions column and row clicks do nothing", () => {
    h.perms = new Set(["gallery:read"]);
    const { onEdit } = setup();
    expect(screen.queryByText("Actions")).toBeNull();
    expect(screen.queryByLabelText("Edit")).toBeNull();
    expect(screen.queryByLabelText("Delete")).toBeNull();
    fireEvent.click(screen.getByText("Shiny Car"));
    expect(onEdit).not.toHaveBeenCalled();
  });

  it("update-only shows Edit only; delete-only shows Delete only and rows are not clickable", () => {
    h.perms = new Set(["gallery:update"]);
    const first = setup();
    expect(screen.getAllByLabelText("Edit")).toHaveLength(2);
    expect(screen.queryByLabelText("Delete")).toBeNull();
    first.unmount();

    h.perms = new Set(["gallery:delete"]);
    const second = setup();
    expect(screen.queryByLabelText("Edit")).toBeNull();
    expect(screen.getAllByLabelText("Delete")).toHaveLength(2);
    fireEvent.click(screen.getByText("Shiny Car"));
    expect(second.onEdit).not.toHaveBeenCalled();
  });
});
