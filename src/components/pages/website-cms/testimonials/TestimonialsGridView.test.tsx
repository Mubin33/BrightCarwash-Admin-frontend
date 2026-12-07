// @vitest-environment jsdom
import { describe, it, test, expect, vi, afterEach, beforeEach } from "vitest";
import React from "react";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";

const h = vi.hoisted(() => ({ perms: new Set<string>() }));

vi.mock("@/hooks/usePermission", () => ({
  usePermission: (p: string) => h.perms.has(p),
}));
vi.mock("@/components/ui/Icon", () => ({
  Icon: ({ name }: { name: string }) => <i data-testid={`icon-${name}`} />,
}));

import { TestimonialsGridView } from "./TestimonialsGridView";
import type { Testimonial } from "@/types/testimonial";

const items: Testimonial[] = [
  { id: "t1", name: "Sarah Mitchell", designation: "Marketing", ratings: 4, review_text: "Great wash", avatar: "https://example.com/s.jpg", is_active: true, created_at: "2024-03-15T12:00:00Z", updated_at: "2024-03-15T12:00:00Z" },
  { id: "t2", name: "bob", designation: "Driver", ratings: 2, review_text: "Okay job", is_active: false, created_at: "2024-03-16T12:00:00Z", updated_at: "2024-03-16T12:00:00Z" },
  { id: "t3", name: "", designation: "", ratings: 1, review_text: "No name", is_active: true, created_at: "2024-03-17T12:00:00Z", updated_at: "2024-03-17T12:00:00Z" },
];

describe("TestimonialsGridView", () => {
  beforeEach(() => {
    h.perms = new Set(["testimonial:read", "testimonial:update", "testimonial:delete"]);
  });
  afterEach(cleanup);

  it("shows the empty message for empty and missing items", () => {
    const a = render(<TestimonialsGridView items={[]} onEdit={vi.fn()} onDelete={vi.fn()} />);
    expect(screen.getByText("No testimonials found. Add your first testimonial!")).toBeTruthy();
    a.unmount();
    render(<TestimonialsGridView items={undefined as unknown as Testimonial[]} onEdit={vi.fn()} onDelete={vi.fn()} />);
    expect(screen.getByText("No testimonials found. Add your first testimonial!")).toBeTruthy();
  });

  it("renders review, author, status badge, avatar or initial fallback", () => {
    render(<TestimonialsGridView items={items} onEdit={vi.fn()} onDelete={vi.fn()} />);
    expect(screen.getByText("Great wash")).toBeTruthy();
    expect(screen.getByText("Marketing")).toBeTruthy();
    expect((screen.getByAltText("Sarah Mitchell") as HTMLImageElement).src).toBe("https://example.com/s.jpg");
    expect(screen.getAllByText("Published")).toHaveLength(2);
    expect(screen.getByText("Draft")).toBeTruthy();
    expect(screen.getByText("b")).toBeTruthy(); // initial fallback
    expect(screen.getByText("?")).toBeTruthy(); // empty-name fallback
  });

  it("clicking a card edits it; delete button deletes without editing", () => {
    const onEdit = vi.fn();
    const onDelete = vi.fn();
    render(<TestimonialsGridView items={items} onEdit={onEdit} onDelete={onDelete} />);
    fireEvent.click(screen.getByText("Great wash"));
    expect(onEdit).toHaveBeenCalledWith(items[0]);
    const delBtn = screen.getAllByTestId("icon-delete")[1].closest("button")!;
    fireEvent.click(delBtn);
    expect(onDelete).toHaveBeenCalledWith("t2");
    expect(onEdit).toHaveBeenCalledTimes(1);
  });

  // Actions are gated like the gallery grid: delete needs testimonial:delete, card-click edit needs testimonial:update
  test("hides the delete button when the user lacks testimonial:delete", () => {
    h.perms = new Set(["testimonial:read"]);
    render(<TestimonialsGridView items={items} onEdit={vi.fn()} onDelete={vi.fn()} />);
    expect(screen.queryByTestId("icon-delete")).toBeNull();
  });

  test("clicking a card does not edit when the user lacks testimonial:update", () => {
    h.perms = new Set(["testimonial:read", "testimonial:delete"]);
    const onEdit = vi.fn();
    render(<TestimonialsGridView items={items} onEdit={onEdit} onDelete={vi.fn()} />);
    fireEvent.click(screen.getByText("Great wash"));
    expect(onEdit).not.toHaveBeenCalled();
    expect(screen.getAllByTestId("icon-delete")).toHaveLength(3);
  });
});
