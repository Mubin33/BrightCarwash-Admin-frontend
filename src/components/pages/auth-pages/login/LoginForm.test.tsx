// @vitest-environment jsdom
import React from "react";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type { LoginResult } from "@/types/auth";
import { LoginForm } from "./LoginForm";

const login = vi.fn<(c: { email: string; password: string }) => Promise<LoginResult>>();
const completeLogin = vi.fn();

vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ login, completeLogin }),
}));

vi.mock("@/hooks/usePermission", () => ({
  usePermission: () => true,
}));

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>{children}</a>
  ),
}));

vi.mock("react-toastify", () => ({
  toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() },
}));

// The two MFA screens have their own tests; here we only check which one LoginForm picks.
vi.mock("@/components/auth/EnrollAuthenticator", () => ({
  EnrollAuthenticator: ({
    enrollmentToken,
    skippable,
    canRememberDevice,
    onDone,
    onExpired,
  }: {
    enrollmentToken: string;
    skippable?: boolean;
    canRememberDevice?: boolean;
    onDone: (r: unknown) => void;
    onExpired?: () => void;
  }) => (
    <div>
      <p>enroll screen: {enrollmentToken}</p>
      <p>skippable: {String(skippable)}</p>
      <p>enroll remember: {String(canRememberDevice)}</p>
      <button type="button" onClick={() => onExpired?.()}>expire enroll</button>
      <button type="button" onClick={() => onDone({ authorization: { access_token: "skip-tok" } })}>finish enroll</button>
    </div>
  ),
}));

vi.mock("@/components/auth/VerifyAuthenticator", () => ({
  VerifyAuthenticator: ({
    challengeToken,
    canRememberDevice,
    onExpired,
  }: {
    challengeToken: string;
    canRememberDevice?: boolean;
    onExpired?: (m?: string) => void;
  }) => (
    <div>
      <p>verify screen: {challengeToken}</p>
      <p>verify remember: {String(canRememberDevice)}</p>
      <button type="button" onClick={() => onExpired?.()}>expire verify</button>
    </div>
  ),
}));

function signIn() {
  fireEvent.change(screen.getByLabelText("Email Address"), { target: { value: "staff@example.com" } });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: "Secret#123" } });
  fireEvent.click(screen.getByRole("button", { name: "Login" }));
}

describe("LoginForm MFA step selection (#97)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it("shows the enrollment screen when the account has no authenticator yet", async () => {
    login.mockResolvedValueOnce({
      success: false,
      mfaEnrollmentRequired: true,
      enrollmentToken: "enroll-tok",
    });
    render(<LoginForm />);

    signIn();

    expect(await screen.findByText("enroll screen: enroll-tok")).toBeDefined();
    expect(screen.queryByText(/verify screen/)).toBeNull();
    expect(login).toHaveBeenCalledWith({ email: "staff@example.com", password: "Secret#123" });
  });

  it("shows the code screen when the account is enrolled", async () => {
    login.mockResolvedValueOnce({
      success: false,
      mfaRequired: true,
      challengeToken: "challenge-tok",
      challenge: { mfaRequired: true, challengeToken: "challenge-tok", challenge_token: "challenge-tok", method: "totp" },
    });
    render(<LoginForm />);

    signIn();

    expect(await screen.findByText("verify screen: challenge-tok")).toBeDefined();
    expect(screen.queryByText(/enroll screen/)).toBeNull();
  });

  it("uses the challenge token even without challenge details", async () => {
    login.mockResolvedValueOnce({ success: false, mfaRequired: true, challengeToken: "bare-tok" });
    render(<LoginForm />);

    signIn();

    expect(await screen.findByText("verify screen: bare-tok")).toBeDefined();
  });

  it("returns to the password step with a message when the enrollment expires", async () => {
    login.mockResolvedValueOnce({ success: false, mfaEnrollmentRequired: true, enrollmentToken: "enroll-tok" });
    render(<LoginForm />);
    signIn();

    fireEvent.click(await screen.findByRole("button", { name: "expire enroll" }));

    expect(screen.getByText("Enrollment session expired. Please enter your password again.")).toBeDefined();
    expect((screen.getByLabelText("Password") as HTMLInputElement).value).toBe("");
  });

  it("returns to the password step when the code challenge expires", async () => {
    login.mockResolvedValueOnce({ success: false, mfaRequired: true, challengeToken: "challenge-tok" });
    render(<LoginForm />);
    signIn();

    fireEvent.click(await screen.findByRole("button", { name: "expire verify" }));

    expect(screen.getByText("Sign-in session expired. Please enter your password again.")).toBeDefined();
  });

  it("passes skippable true to the setup screen and signs in through completeLogin when it finishes", async () => {
    login.mockResolvedValueOnce({
      success: false,
      mfaEnrollmentRequired: true,
      enrollmentToken: "enroll-tok",
      skippable: true,
    });
    completeLogin.mockResolvedValueOnce(undefined);
    render(<LoginForm />);
    signIn();

    expect(await screen.findByText("skippable: true")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "finish enroll" }));
    await vi.waitFor(() =>
      expect(completeLogin).toHaveBeenCalledWith({ authorization: { access_token: "skip-tok" } }),
    );
  });

  it.each([[false], [undefined]])("goes straight to a required setup when skippable is %s", async (skippable) => {
    login.mockResolvedValueOnce({
      success: false,
      mfaEnrollmentRequired: true,
      enrollmentToken: "enroll-tok",
      skippable,
    });
    render(<LoginForm />);
    signIn();

    expect(await screen.findByText("skippable: false")).toBeDefined();
  });
  it("staff: no remember-device option on the code screen unless the backend allows it", async () => {
    login.mockResolvedValueOnce({
      success: false,
      mfaRequired: true,
      challengeToken: "challenge-tok",
      challenge: { mfaRequired: true, challengeToken: "challenge-tok" },
    });
    render(<LoginForm />);
    signIn();

    expect(await screen.findByText("verify remember: false")).toBeDefined();
  });

  it("non-staff: remember-device is offered on the code screen when the backend allows it", async () => {
    login.mockResolvedValueOnce({
      success: false,
      mfaRequired: true,
      challengeToken: "challenge-tok",
      challenge: { mfaRequired: true, challengeToken: "challenge-tok", rememberDeviceAllowed: true },
    });
    render(<LoginForm />);
    signIn();

    expect(await screen.findByText("verify remember: true")).toBeDefined();
  });

  it("passes the remember-device permission to the setup screen (staff false, non-staff true)", async () => {
    login.mockResolvedValueOnce({
      success: false,
      mfaEnrollmentRequired: true,
      enrollmentToken: "enroll-tok",
      rememberDeviceAllowed: true,
      skippable: true,
    });
    render(<LoginForm />);
    signIn();
    expect(await screen.findByText("enroll remember: true")).toBeDefined();
    cleanup();

    login.mockResolvedValueOnce({ success: false, mfaEnrollmentRequired: true, enrollmentToken: "enroll-tok" });
    render(<LoginForm />);
    signIn();
    expect(await screen.findByText("enroll remember: false")).toBeDefined();
  });

  it("shows the login error and stays on the password step", async () => {
    login.mockResolvedValueOnce({ success: false, error: "Invalid credentials" });
    render(<LoginForm />);

    signIn();

    expect(await screen.findByText("Invalid credentials")).toBeDefined();
    expect(screen.queryByText(/enroll screen|verify screen/)).toBeNull();
  });
});

