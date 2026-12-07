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

import { GalleryGridView } from "./GalleryGridView";
import type { GalleryItem } from "@/types/gallery";

const items: GalleryItem[] = [
  { id: "g1", name: "Shiny Car", image: "https://example.com/a.jpg", is_published: true, created_at: "2024-03-15T12:00:00Z", updated_at: "2024-03-15T12:00:00Z" },
  { id: "g2", name: "Dusty Van", image: "https://example.com/b.jpg", is_published: false, created_at: "2024-03-16T12:00:00Z", updated_at: "2024-03-16T12:00:00Z" },
];

function setup() {
  const onEdit = vi.fn();
  const onDelete = vi.fn();
  const utils = render(<GalleryGridView items={items} onEdit={onEdit} onDelete={onDelete} />);
  return { onEdit, onDelete, ...utils };
}

describe("GalleryGridView", () => {
  beforeEach(() => {
    h.perms = new Set(["gallery:update", "gallery:delete"]);
  });
  afterEach(cleanup);

  it("shows the empty message when there are no items", () => {
    render(<GalleryGridView items={[]} onEdit={vi.fn()} onDelete={vi.fn()} />);
    expect(screen.getByText("No gallery items found. Add your first image!")).toBeTruthy();
  });

  it("renders each item with name, background image and Published/Draft badge", () => {
    const { container } = setup();
    expect(screen.getByText("Shiny Car")).toBeTruthy();
    expect(screen.getByText("Dusty Van")).toBeTruthy();
    expect(screen.getByText("Published")).toBeTruthy();
    expect(screen.getByText("Draft")).toBeTruthy();
    const card = container.querySelector(".group") as HTMLElement;
    expect(screen.getByAltText("Shiny Car").getAttribute("src")).toBe("https://example.com/a.jpg");
    expect(card.className).toContain("cursor-pointer");
  });

  it("falls back to a plain placeholder when an image fails to load (UAT bug 7)", () => {
    setup();
    fireEvent.error(screen.getByAltText("Shiny Car"));
    expect(screen.queryByAltText("Shiny Car")).toBeNull();
    expect(screen.getByText("Shiny Car")).toBeTruthy();
  });

  it("opens edit when the card is clicked and when Edit is clicked", () => {
    const { onEdit, onDelete, container } = setup();
    fireEvent.click(container.querySelector(".group")!);
    expect(onEdit).toHaveBeenCalledWith(items[0]);
    fireEvent.click(screen.getAllByLabelText("Edit")[1]);
    expect(onEdit).toHaveBeenLastCalledWith(items[1]);
    // button click must not bubble into a second card click
    expect(onEdit).toHaveBeenCalledTimes(2);
    expect(onDelete).not.toHaveBeenCalled();
  });

  it("calls onDelete with the id without opening edit", () => {
    const { onEdit, onDelete } = setup();
    fireEvent.click(screen.getAllByLabelText("Delete")[1]);
    expect(onDelete).toHaveBeenCalledWith("g2");
    expect(onEdit).not.toHaveBeenCalled();
  });

  it("without update/delete permission hides actions and ignores card clicks", () => {
    h.perms = new Set(["gallery:read"]);
    const { onEdit, container } = setup();
    expect(screen.queryByLabelText("Edit")).toBeNull();
    expect(screen.queryByLabelText("Delete")).toBeNull();
    const card = container.querySelector(".group") as HTMLElement;
    expect(card.className).not.toContain("cursor-pointer");
    fireEvent.click(card);
    expect(onEdit).not.toHaveBeenCalled();
  });

  it("update-only permission shows Edit but not Delete", () => {
    h.perms = new Set(["gallery:update"]);
    setup();
    expect(screen.getAllByLabelText("Edit")).toHaveLength(2);
    expect(screen.queryByLabelText("Delete")).toBeNull();
  });

  it("delete-only permission shows Delete but not Edit and card is not clickable", () => {
    h.perms = new Set(["gallery:delete"]);
    const { onEdit, container } = setup();
    expect(screen.queryByLabelText("Edit")).toBeNull();
    expect(screen.getAllByLabelText("Delete")).toHaveLength(2);
    fireEvent.click(container.querySelector(".group")!);
    expect(onEdit).not.toHaveBeenCalled();
  });
});
