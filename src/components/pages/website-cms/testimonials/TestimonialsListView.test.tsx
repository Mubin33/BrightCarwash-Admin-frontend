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

import { TestimonialsListView } from "./TestimonialsListView";
import type { Testimonial } from "@/types/testimonial";

const items: Testimonial[] = [
  { id: "t1", name: "Sarah Mitchell", designation: "Marketing", ratings: 4, review_text: "Great wash", avatar: "https://example.com/s.jpg", is_active: true, created_at: "2024-03-15T12:00:00Z", updated_at: "2024-03-15T12:00:00Z" },
  { id: "t2", name: "bob", designation: "Driver", ratings: 2, review_text: "Okay job", is_active: false, created_at: "2024-07-04T12:00:00Z", updated_at: "2024-07-04T12:00:00Z" },
  { id: "t3", name: "", designation: "", ratings: 1, review_text: "No name", is_active: true, created_at: "2024-03-17T12:00:00Z", updated_at: "2024-03-17T12:00:00Z" },
];

describe("TestimonialsListView", () => {
  beforeEach(() => {
    h.perms = new Set(["testimonial:read", "testimonial:update", "testimonial:delete"]);
  });
  afterEach(cleanup);

  it("shows the empty message for empty and missing items", () => {
    const a = render(<TestimonialsListView items={[]} onEdit={vi.fn()} onDelete={vi.fn()} />);
    expect(screen.getByText("No testimonials found. Add your first testimonial!")).toBeTruthy();
    a.unmount();
    render(<TestimonialsListView items={undefined as unknown as Testimonial[]} onEdit={vi.fn()} onDelete={vi.fn()} />);
    expect(screen.getByText("No testimonials found. Add your first testimonial!")).toBeTruthy();
  });

  it("renders table headers, rows, avatar/initial, status and dates", () => {
    render(<TestimonialsListView items={items} onEdit={vi.fn()} onDelete={vi.fn()} />);
    for (const t of ["Customer Name", "Ratings", "Quote / Review", "Status", "Publish Date", "Actions"]) {
      expect(screen.getByText(t)).toBeTruthy();
    }
    expect((screen.getByAltText("Sarah Mitchell") as HTMLImageElement).src).toBe("https://example.com/s.jpg");
    expect(screen.getByText("b")).toBeTruthy();
    expect(screen.getByText("?")).toBeTruthy();
    expect(screen.getAllByText("Published")).toHaveLength(2);
    expect(screen.getByText("Draft")).toBeTruthy();
    expect(screen.getByText("Mar 15, 2024")).toBeTruthy();
    expect(screen.getByText("Jul 4, 2024")).toBeTruthy();
    expect(screen.getByText("Great wash")).toBeTruthy();
  });

  it("shows the initial instead of a broken image when a photo fails to load (UAT bug 3)", () => {
    render(<TestimonialsListView items={items} onEdit={vi.fn()} onDelete={vi.fn()} />);
    fireEvent.error(screen.getByAltText("Sarah Mitchell"));
    expect(screen.queryByAltText("Sarah Mitchell")).toBeNull();
    expect(screen.getByText("S")).toBeTruthy();
  });

  it("row click and edit button both call onEdit; delete calls onDelete without editing", () => {
    const onEdit = vi.fn();
    const onDelete = vi.fn();
    render(<TestimonialsListView items={items} onEdit={onEdit} onDelete={onDelete} />);
    fireEvent.click(screen.getByText("Great wash"));
    expect(onEdit).toHaveBeenCalledWith(items[0]);
    fireEvent.click(screen.getAllByTestId("icon-edit")[1].closest("button")!);
    expect(onEdit).toHaveBeenLastCalledWith(items[1]);
    expect(onEdit).toHaveBeenCalledTimes(2);
    fireEvent.click(screen.getAllByTestId("icon-delete")[2].closest("button")!);
    expect(onDelete).toHaveBeenCalledWith("t3");
    expect(onEdit).toHaveBeenCalledTimes(2);
  });

  // Actions are gated like the gallery list: delete needs testimonial:delete, edit needs testimonial:update
  test("hides the delete button when the user lacks testimonial:delete", () => {
    h.perms = new Set(["testimonial:read", "testimonial:update"]);
    render(<TestimonialsListView items={items} onEdit={vi.fn()} onDelete={vi.fn()} />);
    expect(screen.queryByTestId("icon-delete")).toBeNull();
    expect(screen.getAllByTestId("icon-edit")).toHaveLength(3);
  });

  test("hides edit (button and row click) when the user lacks testimonial:update", () => {
    h.perms = new Set(["testimonial:read"]);
    const onEdit = vi.fn();
    render(<TestimonialsListView items={items} onEdit={onEdit} onDelete={vi.fn()} />);
    expect(screen.queryByTestId("icon-edit")).toBeNull();
    fireEvent.click(screen.getByText("Great wash"));
    expect(onEdit).not.toHaveBeenCalled();
  });
});