describe("LoginForm session notices and password toggle", () => {
  const REAUTH = "For your security, please sign in again with your authenticator code.";
  const EXPIRED = "Your session has expired. Please log in again to continue.";

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
    window.history.replaceState(null, "", "/login");
  });

  function renderAt(url: string) {
    window.history.replaceState(null, "", url);
    render(<LoginForm />);
  }

  it("asks for a fresh sign-in on ?reauth=true (MFA_REAUTH_REQUIRED)", async () => {
    const { toast } = await import("react-toastify");
    renderAt("/login?reauth=true");

    expect(screen.getByRole("status").textContent).toBe(REAUTH);
    expect(toast.info).toHaveBeenCalledWith(REAUTH);
    expect(screen.queryByText(EXPIRED)).toBeNull();
  });

  it("prefers the reauth notice when both reauth and expired are present", () => {
    renderAt("/login?expired=true&reauth=true");

    expect(screen.getByRole("status").textContent).toBe(REAUTH);
  });

  it("shows the expired notice on ?expired=true", async () => {
    const { toast } = await import("react-toastify");
    renderAt("/login?expired=true");

    expect(screen.getByRole("status").textContent).toBe(EXPIRED);
    expect(toast.info).toHaveBeenCalledWith(EXPIRED);
  });

  it.each(["/login", "/login?signin=1", "/login?reauth=false&expired=no"])(
    "shows no notice for %s",
    async (url) => {
      const { toast } = await import("react-toastify");
      renderAt(url);

      expect(screen.queryByRole("status")).toBeNull();
      expect(toast.info).not.toHaveBeenCalled();
    },
  );

  it("renders a login error as an alert", async () => {
    login.mockResolvedValueOnce({ success: false, error: "Invalid credentials" });
    renderAt("/login");

    signIn();

    expect((await screen.findByRole("alert")).textContent).toBe("Invalid credentials");
  });

  it("password toggle is a focusable button that announces its state", () => {
    renderAt("/login");
    const toggle = screen.getByRole("button", { name: "Show password" });
    expect(toggle.hasAttribute("tabindex")).toBe(false);
    expect(toggle.getAttribute("aria-pressed")).toBe("false");

    fireEvent.click(toggle);
    expect((screen.getByLabelText("Password") as HTMLInputElement).type).toBe("text");
    expect(toggle.getAttribute("aria-label")).toBe("Hide password");
    expect(toggle.getAttribute("aria-pressed")).toBe("true");

    fireEvent.click(toggle);
    expect((screen.getByLabelText("Password") as HTMLInputElement).type).toBe("password");
  });
});
