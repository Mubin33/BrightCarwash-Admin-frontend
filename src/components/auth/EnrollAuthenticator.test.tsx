// @vitest-environment jsdom
import React from "react";
import { render, screen, fireEvent, waitFor, cleanup, act } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { EnrollAuthenticator } from "./EnrollAuthenticator";
import axiosInstance from "@/lib/axios-instance";
import bffClient from "@/lib/bff-client";
import { toast } from "react-toastify";

// Only the HTTP layer is mocked: auth.service and parseMfaError run for real.
vi.mock("@/lib/axios-instance", () => ({
  default: { post: vi.fn(), get: vi.fn() },
}));

// enroll/confirm goes through the same-origin auth BFF (F-07)
vi.mock("@/lib/bff-client", () => ({
  default: { post: vi.fn() },
}));

vi.mock("@/hooks/usePermission", () => ({
  usePermission: () => true,
}));

vi.mock("react-toastify", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    warning: vi.fn(),
    info: vi.fn(),
  },
}));

const post = vi.mocked(axiosInstance.post);
const bffPost = vi.mocked(bffClient.post);

function httpError(status: number, data: Record<string, unknown> = {}, headers: Record<string, string> = {}) {
  return { message: `Request failed with status code ${status}`, response: { status, data, headers } };
}

const START_URL = "/auth/login/2fa/enroll/start";
const CONFIRM_URL = "/api/auth/login/2fa/enroll/confirm";
const SKIP_URL = "/api/auth/login/2fa/enroll/skip";

