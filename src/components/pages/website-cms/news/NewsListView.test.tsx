// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import React from "react";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";

vi.mock("@/components/ui/Icon", () => ({ Icon: ({ name }: { name: string }) => <i data-icon={name} /> }));

import { NewsListView } from "./NewsListView";
import type { NewsItem, Category } from "@/types/news";

const item = (o: Partial<NewsItem> = {}): NewsItem =>
  ({
    id: "n1",
    title: "Foam Party",
    slug: "foam-party",
    content: "<p>body</p>",
    summary: "A summary",
    image_url: "https://img.example.com/a.png",
    category_id: "c1",
    is_published: true,
    created_at: "2024-03-15T12:00:00Z",
    ...o,
  }) as NewsItem;

const cats = [{ id: "c1", name: "Tips" }] as Category[];

describe("NewsListView", () => {
  afterEach(cleanup);

  it("shows an empty state", () => {
    render(<NewsListView items={[]} categories={cats} onEdit={vi.fn()} onDelete={vi.fn()} />);
    expect(screen.getByText("No posts found. Create your first blog post!")).toBeTruthy();
  });

  it("renders a published row", () => {
    render(<NewsListView items={[item()]} categories={cats} onEdit={vi.fn()} onDelete={vi.fn()} />);
    expect(screen.getByText("Foam Party")).toBeTruthy();
    expect(screen.getByText("Tips")).toBeTruthy();
    expect(screen.getByText("A summary")).toBeTruthy();
    expect(screen.getByText("Published")).toBeTruthy();
    expect(screen.getByText("Mar 15, 2024")).toBeTruthy();
    expect((screen.getByAltText("Foam Party") as HTMLImageElement).src).toBe("https://img.example.com/a.png");
  });

  it("falls back for missing image, category and summary; strips tags from content", () => {
    render(
      <NewsListView
        items={[item({ image_url: "", category_id: "zzz", summary: "", is_published: false, content: "<p>Hello <b>wax</b></p>" })]}
        categories={cats}
        onEdit={vi.fn()}
        onDelete={vi.fn()}
      />,
    );
    expect(screen.getByText("No img")).toBeTruthy();
    expect(screen.getByText("Uncategorized")).toBeTruthy();
    expect(screen.getByText("Draft")).toBeTruthy();
    expect(screen.getByText("Hello wax")).toBeTruthy();
  });

  it("truncates the content fallback to 100 characters", () => {
    const { container } = render(
      <NewsListView items={[item({ summary: "", content: "x".repeat(300) })]} categories={cats} onEdit={vi.fn()} onDelete={vi.fn()} />,
    );
    const cell = container.querySelectorAll(".col-span-3")[1];
    expect(cell.textContent).toBe("x".repeat(100));
  });

  it("tolerates undefined content when summary is empty", () => {
    const { container } = render(
      <NewsListView
        items={[item({ summary: "", content: undefined as unknown as string })]}
        categories={cats}
        onEdit={vi.fn()}
        onDelete={vi.fn()}
      />,
    );
    expect(container.querySelectorAll(".col-span-3")[1].textContent).toBe("");
  });

  it("row click edits; edit button edits once; delete button deletes without editing", () => {
    const onEdit = vi.fn();
    const onDelete = vi.fn();
    const it1 = item();
    render(<NewsListView items={[it1]} categories={cats} onEdit={onEdit} onDelete={onDelete} />);
    fireEvent.click(screen.getByText("Foam Party"));
    expect(onEdit).toHaveBeenCalledWith(it1);
    fireEvent.click(document.querySelector("[data-icon=edit]")!.closest("button")!);
    expect(onEdit).toHaveBeenCalledTimes(2);
    fireEvent.click(document.querySelector("[data-icon=delete]")!.closest("button")!);
    expect(onDelete).toHaveBeenCalledWith("n1");
    expect(onEdit).toHaveBeenCalledTimes(2);
  });

  it("renders title text escaped (no HTML injection)", () => {
    const evil = "<script>alert(1)</script>";
    const { container } = render(
      <NewsListView items={[item({ title: evil, image_url: "" })]} categories={cats} onEdit={vi.fn()} onDelete={vi.fn()} />,
    );
    expect(container.querySelector("script")).toBeNull();
    expect(screen.getByText(evil)).toBeTruthy();
  });
});
