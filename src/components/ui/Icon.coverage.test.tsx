// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";

vi.mock("next/image", () => ({
  default: ({ src, alt, width, height, className, style }: Record<string, unknown>) => (
    <img src={src as string} alt={alt as string} width={width as number} height={height as number} className={className as string} style={style as React.CSSProperties} />
  ),
}));

import { Icon } from "./Icon";

afterEach(cleanup);

describe("Icon", () => {
  it("renders an <img> from the svg path with defaults", () => {
    const { container } = render(<Icon name="export" />);
    const img = container.querySelector("img")!;
    expect(img.getAttribute("src")).toBe("/icons/svgs/export.svg");
    expect(img.getAttribute("alt")).toBe("export icon");
    expect(img.getAttribute("width")).toBe("20");
    expect(img.getAttribute("height")).toBe("20");
    expect(img.className).toContain("shrink-0");
  });
  it("applies size, class and opacity to the image", () => {
    const { container } = render(<Icon name="x" width={10} height={12} className="foo" opacity={0.5} />);
    const img = container.querySelector("img")!;
    expect(img.getAttribute("width")).toBe("10");
    expect(img.className).toContain("foo");
    expect(img.style.opacity).toBe("0.5");
  });
  it("renders a masked span when a colour is provided", () => {
    const { container } = render(<Icon name="rise" color="#ff0000" width={14} height={15} opacity={0.4} className="bar" />);
    expect(container.querySelector("img")).toBeNull();
    const span = container.querySelector("span")!;
    expect(span.className).toContain("bar");
    expect(span.style.width).toBe("14px");
    expect(span.style.height).toBe("15px");
    expect(span.style.opacity).toBe("0.4");
    expect(span.style.backgroundColor).toBe("rgb(255, 0, 0)");
  });
});
