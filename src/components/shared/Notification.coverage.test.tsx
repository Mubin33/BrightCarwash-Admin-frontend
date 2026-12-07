// @vitest-environment jsdom
import { describe, it, test, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, fireEvent, cleanup, act } from "@testing-library/react";

const h = vi.hoisted(() => ({
  socket: null as null | { on: ReturnType<typeof vi.fn>; off: ReturnType<typeof vi.fn> },
  metrics: undefined as unknown,
  feed: undefined as unknown,
  refetch: vi.fn(),
  readAll: vi.fn(),
}));

vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a>,
}));
vi.mock("../../../public/icons/custom/BellIcon", () => ({ default: () => <i data-testid="bell" /> }));
vi.mock("../../../public/icons/custom/GoArrowRight", () => ({ default: () => <i data-testid="arrow" /> }));
vi.mock("@/lib/formatNotificationTime", () => ({ formatNotificationTime: (t: string) => `fmt(${t})` }));
vi.mock("@/context/SocketContext", () => ({ useNotificationSocket: () => ({ socket: h.socket }) }));
// Since #169 the bell checks notification:read / :metrics / :update; grant them all here (main covers
// the permission cases in notification-permission.test.tsx).
vi.mock("@/hooks/usePermission", () => ({ usePermission: () => true }));
vi.mock("@/services/notification.api", () => ({
  useGetNotificationMetricsQuery: () => ({ data: h.metrics }),
  useGetNotificationQuery: () => ({ data: h.feed, refetch: h.refetch }),
  useReadAllNotificationMutation: () => [h.readAll],
}));

import Notification from "./Notification";

const items = [
  { id: "n1", title: "Lead assigned", body: "Body 1", created_at: "2025-01-01" },
  { id: "n2", title: "Lead updated", body: "Body 2", created_at: "2025-01-02" },
];
const panel = (c: HTMLElement) => c.querySelector("div.absolute") as HTMLElement;

beforeEach(() => {
  h.socket = null;
  h.metrics = undefined;
  h.feed = undefined;
  h.refetch.mockReset();
  h.readAll.mockReset();
  h.readAll.mockResolvedValue(undefined);
});
afterEach(cleanup);

describe("Notification", () => {
  it("shows no badge and an empty state when there is nothing", () => {
    const { container } = render(<Notification />);
    expect(screen.getByText("No notifications")).toBeTruthy();
    expect(container.querySelector("span.rounded-full")).toBeNull();
  });

  it("shows the unread count from metrics available on first render", () => {
    h.metrics = { data: { unread: 4 } };
    render(<Notification />);
    expect(screen.getByText("4")).toBeTruthy();
  });

  // The badge re-syncs when the unread metrics arrive (or change) after the first render
  test("shows the unread count once the metrics query resolves after mount", () => {
    const { rerender } = render(<Notification />);
    h.metrics = { data: { unread: 7 } };
    rerender(<Notification />);
    expect(screen.getByText("7")).toBeTruthy();
  });

  it("lists notifications with formatted times and a view-all link", () => {
    h.feed = { data: { items } };
    render(<Notification />);
    expect(screen.getByText("Lead assigned")).toBeTruthy();
    expect(screen.getByText("Body 2")).toBeTruthy();
    expect(screen.getByText("fmt(2025-01-01)")).toBeTruthy();
    expect(screen.getByText("View all").closest("a")!.getAttribute("href")).toBe("/notifications");
    expect(screen.queryByText("No notifications")).toBeNull();
  });

  it("opens on bell click, marks everything read and clears the badge", () => {
    h.metrics = { data: { unread: 3 } };
    const { container } = render(<Notification />);
    expect(panel(container).className).toContain("invisible");
    fireEvent.click(screen.getByTestId("bell").closest("button")!);
    expect(panel(container).className).toContain("visible");
    expect(panel(container).className).not.toContain("invisible");
    expect(h.readAll).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("3")).toBeNull();
    fireEvent.click(screen.getByTestId("bell").closest("button")!);
    expect(panel(container).className).toContain("invisible");
  });

  it("'View all' closes the panel", () => {
    h.feed = { data: { items } };
    const { container } = render(<Notification />);
    fireEvent.click(screen.getByTestId("bell").closest("button")!);
    fireEvent.click(screen.getByText("View all"));
    expect(panel(container).className).toContain("invisible");
  });

  it("closes on an outside mousedown but not inside", () => {
    const { container } = render(
      <div>
        <Notification />
        <p>outside</p>
      </div>,
    );
    fireEvent.click(screen.getByTestId("bell").closest("button")!);
    fireEvent.mouseDown(screen.getByText("No notifications"));
    expect(panel(container).className).not.toContain("invisible");
    fireEvent.mouseDown(screen.getByText("outside"));
    expect(panel(container).className).toContain("invisible");
  });

  it("increments the badge and refetches on a live socket notification", () => {
    h.socket = { on: vi.fn(), off: vi.fn() };
    const { unmount } = render(<Notification />);
    expect(h.socket.on).toHaveBeenCalledWith("new_in_app_notification", expect.any(Function));
    const handler = h.socket.on.mock.calls[0][1] as () => void;
    act(() => handler());
    act(() => handler());
    expect(screen.getByText("2")).toBeTruthy();
    expect(h.refetch).toHaveBeenCalledTimes(2);
    unmount();
    expect(h.socket.off).toHaveBeenCalledWith("new_in_app_notification", handler);
  });

  it("does not subscribe when there is no socket", () => {
    render(<Notification />);
    expect(h.socket).toBeNull();
    expect(screen.getByText("No notifications")).toBeTruthy();
  });
});
