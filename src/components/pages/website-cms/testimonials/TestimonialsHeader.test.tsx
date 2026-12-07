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

import { TestimonialsHeader } from "./TestimonialsHeader";

describe("TestimonialsHeader", () => {
  beforeEach(() => {
    h.perms = new Set();
  });
  afterEach(cleanup);

  it("renders the title and an Add New button that fires onAddClick when permitted", () => {
    h.perms.add("testimonial:create");
    const onAddClick = vi.fn();
    render(<TestimonialsHeader onAddClick={onAddClick} />);
    expect(screen.getByRole("heading").textContent).toContain("Testimonials");
    expect(screen.getByTestId("icon-plus")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Add New/ }));
    expect(onAddClick).toHaveBeenCalledTimes(1);
  });

  it("hides the Add New button without testimonial:create permission", () => {
    h.perms.add("gallery:create");
    render(<TestimonialsHeader onAddClick={vi.fn()} />);
    expect(screen.queryByRole("button", { name: /Add New/ })).toBeNull();
  });
});
