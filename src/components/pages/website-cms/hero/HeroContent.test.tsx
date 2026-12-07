// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import React from "react";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";

const h = vi.hoisted(() => ({
  handleSave: vi.fn(),
  loadError: null as null | { message: string },
  refetch: vi.fn(),
  // Stable reference: the component re-syncs its form whenever this object changes.
  initialData: {
    eyebrowText: "e",
    mainHeadline: "h",
    subtext: "s",
    starRating: "4.9",
    carsWashed: "1",
    avgTime: "15",
    backgroundImageUrl: [] as string[],
    bannerImageUrl: undefined,
    status: "form",
    textAlignment: "left",
  },
}));

vi.mock("@/hooks/useHeroData", () => ({
  useHeroData: () => ({
    initialData: h.initialData,
    isLoading: false,
    isUpdating: false,
    handleImageUpload: vi.fn(),
    handleSave: h.handleSave,
    loadError: h.loadError,
    refetch: h.refetch,
  }),
}));
vi.mock("./HeroBackgroundImage", () => ({ HeroBackgroundImage: () => null }));
vi.mock("./HeroTextContent", () => ({ HeroTextContent: () => null }));
vi.mock("./HeroHeader", () => ({
  HeroHeader: ({ onSave }: { onSave: () => void }) => <button onClick={onSave}>Update</button>,
}));
vi.mock("./HeroRightSideContent", () => ({
  HeroRightSideContent: ({
    status,
    onStatusChange,
  }: {
    status: string;
    onStatusChange: (s: "form" | "banner" | "hidden") => void;
  }) => (
    <div>
      <span data-testid="status">{status}</span>
      <button onClick={() => onStatusChange("banner")}>Banner</button>
      <button onClick={() => onStatusChange("hidden")}>Hidden</button>
    </div>
  ),
}));

import { HeroContent } from "./HeroContent";

describe("HeroContent right side status (UAT bug 4)", () => {
  afterEach(() => {
    cleanup();
    h.handleSave.mockReset();
  });

  it("changing the status does not save, so no update toast shows before Update", () => {
    render(<HeroContent />);
    fireEvent.click(screen.getByText("Banner"));
    expect(screen.getByTestId("status").textContent).toBe("banner");
    expect(h.handleSave).not.toHaveBeenCalled();
  });

  it("clicking Update saves the chosen status", () => {
    render(<HeroContent />);
    fireEvent.click(screen.getByText("Hidden"));
    fireEvent.click(screen.getByText("Update"));
    expect(h.handleSave).toHaveBeenCalledTimes(1);
    expect(h.handleSave.mock.calls[0][0]).toMatchObject({ status: "hidden" });
  });
});

// A-24 (#215): a failed read must not show a blank hero that Update then publishes.
describe("HeroContent failed read", () => {
  afterEach(() => {
    cleanup();
    h.loadError = null;
    h.handleSave.mockReset();
    h.refetch.mockReset();
  });

  it("shows the load error with Retry and no editor, so Save cannot send an update", () => {
    h.loadError = { message: "Request failed: 500" };
    render(<HeroContent />);
    const alert = screen.getByRole("alert");
    expect(alert.textContent).toMatch(/Failed to load the hero section/);
    expect(alert.textContent).toMatch(/Request failed: 500/);
    expect(screen.queryByText("Update")).toBeNull();
    expect(screen.queryByText("Banner")).toBeNull();
    fireEvent.click(screen.getByText("Retry"));
    expect(h.refetch).toHaveBeenCalledTimes(1);
    expect(h.handleSave).not.toHaveBeenCalled();
  });
});
