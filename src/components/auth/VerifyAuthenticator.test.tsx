// @vitest-environment jsdom
import React from "react";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { VerifyAuthenticator } from "./VerifyAuthenticator";
import bffClient from "@/lib/bff-client";
import { toast } from "react-toastify";

// Only the HTTP layer is mocked: auth.service and parseMfaError run for real.
// 2fa/verify goes through the same-origin auth BFF (F-07).
vi.mock("@/lib/bff-client", () => ({
  default: { post: vi.fn() },
}));

vi.mock("@/lib/axios-instance", () => ({
  default: { post: vi.fn(), get: vi.fn() },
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

const post = vi.mocked(bffClient.post);
const VERIFY_URL = "/api/auth/login/2fa/verify";

function httpError(status: number, data: Record<string, unknown> = {}, headers: Record<string, string> = {}) {
  return { message: `Request failed with status code ${status}`, response: { status, data, headers } };
}

describe("VerifyAuthenticator (#97 TOTP and recovery code verify)", () => {
  const challengeToken = "test_challenge_token_456";
  const mockLoginSuccess = {
    success: true,
    authorization: {
      type: "bearer",
      access_token: "access_token_123",
    },
    roles: ["staff"],
  };

  beforeEach(() => {
    vi.clearAllMocks();
    post.mockReset();
  });

  afterEach(() => {
    cleanup();
  });

  function renderVerify(props: Partial<React.ComponentProps<typeof VerifyAuthenticator>> = {}) {
    const onDone = vi.fn();
    const onCancel = vi.fn();
    const onExpired = vi.fn();
    render(
      <VerifyAuthenticator
        challengeToken={challengeToken}
        onDone={onDone}
        onCancel={onCancel}
        onExpired={onExpired}
        {...props}
      />,
    );
    return { onDone, onCancel, onExpired };
  }

  function submitCode(code: string) {
    fireEvent.change(screen.getByLabelText("Authentication Code"), { target: { value: code } });
    fireEvent.click(screen.getByRole("button", { name: "Verify & Sign In" }));
  }

  it("verifies a 6-digit code and calls onDone", async () => {
    post.mockResolvedValueOnce({ data: mockLoginSuccess });
    const { onDone } = renderVerify();

    submitCode("654321");

    await waitFor(() => expect(onDone).toHaveBeenCalledWith(mockLoginSuccess));
    expect(post).toHaveBeenCalledWith(VERIFY_URL, { challenge_token: challengeToken, code: "654321" });
    expect(toast.warning).not.toHaveBeenCalled();
  });

  it("accepts a recovery code and warns when 3 or fewer are left", async () => {
    const successLowCodes = { ...mockLoginSuccess, recovery_codes_remaining: 2 };
    post.mockResolvedValueOnce({ data: successLowCodes });
    const { onDone } = renderVerify();

    fireEvent.click(screen.getByRole("button", { name: /Use a recovery code/i }));
    fireEvent.change(screen.getByLabelText("Recovery Code"), { target: { value: " 3f9a1-0c2b7-9d4e5-a1b2c " } });
    fireEvent.click(screen.getByRole("button", { name: "Verify & Sign In" }));

    await waitFor(() => expect(onDone).toHaveBeenCalledWith(successLowCodes));
    expect(post).toHaveBeenCalledWith(VERIFY_URL, { challenge_token: challengeToken, code: "3f9a1-0c2b7-9d4e5-a1b2c" });
    expect(toast.warning).toHaveBeenCalledWith(
      expect.stringContaining("You have 2 recovery codes left"),
      expect.anything(),
    );
  });

  it("shows attempts left on 400 and clears the input", async () => {
    post.mockRejectedValueOnce(httpError(400, { message: "Invalid code", attempts_remaining: 2 }));
    renderVerify();

    submitCode("111111");

    expect((await screen.findByRole("alert")).textContent).toBe("Invalid code, 2 tries left.");
    expect((screen.getByLabelText("Authentication Code") as HTMLInputElement).value).toBe("");
  });

  it("goes back to the password step on 401 MFA_CHALLENGE_INVALID", async () => {
    post.mockRejectedValueOnce(httpError(401, { code: "MFA_CHALLENGE_INVALID" }));
    const { onExpired, onCancel } = renderVerify();

    submitCode("222222");

    await waitFor(() =>
      expect(onExpired).toHaveBeenCalledWith("Sign-in session expired. Please enter your password again."),
    );
    expect(onCancel).not.toHaveBeenCalled();
  });

  it('goes back to the password step on 401 "Second factor required" without onExpired', async () => {
    post.mockRejectedValueOnce(httpError(401, { message: "Second factor required. Please sign in again." }));
    const { onCancel } = renderVerify({ onExpired: undefined });

    submitCode("333333");

    await waitFor(() => expect(onCancel).toHaveBeenCalledTimes(1));
  });

  it("locks the submit button for the Retry-After period on 429", async () => {
    post.mockRejectedValueOnce(httpError(429, {}, { "retry-after": "90" }));
    renderVerify();

    submitCode("444444");

    expect((await screen.findByRole("alert")).textContent).toBe("Too many attempts. Try again in 2 minutes.");
    const submit = screen.getByRole("button", { name: /Try again in \d+s/ }) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    expect(submit.textContent).toMatch(/Try again in (89|90)s/);

    fireEvent.change(screen.getByLabelText("Authentication Code"), { target: { value: "555555" } });
    fireEvent.submit(submit.closest("form") as HTMLFormElement);
    expect(post).toHaveBeenCalledTimes(1);
  });

  it("shows the unavailable message on 503", async () => {
    post.mockRejectedValueOnce(httpError(503));
    renderVerify();

    submitCode("666666");

    expect((await screen.findByRole("alert")).textContent).toBe(
      "Sign-in is temporarily unavailable. Please try again later.",
    );
  });

  describe("hard lock (423 MFA_ACCOUNT_HARD_LOCKED)", () => {
    const HARD_LOCKED = "Your account is locked. Contact an administrator to reset your authenticator.";

    it("shows the lock message, clears and disables the input and blocks further attempts", async () => {
      post.mockRejectedValueOnce(httpError(423, { code: "MFA_ACCOUNT_HARD_LOCKED", message: "Locked" }));
      const { onExpired, onCancel, onDone } = renderVerify();

      submitCode("777777");

      expect((await screen.findByRole("alert")).textContent).toBe(HARD_LOCKED);
      const input = screen.getByLabelText("Authentication Code") as HTMLInputElement;
      expect(input.value).toBe("");
      expect(input.disabled).toBe(true);
      const submit = screen.getByRole("button", { name: "Verify & Sign In" }) as HTMLButtonElement;
      expect(submit.disabled).toBe(true);
      expect(onExpired).not.toHaveBeenCalled();
      expect(onCancel).not.toHaveBeenCalled();
      expect(onDone).not.toHaveBeenCalled();
      expect(toast.error).not.toHaveBeenCalled();

      // A forced submit with a full code never reaches the backend again
      fireEvent.change(input, { target: { value: "888888" } });
      fireEvent.submit(submit.closest("form") as HTMLFormElement);
      expect(post).toHaveBeenCalledTimes(1);
    });

    it("treats the code alone as a hard lock, also for a recovery code", async () => {
      post.mockRejectedValueOnce(httpError(401, { code: "MFA_ACCOUNT_HARD_LOCKED" }));
      const { onExpired } = renderVerify();

      fireEvent.click(screen.getByRole("button", { name: /Use a recovery code/i }));
      fireEvent.change(screen.getByLabelText("Recovery Code"), { target: { value: "3f9a1-0c2b7" } });
      fireEvent.click(screen.getByRole("button", { name: "Verify & Sign In" }));

      expect((await screen.findByRole("alert")).textContent).toBe(HARD_LOCKED);
      expect(onExpired).not.toHaveBeenCalled();
      expect((screen.getByLabelText("Recovery Code") as HTMLInputElement).disabled).toBe(true);
    });
  });

  describe("remember this device", () => {
    const rememberBox = () => screen.getByLabelText("Remember this device for 30 days") as HTMLInputElement;

    it("staff: the checkbox is hidden and remember_device is never sent", async () => {
      post.mockResolvedValueOnce({ data: mockLoginSuccess });
      const { onDone } = renderVerify();
      expect(screen.queryByLabelText("Remember this device for 30 days")).toBeNull();
      submitCode("123456");

      await waitFor(() => expect(onDone).toHaveBeenCalledWith(mockLoginSuccess));
      expect(post).toHaveBeenCalledWith(VERIFY_URL, { challenge_token: challengeToken, code: "123456" });
    });

    it("is unticked by default and sends the code with remember false (no flag)", async () => {
      post.mockResolvedValueOnce({ data: mockLoginSuccess });
      const { onDone } = renderVerify({ canRememberDevice: true });
      expect(rememberBox().checked).toBe(false);
      submitCode("123456");

      await waitFor(() => expect(onDone).toHaveBeenCalledWith(mockLoginSuccess));
      expect(post).toHaveBeenCalledWith(VERIFY_URL, { challenge_token: challengeToken, code: "123456" });
    });

    it("sends remember_device true when ticked", async () => {
      post.mockResolvedValueOnce({ data: mockLoginSuccess });
      const { onDone } = renderVerify({ canRememberDevice: true });
      fireEvent.click(rememberBox());
      expect(rememberBox().checked).toBe(true);
      submitCode("123456");

      await waitFor(() => expect(onDone).toHaveBeenCalled());
      expect(post).toHaveBeenCalledWith(VERIFY_URL, {
        challenge_token: challengeToken,
        code: "123456",
        remember_device: true,
      });
    });

    it("works with a recovery code too", async () => {
      post.mockResolvedValueOnce({ data: mockLoginSuccess });
      const { onDone } = renderVerify({ canRememberDevice: true });
      fireEvent.click(screen.getByRole("button", { name: /Use a recovery code/ }));
      fireEvent.click(rememberBox());
      fireEvent.change(screen.getByLabelText("Recovery Code"), { target: { value: "abcde-fghij" } });
      fireEvent.click(screen.getByRole("button", { name: "Verify & Sign In" }));

      await waitFor(() => expect(onDone).toHaveBeenCalled());
      expect(post).toHaveBeenCalledWith(VERIFY_URL, {
        challenge_token: challengeToken,
        code: "abcde-fghij",
        remember_device: true,
      });
    });

    it("is disabled while the verification is pending", async () => {
      let resolve!: (v: unknown) => void;
      post.mockReturnValueOnce(new Promise((r) => (resolve = r)));
      renderVerify({ canRememberDevice: true });
      submitCode("123456");

      await waitFor(() => expect(rememberBox().disabled).toBe(true));
      resolve({ data: mockLoginSuccess });
      await waitFor(() => expect(rememberBox().disabled).toBe(false));
    });

    it("is disabled after a hard lock (423)", async () => {
      post.mockRejectedValueOnce(httpError(423, { code: "MFA_ACCOUNT_HARD_LOCKED" }));
      renderVerify({ canRememberDevice: true });
      submitCode("123456");

      await screen.findByRole("alert");
      expect(rememberBox().disabled).toBe(true);
    });
  });

  describe("prompt and lockout fallbacks", () => {
    it("names the account in the prompt when an email is given", () => {
      renderVerify({ email: "jane@example.com" });
      expect(screen.getByText("jane@example.com")).toBeDefined();
    });

    it("uses a one-minute lockout when a 429 carries no wait time", async () => {
      post.mockRejectedValueOnce(httpError(429));
      renderVerify();
      submitCode("123456");

      expect((await screen.findByRole("alert")).textContent).toBe("Too many attempts. Try again in 1 minute.");
    });
  });});
