// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";

vi.mock("@/hooks/usePermission", () => ({ usePermission: () => true }));

import { Pagination } from "./Pagination";

afterEach(cleanup);

const labels = (container: HTMLElement) =>
  Array.from(container.querySelectorAll(".bg-\\[\\#F6F6F6\\] > *")).map((n) => n.textContent);

describe("Pagination", () => {
  it("shows every page when there are 7 or fewer", () => {
    const { container } = render(<Pagination currentPage={2} totalPages={5} onPageChange={vi.fn()} />);
    expect(screen.getByText("Page 2 of 5")).toBeTruthy();
    expect(labels(container)).toEqual(["1", "2", "3", "4", "5"]);
  });

  it("collapses the tail with an ellipsis when near the start", () => {
    const { container } = render(<Pagination currentPage={1} totalPages={10} onPageChange={vi.fn()} />);
    expect(labels(container)).toEqual(["1", "2", "...", "10"]);
  });

  it("collapses both sides in the middle", () => {
    const { container } = render(<Pagination currentPage={5} totalPages={10} onPageChange={vi.fn()} />);
    expect(labels(container)).toEqual(["1", "...", "4", "5", "6", "...", "10"]);
  });

  it("collapses the head when near the end", () => {
    const { container } = render(<Pagination currentPage={10} totalPages={10} onPageChange={vi.fn()} />);
    expect(labels(container)).toEqual(["1", "...", "9", "10"]);
  });

  it("calls onPageChange for prev, next and numbered buttons", () => {
    const onPageChange = vi.fn();
    const { container } = render(<Pagination currentPage={3} totalPages={5} onPageChange={onPageChange} />);
    const buttons = container.querySelectorAll("button");
    fireEvent.click(buttons[0]);
    expect(onPageChange).toHaveBeenLastCalledWith(2);
    fireEvent.click(buttons[buttons.length - 1]);
    expect(onPageChange).toHaveBeenLastCalledWith(4);
    fireEvent.click(screen.getByText("5"));
    expect(onPageChange).toHaveBeenLastCalledWith(5);
  });

  it("disables prev on the first page and next on the last", () => {
    const first = render(<Pagination currentPage={1} totalPages={3} onPageChange={vi.fn()} />);
    let b = first.container.querySelectorAll("button");
    expect((b[0] as HTMLButtonElement).disabled).toBe(true);
    expect((b[b.length - 1] as HTMLButtonElement).disabled).toBe(false);
    cleanup();
    const last = render(<Pagination currentPage={3} totalPages={3} onPageChange={vi.fn()} />);
    b = last.container.querySelectorAll("button");
    expect((b[0] as HTMLButtonElement).disabled).toBe(false);
    expect((b[b.length - 1] as HTMLButtonElement).disabled).toBe(true);
  });

  it("disables every control and blocks clicks while loading", () => {
    const onPageChange = vi.fn();
    const { container } = render(<Pagination currentPage={2} totalPages={3} onPageChange={onPageChange} isLoading />);
    const all = Array.from(container.querySelectorAll("button")) as HTMLButtonElement[];
    expect(all.every((x) => x.disabled)).toBe(true);
    fireEvent.click(all[1]);
    expect(onPageChange).not.toHaveBeenCalled();
  });
});
