// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";

const h = vi.hoisted(() => ({
  disable: vi.fn(),
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

vi.mock("@/hooks/usePermission", () => ({ usePermission: () => true }));
vi.mock("react-toastify", () => ({ toast: h.toast }));
vi.mock("@/services/auth.service", async (importActual) => ({
  ...(await importActual<typeof import("@/services/auth.service")>()),
  disableTwoFactor: h.disable,
}));

import { DisableTwoFactorModal } from "./DisableTwoFactorModal";

const httpError = (status: number, data: Record<string, unknown> = {}) => ({ response: { status, data } });

function setup() {
  const onFinished = vi.fn();
  const onClose = vi.fn();
  render(<DisableTwoFactorModal onFinished={onFinished} onClose={onClose} />);
  return { onFinished, onClose };
}
const input = () => screen.getByLabelText("Authenticator or recovery code") as HTMLInputElement;
const submitBtn = () => screen.getByRole("button", { name: /^(Turn off|Try again in \d+s)$/ }) as HTMLButtonElement;
const type = (v: string) => fireEvent.change(input(), { target: { value: v } });

beforeEach(() => {
  vi.clearAllMocks();
  h.disable.mockResolvedValue({ success: true, message: "off" });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("DisableTwoFactorModal", () => {
  it("requires a code before calling the service, and clears the error when typing", () => {
    setup();
    fireEvent.click(submitBtn());
    expect(screen.getByRole("alert").textContent).toBe(
      "Enter a code from your authenticator app or a recovery code.",
    );
    expect(h.disable).not.toHaveBeenCalled();
    expect(input().getAttribute("aria-invalid")).toBe("true");
    expect(input().getAttribute("aria-describedby")).toBe("disable-2fa-error");

    type("123456");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(input().getAttribute("aria-invalid")).toBe("false");
    expect(input().hasAttribute("aria-describedby")).toBe(false);
  });

  it("treats a whitespace-only code as empty", () => {
    setup();
    type("   ");
    fireEvent.click(submitBtn());
    expect(screen.getByRole("alert")).toBeTruthy();
    expect(h.disable).not.toHaveBeenCalled();
  });

  it("sends the trimmed code, toasts and finishes", async () => {
    const { onFinished } = setup();
    type("  123456  ");
    fireEvent.click(submitBtn());
    await waitFor(() => expect(onFinished).toHaveBeenCalledTimes(1));
    expect(h.disable).toHaveBeenCalledWith("123456");
    expect(h.toast.success.mock.calls[0][0]).toContain("Two-factor authentication is off");
  });

  it("submits on Enter (form submit)", async () => {
    const { onFinished } = setup();
    type("123456");
    fireEvent.submit(input().closest("form") as HTMLFormElement);
    await waitFor(() => expect(onFinished).toHaveBeenCalledTimes(1));
  });

  it("MFA_NOT_ENABLED shows an info toast and finishes", async () => {
    h.disable.mockRejectedValue(httpError(400, { code: "MFA_NOT_ENABLED", message: "Not enabled" }));
    const { onFinished } = setup();
    type("123456");
    fireEvent.click(submitBtn());
    await waitFor(() => expect(onFinished).toHaveBeenCalledTimes(1));
    expect(h.toast.info).toHaveBeenCalledWith("Two-factor authentication is already off.");
    expect(h.toast.success).not.toHaveBeenCalled();
  });

  it("a 423 hard lock shows the message and disables the form", async () => {
    h.disable.mockRejectedValue(httpError(423, { code: "MFA_ACCOUNT_HARD_LOCKED" }));
    const { onFinished } = setup();
    type("123456");
    fireEvent.click(submitBtn());
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Your account is locked");
    expect(input().disabled).toBe(true);
    expect(submitBtn().disabled).toBe(true);
    expect(input().value).toBe("");
    expect(onFinished).not.toHaveBeenCalled();
  });

  it("a hard-locked form ignores a further submit", async () => {
    h.disable.mockRejectedValue(httpError(423));
    setup();
    type("123456");
    fireEvent.click(submitBtn());
    await screen.findByRole("alert");
    fireEvent.submit(input().closest("form") as HTMLFormElement);
    expect(h.disable).toHaveBeenCalledTimes(1);
  });

  it("a 429 shows the wait and a countdown on the button, which then recovers", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    h.disable.mockRejectedValue(httpError(429, { retry_after: 3 }));
    setup();
    type("123456");
    fireEvent.click(submitBtn());
    expect((await screen.findByRole("alert")).textContent).toBe("Too many attempts. Try again in 1 minute.");
    expect(submitBtn().textContent).toBe("Try again in 3s");
    expect(submitBtn().disabled).toBe(true);

    // A submit while locked does nothing
    fireEvent.submit(input().closest("form") as HTMLFormElement);
    expect(h.disable).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(4000);
    await waitFor(() => expect(submitBtn().textContent).toBe("Turn off"));
    expect(submitBtn().disabled).toBe(false);
  });

  it("a 429 without retry_after falls back to the default wait", async () => {
    h.disable.mockRejectedValue(httpError(429));
    setup();
    type("123456");
    fireEvent.click(submitBtn());
    await waitFor(() => expect(submitBtn().textContent).toBe("Try again in 60s"));
  });

  it("a wrong code shows the backend message, clears the field and allows a retry", async () => {
    h.disable.mockRejectedValueOnce(httpError(400, { message: "Invalid code" }));
    const { onFinished } = setup();
    type("000000");
    fireEvent.click(submitBtn());
    expect((await screen.findByRole("alert")).textContent).toBe("Invalid code");
    await waitFor(() => expect(input().disabled).toBe(false));
    expect(input().value).toBe("");

    type("111111");
    fireEvent.click(submitBtn());
    await waitFor(() => expect(onFinished).toHaveBeenCalledTimes(1));
    expect(h.disable).toHaveBeenLastCalledWith("111111");
  });

  it("Cancel and the header close call onClose when idle", () => {
    const { onClose } = setup();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    fireEvent.click(screen.getByLabelText("Close modal"));
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("blocks dismissal and disables Cancel while submitting", async () => {
    let resolve!: (v: unknown) => void;
    h.disable.mockReturnValue(new Promise((r) => (resolve = r)));
    const { onClose, onFinished } = setup();
    type("123456");
    fireEvent.click(submitBtn());

    await screen.findByRole("button", { name: "Turning off..." });
    expect((screen.getByRole("button", { name: "Cancel" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByLabelText("Close modal"));
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).not.toHaveBeenCalled();

    // A second submit while pending is ignored
    fireEvent.submit(input().closest("form") as HTMLFormElement);
    expect(h.disable).toHaveBeenCalledTimes(1);

    resolve({ success: true });
    await waitFor(() => expect(onFinished).toHaveBeenCalledTimes(1));
  });
});
