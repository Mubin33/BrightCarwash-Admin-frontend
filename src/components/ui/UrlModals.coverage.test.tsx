// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup, act } from "@testing-library/react";

vi.mock("@/hooks/usePermission", () => ({ usePermission: () => true }));

import { ImageModal } from "./ImageModal";
import { LinkModal } from "./LinkModal";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const input = (ph: string) => screen.getByPlaceholderText(ph) as HTMLInputElement;

describe("ImageModal", () => {
  it("renders nothing when closed", () => {
    render(<ImageModal isOpen={false} onClose={vi.fn()} onSave={vi.fn()} />);
    expect(screen.queryByText("Insert Image")).toBeNull();
  });

  it("starts from initialUrl, shows a preview and focuses the input", () => {
    vi.useFakeTimers();
    render(<ImageModal isOpen onClose={vi.fn()} onSave={vi.fn()} initialUrl="https://example.com/a.png" />);
    expect(input("https://example.com/image.jpg").value).toBe("https://example.com/a.png");
    expect(screen.getByAltText("Image preview").getAttribute("src")).toBe("https://example.com/a.png");
    act(() => {
      vi.advanceTimersByTime(150);
    });
    expect(document.activeElement).toBe(input("https://example.com/image.jpg"));
  });

  it("only previews http(s) URLs and clears the preview on load error", () => {
    render(<ImageModal isOpen onClose={vi.fn()} onSave={vi.fn()} />);
    const field = input("https://example.com/image.jpg");
    expect(screen.queryByAltText("Image preview")).toBeNull();
    fireEvent.change(field, { target: { value: "ftp://example.com/a.png" } });
    expect(screen.queryByAltText("Image preview")).toBeNull();
    fireEvent.change(field, { target: { value: "http://example.com/a.png" } });
    fireEvent.error(screen.getByAltText("Image preview"));
    expect(screen.queryByAltText("Image preview")).toBeNull();
  });

  it("saves the trimmed URL and closes via the button", () => {
    const onSave = vi.fn();
    const onClose = vi.fn();
    render(<ImageModal isOpen onClose={onClose} onSave={onSave} />);
    fireEvent.change(input("https://example.com/image.jpg"), { target: { value: "  https://example.com/x.png  " } });
    fireEvent.click(screen.getByText("Insert Image", { selector: "button" }));
    expect(onSave).toHaveBeenCalledWith("https://example.com/x.png");
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("saves on Enter and ignores other keys", () => {
    const onSave = vi.fn();
    const onClose = vi.fn();
    render(<ImageModal isOpen onClose={onClose} onSave={onSave} />);
    const field = input("https://example.com/image.jpg");
    fireEvent.change(field, { target: { value: "https://example.com/e.png" } });
    fireEvent.keyDown(field, { key: "a" });
    expect(onSave).not.toHaveBeenCalled();
    fireEvent.keyDown(field, { key: "Enter" });
    expect(onSave).toHaveBeenCalledWith("https://example.com/e.png");
    expect(onClose).toHaveBeenCalled();
  });

  it("refuses to save an empty URL (button disabled, Enter ignored)", () => {
    const onSave = vi.fn();
    render(<ImageModal isOpen onClose={vi.fn()} onSave={onSave} />);
    const field = input("https://example.com/image.jpg");
    fireEvent.change(field, { target: { value: "   " } });
    expect((screen.getByText("Insert Image", { selector: "button" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.keyDown(field, { key: "Enter" });
    expect(onSave).not.toHaveBeenCalled();
  });

  it("Cancel closes without saving", () => {
    const onSave = vi.fn();
    const onClose = vi.fn();
    render(<ImageModal isOpen onClose={onClose} onSave={onSave} />);
    fireEvent.click(screen.getByText("Cancel"));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onSave).not.toHaveBeenCalled();
  });
});

describe("LinkModal", () => {
  it("renders nothing when closed", () => {
    render(<LinkModal isOpen={false} onClose={vi.fn()} onSave={vi.fn()} />);
    expect(screen.queryByText("Insert Link")).toBeNull();
  });

  it("prefixes https:// when the scheme is missing", () => {
    const onSave = vi.fn();
    const onClose = vi.fn();
    render(<LinkModal isOpen onClose={onClose} onSave={onSave} />);
    fireEvent.change(input("https://example.com"), { target: { value: " example.com/page " } });
    fireEvent.click(screen.getByText("Insert Link", { selector: "button" }));
    expect(onSave).toHaveBeenCalledWith("https://example.com/page");
    expect(onClose).toHaveBeenCalled();
  });

  it("keeps an existing http:// or https:// scheme", () => {
    const onSave = vi.fn();
    render(<LinkModal isOpen onClose={vi.fn()} onSave={onSave} />);
    const field = input("https://example.com");
    fireEvent.change(field, { target: { value: "http://example.com" } });
    fireEvent.keyDown(field, { key: "Enter" });
    expect(onSave).toHaveBeenLastCalledWith("http://example.com");
    fireEvent.change(field, { target: { value: "https://example.com/s" } });
    fireEvent.keyDown(field, { key: "Enter" });
    expect(onSave).toHaveBeenLastCalledWith("https://example.com/s");
  });

  it("starts from initialUrl and focuses the field after a tick", () => {
    vi.useFakeTimers();
    render(<LinkModal isOpen onClose={vi.fn()} onSave={vi.fn()} initialUrl="https://example.com/init" />);
    expect(input("https://example.com").value).toBe("https://example.com/init");
    act(() => {
      vi.advanceTimersByTime(150);
    });
    expect(document.activeElement).toBe(input("https://example.com"));
  });

  it("ignores empty input and other keys; Cancel closes", () => {
    const onSave = vi.fn();
    const onClose = vi.fn();
    render(<LinkModal isOpen onClose={onClose} onSave={onSave} />);
    const field = input("https://example.com");
    fireEvent.keyDown(field, { key: "x" });
    fireEvent.keyDown(field, { key: "Enter" });
    expect(onSave).not.toHaveBeenCalled();
    expect((screen.getByText("Insert Link", { selector: "button" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByText("Cancel"));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
