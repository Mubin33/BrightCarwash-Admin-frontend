// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import React from "react";
import { render, screen, cleanup } from "@testing-library/react";

vi.mock("@/components/ui/Icon", () => ({ Icon: ({ name }: { name: string }) => <i data-testid="icon" data-name={name} /> }));

import { ComingSoon } from "./ComingSoon";
import WebsiteCMSPage from "./page";

describe("ComingSoon", () => {
  afterEach(cleanup);

  it("renders the given title and description", () => {
    render(<ComingSoon title="Soon" description="Custom text" />);
    expect(screen.getByText("Soon")).toBeTruthy();
    expect(screen.getByText("Custom text")).toBeTruthy();
    expect(screen.getByTestId("icon").dataset.name).toBe("website-cms");
  });

  it("falls back to the default description", () => {
    render(<ComingSoon title="Soon" />);
    expect(screen.getByText(/coming soon\. We're working hard/)).toBeTruthy();
  });

  it("the Website CMS page renders the placeholder", () => {
    render(<WebsiteCMSPage />);
    expect(screen.getByText("Website CMS")).toBeTruthy();
    expect(screen.getByText(/hero sections, testimonials, news, gallery, and FAQ/)).toBeTruthy();
  });
});

describe("ComingSoon contrast (#176)", () => {
  it("renders the description with the muted token", () => {
    render(<ComingSoon title="Soon" description="Custom text" />);
    expect(screen.getByText("Custom text").className).toContain("text-muted");
  });
});
