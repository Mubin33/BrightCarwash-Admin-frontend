// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";

const h = vi.hoisted(() => ({
  start: vi.fn(),
  confirm: vi.fn(),
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

vi.mock("@/hooks/usePermission", () => ({ usePermission: () => true }));
vi.mock("react-toastify", () => ({ toast: h.toast }));
vi.mock("@/services/auth.service", async (importActual) => ({
  ...(await importActual<typeof import("@/services/auth.service")>()),
  startEnableTwoFactor: h.start,
  confirmEnableTwoFactor: h.confirm,
}));

import { EnableTwoFactorModal } from "./EnableTwoFactorModal";

const SETUP = {
  success: true,
  method: "totp" as const,
  secret: "JBSWY3DPEHPK3PXP",
  otpauth_uri: "otpauth://totp/x",
  qr_code_data_url: "data:image/png;base64,AAAA",
};
const CODES = ["aaaaa-bbbbb-ccccc-ddddd", "eeeee-fffff-ggggg-hhhhh"];

const httpError = (status: number, data: Record<string, unknown> = {}) => ({ response: { status, data } });

const PASSWORD = "Correct#Pass123";

/** Opens the modal on the password step. */
function open(email: string | null = "jane@example.com") {
  const onFinished = vi.fn();
  const onClose = vi.fn();
  render(<EnableTwoFactorModal email={email ?? undefined} onFinished={onFinished} onClose={onClose} />);
  return { onFinished, onClose };
}
const passwordInput = () => screen.getByLabelText("Confirm your password to continue") as HTMLInputElement;
const typePassword = (v: string) => fireEvent.change(passwordInput(), { target: { value: v } });
const submitPassword = () => fireEvent.submit(passwordInput().closest("form") as HTMLFormElement);

/** Opens the modal and gets past the password step (the setup loads asynchronously). */
function setup(email: string | null = "jane@example.com") {
  const utils = open(email);
  typePassword(PASSWORD);
  submitPassword();
  return utils;
}
const codeInput = () => screen.getByLabelText("Enter the 6-digit code shown in your app") as HTMLInputElement;
const confirmBtn = () =>
  screen.getByRole("button", { name: /^(Confirm and turn on|Try again in \d+s)$/ }) as HTMLButtonElement;
const ready = () => screen.findByAltText("Scan this QR code in your authenticator app");
const type = (v: string) => fireEvent.change(codeInput(), { target: { value: v } });
const submit = () => fireEvent.submit(codeInput().closest("form") as HTMLFormElement);

function setClipboard(writeText: ((t: string) => Promise<void>) | undefined) {
  Object.defineProperty(navigator, "clipboard", {
    value: writeText ? { writeText } : undefined,
    configurable: true,
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  h.start.mockResolvedValue(SETUP);
  h.confirm.mockResolvedValue({ success: true, recovery_codes: CODES });
  setClipboard(undefined);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("EnableTwoFactorModal: password step", () => {
  it("asks for the password first: no start call, no QR code and no code field yet", () => {
    open();
    expect(passwordInput().type).toBe("password");
    expect(passwordInput().autocomplete).toBe("current-password");
    expect(h.start).not.toHaveBeenCalled();
    expect(screen.queryByLabelText("Enter the 6-digit code shown in your app")).toBeNull();
    expect(screen.queryByAltText("Scan this QR code in your authenticator app")).toBeNull();
    expect((screen.getByRole("button", { name: "Continue" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("sends the password once, then shows the QR code and the grouped secret and drops the password step", async () => {
    setup();
    const img = (await ready()) as HTMLImageElement;
    expect(img.getAttribute("src")).toBe(SETUP.qr_code_data_url);
    expect(screen.getByText("JBSW Y3DP EHPK 3PXP")).toBeTruthy();
    expect(h.start).toHaveBeenCalledTimes(1);
    expect(h.start).toHaveBeenCalledWith(PASSWORD);
    expect(screen.queryByLabelText("Confirm your password to continue")).toBeNull();
    expect(screen.getByText("Turn on two-factor authentication")).toBeTruthy();
  });

  it("ignores a submit without a password", () => {
    open();
    submitPassword();
    expect(h.start).not.toHaveBeenCalled();
  });

  it("shows Checking... and blocks Cancel while the password is being checked", async () => {
    let resolve!: (v: unknown) => void;
    h.start.mockReturnValue(new Promise((r) => (resolve = r)));
    setup();
    await screen.findByRole("button", { name: "Checking..." });
    expect((screen.getByRole("button", { name: "Cancel" }) as HTMLButtonElement).disabled).toBe(true);
    resolve(SETUP);
    await ready();
  });

  it("a wrong password shows an error, clears the field and offers no QR code", async () => {
    h.start.mockRejectedValueOnce(httpError(401, { code: "MFA_PASSWORD_INCORRECT", message: "Incorrect password" }));
    setup();
    expect((await screen.findByRole("alert")).textContent).toBe("Incorrect password. Please try again.");
    await waitFor(() => expect(passwordInput().disabled).toBe(false));
    expect(passwordInput().value).toBe("");
    expect(screen.queryByAltText("Scan this QR code in your authenticator app")).toBeNull();

    // Typing again clears the error and a correct password then gets through
    typePassword("x");
    expect(screen.queryByRole("alert")).toBeNull();
    typePassword(PASSWORD);
    submitPassword();
    await ready();
    expect(h.start).toHaveBeenCalledTimes(2);
  });

  it("can be dismissed on the password step (Cancel, header close, Escape)", () => {
    const { onClose } = open();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    fireEvent.click(screen.getByLabelText("Close modal"));
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(3);
  });
});

describe("EnableTwoFactorModal: setup step", () => {
  it("accepts digits only, at most 6, and enables confirm only at 6 digits", async () => {
    setup();
    await ready();
    type("12a3-45678");
    expect(codeInput().value).toBe("123456");
    expect(confirmBtn().disabled).toBe(false);
    type("123");
    expect(confirmBtn().disabled).toBe(true);
  });

  it("ignores a submit with fewer than 6 digits", async () => {
    setup();
    await ready();
    type("123");
    submit();
    expect(h.confirm).not.toHaveBeenCalled();
  });

  describe("copy secret", () => {
    it("copies, toasts, shows the check mark and resets it after 2 seconds", async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      const writeText = vi.fn().mockResolvedValue(undefined);
      setClipboard(writeText);
      setup();
      await ready();

      fireEvent.click(screen.getByLabelText("Copy secret key"));
      await waitFor(() => expect(writeText).toHaveBeenCalledWith(SETUP.secret));
      expect(h.toast.info).toHaveBeenCalledWith("Secret key copied to clipboard");
      await waitFor(() =>
        expect(screen.getByLabelText("Copy secret key").querySelector('[class*="10B981"]')).not.toBeNull(),
      );

      await vi.advanceTimersByTimeAsync(2100);
      await waitFor(() =>
        expect(screen.getByLabelText("Copy secret key").querySelector('[class*="10B981"]')).toBeNull(),
      );
    });

    it("toasts an error when the clipboard is missing", async () => {
      setup();
      await ready();
      fireEvent.click(screen.getByLabelText("Copy secret key"));
      await waitFor(() =>
        expect(h.toast.error).toHaveBeenCalledWith("Could not copy the key. Select it and copy it by hand."),
      );
    });

    it("toasts an error when writing to the clipboard fails", async () => {
      setClipboard(vi.fn().mockRejectedValue(new Error("denied")));
      setup();
      await ready();
      fireEvent.click(screen.getByLabelText("Copy secret key"));
      await waitFor(() => expect(h.toast.error).toHaveBeenCalledTimes(1));
      expect(h.toast.info).not.toHaveBeenCalled();
    });
  });

  it("can be dismissed on the setup step (Cancel, header close, Escape) when idle", async () => {
    const { onClose } = setup();
    await ready();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    fireEvent.click(screen.getByLabelText("Close modal"));
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(3);
  });

  it("cannot be dismissed through the modal while confirming, and Cancel is disabled", async () => {
    let resolve!: (v: unknown) => void;
    h.confirm.mockReturnValue(new Promise((r) => (resolve = r)));
    const { onClose } = setup();
    await ready();
    type("123456");
    fireEvent.click(confirmBtn());

    await screen.findByRole("button", { name: "Confirming..." });
    expect((screen.getByRole("button", { name: "Cancel" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByLabelText("Close modal"));
    expect(onClose).not.toHaveBeenCalled();

    resolve({ success: true, recovery_codes: CODES });
    await screen.findByText("Save Your Recovery Codes");
  });
});

describe("EnableTwoFactorModal: start errors", () => {
  it("MFA_ALREADY_ENABLED shows an info toast and finishes", async () => {
    h.start.mockRejectedValue(httpError(409, { code: "MFA_ALREADY_ENABLED" }));
    const { onFinished } = setup();
    await waitFor(() => expect(onFinished).toHaveBeenCalledTimes(1));
    expect(h.toast.info).toHaveBeenCalledWith("Two-factor authentication is already on.");
  });

  it("a 423 hard lock shows the message with no password form and no QR code", async () => {
    h.start.mockRejectedValue(httpError(423, { code: "MFA_ACCOUNT_HARD_LOCKED" }));
    setup();
    expect((await screen.findByRole("alert")).textContent).toContain("Your account is locked");
    expect(screen.queryByLabelText("Confirm your password to continue")).toBeNull();
    expect(screen.queryByAltText("Scan this QR code in your authenticator app")).toBeNull();
    expect(screen.getByRole("button", { name: "Close" })).toBeTruthy();
  });

  it("a 429 shows a disabled countdown button that recovers, and the password can be sent again", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    h.start.mockRejectedValueOnce(httpError(429, { retry_after: 2 }));
    setup();
    expect((await screen.findByRole("alert")).textContent).toContain("Too many attempts");
    const locked = screen.getByRole("button", { name: "Try again in 2s" }) as HTMLButtonElement;
    expect(locked.disabled).toBe(true);
    typePassword(PASSWORD);
    submitPassword();
    expect(h.start).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(3000);
    const cont = await screen.findByRole("button", { name: "Continue" });
    expect((cont as HTMLButtonElement).disabled).toBe(false);
    submitPassword();
    await ready();
    expect(h.start).toHaveBeenCalledTimes(2);
  });

  it("a 503 keeps the password step with the message so the user can try again", async () => {
    h.start.mockRejectedValueOnce(httpError(503));
    setup();
    expect((await screen.findByRole("alert")).textContent).toContain("temporarily unavailable");
    typePassword(PASSWORD);
    submitPassword();
    await ready();
    expect(h.start).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("a generic error is shown as is", async () => {
    h.start.mockRejectedValue(httpError(500, { message: "Boom" }));
    setup();
    expect((await screen.findByRole("alert")).textContent).toBe("Boom");
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("an error with no status (network) is shown as is", async () => {
    h.start.mockRejectedValue(new Error("Network Error"));
    setup();
    expect((await screen.findByRole("alert")).textContent).toBe("Network Error");
  });
});

describe("EnableTwoFactorModal: confirm", () => {
  async function toCodes(email?: string | null) {
    const utils = setup(email);
    await ready();
    type("123456");
    fireEvent.click(confirmBtn());
    await screen.findByText("Save Your Recovery Codes");
    return utils;
  }

  it("shows the recovery codes, drops the secret and gates Done behind the checkbox", async () => {
    await toCodes();
    expect(h.confirm).toHaveBeenCalledWith("123456");
    for (const c of CODES) expect(screen.getByText(c)).toBeTruthy();
    expect(screen.queryByAltText("Scan this QR code in your authenticator app")).toBeNull();
    expect(screen.queryByText("JBSW Y3DP EHPK 3PXP")).toBeNull();
    expect(screen.getByText("Two-factor authentication is on")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Done" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("Done toasts and finishes once the codes are saved", async () => {
    const { onFinished } = await toCodes();
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(onFinished).toHaveBeenCalledTimes(1);
    expect(h.toast.success.mock.calls[0][0]).toContain("other sessions were signed out");
  });

  it("cannot be dismissed on the recovery step (header close, Escape)", async () => {
    const { onClose } = await toCodes();
    fireEvent.click(screen.getByLabelText("Close modal"));
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).not.toHaveBeenCalled();
  });

  it("uses the email in the downloaded recovery codes file and a generic label without one", async () => {
    const created: Blob[] = [];
    const createObjectURL = vi.fn((b: Blob) => (created.push(b), "blob:x"));
    Object.defineProperty(URL, "createObjectURL", { value: createObjectURL, configurable: true });
    Object.defineProperty(URL, "revokeObjectURL", { value: vi.fn(), configurable: true });
    await toCodes("me@example.com");
    fireEvent.click(screen.getByRole("button", { name: /Download/ }));
    expect(await created[0].text()).toContain("Account: me@example.com");
    cleanup();

    created.length = 0;
    await toCodes(null);
    fireEvent.click(screen.getByRole("button", { name: /Download/ }));
    expect(await created[0].text()).toContain("Account: Staff Member");
  });

  it("MFA_ALREADY_ENABLED shows an info toast and finishes", async () => {
    h.confirm.mockRejectedValue(httpError(409, { code: "MFA_ALREADY_ENABLED" }));
    const { onFinished } = setup();
    await ready();
    type("123456");
    fireEvent.click(confirmBtn());
    await waitFor(() => expect(onFinished).toHaveBeenCalledTimes(1));
    expect(h.toast.info).toHaveBeenCalledWith("Two-factor authentication is already on.");
  });

  it("MFA_SETUP_NOT_STARTED goes back to the password step and explains why (no silent restart)", async () => {
    h.confirm.mockRejectedValueOnce(httpError(400, { code: "MFA_SETUP_NOT_STARTED" }));
    setup();
    await ready();
    type("123456");
    fireEvent.click(confirmBtn());

    expect((await screen.findByRole("alert")).textContent).toBe(
      "This setup is no longer valid. Enter your password to start again.",
    );
    expect(passwordInput().value).toBe("");
    expect(screen.queryByAltText("Scan this QR code in your authenticator app")).toBeNull();
    expect(h.start).toHaveBeenCalledTimes(1);

    typePassword(PASSWORD);
    submitPassword();
    await ready();
    expect(h.start).toHaveBeenCalledTimes(2);
    expect(codeInput().value).toBe("");
  });

  it("a 423 hard lock drops the setup, shows the message and locks the form", async () => {
    h.confirm.mockRejectedValue(httpError(423, { code: "MFA_ACCOUNT_HARD_LOCKED" }));
    setup();
    await ready();
    type("123456");
    fireEvent.click(confirmBtn());

    expect((await screen.findByRole("alert")).textContent).toContain("Your account is locked");
    expect(screen.queryByAltText("Scan this QR code in your authenticator app")).toBeNull();
    expect(screen.queryByLabelText("Enter the 6-digit code shown in your app")).toBeNull();
    expect(screen.getByRole("button", { name: "Close" })).toBeTruthy();
    expect(h.confirm).toHaveBeenCalledTimes(1);
  });

  it("a 429 locks the button with a countdown and ignores submits meanwhile", async () => {
    h.confirm.mockRejectedValue(httpError(429, { retry_after: 30 }));
    setup();
    await ready();
    type("123456");
    fireEvent.click(confirmBtn());

    await waitFor(() => expect(confirmBtn().textContent).toBe("Try again in 30s"));
    expect(screen.getByRole("alert").textContent).toContain("Too many attempts");
    type("654321");
    submit();
    expect(h.confirm).toHaveBeenCalledTimes(1);
  });

  it("a 429 without retry_after uses the 60 second default", async () => {
    h.confirm.mockRejectedValue(httpError(429));
    setup();
    await ready();
    type("123456");
    fireEvent.click(confirmBtn());
    await waitFor(() => expect(confirmBtn().textContent).toBe("Try again in 60s"));
  });

  it("a wrong code shows the backend message and clears the field, then a retry succeeds", async () => {
    h.confirm.mockRejectedValueOnce(httpError(400, { message: "Invalid code" }));
    setup();
    await ready();
    type("000000");
    fireEvent.click(confirmBtn());

    expect((await screen.findByRole("alert")).textContent).toBe("Invalid code");
    await waitFor(() => expect(codeInput().disabled).toBe(false));
    expect(codeInput().value).toBe("");
    // The setup (QR code) stays so the user can try again
    expect(screen.getByAltText("Scan this QR code in your authenticator app")).toBeTruthy();

    type("111111");
    expect(screen.queryByRole("alert")).toBeNull();
    fireEvent.click(confirmBtn());
    await screen.findByText("Save Your Recovery Codes");
    expect(h.confirm).toHaveBeenLastCalledWith("111111");
  });
});

describe("EnableTwoFactorModal contrast (#176)", () => {
  it("shows the secret label and copy button with the muted-on-dark token", async () => {
    setup();
    await ready();
    const label = screen.getByText(/uppercase|Or enter this key|key/i, { selector: "span.uppercase" });
    expect(label.className).toContain("text-muted-on-dark");
    const copy = document.querySelector("button.p-1") as HTMLElement;
    expect(copy.className).toContain("text-muted-on-dark");
    expect(document.body.innerHTML).not.toContain("text-[#777980]");
  });
});
