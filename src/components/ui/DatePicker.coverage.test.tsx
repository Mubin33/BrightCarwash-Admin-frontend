// @vitest-environment jsdom
import { describe, it, test, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";

import { DatePicker } from "./DatePicker";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2025, 5, 15, 12, 0, 0)); // 15 Jun 2025 (local)
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const trigger = () => screen.getAllByRole("button")[0] as HTMLButtonElement;
const dayButtons = () =>
  screen
    .getAllByRole("button")
    .filter((b) => /^\d{1,2}$/.test(b.textContent || "")) as HTMLButtonElement[];

describe("DatePicker", () => {
  it("shows the placeholder (default and custom) when there is no value", () => {
    const { unmount } = render(<DatePicker value="" onChange={vi.fn()} />);
    expect(screen.getByText("Select date")).toBeTruthy();
    unmount();
    render(<DatePicker value="" onChange={vi.fn()} placeholder="Pick" className="cls" />);
    expect(screen.getByText("Pick")).toBeTruthy();
  });

  it("formats a valid value and ignores an invalid one", () => {
    const { unmount } = render(<DatePicker value="2025-01-20T12:00:00" onChange={vi.fn()} />);
    expect(screen.getByText("Jan 20, 2025")).toBeTruthy();
    unmount();
    render(<DatePicker value="not-a-date" onChange={vi.fn()} />);
    expect(screen.getByText("Select date")).toBeTruthy();
  });

  it("opens, shows the month grid and selects a day (yyyy-MM-dd) then closes", () => {
    const onChange = vi.fn();
    render(<DatePicker value="" onChange={onChange} />);
    fireEvent.click(trigger());
    expect(screen.getByText("Today")).toBeTruthy();
    expect((screen.getAllByRole("combobox")[0] as HTMLSelectElement).value).toBe("5");
    fireEvent.click(dayButtons().find((b) => b.textContent === "10" && !b.disabled)!);
    expect(onChange).toHaveBeenCalledWith("2025-06-10");
    expect(screen.queryByText("Today")).toBeNull();
    expect(screen.getByText("Jun 10, 2025")).toBeTruthy();
  });

  it("disables days that belong to adjacent months", () => {
    render(<DatePicker value="" onChange={vi.fn()} />);
    fireEvent.click(trigger());
    // June 2025 starts on a Sunday and ends on a Monday: trailing days of July are disabled
    expect(dayButtons().filter((b) => b.disabled).length).toBeGreaterThan(0);
  });

  // Regression: each calendar cell is a distinct date, so the 1st sits under its own weekday
  // and a month starting on a Sunday (June 2025) still shows all 30 days.
  test("shows every day of the month (June 2025 has 30)", () => {
    render(<DatePicker value="" onChange={vi.fn()} />);
    fireEvent.click(trigger());
    expect(dayButtons().filter((b) => !b.disabled).length).toBe(30);
  });

  it("highlights the selected day and today", () => {
    render(<DatePicker value="2025-06-20T12:00:00" onChange={vi.fn()} />);
    fireEvent.click(trigger());
    const enabled = dayButtons().filter((b) => !b.disabled);
    expect(enabled.find((b) => b.textContent === "20")!.className).toContain("bg-sky-500");
    expect(enabled.find((b) => b.textContent === "15")!.className).toContain("text-sky-600");
  });

  it("navigates months and years", () => {
    render(<DatePicker value="" onChange={vi.fn()} />);
    fireEvent.click(trigger());
    const [monthSel, yearSel] = screen.getAllByRole("combobox") as HTMLSelectElement[];
    const buttons = screen.getAllByRole("button");
    // prev month (first button after trigger), next month (button before the day grid)
    fireEvent.click(buttons[1]);
    expect(monthSel.value).toBe("4");
    const nextBtn = screen.getAllByRole("button")[2];
    fireEvent.click(nextBtn);
    fireEvent.click(nextBtn);
    expect(monthSel.value).toBe("6");
    fireEvent.change(monthSel, { target: { value: "0" } });
    expect(monthSel.value).toBe("0");
    fireEvent.change(yearSel, { target: { value: "2027" } });
    expect(yearSel.value).toBe("2027");
  });

  it("Today selects the current date", () => {
    const onChange = vi.fn();
    render(<DatePicker value="2024-01-01T12:00:00" onChange={onChange} />);
    fireEvent.click(trigger());
    fireEvent.click(screen.getByText("Today"));
    expect(onChange).toHaveBeenCalledWith("2025-06-15");
  });

  it("does not open when disabled", () => {
    render(<DatePicker value="" onChange={vi.fn()} disabled />);
    expect(trigger().disabled).toBe(true);
    fireEvent.click(trigger());
    expect(screen.queryByText("Today")).toBeNull();
  });

  it("toggles closed on a second click and closes on outside mousedown only", () => {
    render(
      <div>
        <DatePicker value="" onChange={vi.fn()} />
        <p>outside</p>
      </div>,
    );
    fireEvent.click(trigger());
    fireEvent.mouseDown(screen.getByText("Today"));
    expect(screen.queryByText("Today")).not.toBeNull();
    fireEvent.mouseDown(screen.getByText("outside"));
    expect(screen.queryByText("Today")).toBeNull();
    fireEvent.click(trigger());
    fireEvent.click(trigger());
    expect(screen.queryByText("Today")).toBeNull();
  });

  // A yyyy-MM-dd value (the format this component emits) is parsed as a local calendar date, not UTC
  test("round-trips its own yyyy-MM-dd output without shifting the day in negative-offset time zones", () => {
    const previous = process.env.TZ;
    process.env.TZ = "America/New_York";
    try {
      render(<DatePicker value="2025-01-10" onChange={vi.fn()} />);
      expect(screen.getByText("Jan 10, 2025")).toBeTruthy();
    } finally {
      if (previous === undefined) delete process.env.TZ;
      else process.env.TZ = previous;
    }
  });
});
