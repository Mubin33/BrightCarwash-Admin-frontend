// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React from "react";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";

vi.mock("@/hooks/usePermission", () => ({ usePermission: () => true }));

import EditBusinessHoursModal from "./EditBusinessHoursModal";
import { EditBusinessHoursTimeRow } from "./EditBusinessHoursTimeRow";

const hours = {
  sunday: { start_time: "09:00", end_time: "10:00" },
  mondayThursday: { start_time: "11:00", end_time: "12:00" },
  fridaySaturday: { start_time: "13:00", end_time: "14:00" },
};

type Props = React.ComponentProps<typeof EditBusinessHoursModal>;
function setup(over: Partial<Props> = {}) {
  const fns = { onClose: vi.fn(), onSave: vi.fn(), onChange: vi.fn() };
  const props: Props = { isOpen: true, hours, isUpdating: false, ...fns, ...over };
  const utils = render(<EditBusinessHoursModal {...props} />);
  return { ...fns, ...utils, rerender: (p: Partial<Props>) => utils.rerender(<EditBusinessHoursModal {...props} {...p} />) };
}
const times = () => [...document.querySelectorAll<HTMLInputElement>('input[type="time"]')];

describe("EditBusinessHoursModal", () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(cleanup);

  it("renders nothing while closed", () => {
    const { container } = setup({ isOpen: false });
    expect(container.innerHTML).toBe("");
  });

  it("fades in after mount and shows the edit wording", async () => {
    const { container } = setup();
    expect(screen.getByText("Edit Business Hours")).toBeTruthy();
    expect(screen.getByText("Update your business operating hours.")).toBeTruthy();
    expect(container.firstElementChild!.className).toContain("opacity-0");
    await waitFor(() => expect(container.firstElementChild!.className).toContain("opacity-100"));
  });

  it("shows create wording", () => {
    setup({ isCreating: true });
    expect(screen.getByText("Create Business Hours")).toBeTruthy();
    expect(screen.getByText("Create Hours")).toBeTruthy();
  });

  it("unmounts after closing", async () => {
    const { rerender, container } = setup();
    await waitFor(() => expect(container.firstElementChild!.className).toContain("opacity-100"));
    rerender({ isOpen: false });
    await waitFor(() => expect(container.innerHTML).toBe(""));
  });

  it("routes each of the six inputs to onChange with day and field", () => {
    const { onChange } = setup();
    const inputs = times();
    expect(inputs.map((i) => i.value)).toEqual(["09:00", "10:00", "11:00", "12:00", "13:00", "14:00"]);
    const expected = [
      ["sunday", "start_time"], ["sunday", "end_time"],
      ["mondayThursday", "start_time"], ["mondayThursday", "end_time"],
      ["fridaySaturday", "start_time"], ["fridaySaturday", "end_time"],
    ];
    inputs.forEach((el, i) => fireEvent.change(el, { target: { value: `0${i}:30` } }));
    expect(onChange.mock.calls).toEqual(expected.map(([d, f], i) => [d, f, `0${i}:30`]));
  });

  it("Cancel, × and backdrop close; Save saves", () => {
    const { onClose, onSave, container } = setup();
    fireEvent.click(screen.getByText("Cancel"));
    fireEvent.click(screen.getByText("×"));
    fireEvent.mouseDown(container.firstElementChild!);
    expect(onClose).toHaveBeenCalledTimes(3);
    fireEvent.click(screen.getByText("Update Hours"));
    expect(onSave).toHaveBeenCalledTimes(1);
  });

  it("clicking inside the dialog does not close it", () => {
    const { onClose } = setup();
    fireEvent.mouseDown(screen.getByText("Edit Business Hours"));
    expect(onClose).not.toHaveBeenCalled();
  });

  it("cannot be dismissed while saving, and shows progress wording", () => {
    const { onClose, container } = setup({ isUpdating: true });
    fireEvent.mouseDown(container.firstElementChild!);
    expect(onClose).not.toHaveBeenCalled();
    expect((screen.getByText("×") as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByText("Cancel") as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByText("Updating...") as HTMLButtonElement).disabled).toBe(true);
    cleanup();
    setup({ isUpdating: true, isCreating: true });
    expect(screen.getByText("Creating...")).toBeTruthy();
  });
});

describe("EditBusinessHoursTimeRow", () => {
  afterEach(cleanup);
  it("renders values and reports changes", () => {
    const onStartChange = vi.fn();
    const onEndChange = vi.fn();
    render(
      <EditBusinessHoursTimeRow label="Sunday" startTime="08:00" endTime="09:00" onStartChange={onStartChange} onEndChange={onEndChange} />,
    );
    expect(screen.getByText("Sunday")).toBeTruthy();
    const [s, e] = times();
    expect([s.value, e.value]).toEqual(["08:00", "09:00"]);
    fireEvent.change(s, { target: { value: "07:00" } });
    fireEvent.change(e, { target: { value: "20:00" } });
    expect(onStartChange).toHaveBeenCalledWith("07:00");
    expect(onEndChange).toHaveBeenCalledWith("20:00");
  });
});
