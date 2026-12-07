// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";

vi.mock("react-country-flag", () => ({
  default: ({ countryCode }: { countryCode: string }) => <span data-testid="flag" data-code={countryCode} />,
}));

import { LanguageSelector } from "./LanguageSelector";

afterEach(cleanup);

describe("LanguageSelector", () => {
  it("defaults to EN and keeps the list closed", () => {
    render(<LanguageSelector />);
    expect(screen.getByText("EN")).toBeTruthy();
    expect(screen.queryByText("BN")).toBeNull();
    expect(screen.getAllByTestId("flag")[0].getAttribute("data-code")).toBe("US");
  });

  it("opens, selects another language and closes", () => {
    render(<LanguageSelector />);
    fireEvent.click(screen.getAllByRole("button")[0]);
    expect(screen.getAllByRole("button").length).toBe(4);
    fireEvent.click(screen.getAllByRole("button")[2]); // BD / BN
    expect(screen.getAllByRole("button").length).toBe(1);
    expect(screen.getByText("BN")).toBeTruthy();
    expect(screen.getAllByTestId("flag")[0].getAttribute("data-code")).toBe("BD");
  });

  it("closes on outside mousedown but not on inside mousedown", () => {
    render(
      <div>
        <LanguageSelector />
        <p>outside</p>
      </div>,
    );
    fireEvent.click(screen.getAllByRole("button")[0]);
    fireEvent.mouseDown(screen.getAllByRole("button")[0]);
    expect(screen.getAllByRole("button").length).toBe(4);
    fireEvent.mouseDown(screen.getByText("outside"));
    expect(screen.getAllByRole("button").length).toBe(1);
  });

  it("toggles closed when the trigger is clicked twice", () => {
    render(<LanguageSelector />);
    const trigger = screen.getAllByRole("button")[0];
    fireEvent.click(trigger);
    fireEvent.click(trigger);
    expect(screen.getAllByRole("button").length).toBe(1);
  });
});