describe("EnrollAuthenticator (#97 TOTP enrollment)", () => {
  const enrollmentToken = "test_enrollment_token_123";
  const mockSetup = {
    success: true,
    method: "totp" as const,
    secret: "JBSWY3DPEHPK3PXP",
    otpauth_uri: "otpauth://totp/BrightSide:user@test.com?secret=JBSWY3DPEHPK3PXP",
    qr_code_data_url: "data:image/png;base64,mockqrdata",
  };
  const recoveryCodes = [
    "code-01", "code-02", "code-03", "code-04", "code-05",
    "code-06", "code-07", "code-08", "code-09", "code-10",
  ];
  const mockLoginSuccess = {
    success: true,
    authorization: {
      type: "bearer",
      access_token: "access_token_123",
    },
    roles: ["staff"],
    recovery_codes: recoveryCodes,
  };

  beforeEach(() => {
    vi.clearAllMocks();
    post.mockReset();
    bffPost.mockReset();
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  function renderEnroll(props: Partial<React.ComponentProps<typeof EnrollAuthenticator>> = {}) {
    const onDone = vi.fn();
    const onCancel = vi.fn();
    const onExpired = vi.fn();
    render(
      <EnrollAuthenticator
        enrollmentToken={enrollmentToken}
        onDone={onDone}
        onCancel={onCancel}
        onExpired={onExpired}
        {...props}
      />,
    );
    return { onDone, onCancel, onExpired };
  }

  async function confirmCode(code = "123456") {
    const input = await screen.findByLabelText(/Enter the 6-digit code/i);
    await waitFor(() => expect((input as HTMLInputElement).disabled).toBe(false));
    fireEvent.change(input, { target: { value: code } });
    fireEvent.click(screen.getByRole("button", { name: "Confirm & Save Codes" }));
  }

  it("announces loading, calls enroll/start once and renders the QR code and grouped key", async () => {
    post.mockResolvedValueOnce({ data: mockSetup });
    renderEnroll();

    const status = screen.getByRole("status");
    expect(status.getAttribute("aria-live")).toBe("polite");
    expect(status.textContent).toContain("Generating setup key");

    expect(await screen.findByAltText("Scan this QR code in your authenticator app")).toBeDefined();
    expect(screen.getByText("JBSW Y3DP EHPK 3PXP")).toBeDefined();
    expect(post).toHaveBeenCalledTimes(1);
    expect(post).toHaveBeenCalledWith(START_URL, { enrollment_token: enrollmentToken });
  });

  it("confirms the first code, shows the recovery codes once and focuses their heading", async () => {
    post.mockResolvedValueOnce({ data: mockSetup });
    bffPost.mockResolvedValueOnce({ data: mockLoginSuccess });
    const { onDone } = renderEnroll();

    await confirmCode("123456");

    const heading = await screen.findByRole("heading", { name: "Save Your Recovery Codes" });
    expect(bffPost).toHaveBeenLastCalledWith(CONFIRM_URL, { enrollment_token: enrollmentToken, code: "123456" });
    await waitFor(() => expect(document.activeElement).toBe(heading));

    recoveryCodes.forEach((c) => expect(screen.getByText(c)).toBeDefined());
    // The secret is dropped from the screen once enrollment is confirmed
    expect(screen.queryByText("JBSW Y3DP EHPK 3PXP")).toBeNull();

    const continueBtn = screen.getByRole("button", { name: "Continue to Dashboard" }) as HTMLButtonElement;
    expect(continueBtn.disabled).toBe(true);
    fireEvent.click(screen.getByLabelText(/I have saved these recovery codes/i));
    expect(continueBtn.disabled).toBe(false);

    fireEvent.click(continueBtn);
    expect(onDone).toHaveBeenCalledWith(mockLoginSuccess);
  });

  it("shows Copied only after the clipboard write succeeds", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
    post.mockResolvedValueOnce({ data: mockSetup });
    bffPost.mockResolvedValueOnce({ data: mockLoginSuccess });
    renderEnroll();
    await confirmCode();
    await screen.findByRole("heading", { name: "Save Your Recovery Codes" });

    fireEvent.click(screen.getByRole("button", { name: /Copy All/i }));

    expect(await screen.findByText("Copied")).toBeDefined();
    expect(writeText).toHaveBeenCalledWith(recoveryCodes.join("\n"));
    expect(toast.info).toHaveBeenCalledWith("Recovery codes copied to clipboard");
  });

  it("does not claim Copied when the clipboard write fails", async () => {
    const writeText = vi.fn().mockRejectedValue(new Error("NotAllowedError"));
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
    post.mockResolvedValueOnce({ data: mockSetup });
    renderEnroll();
    await screen.findByText("JBSW Y3DP EHPK 3PXP");

    fireEvent.click(screen.getByRole("button", { name: "Copy secret key" }));

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("Could not copy the key. Select it and copy it by hand."),
    );
    expect(writeText).toHaveBeenCalledWith(mockSetup.secret);
    expect(toast.info).not.toHaveBeenCalled();
  });

  it("goes back to the password step on 401 MFA_CHALLENGE_INVALID from enroll/start", async () => {
    post.mockRejectedValueOnce(httpError(401, { code: "MFA_CHALLENGE_INVALID", message: "Challenge expired" }));
    const { onExpired, onCancel } = renderEnroll();

    await waitFor(() => expect(onExpired).toHaveBeenCalledTimes(1));
    expect(onCancel).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalledWith("Sign-in session expired. Please enter your password again.");
  });

  it("falls back to onCancel when no onExpired handler is given", async () => {
    post.mockRejectedValueOnce(httpError(401, { message: "Second factor required. Please sign in again." }));
    const { onCancel } = renderEnroll({ onExpired: undefined });

    await waitFor(() => expect(onCancel).toHaveBeenCalledTimes(1));
  });

  it("offers a retry when enroll/start fails with 503, and retrying calls it again", async () => {
    post.mockRejectedValueOnce(httpError(503)).mockResolvedValueOnce({ data: mockSetup });
    renderEnroll();

    expect((await screen.findByRole("alert")).textContent).toBe(
      "Sign-in is temporarily unavailable. Please try again later.",
    );
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByText("JBSW Y3DP EHPK 3PXP")).toBeDefined();
    expect(post).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
  });

  it("on 429 from enroll/start keeps the retry disabled until Retry-After has passed", async () => {
    post.mockRejectedValueOnce(httpError(429, {}, { "retry-after": "120" }));
    renderEnroll();

    const retry = (await screen.findByRole("button", { name: /Try again in \d+s/ })) as HTMLButtonElement;
    expect(retry.disabled).toBe(true);
    expect(screen.getByRole("alert").textContent).toBe("Too many attempts. Try again in 2 minutes.");
  });

  it("does not offer a retry for other errors", async () => {
    post.mockRejectedValueOnce(httpError(400, { message: ["enrollment_token must be a string"] }));
    renderEnroll();

    expect((await screen.findByRole("alert")).textContent).toBe("enrollment_token must be a string");
    expect(screen.queryByRole("button", { name: /Try again/ })).toBeNull();
  });

  it("shows attempts left after a wrong code and clears the input", async () => {
    post.mockResolvedValueOnce({ data: mockSetup });
    bffPost.mockRejectedValueOnce(httpError(400, { attempts_remaining: 3 }));
    renderEnroll();
    await confirmCode("000000");

    expect((await screen.findByRole("alert")).textContent).toBe("Invalid code, 3 tries left.");
    expect((screen.getByLabelText(/Enter the 6-digit code/i) as HTMLInputElement).value).toBe("");
  });

  it("disables confirm during a 429 lockout from enroll/confirm", async () => {
    post.mockResolvedValueOnce({ data: mockSetup });
    bffPost.mockRejectedValueOnce(httpError(429, { retry_after: 300 }));
    renderEnroll();
    await confirmCode("111111");

    expect((await screen.findByRole("alert")).textContent).toBe("Too many attempts. Try again in 5 minutes.");
    const submit = screen.getByRole("button", { name: /Try again in \d+s/ }) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);

    fireEvent.change(screen.getByLabelText(/Enter the 6-digit code/i), { target: { value: "222222" } });
    expect(submit.disabled).toBe(true);
    expect(post).toHaveBeenCalledTimes(1);
    expect(bffPost).toHaveBeenCalledTimes(1);
  });

  describe("hard lock (423 MFA_ACCOUNT_HARD_LOCKED)", () => {
    const HARD_LOCKED = "Your account is locked. Contact an administrator to reset your authenticator.";

    it("on enroll/start shows the lock message, offers no retry and blocks any confirm", async () => {
      post.mockRejectedValueOnce(httpError(423, { code: "MFA_ACCOUNT_HARD_LOCKED" }));
      const { onExpired, onCancel } = renderEnroll();

      expect((await screen.findByRole("alert")).textContent).toBe(HARD_LOCKED);
      expect(screen.queryByRole("button", { name: /Try again/ })).toBeNull();
      expect(onExpired).not.toHaveBeenCalled();
      expect(onCancel).not.toHaveBeenCalled();
      const submit = screen.getByRole("button", { name: "Confirm & Save Codes" }) as HTMLButtonElement;
      expect(submit.disabled).toBe(true);

      // Even a forced submit with a full code never reaches the backend
      fireEvent.change(screen.getByLabelText(/Enter the 6-digit code/i), { target: { value: "123456" } });
      fireEvent.submit(submit.closest("form") as HTMLFormElement);
      expect(bffPost).not.toHaveBeenCalled();
      expect(post).toHaveBeenCalledTimes(1);
    });

    it("on enroll/confirm drops the secret, clears the code and disables further attempts", async () => {
      post.mockResolvedValueOnce({ data: mockSetup });
      bffPost.mockRejectedValueOnce(httpError(423, { code: "MFA_ACCOUNT_HARD_LOCKED", message: "Locked" }));
      const { onExpired } = renderEnroll();
      await confirmCode("123456");

      expect((await screen.findByRole("alert")).textContent).toBe(HARD_LOCKED);
      expect(screen.queryByText("JBSW Y3DP EHPK 3PXP")).toBeNull();
      const input = screen.getByLabelText(/Enter the 6-digit code/i) as HTMLInputElement;
      expect(input.value).toBe("");
      expect(input.disabled).toBe(true);
      expect((screen.getByRole("button", { name: "Confirm & Save Codes" }) as HTMLButtonElement).disabled).toBe(true);
      expect(onExpired).not.toHaveBeenCalled();
      expect(toast.success).not.toHaveBeenCalled();

      fireEvent.change(input, { target: { value: "654321" } });
      fireEvent.submit(input.closest("form") as HTMLFormElement);
      expect(bffPost).toHaveBeenCalledTimes(1);
    });

    it("treats the code alone as a hard lock even without status 423", async () => {
      post.mockResolvedValueOnce({ data: mockSetup });
      bffPost.mockRejectedValueOnce(httpError(401, { code: "MFA_ACCOUNT_HARD_LOCKED" }));
      const { onExpired, onCancel } = renderEnroll();
      await confirmCode("123456");

      expect((await screen.findByRole("alert")).textContent).toBe(HARD_LOCKED);
      expect(onExpired).not.toHaveBeenCalled();
      expect(onCancel).not.toHaveBeenCalled();
    });
  });

  describe("remember this device", () => {
    it("staff: the checkbox is hidden and remember_device is never sent", async () => {
      post.mockResolvedValueOnce({ data: mockSetup });
      bffPost.mockResolvedValueOnce({ data: mockLoginSuccess });
      renderEnroll();
      await screen.findByLabelText(/Enter the 6-digit code/i);
      expect(screen.queryByLabelText("Remember this device for 30 days")).toBeNull();
      await confirmCode("123456");

      await screen.findByRole("heading", { name: "Save Your Recovery Codes" });
      expect(bffPost).toHaveBeenLastCalledWith(CONFIRM_URL, { enrollment_token: enrollmentToken, code: "123456" });
    });

    it("sends remember_device with the confirm call when the box is ticked", async () => {
      post.mockResolvedValueOnce({ data: mockSetup });
      bffPost.mockResolvedValueOnce({ data: mockLoginSuccess });
      renderEnroll({ canRememberDevice: true });
      const box = (await screen.findByLabelText("Remember this device for 30 days")) as HTMLInputElement;
      await waitFor(() => expect(box.disabled).toBe(false));
      fireEvent.click(box);
      await confirmCode("123456");

      await screen.findByRole("heading", { name: "Save Your Recovery Codes" });
      expect(bffPost).toHaveBeenLastCalledWith(CONFIRM_URL, {
        enrollment_token: enrollmentToken,
        code: "123456",
        remember_device: true,
      });
    });

    it("leaves remember_device out when the box is not ticked, and is disabled until the setup loads", async () => {
      post.mockResolvedValueOnce({ data: mockSetup });
      bffPost.mockResolvedValueOnce({ data: mockLoginSuccess });
      renderEnroll({ canRememberDevice: true });
      expect((screen.getByLabelText("Remember this device for 30 days") as HTMLInputElement).disabled).toBe(true);
      await confirmCode("123456");

      await screen.findByRole("heading", { name: "Save Your Recovery Codes" });
      expect(bffPost).toHaveBeenLastCalledWith(CONFIRM_URL, { enrollment_token: enrollmentToken, code: "123456" });
    });
  });

  describe("staff: not skippable", () => {
    it("shows the QR step straight away with no Set up now or Skip for now", async () => {
      post.mockResolvedValueOnce({ data: mockSetup });
      renderEnroll();

      expect(await screen.findByAltText("Scan this QR code in your authenticator app")).toBeDefined();
      expect(screen.queryByRole("button", { name: /Skip for now/ })).toBeNull();
      expect(screen.queryByRole("button", { name: "Set up now" })).toBeNull();
    });
  });

  describe("skippable (optional 2FA)", () => {
    const HARD_LOCKED = "Your account is locked. Contact an administrator to reset your authenticator.";
    const skipBtn = () => screen.getByRole("button", { name: /Skip for now|Try again in \d+s|Signing in/ }) as HTMLButtonElement;

    it("offers Set up now and Skip for now without calling enroll/start", () => {
      renderEnroll({ skippable: true });

      expect(screen.getByRole("heading", { name: "Protect your account with an authenticator app" })).toBeDefined();
      expect(screen.getByText(/You can turn this on later in/)).toBeDefined();
      expect(screen.getByRole("button", { name: "Set up now" })).toBeDefined();
      expect(skipBtn().textContent).toBe("Skip for now");
      expect(post).not.toHaveBeenCalled();
      expect(screen.queryByAltText("Scan this QR code in your authenticator app")).toBeNull();
    });

    it("Set up now starts the enrollment once and shows the skippable description", async () => {
      post.mockResolvedValueOnce({ data: mockSetup });
      renderEnroll({ skippable: true });
      fireEvent.click(screen.getByRole("button", { name: "Set up now" }));

      expect(await screen.findByAltText("Scan this QR code in your authenticator app")).toBeDefined();
      expect(post).toHaveBeenCalledTimes(1);
      expect(post).toHaveBeenCalledWith(START_URL, { enrollment_token: enrollmentToken });
      expect(screen.getByText(/^Scan the QR code with an authenticator app/)).toBeDefined();
      expect(screen.queryByText(/Staff accounts require/)).toBeNull();
    });

    it("keeps the required-2FA copy and starts straight away when not skippable", async () => {
      post.mockResolvedValueOnce({ data: mockSetup });
      renderEnroll();
      expect(screen.queryByRole("button", { name: "Skip for now" })).toBeNull();
      expect(screen.getByText(/Staff accounts require two-factor authentication/)).toBeDefined();
      await screen.findByAltText("Scan this QR code in your authenticator app");
      expect(post).toHaveBeenCalledTimes(1);
    });

    it("Skip for now calls the skip endpoint and hands the sign-in response to onDone", async () => {
      const signedIn = { success: true, authorization: { type: "bearer", access_token: "tok" }, roles: [] };
      bffPost.mockResolvedValueOnce({ data: signedIn });
      const { onDone } = renderEnroll({ skippable: true });
      fireEvent.click(skipBtn());

      await waitFor(() => expect(onDone).toHaveBeenCalledWith(signedIn));
      expect(bffPost).toHaveBeenCalledWith(SKIP_URL, { enrollment_token: enrollmentToken });
      expect(post).not.toHaveBeenCalled();
    });

    it("shows a signing-in state while the skip is pending", async () => {
      let resolve!: (v: unknown) => void;
      bffPost.mockReturnValueOnce(new Promise((r) => (resolve = r)));
      renderEnroll({ skippable: true });
      fireEvent.click(skipBtn());

      await screen.findByRole("button", { name: "Signing in..." });
      expect((screen.getByRole("button", { name: "Set up now" }) as HTMLButtonElement).disabled).toBe(true);
      expect((screen.getByRole("button", { name: /Cancel and return/ }) as HTMLButtonElement).disabled).toBe(true);
      resolve({ data: { success: true } });
      await waitFor(() => expect(skipBtn().textContent).toBe("Skip for now"));
    });

    it("shows the lock message on 423 and disables both choices", async () => {
      bffPost.mockRejectedValueOnce(httpError(423, { code: "MFA_ACCOUNT_HARD_LOCKED" }));
      const { onExpired, onCancel } = renderEnroll({ skippable: true });
      fireEvent.click(skipBtn());

      expect((await screen.findByRole("alert")).textContent).toBe(HARD_LOCKED);
      expect(skipBtn().disabled).toBe(true);
      expect((screen.getByRole("button", { name: "Set up now" }) as HTMLButtonElement).disabled).toBe(true);
      expect(onExpired).not.toHaveBeenCalled();
      expect(onCancel).not.toHaveBeenCalled();
    });

    it("goes back to the password step when the enrollment token is dead", async () => {
      bffPost.mockRejectedValueOnce(httpError(401, { code: "MFA_CHALLENGE_INVALID" }));
      const { onExpired, onCancel } = renderEnroll({ skippable: true });
      fireEvent.click(skipBtn());

      await waitFor(() => expect(onExpired).toHaveBeenCalledTimes(1));
      expect(onCancel).not.toHaveBeenCalled();
      expect(toast.error).toHaveBeenCalledWith("Sign-in session expired. Please enter your password again.");
    });

    it("falls back to onCancel on a dead token when there is no onExpired", async () => {
      bffPost.mockRejectedValueOnce(httpError(401, { code: "MFA_CHALLENGE_INVALID" }));
      const { onCancel } = renderEnroll({ skippable: true, onExpired: undefined });
      fireEvent.click(skipBtn());

      await waitFor(() => expect(onCancel).toHaveBeenCalledTimes(1));
    });

    it("on 429 shows the wait and counts down on the Skip button", async () => {
      bffPost.mockRejectedValueOnce(httpError(429, { retry_after: 120 }));
      renderEnroll({ skippable: true });
      fireEvent.click(skipBtn());

      expect((await screen.findByRole("alert")).textContent).toBe("Too many attempts. Try again in 2 minutes.");
      const locked = await screen.findByRole("button", { name: /Try again in \d+s/ });
      expect((locked as HTMLButtonElement).disabled).toBe(true);
      expect(bffPost).toHaveBeenCalledTimes(1);
    });

    it("on 429 without a retry_after falls back to a minute", async () => {
      bffPost.mockRejectedValueOnce(httpError(429));
      renderEnroll({ skippable: true });
      fireEvent.click(skipBtn());

      expect((await screen.findByRole("alert")).textContent).toBe("Too many attempts. Try again in 1 minute.");
    });

    it("shows any other error and keeps both choices available", async () => {
      bffPost.mockRejectedValueOnce(httpError(500, { message: "Boom" }));
      renderEnroll({ skippable: true });
      fireEvent.click(skipBtn());

      expect((await screen.findByRole("alert")).textContent).toBe("Boom");
      await waitFor(() => expect(skipBtn().disabled).toBe(false));
      expect((screen.getByRole("button", { name: "Set up now" }) as HTMLButtonElement).disabled).toBe(false);
    });

    it("Cancel returns to sign in from the prompt", () => {
      const { onCancel } = renderEnroll({ skippable: true });
      fireEvent.click(screen.getByRole("button", { name: /Cancel and return to sign in/ }));
      expect(onCancel).toHaveBeenCalledTimes(1);
    });
  });

  describe("confirm-step gaps", () => {
    it("goes back to the password step when the token dies during confirm", async () => {
      post.mockResolvedValueOnce({ data: mockSetup });
      bffPost.mockRejectedValueOnce(httpError(401, { code: "MFA_CHALLENGE_INVALID" }));
      const { onExpired, onCancel } = renderEnroll();
      await confirmCode("123456");

      await waitFor(() => expect(onExpired).toHaveBeenCalledTimes(1));
      expect(onCancel).not.toHaveBeenCalled();
      expect(toast.error).toHaveBeenCalledWith("Sign-in session expired. Please enter your password again.");
    });

    it("falls back to onCancel on a dead token during confirm without onExpired", async () => {
      post.mockResolvedValueOnce({ data: mockSetup });
      bffPost.mockRejectedValueOnce(httpError(401, { code: "MFA_CHALLENGE_INVALID" }));
      const { onCancel } = renderEnroll({ onExpired: undefined });
      await confirmCode("123456");

      await waitFor(() => expect(onCancel).toHaveBeenCalledTimes(1));
    });

    it("uses a one-minute lockout when a 429 carries no wait time", async () => {
      post.mockResolvedValueOnce({ data: mockSetup });
      bffPost.mockRejectedValueOnce(httpError(429));
      renderEnroll();
      await confirmCode("123456");

      expect((await screen.findByRole("alert")).textContent).toBe("Too many attempts. Try again in 1 minute.");
    });

    it("copies the secret key and shows the confirmation", async () => {
      const writeText = vi.fn().mockResolvedValue(undefined);
      vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
      post.mockResolvedValueOnce({ data: mockSetup });
      renderEnroll();
      await screen.findByText("JBSW Y3DP EHPK 3PXP");

      fireEvent.click(screen.getByRole("button", { name: "Copy secret key" }));

      await waitFor(() => expect(toast.info).toHaveBeenCalledWith("Secret key copied to clipboard"));
      expect(writeText).toHaveBeenCalledWith(mockSetup.secret);
    });

    it("ignores a submit with an incomplete code", async () => {
      post.mockResolvedValueOnce({ data: mockSetup });
      renderEnroll();
      const input = await screen.findByLabelText(/Enter the 6-digit code/i);
      await waitFor(() => expect((input as HTMLInputElement).disabled).toBe(false));
      fireEvent.change(input, { target: { value: "12" } });
      fireEvent.submit(input.closest("form") as HTMLFormElement);
      expect(bffPost).not.toHaveBeenCalled();
    });
  });

  describe("remaining branches", () => {
    it("renders an empty code list when the confirm response carries no recovery codes", async () => {
      post.mockResolvedValueOnce({ data: mockSetup });
      bffPost.mockResolvedValueOnce({ data: { ...mockLoginSuccess, recovery_codes: undefined } });
      renderEnroll();
      await confirmCode("123456");

      await screen.findByRole("heading", { name: "Save Your Recovery Codes" });
      expect(screen.queryByText("code-01")).toBeNull();
    });

    it("resets the copied-key check after two seconds", async () => {
      const writeText = vi.fn().mockResolvedValue(undefined);
      vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
      post.mockResolvedValueOnce({ data: mockSetup });
      renderEnroll();
      await screen.findByText("JBSW Y3DP EHPK 3PXP");
      vi.useFakeTimers({ shouldAdvanceTime: true });
      try {
        fireEvent.click(screen.getByRole("button", { name: "Copy secret key" }));
        await waitFor(() => expect(toast.info).toHaveBeenCalledWith("Secret key copied to clipboard"));
        await act(async () => {
          await vi.advanceTimersByTimeAsync(2100);
        });
      } finally {
        vi.useRealTimers();
      }
      expect(screen.getByRole("button", { name: "Copy secret key" })).toBeDefined();
    });

    it("offers no retry when enroll/start fails without an HTTP status", async () => {
      post.mockRejectedValueOnce(new Error("Network Error"));
      renderEnroll();

      expect((await screen.findByRole("alert")).textContent).toBe("Network Error");
      expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
    });
  });});
