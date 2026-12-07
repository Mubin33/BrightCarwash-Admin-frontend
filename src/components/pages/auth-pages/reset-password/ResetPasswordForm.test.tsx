// @vitest-environment jsdom
import React from "react";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import axiosInstance from "@/lib/axios-instance";
import { toast } from "react-toastify";
import { ResetPasswordForm } from "./ResetPasswordForm";

vi.mock("@/lib/axios-instance", () => ({
  default: { post: vi.fn(), get: vi.fn() },
}));

const push = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() }),
}));

vi.mock("@/hooks/usePermission", () => ({
  usePermission: () => true,
}));

vi.mock("react-toastify", () => ({
  toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() },
}));

const post = vi.mocked(axiosInstance.post);
const RESET_URL = "/auth/forgot-password/reset-password";
const PASSWORD = "NewPassw0rd!";
const ENROLLMENT_MESSAGE =
  "Your account needs an authenticator app before its password can be reset by email. Ask an administrator for help.";

function fillPasswords() {
  fireEvent.change(screen.getByLabelText("New Password"), { target: { value: PASSWORD } });
  fireEvent.change(screen.getByLabelText("Confirm Password"), { target: { value: PASSWORD } });
}

function submit() {
  fireEvent.click(screen.getByRole("button", { name: "Reset Password" }));
}

describe("ResetPasswordForm (#97 authenticator code on reset)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    post.mockReset();
    sessionStorage.clear();
    sessionStorage.setItem("resetEmail", "staff@example.com");
    sessionStorage.setItem("verifiedOtp", "123456");
  });

  afterEach(() => {
    cleanup();
  });

  it("sends mfa_code when verify-otp said the account has an authenticator", async () => {
    sessionStorage.setItem("resetMfaRequired", "true");
    post.mockResolvedValueOnce({ data: { success: true, message: "Password reset" } });
    render(<ResetPasswordForm />);

    const mfaInput = screen.getByLabelText("Authenticator or Recovery Code");
    expect(mfaInput.getAttribute("autocomplete")).toBe("one-time-code");
    expect(mfaInput.getAttribute("inputmode")).toBe("text");

    fireEvent.change(mfaInput, { target: { value: " 042913 " } });
    fillPasswords();
    submit();

    await waitFor(() => expect(push).toHaveBeenCalledWith("/login"));
    expect(post).toHaveBeenCalledWith(RESET_URL, {
      email: "staff@example.com",
      otp: "123456",
      new_password: PASSWORD,
      mfa_code: "042913",
    });
    expect(sessionStorage.getItem("resetEmail")).toBeNull();
    expect(sessionStorage.getItem("verifiedOtp")).toBeNull();
    expect(sessionStorage.getItem("resetMfaRequired")).toBeNull();
  });

  it("asks for the authenticator code on 400 MFA_CODE_REQUIRED and keeps the emailed code", async () => {
    post.mockRejectedValueOnce({
      response: { status: 400, data: { code: "MFA_CODE_REQUIRED", message: "Authenticator code required" } },
    });
    render(<ResetPasswordForm />);
    expect(screen.queryByLabelText("Authenticator or Recovery Code")).toBeNull();

    fillPasswords();
    submit();

    expect(await screen.findByLabelText("Authenticator or Recovery Code")).toBeDefined();
    expect(toast.error).toHaveBeenCalledWith(
      "Authenticator code is required for your account. Please enter it below.",
    );
    expect(post).toHaveBeenCalledWith(RESET_URL, {
      email: "staff@example.com",
      otp: "123456",
      new_password: PASSWORD,
    });
    expect(sessionStorage.getItem("verifiedOtp")).toBe("123456");
    expect(push).not.toHaveBeenCalled();
  });

  it("blocks the reset on 403 MFA_ENROLLMENT_REQUIRED_CONTACT_ADMIN", async () => {
    sessionStorage.setItem("resetMfaRequired", "false");
    post.mockRejectedValueOnce({
      response: {
        status: 403,
        data: { code: "MFA_ENROLLMENT_REQUIRED_CONTACT_ADMIN", message: "Forbidden" },
      },
    });
    render(<ResetPasswordForm />);

    fillPasswords();
    submit();

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe(ENROLLMENT_MESSAGE);
    expect(sessionStorage.getItem("resetEmail")).toBeNull();
    expect(sessionStorage.getItem("verifiedOtp")).toBeNull();
    expect(sessionStorage.getItem("resetMfaRequired")).toBeNull();

    const button = screen.getByRole("button", { name: "Reset Password" }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    expect(screen.getByRole("link", { name: "Back to login" }).getAttribute("href")).toBe("/login");

    // The message stays and nothing else is sent
    fireEvent.submit(button.closest("form") as HTMLFormElement);
    expect(post).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("alert").textContent).toBe(ENROLLMENT_MESSAGE);
    expect(toast.error).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
  });

  it("shows other errors as a toast, joining array messages", async () => {
    post.mockRejectedValueOnce({
      response: { status: 400, data: { message: ["new_password is too weak", "otp expired"] } },
    });
    render(<ResetPasswordForm />);

    fillPasswords();
    submit();

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("new_password is too weak, otp expired"));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it.each([
    ["status 423", { status: 423, data: { message: "Locked" } }],
    ["code MFA_ACCOUNT_HARD_LOCKED", { status: 403, data: { code: "MFA_ACCOUNT_HARD_LOCKED" } }],
  ])("blocks the reset with the hard-lock message on %s and wipes the reset session", async (_label, response) => {
    sessionStorage.setItem("resetMfaRequired", "true");
    post.mockRejectedValueOnce({ response });
    render(<ResetPasswordForm />);

    fireEvent.change(screen.getByLabelText("Authenticator or Recovery Code"), { target: { value: "042913" } });
    fillPasswords();
    submit();

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe(
      "Your account is locked. Contact an administrator to reset your authenticator.",
    );
    expect(sessionStorage.getItem("resetEmail")).toBeNull();
    expect(sessionStorage.getItem("verifiedOtp")).toBeNull();
    expect(sessionStorage.getItem("resetMfaRequired")).toBeNull();

    const button = screen.getByRole("button", { name: "Reset Password" }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    fireEvent.submit(button.closest("form") as HTMLFormElement);
    expect(post).toHaveBeenCalledTimes(1);
    expect(toast.error).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
  });

  it("password toggles are focusable buttons that announce their state", () => {
    render(<ResetPasswordForm />);
    const toggles = screen.getAllByRole("button", { name: "Show password" });
    expect(toggles).toHaveLength(2);
    toggles.forEach((b) => {
      expect(b.hasAttribute("tabindex")).toBe(false);
      expect(b.getAttribute("aria-pressed")).toBe("false");
    });

    fireEvent.click(toggles[0]);
    expect((screen.getByLabelText("New Password") as HTMLInputElement).type).toBe("text");
    expect(toggles[0].getAttribute("aria-label")).toBe("Hide password");
    expect(toggles[0].getAttribute("aria-pressed")).toBe("true");

    fireEvent.click(toggles[1]);
    expect((screen.getByLabelText("Confirm Password") as HTMLInputElement).type).toBe("text");
    expect(screen.getAllByRole("button", { name: "Hide password" })).toHaveLength(2);

    fireEvent.click(toggles[0]);
    fireEvent.click(toggles[1]);
    expect(screen.getAllByRole("button", { name: "Show password" })).toHaveLength(2);
  });
});
