// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";

vi.mock("@/components/layouts/AuthLayout", () => ({
  AuthLayout: (p: { title: string; subtitle: string; videoSrc?: string; children: React.ReactNode }) => (
    <section data-testid="auth-layout" data-title={p.title} data-subtitle={p.subtitle} data-video={p.videoSrc}>
      {p.children}
    </section>
  ),
}));
vi.mock("@/components/pages/auth-pages/login/LoginForm", () => ({ LoginForm: () => <div data-testid="LoginForm" /> }));
vi.mock("@/components/pages/auth-pages/forgot-password/ForgotPasswordForm", () => ({ ForgotPasswordForm: () => <div data-testid="ForgotPasswordForm" /> }));
vi.mock("@/components/pages/auth-pages/reset-password/ResetPasswordForm", () => ({ ResetPasswordForm: () => <div data-testid="ResetPasswordForm" /> }));
vi.mock("@/components/pages/auth-pages/set-password/SetPasswordForm", () => ({ SetPasswordForm: () => <div data-testid="SetPasswordForm" /> }));
vi.mock("@/components/pages/auth-pages/verify-otp/VerifyOtpForm", () => ({ VerifyOtpForm: () => <div data-testid="VerifyOtpForm" /> }));

import { LoginLayout } from "./LoginLayout";
import { ForgotPasswordLayout } from "./ForgotPasswordLayout";
import { ResetPasswordLayout } from "./ResetPasswordLayout";
import SetPasswordLayout from "./SetPasswordLayout";
import { VerifyOtpLayout } from "./VerifyOtpLayout";

afterEach(cleanup);

const cases: Array<[string, () => React.ReactElement, string, string, string]> = [
  ["LoginLayout", () => <LoginLayout />, "LoginForm", "Hi, welcome back again!", "/video/video2.mp4"],
  ["ForgotPasswordLayout", () => <ForgotPasswordLayout />, "ForgotPasswordForm", "Forgot Password", "/video/video3.mp4"],
  ["ResetPasswordLayout", () => <ResetPasswordLayout />, "ResetPasswordForm", "Reset Password", "/video/video2.mp4"],
  ["SetPasswordLayout", () => <SetPasswordLayout />, "SetPasswordForm", "Set Password", "/video/video2.mp4"],
  ["VerifyOtpLayout", () => <VerifyOtpLayout />, "VerifyOtpForm", "Verify OTP", "/video/video1.mp4"],
];

describe("auth page layouts", () => {
  it.each(cases)("%s wraps its form in AuthLayout with the right copy", (_name, make, form, title, video) => {
    render(make());
    const layout = screen.getByTestId("auth-layout");
    expect(layout.getAttribute("data-title")).toBe(title);
    expect(layout.getAttribute("data-video")).toBe(video);
    expect(layout.getAttribute("data-subtitle")!.length).toBeGreaterThan(10);
    expect(layout.querySelector(`[data-testid=${form}]`)).not.toBeNull();
  });
});
