// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ImageWithFallback } from "./ImageWithFallback";

const fallback = <span data-testid="fallback">fallback</span>;

describe("ImageWithFallback", () => {
  afterEach(cleanup);

  it("renders the image when the source loads", () => {
    render(<ImageWithFallback src="https://cdn.test/a.jpg" alt="A" fallback={fallback} />);
    expect(screen.getByAltText("A").getAttribute("src")).toBe("https://cdn.test/a.jpg");
    expect(screen.queryByTestId("fallback")).toBeNull();
  });

  it("renders the fallback when there is no source", () => {
    render(<ImageWithFallback src={null} alt="A" fallback={fallback} />);
    expect(screen.getByTestId("fallback")).toBeTruthy();
    expect(screen.queryByRole("img")).toBeNull();
  });

  it("swaps to the fallback when the image fails to load, never leaving a broken image", () => {
    render(<ImageWithFallback src="https://blocked.test/a.jpg" alt="A" fallback={fallback} />);
    fireEvent.error(screen.getByAltText("A"));
    expect(screen.getByTestId("fallback")).toBeTruthy();
    expect(screen.queryByAltText("A")).toBeNull();
  });

  it("tries a new source again after an earlier one failed", () => {
    const { rerender } = render(
      <ImageWithFallback src="https://blocked.test/a.jpg" alt="A" fallback={fallback} />,
    );
    fireEvent.error(screen.getByAltText("A"));
    expect(screen.getByTestId("fallback")).toBeTruthy();

    rerender(<ImageWithFallback src="https://cdn.test/b.jpg" alt="A" fallback={fallback} />);
    expect(screen.getByAltText("A").getAttribute("src")).toBe("https://cdn.test/b.jpg");
  });

  it("uses an empty alt when none is given", () => {
    const { container } = render(<ImageWithFallback src="https://cdn.test/a.jpg" fallback={fallback} />);
    expect(container.querySelector("img")?.getAttribute("alt")).toBe("");
  });
});
