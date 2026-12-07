// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";

const h = vi.hoisted(() => ({
  email: "jane@example.com" as string | undefined,
  getStatus: vi.fn(),
  forget: vi.fn(),
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

vi.mock("@/hooks/usePermission", () => ({ usePermission: () => true }));
vi.mock("react-toastify", () => ({ toast: h.toast }));
vi.mock("@/lib/store", () => ({
  useAppSelector: (sel: (s: { auth: { user: { email?: string } | null } }) => unknown) =>
    sel({ auth: { user: h.email === undefined ? null : { email: h.email } } }),
}));
vi.mock("@/services/auth.service", () => ({
  getTwoFactorStatus: h.getStatus,
  forgetTrustedDevices: h.forget,
}));
vi.mock("./EnableTwoFactorModal", () => ({
  EnableTwoFactorModal: (p: { email?: string; onFinished: () => void; onClose: () => void }) => (
    <div data-testid="enable-modal" data-email={p.email ?? ""}>
      <button onClick={p.onClose}>enable-close</button>
      <button onClick={p.onFinished}>enable-finish</button>
    </div>
  ),
}));
vi.mock("./DisableTwoFactorModal", () => ({
  DisableTwoFactorModal: (p: { onFinished: () => void; onClose: () => void }) => (
    <div data-testid="disable-modal">
      <button onClick={p.onClose}>disable-close</button>
      <button onClick={p.onFinished}>disable-finish</button>
    </div>
  ),
}));

import { TwoFactorSettings } from "./TwoFactorSettings";

const status = (
  o: Partial<{ enabled: boolean; required: boolean; recovery_codes_remaining: number; setup_skipped: boolean }> = {},
) => ({
  enabled: false,
  required: false,
  recovery_codes_remaining: 0,
  setup_skipped: false,
  ...o,
});

beforeEach(() => {
  vi.clearAllMocks();
  h.email = "jane@example.com";
  h.getStatus.mockResolvedValue(status());
  h.forget.mockResolvedValue({ success: true, message: "ok" });
});
afterEach(cleanup);

describe("TwoFactorSettings", () => {
  it("shows a loading state until the status arrives, with no switch yet", async () => {
    let resolve!: (v: unknown) => void;
    h.getStatus.mockReturnValue(new Promise((r) => (resolve = r)));
    render(<TwoFactorSettings />);
    expect(screen.getByRole("status").textContent).toBe("Loading...");
    expect(screen.queryByRole("switch")).toBeNull();

    resolve(status());
    expect(await screen.findByRole("switch")).toBeTruthy();
    expect(screen.queryByText("Loading...")).toBeNull();
  });

  it("shows an alert when the status cannot be loaded and Try again reloads it", async () => {
    h.getStatus.mockRejectedValueOnce(new Error("network"));
    render(<TwoFactorSettings />);
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Could not load your two-factor settings.");
    expect(screen.queryByText("Loading...")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("switch")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(h.getStatus).toHaveBeenCalledTimes(2);
  });

  it("reflects the off state: switch unchecked, no recovery info, no banner unless skipped", async () => {
    render(<TwoFactorSettings />);
    const sw = await screen.findByRole("switch");
    expect(sw.getAttribute("aria-checked")).toBe("false");
    expect(screen.queryByText(/Recovery codes left/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Sign out remembered devices" })).toBeNull();
    expect(screen.queryByText(/Protect your account/)).toBeNull();
  });

  it("shows the protect-your-account banner only while off and skipped", async () => {
    h.getStatus.mockResolvedValue(status({ setup_skipped: true }));
    render(<TwoFactorSettings />);
    expect(await screen.findByText(/Protect your account/)).toBeTruthy();
    cleanup();

    h.getStatus.mockResolvedValue(status({ enabled: true, setup_skipped: true, recovery_codes_remaining: 8 }));
    render(<TwoFactorSettings />);
    await screen.findByText(/Recovery codes left/);
    expect(screen.queryByText(/Protect your account/)).toBeNull();
  });

  it("shows the on state with a plain recovery code count when plenty are left", async () => {
    h.getStatus.mockResolvedValue(status({ enabled: true, recovery_codes_remaining: 8 }));
    render(<TwoFactorSettings />);
    const sw = await screen.findByRole("switch");
    expect(sw.getAttribute("aria-checked")).toBe("true");
    const line = screen.getByText("Recovery codes left: 8");
    expect(line.getAttribute("role")).toBeNull();
    expect(line.className).not.toContain("font-medium");
  });

  it.each([3, 0])("warns when only %i recovery codes are left", async (n) => {
    h.getStatus.mockResolvedValue(status({ enabled: true, recovery_codes_remaining: n }));
    render(<TwoFactorSettings />);
    const warning = await screen.findByRole("alert");
    expect(warning.textContent).toContain(`Recovery codes left: ${n}`);
    expect(warning.textContent).toContain("turn two-factor authentication off and on again");
  });

  it("does not warn at 4 recovery codes", async () => {
    h.getStatus.mockResolvedValue(status({ enabled: true, recovery_codes_remaining: 4 }));
    render(<TwoFactorSettings />);
    await screen.findByText("Recovery codes left: 4");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("toggling on opens the enable wizard with the signed-in email; onClose closes it without reloading", async () => {
    render(<TwoFactorSettings />);
    fireEvent.click(await screen.findByRole("switch"));
    const modal = screen.getByTestId("enable-modal");
    expect(modal.getAttribute("data-email")).toBe("jane@example.com");
    expect(screen.queryByTestId("disable-modal")).toBeNull();

    fireEvent.click(screen.getByText("enable-close"));
    expect(screen.queryByTestId("enable-modal")).toBeNull();
    expect(h.getStatus).toHaveBeenCalledTimes(1);
  });

  it("passes no email when there is no signed-in user", async () => {
    h.email = undefined;
    render(<TwoFactorSettings />);
    fireEvent.click(await screen.findByRole("switch"));
    expect(screen.getByTestId("enable-modal").getAttribute("data-email")).toBe("");
  });

  it("finishing the enable wizard closes it and reloads the status", async () => {
    render(<TwoFactorSettings />);
    fireEvent.click(await screen.findByRole("switch"));
    h.getStatus.mockResolvedValue(status({ enabled: true, recovery_codes_remaining: 10 }));
    fireEvent.click(screen.getByText("enable-finish"));

    expect(screen.queryByTestId("enable-modal")).toBeNull();
    await waitFor(() => expect(screen.getByRole("switch").getAttribute("aria-checked")).toBe("true"));
    expect(h.getStatus).toHaveBeenCalledTimes(2);
  });

  it("toggling off opens the disable dialog; onClose closes it, onFinished closes it and reloads", async () => {
    h.getStatus.mockResolvedValue(status({ enabled: true, recovery_codes_remaining: 8 }));
    render(<TwoFactorSettings />);
    fireEvent.click(await screen.findByRole("switch"));
    expect(screen.getByTestId("disable-modal")).toBeTruthy();
    expect(screen.queryByTestId("enable-modal")).toBeNull();

    fireEvent.click(screen.getByText("disable-close"));
    expect(screen.queryByTestId("disable-modal")).toBeNull();
    expect(h.getStatus).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("switch"));
    h.getStatus.mockResolvedValue(status());
    fireEvent.click(screen.getByText("disable-finish"));
    expect(screen.queryByTestId("disable-modal")).toBeNull();
    await waitFor(() => expect(screen.getByRole("switch").getAttribute("aria-checked")).toBe("false"));
    expect(h.getStatus).toHaveBeenCalledTimes(2);
  });

  describe("staff (required: true)", () => {
    beforeEach(() => {
      h.getStatus.mockResolvedValue(status({ enabled: true, required: true, recovery_codes_remaining: 8 }));
    });

    it("shows 'Required for your role' and no off switch", async () => {
      render(<TwoFactorSettings />);
      expect(await screen.findByText("Required for your role")).toBeTruthy();
      expect(screen.queryByRole("switch")).toBeNull();
      expect(screen.getByText(/Recovery codes left: 8/)).toBeTruthy();
    });

    it("has no way to open the disable or enable dialog, and no remembered-devices button", async () => {
      render(<TwoFactorSettings />);
      await screen.findByText("Required for your role");
      expect(screen.queryByTestId("disable-modal")).toBeNull();
      expect(screen.queryByTestId("enable-modal")).toBeNull();
      expect(screen.queryByRole("button", { name: "Sign out remembered devices" })).toBeNull();
    });

    it("points low recovery codes at an administrator, not at turning 2FA off", async () => {
      h.getStatus.mockResolvedValue(status({ enabled: true, required: true, recovery_codes_remaining: 2 }));
      render(<TwoFactorSettings />);
      const alert = await screen.findByRole("alert");
      expect(alert.textContent).toContain("ask an administrator");
      expect(alert.textContent).not.toContain("off and on again");
    });
  });

  describe("Sign out remembered devices", () => {
    const open = async () => {
      h.getStatus.mockResolvedValue(status({ enabled: true, recovery_codes_remaining: 8 }));
      render(<TwoFactorSettings />);
      return screen.findByRole("button", { name: "Sign out remembered devices" });
    };

    it("calls the service and shows a success toast", async () => {
      fireEvent.click(await open());
      await waitFor(() => expect(h.toast.success).toHaveBeenCalledTimes(1));
      expect(h.forget).toHaveBeenCalledTimes(1);
      expect(h.toast.success.mock.calls[0][0]).toContain("Remembered devices signed out");
    });

    it("shows a loading label and disables the button while pending", async () => {
      let resolve!: (v: unknown) => void;
      h.forget.mockReturnValue(new Promise((r) => (resolve = r)));
      fireEvent.click(await open());
      const busy = await screen.findByRole("button", { name: "Signing out..." });
      expect((busy as HTMLButtonElement).disabled).toBe(true);

      resolve({ success: true });
      expect(await screen.findByRole("button", { name: "Sign out remembered devices" })).toBeTruthy();
    });

    it.each([
      ["a string message", { response: { data: { message: "Nope" } } }, "Nope"],
      ["an array message", { response: { data: { message: ["a", "b"] } } }, "a, b"],
      ["no message", { response: { data: {} } }, "Could not sign out remembered devices. Please try again."],
      ["no response", new Error("boom"), "Could not sign out remembered devices. Please try again."],
    ])("shows an error toast for %s", async (_label, error, expected) => {
      h.forget.mockRejectedValue(error);
      fireEvent.click(await open());
      await waitFor(() => expect(h.toast.error).toHaveBeenCalledWith(expected));
      expect(h.toast.success).not.toHaveBeenCalled();
    });
  });
});
