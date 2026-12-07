// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import React from "react";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any

const h = vi.hoisted(() => ({
  granted: true,
  toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
  query: {} as Any,
  edit: vi.fn(),
  updating: false,
}));

vi.mock("react-toastify", () => ({ toast: h.toast }));
vi.mock("@/hooks/usePermission", () => ({ usePermission: () => h.granted }));
vi.mock("@/components/ui/Icon", () => ({ Icon: () => <i /> }));
vi.mock("@/services/businessHours.api", () => ({
  useGetBusinessHoursQuery: () => h.query,
  useEditBusinessHoursMutation: () => [h.edit, { isLoading: h.updating }],
}));

import BusinessHours from "./BusinessHours";

const data = {
  section_key: "bh",
  section_type: "business_hours",
  is_active: false,
  sort_order: 4,
  content: {
    sunday: { start_time: "09:00", end_time: "17:30" },
    mondayThursday: { start_time: "08:00", end_time: "20:00" },
    fridaySaturday: { start_time: "10:15", end_time: "22:00" },
  },
};

describe("BusinessHours", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.granted = true;
    h.updating = false;
    h.query = { data, isLoading: false, isFetching: false };
    h.edit.mockReturnValue({ unwrap: () => Promise.resolve({}) });
  });
  afterEach(cleanup);

  it("shows a skeleton and a disabled button while loading", () => {
    h.query = { data: undefined, isLoading: true, isFetching: true };
    const { container } = render(<BusinessHours />);
    expect(container.querySelectorAll(".animate-pulse")).toHaveLength(3);
    const btn = screen.getByText("Loading...") as HTMLButtonElement;
    expect(btn.disabled).toBe(true);
  });

  it("shows formatted hours for each day group", () => {
    render(<BusinessHours />);
    expect(screen.getByText("9:00 AM - 5:30 PM")).toBeTruthy();
    expect(screen.getByText("8:00 AM - 8:00 PM")).toBeTruthy();
    expect(screen.getByText("10:15 AM - 10:00 PM")).toBeTruthy();
    expect(screen.getByText("Edit Hours")).toBeTruthy();
  });

  it("shows placeholders when times are missing, and raw text for unparseable times", () => {
    h.query = {
      ...h.query,
      data: { ...data, content: { sunday: { start_time: "", end_time: "" }, mondayThursday: { start_time: "xx", end_time: "yy" }, fridaySaturday: undefined } },
    };
    render(<BusinessHours />);
    expect(screen.getAllByText("--:-- - --:--")).toHaveLength(2);
    expect(screen.getByText("xx - yy")).toBeTruthy();
  });

  it("handles a record whose content is missing", () => {
    h.query = { ...h.query, data: { ...data, content: undefined } };
    render(<BusinessHours />);
    expect(screen.getAllByText("--:-- - --:--")).toHaveLength(3);
  });

  it("shows the empty state with a create button when nothing is configured", () => {
    h.query = { data: undefined, isLoading: false, isFetching: false };
    render(<BusinessHours />);
    expect(screen.getByText("No business hours configured yet.")).toBeTruthy();
    expect(screen.getByText("Create Hours")).toBeTruthy();
    expect(screen.getByText("Create Business Hours")).toBeTruthy();
  });

  it("hides every create/edit button without the website-sections:create permission", () => {
    h.granted = false;
    h.query = { data: undefined, isLoading: false, isFetching: false };
    render(<BusinessHours />);
    expect(screen.queryByText("Create Hours")).toBeNull();
    expect(screen.queryByText("Create Business Hours")).toBeNull();
    cleanup();
    h.query = { data, isLoading: false, isFetching: false };
    render(<BusinessHours />);
    expect(screen.queryByText("Edit Hours")).toBeNull();
  });

  it("opens the edit modal pre-filled, and closes it with Cancel", async () => {
    render(<BusinessHours />);
    fireEvent.click(screen.getByText("Edit Hours"));
    expect(screen.getByText("Edit Business Hours")).toBeTruthy();
    const inputs = document.querySelectorAll<HTMLInputElement>('input[type="time"]');
    expect([...inputs].map((i) => i.value)).toEqual(["09:00", "17:30", "08:00", "20:00", "10:15", "22:00"]);
    fireEvent.click(screen.getByText("Cancel"));
    await waitFor(() => expect(screen.queryByText("Edit Business Hours")).toBeNull());
  });

  it("defaults the form to 08:00-18:00 when stored values are blank", () => {
    h.query = {
      ...h.query,
      data: { ...data, content: { sunday: { start_time: "", end_time: "" } } },
    };
    render(<BusinessHours />);
    fireEvent.click(screen.getByText("Edit Hours"));
    const inputs = document.querySelectorAll<HTMLInputElement>('input[type="time"]');
    expect([...inputs].map((i) => i.value)).toEqual(["08:00", "18:00", "08:00", "18:00", "08:00", "18:00"]);
  });

  it("defaults when editing with no stored data (create flow)", () => {
    h.query = { data: undefined, isLoading: false, isFetching: false };
    render(<BusinessHours />);
    fireEvent.click(screen.getByText("Create Hours"));
    expect(screen.getByText("Set up your business operating hours.")).toBeTruthy();
    const inputs = document.querySelectorAll<HTMLInputElement>('input[type="time"]');
    expect(inputs[0].value).toBe("08:00");
  });

  it("saves only the edited content of an existing section and reports success", async () => {
    render(<BusinessHours />);
    fireEvent.click(screen.getByText("Edit Hours"));
    const inputs = document.querySelectorAll<HTMLInputElement>('input[type="time"]');
    fireEvent.change(inputs[0], { target: { value: "07:00" } });
    fireEvent.change(inputs[3], { target: { value: "21:00" } });
    fireEvent.click(screen.getByText("Update Hours"));
    await waitFor(() => expect(h.toast.success).toHaveBeenCalledWith("Timing updated successfully"));
    // A-24: is_active and sort_order are not edited here, so they are not sent (no silent re-enable).
    expect(h.edit).toHaveBeenCalledWith({
      section_name: "business_hours",
      body: {
        content: {
          sunday: { start_time: "07:00", end_time: "17:30" },
          mondayThursday: { start_time: "08:00", end_time: "21:00" },
          fridaySaturday: { start_time: "10:15", end_time: "22:00" },
        },
      },
    });
    await waitFor(() => expect(screen.queryByText("Edit Business Hours")).toBeNull());
  });

  it("creates new hours with default metadata", async () => {
    h.query = { data: undefined, isLoading: false, isFetching: false };
    render(<BusinessHours />);
    fireEvent.click(screen.getByText("Create Business Hours"));
    fireEvent.click(screen.getAllByText("Create Hours").pop()!);
    await waitFor(() => expect(h.toast.success).toHaveBeenCalledWith("Timing created successfully"));
    const body = h.edit.mock.calls[0][0].body;
    expect(body.section_key).toBe("business_hours");
    expect(body.section_type).toBe("business_hours");
    expect(body.is_active).toBe(true);
    expect(body.sort_order).toBe(1);
  });

  it("keeps the modal open and reports an update failure", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    h.edit.mockReturnValue({ unwrap: () => Promise.reject(new Error("500")) });
    render(<BusinessHours />);
    fireEvent.click(screen.getByText("Edit Hours"));
    fireEvent.click(screen.getByText("Update Hours"));
    await waitFor(() => expect(h.toast.error).toHaveBeenCalledWith("Failed to update Timing"));
    expect(screen.getByText("Edit Business Hours")).toBeTruthy();
    expect(h.toast.success).not.toHaveBeenCalled();
    err.mockRestore();
  });

  it("reports a create failure", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    h.query = { data: undefined, isLoading: false, isFetching: false };
    h.edit.mockReturnValue({ unwrap: () => Promise.reject(new Error("500")) });
    render(<BusinessHours />);
    fireEvent.click(screen.getByText("Create Business Hours"));
    fireEvent.click(screen.getAllByText("Create Hours").pop()!);
    await waitFor(() => expect(h.toast.error).toHaveBeenCalledWith("Failed to create Timing"));
    err.mockRestore();
  });

  // A-24 (#215): a failed read must not turn into default hours that Save then publishes.
  describe("A-24: failed read", () => {
    const failed = (extra: Record<string, unknown> = {}) => ({
      data: undefined,
      isLoading: false,
      isFetching: false,
      isError: true,
      error: { status: 500, data: "Request failed: 500" },
      refetch: vi.fn(),
      ...extra,
    });

    it("shows the load error instead of the create state, and offers Retry", () => {
      h.query = failed();
      render(<BusinessHours />);
      const alert = screen.getByRole("alert");
      expect(alert.textContent).toMatch(/Failed to load business hours/);
      expect(alert.textContent).toMatch(/Request failed: 500/);
      expect(screen.queryByText("No business hours configured yet.")).toBeNull();
      expect(screen.queryByText("Create Business Hours")).toBeNull();
      fireEvent.click(screen.getByText("Retry"));
      expect(h.query.refetch).toHaveBeenCalledTimes(1);
    });

    it("a 500 on load followed by Save sends zero update requests", () => {
      h.query = failed();
      render(<BusinessHours />);
      const edit = screen.getByText("Create Hours").closest("button") as HTMLButtonElement;
      expect(edit.disabled).toBe(true);
      fireEvent.click(edit);
      expect(screen.queryByText("Set up your business operating hours.")).toBeNull();
      expect(h.edit).not.toHaveBeenCalled();
    });

    it("blocks Edit when a refetch fails after an earlier good read", () => {
      h.query = failed({ data });
      render(<BusinessHours />);
      expect((screen.getByText("Edit Hours").closest("button") as HTMLButtonElement).disabled).toBe(true);
      expect(screen.getByRole("alert")).toBeTruthy();
    });

    it("falls back to a generic message when the error has no text", () => {
      h.query = failed({ error: undefined });
      render(<BusinessHours />);
      expect(screen.getByRole("alert").textContent).toMatch(/could not be loaded/);
    });

    it("does not save if the read fails while the modal is open", async () => {
      render(<BusinessHours />);
      fireEvent.click(screen.getByText("Edit Hours"));
      // A refetch fails while the modal is open; the next render sees the error, then Save is pressed.
      h.query = failed({ data });
      fireEvent.change(document.querySelectorAll<HTMLInputElement>('input[type="time"]')[0], { target: { value: "07:00" } });
      fireEvent.click(screen.getByText("Update Hours"));
      await waitFor(() => expect(h.toast.error).toHaveBeenCalledWith("Business hours could not be loaded, so nothing was saved. Retry the load first."));
      expect(h.edit).not.toHaveBeenCalled();
    });
  });
});
