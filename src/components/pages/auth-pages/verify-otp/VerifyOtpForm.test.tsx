// @vitest-environment jsdom
import React from "react";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import axiosInstance from "@/lib/axios-instance";
import { toast } from "react-toastify";
import { VerifyOtpForm } from "./VerifyOtpForm";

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

function submitOtp(otp = "123456") {
  fireEvent.change(screen.getByLabelText("OTP Code"), { target: { value: otp } });
  fireEvent.click(screen.getByRole("button", { name: "Verify OTP" }));
}

describe("VerifyOtpForm forgot-password step (#97 mfa_required)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    post.mockReset();
    sessionStorage.clear();
    sessionStorage.setItem("resetEmail", "staff@example.com");
  });

  afterEach(() => {
    cleanup();
  });

  it("remembers that the reset needs an authenticator code when verify-otp says mfa_required", async () => {
    post.mockResolvedValueOnce({ data: { success: true, message: "OTP verified", mfa_required: true } });
    render(<VerifyOtpForm />);

    submitOtp("123456");

    await waitFor(() => expect(push).toHaveBeenCalledWith("/reset-password"));
    expect(post).toHaveBeenCalledWith("/auth/forgot-password/verify-otp", { email: "staff@example.com", otp: "123456" });
    expect(sessionStorage.getItem("verifiedOtp")).toBe("123456");
    expect(sessionStorage.getItem("resetMfaRequired")).toBe("true");
  });

  it("clears a stale mfa flag when the account has no authenticator", async () => {
    sessionStorage.setItem("resetMfaRequired", "true");
    post.mockResolvedValueOnce({ data: { success: true, message: "OTP verified" } });
    render(<VerifyOtpForm />);

    submitOtp("654321");

    await waitFor(() => expect(push).toHaveBeenCalledWith("/reset-password"));
    expect(sessionStorage.getItem("resetMfaRequired")).toBeNull();
  });

  it("blocks the reset on 403 MFA_ENROLLMENT_REQUIRED_CONTACT_ADMIN from verify-otp", async () => {
    sessionStorage.setItem("verifiedOtp", "999999");
    sessionStorage.setItem("resetMfaRequired", "true");
    post.mockRejectedValueOnce({
      response: {
        status: 403,
        data: {
          code: "MFA_ENROLLMENT_REQUIRED_CONTACT_ADMIN",
          message:
            "This account must set up its authenticator before the password can be reset by email. Ask an administrator.",
        },
      },
    });
    render(<VerifyOtpForm />);

    submitOtp("123456");

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe(
      "Your account needs an authenticator app before its password can be reset by email. Ask an administrator for help.",
    );
    expect(sessionStorage.getItem("resetEmail")).toBeNull();
    expect(sessionStorage.getItem("verifiedOtp")).toBeNull();
    expect(sessionStorage.getItem("resetMfaRequired")).toBeNull();
    expect(push).not.toHaveBeenCalled();
    expect(toast.error).not.toHaveBeenCalled();

    const button = screen.getByRole("button", { name: "Verify OTP" }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    expect(screen.getByRole("link", { name: "Back to login" }).getAttribute("href")).toBe("/login");

    fireEvent.submit(button.closest("form") as HTMLFormElement);
    expect(post).toHaveBeenCalledTimes(1);
  });

  it("stays on the page when the OTP is rejected", async () => {
    post.mockRejectedValueOnce({ response: { status: 400, data: { message: "Invalid OTP" } } });
    render(<VerifyOtpForm />);

    submitOtp("000000");

    await waitFor(() => expect(post).toHaveBeenCalledTimes(1));
    expect(push).not.toHaveBeenCalled();
    expect(sessionStorage.getItem("verifiedOtp")).toBeNull();
  });
});
