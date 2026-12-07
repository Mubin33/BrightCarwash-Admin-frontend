/*
 * Forgot-password flow state kept in sessionStorage between the verify-otp and reset-password
 * screens, and the 403 the backend returns (#97 / backend #113) when a staff account must enroll
 * an authenticator before it may reset its password by email.
 */
export const RESET_SESSION_KEYS = ["resetEmail", "verifiedOtp", "resetMfaRequired"] as const;

export const ENROLLMENT_REQUIRED_CODE = "MFA_ENROLLMENT_REQUIRED_CONTACT_ADMIN";

export const ENROLLMENT_REQUIRED_MESSAGE =
  "Your account needs an authenticator app before its password can be reset by email. Ask an administrator for help.";

export function clearResetSession(): void {
  try {
    RESET_SESSION_KEYS.forEach((key) => sessionStorage.removeItem(key));
  } catch {
    // sessionStorage can be unavailable; nothing to clear then
  }
}

/** True for the 403 that means "this account cannot reset by email until it enrolls". */
export function isEnrollmentRequiredError(err: unknown): boolean {
  const e = err as { response?: { status?: number; data?: { code?: unknown } } } | null | undefined;
  return e?.response?.status === 403 && e.response.data?.code === ENROLLMENT_REQUIRED_CODE;
}
