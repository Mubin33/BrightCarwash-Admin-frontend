// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import React from "react";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";

vi.mock("@/components/ui/FilterDropdown", () => ({
  FilterDropdown: (p: { label: string; options: { value: string; label: string }[]; value: string; onChange: (v: string) => void }) => (
    <div data-testid="dd" data-value={p.value}>
      {p.options.map((o) => (
        <button key={o.value} onClick={() => p.onChange(o.value)}>
          opt:{o.label}
        </button>
      ))}
    </div>
  ),
}));
vi.mock("@/components/pages/website-cms/news/BlogEditor", () => ({
  BlogEditor: (p: { value: string; onChange: (v: string) => void; placeholder: string }) => (
    <textarea data-testid="editor" value={p.value} placeholder={p.placeholder} onChange={(e) => p.onChange(e.target.value)} />
  ),
}));
vi.mock("./NewsImageUpload", () => ({
  NewsImageUpload: (p: { preview: string | null; onRemove: () => void; onFileChange: () => void; onDrop: () => void; onDragOver: () => void }) => (
    <div data-testid="upload" data-preview={p.preview ?? ""}>
      <button onClick={p.onRemove}>remove</button>
      <button onClick={p.onFileChange}>file</button>
      <button onClick={p.onDrop}>drop</button>
      <button onClick={p.onDragOver}>over</button>
    </div>
  ),
}));

import { NewsFormFields } from "./NewsFormFields";

const props = () => ({
  title: "T",
  setTitle: vi.fn(),
  content: "<p>c</p>",
  setContent: vi.fn(),
  summary: "S",
  setSummary: vi.fn(),
  categoryId: "c1",
  setCategoryId: vi.fn(),
  categories: [{ id: "c1", name: "Tips" }],
  preview: "pv",
  onFileChange: vi.fn(),
  onDrop: vi.fn(),
  onDragOver: vi.fn(),
  onImageRemove: vi.fn(),
});

describe("NewsFormFields", () => {
  afterEach(cleanup);

  it("renders the current values", () => {
    render(<NewsFormFields {...props()} />);
    expect((screen.getByPlaceholderText("Enter post title…") as HTMLInputElement).value).toBe("T");
    expect((screen.getByPlaceholderText("A brief summary outline…") as HTMLTextAreaElement).value).toBe("S");
    expect((screen.getByTestId("editor") as HTMLTextAreaElement).value).toBe("<p>c</p>");
    expect(screen.getByTestId("dd").getAttribute("data-value")).toBe("c1");
    expect(screen.getByTestId("upload").getAttribute("data-preview")).toBe("pv");
  });

  it("propagates edits to the setters", () => {
    const p = props();
    render(<NewsFormFields {...p} />);
    fireEvent.change(screen.getByPlaceholderText("Enter post title…"), { target: { value: "New" } });
    expect(p.setTitle).toHaveBeenCalledWith("New");
    fireEvent.change(screen.getByPlaceholderText("A brief summary outline…"), { target: { value: "Sum" } });
    expect(p.setSummary).toHaveBeenCalledWith("Sum");
    fireEvent.change(screen.getByTestId("editor"), { target: { value: "<b>x</b>" } });
    expect(p.setContent).toHaveBeenCalledWith("<b>x</b>");
    fireEvent.click(screen.getByText("opt:Tips"));
    expect(p.setCategoryId).toHaveBeenCalledWith("c1");
  });

  it("wires the upload handlers through", () => {
    const p = props();
    render(<NewsFormFields {...p} />);
    fireEvent.click(screen.getByText("remove"));
    fireEvent.click(screen.getByText("file"));
    fireEvent.click(screen.getByText("drop"));
    fireEvent.click(screen.getByText("over"));
    expect(p.onImageRemove).toHaveBeenCalledTimes(1);
    expect(p.onFileChange).toHaveBeenCalledTimes(1);
    expect(p.onDrop).toHaveBeenCalledTimes(1);
    expect(p.onDragOver).toHaveBeenCalledTimes(1);
  });
});
