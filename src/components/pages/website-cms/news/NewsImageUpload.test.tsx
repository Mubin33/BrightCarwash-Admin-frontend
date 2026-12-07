// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import React from "react";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";

vi.mock("@/components/ui/Icon", () => ({ Icon: ({ name }: { name: string }) => <i data-icon={name} /> }));

import { NewsImageUpload } from "./NewsImageUpload";

const setup = (preview: string | null) => {
  const p = {
    onFileChange: vi.fn(),
    onDrop: vi.fn(),
    onDragOver: vi.fn(),
    onRemove: vi.fn(),
  };
  const r = render(<NewsImageUpload preview={preview} {...p} />);
  return { ...r, ...p };
};

describe("NewsImageUpload", () => {
  afterEach(cleanup);

  it("shows the upload prompt and restricts file types when there is no preview", () => {
    const { container } = setup(null);
    expect(screen.getByText("Drag & drop or click to upload")).toBeTruthy();
    expect(screen.queryByAltText("Preview")).toBeNull();
    const input = container.querySelector("#coverImage") as HTMLInputElement;
    expect(input.accept).toBe("image/png,image/jpeg,image/webp");
    expect(input.accept).not.toContain("svg");
  });

  it("shows the preview image and remove button", () => {
    setup("data:image/png;base64,AAA");
    expect((screen.getByAltText("Preview") as HTMLImageElement).src).toBe("data:image/png;base64,AAA");
    expect(screen.queryByText("Drag & drop or click to upload")).toBeNull();
  });

  it("forwards file change, drag over and drop events", () => {
    const { container, onFileChange, onDrop, onDragOver } = setup(null);
    const input = container.querySelector("#coverImage") as HTMLInputElement;
    fireEvent.change(input, { target: { files: [new File(["x"], "a.png", { type: "image/png" })] } });
    expect(onFileChange).toHaveBeenCalledTimes(1);
    const zone = screen.getByText("Drag & drop or click to upload").closest("div.border-dashed") as HTMLElement;
    fireEvent.dragOver(zone);
    fireEvent.drop(zone);
    expect(onDragOver).toHaveBeenCalledTimes(1);
    expect(onDrop).toHaveBeenCalledTimes(1);
  });

  it("clicking the drop zone opens the hidden file input", () => {
    const { container } = setup(null);
    const input = container.querySelector("#coverImage") as HTMLInputElement;
    const click = vi.spyOn(input, "click").mockImplementation(() => {});
    fireEvent.click(screen.getByText("Drag & drop or click to upload"));
    expect(click).toHaveBeenCalledTimes(1);
  });

  it("does not throw when the file input is absent from the document", () => {
    const { container } = setup(null);
    const zone = container.querySelector("div.border-dashed") as HTMLElement;
    const input = container.querySelector("#coverImage") as HTMLInputElement;
    input.id = "other";
    expect(() => fireEvent.click(zone)).not.toThrow();
  });

  it("remove button calls onRemove without re-opening the file picker", () => {
    const { container, onRemove } = setup("data:image/png;base64,AAA");
    const input = container.querySelector("#coverImage") as HTMLInputElement;
    const click = vi.spyOn(input, "click").mockImplementation(() => {});
    fireEvent.click(screen.getByRole("button"));
    expect(onRemove).toHaveBeenCalledTimes(1);
    expect(click).not.toHaveBeenCalled();
  });
});
