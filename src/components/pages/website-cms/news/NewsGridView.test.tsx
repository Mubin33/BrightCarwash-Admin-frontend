// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import React from "react";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";

vi.mock("next/image", () => ({
  // eslint-disable-next-line @next/next/no-img-element
  default: ({ src, alt }: { src: string; alt: string }) => <img src={src} alt={alt} />,
}));
vi.mock("@/components/ui/Icon", () => ({ Icon: ({ name }: { name: string }) => <i data-icon={name} /> }));

import { NewsGridView } from "./NewsGridView";
import type { NewsItem, Category } from "@/types/news";

const item = (o: Partial<NewsItem> = {}): NewsItem =>
  ({
    id: "n1",
    title: "Foam Party",
    slug: "foam-party",
    content: "<p>c</p>",
    summary: "s",
    image_url: "https://img.example.com/a.png",
    category_id: "c1",
    is_published: true,
    created_at: "2024-03-15T12:00:00Z",
    ...o,
  }) as NewsItem;

const cats = [{ id: "c1", name: "Tips" }] as Category[];

describe("NewsGridView", () => {
  afterEach(cleanup);

  it("shows an empty state when there are no items", () => {
    render(<NewsGridView items={[]} categories={cats} onEdit={vi.fn()} onDelete={vi.fn()} />);
    expect(screen.getByText("No posts found. Create your first blog post!")).toBeTruthy();
  });

  it("renders a published card with category, date and image", () => {
    render(<NewsGridView items={[item()]} categories={cats} onEdit={vi.fn()} onDelete={vi.fn()} />);
    expect(screen.getByText("Foam Party")).toBeTruthy();
    expect(screen.getByText("Published")).toBeTruthy();
    expect(screen.getByText("Tips")).toBeTruthy();
    expect(screen.getByText("Mar 15, 2024")).toBeTruthy();
    expect((screen.getByAltText("Foam Party") as HTMLImageElement).src).toBe("https://img.example.com/a.png");
  });

  it("renders a draft without an image and with an unknown category", () => {
    render(
      <NewsGridView
        items={[item({ is_published: false, image_url: "", category_id: "zzz" })]}
        categories={cats}
        onEdit={vi.fn()}
        onDelete={vi.fn()}
      />,
    );
    expect(screen.getByText("Draft")).toBeTruthy();
    expect(screen.getByText("No image")).toBeTruthy();
    expect(screen.getByText("Uncategorized")).toBeTruthy();
    expect(screen.queryByRole("img")).toBeNull();
  });

  it("clicking the card edits; edit button edits once; delete button deletes without editing", () => {
    const onEdit = vi.fn();
    const onDelete = vi.fn();
    const it1 = item();
    render(<NewsGridView items={[it1]} categories={cats} onEdit={onEdit} onDelete={onDelete} />);
    fireEvent.click(screen.getByText("Foam Party"));
    expect(onEdit).toHaveBeenCalledWith(it1);
    expect(onEdit).toHaveBeenCalledTimes(1);

    fireEvent.click(document.querySelector("[data-icon=edit]")!.closest("button")!);
    expect(onEdit).toHaveBeenCalledTimes(2); // stopPropagation: not 3

    fireEvent.click(document.querySelector("[data-icon=delete]")!.closest("button")!);
    expect(onDelete).toHaveBeenCalledWith("n1");
    expect(onEdit).toHaveBeenCalledTimes(2);
  });

  it("renders titles as text, not HTML (no XSS from stored titles)", () => {
    const evil = '<img src=x onerror="alert(1)">';
    const { container } = render(
      <NewsGridView items={[item({ title: evil, image_url: "" })]} categories={cats} onEdit={vi.fn()} onDelete={vi.fn()} />,
    );
    expect(container.querySelector("h3")!.textContent).toBe(evil);
    expect(container.querySelector("h3 img")).toBeNull();
  });
});
