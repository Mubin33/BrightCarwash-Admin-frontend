import { clearTokens, getAccessToken } from "@/lib/auth-client";
import axiosInstance from "@/lib/axios-instance";
import bffClient from "@/lib/bff-client";
import type {
  AuthMessageResponse,
  ChangePasswordRequest,
  EnableTwoFactorConfirmResponse,
  EnrollmentSetup,
  ForgotPasswordRequest,
  LoginCredentials,
  LoginResponse,
  LoginApiResponse,
  ResetPasswordRequest,
  TwoFactorErrorData,
  TwoFactorStatus,
  TwoFactorVerifyRequest,
  User,
  UserResponse,
  VerifyOtpRequest,
  VerifyOtpResponse,
} from "@/types/auth";
import { restoreSession } from "@/lib/token-refresh";

export const MFA_ACCOUNT_HARD_LOCKED = "MFA_ACCOUNT_HARD_LOCKED";
export const HARD_LOCKED_MESSAGE =
  "Your account is locked. Contact an administrator to reset your authenticator.";

/** 423 MFA_ACCOUNT_HARD_LOCKED from sign-in, the 2FA steps or password reset. No retry. */
export function isHardLocked(err: unknown): boolean {
  const response = (err as { response?: { status?: number; data?: { code?: string } } })?.response;
  return response?.status === 423 || response?.data?.code === MFA_ACCOUNT_HARD_LOCKED;
}

function mapUser(data: UserResponse["data"]): User {
  const roleNames =
    data.roleUsers?.map((r) => r.role?.name).filter(Boolean) || [];
  const roleIds = data.roleUsers?.map((r) => r.role?.id).filter(Boolean) || [];
  return {
    id: data.id,
    firstName: data.first_name,
    lastName: data.last_name,
    email: data.email,
    avatar: data.avatar,
    avatar_url: data.avatar_url,
    role: data.roleUsers?.[0]?.role?.name || "staff",
    roleId: data.roleUsers?.[0]?.role?.id,
    roles: roleNames,
    roleIds: roleIds,
    permissions: data.permissions || [],
  };
}

export function groupSecret(secret: string): string {
  if (!secret) return "";
  return secret.replace(/(.{4})/g, "$1 ").trim();
}

export interface ParsedMfaError {
  message: string;
  /** The challenge or enrollment token is dead: go back to the email and password step. */
  backToPassword: boolean;
  status?: number;
  code?: string;
  attemptsRemaining?: number;
  /** Seconds to wait before trying again (429 only). */
  retryAfter?: number;
  /** 423: the account is hard-locked until an administrator resets the authenticator. */
  hardLocked?: boolean;
}

const DEFAULT_RETRY_AFTER_SECONDS = 60;

/** Reads `Retry-After` as delta-seconds or an HTTP date. Returns undefined when unusable. */
function parseRetryAfterHeader(value: unknown, now = Date.now()): number | undefined {
  if (typeof value === "number") return value > 0 ? Math.ceil(value) : undefined;
  if (typeof value !== "string" || !value.trim()) return undefined;
  const trimmed = value.trim();
  if (/^\d+$/.test(trimmed)) {
    const seconds = Number(trimmed);
    return seconds > 0 ? seconds : undefined;
  }
  const date = Date.parse(trimmed);
  if (Number.isNaN(date)) return undefined;
  const seconds = Math.ceil((date - now) / 1000);
  return seconds > 0 ? seconds : undefined;
}

function readHeader(headers: unknown, name: string): unknown {
  if (!headers || typeof headers !== "object") return undefined;
  const h = headers as { get?: (n: string) => unknown } & Record<string, unknown>;
  if (typeof h.get === "function") {
    const viaGet = h.get(name);
    if (viaGet !== undefined && viaGet !== null) return viaGet;
  }
  return h[name] ?? h[name.toLowerCase()];
}

/**
 * Maps an error from login/2fa/verify, enroll/start or enroll/confirm to what the UI shows.
 * Error contract: docs/api-changes/issue-97-totp-authenticator-mfa.md (backend).
 */
export function parseMfaError(err: unknown): ParsedMfaError {
  const axiosErr = err as {
    response?: {
      status?: number;
      headers?: unknown;
      data?: TwoFactorErrorData;
    };
    message?: string;
  };

  const status = axiosErr?.response?.status;
  const data = axiosErr?.response?.data;
  const rawMessage = Array.isArray(data?.message)
    ? data.message.join(", ")
    : data?.message || axiosErr?.message || "";
  const code = data?.code;
  const attemptsRemaining = data?.attempts_remaining;

  if (status === 423 || code === MFA_ACCOUNT_HARD_LOCKED) {
    return {
      message: HARD_LOCKED_MESSAGE,
      backToPassword: false,
      hardLocked: true,
      status,
      code,
    };
  }

  const backToPassword =
    code === "MFA_CHALLENGE_INVALID" ||
    code === "LOGIN_CHALLENGE_INVALID" ||
    (status === 401 && /second factor required/i.test(rawMessage));

  if (backToPassword) {
    return {
      message: "Sign-in session expired. Please enter your password again.",
      backToPassword: true,
      status,
      code,
    };
  }

  if (status === 429) {
    const fromBody =
      typeof data?.retry_after === "number" && data.retry_after > 0
        ? Math.ceil(data.retry_after)
        : undefined;
    const retryAfter =
      fromBody ??
      parseRetryAfterHeader(readHeader(axiosErr?.response?.headers, "Retry-After")) ??
      DEFAULT_RETRY_AFTER_SECONDS;
    const mins = Math.ceil(retryAfter / 60);
    return {
      message: `Too many attempts. Try again in ${mins} ${mins === 1 ? "minute" : "minutes"}.`,
      backToPassword: false,
      status,
      code,
      retryAfter,
    };
  }

  if (attemptsRemaining !== undefined) {
    return {
      message: `Invalid code, ${attemptsRemaining} ${attemptsRemaining === 1 ? "try" : "tries"} left.`,
      backToPassword: false,
      status,
      code,
      attemptsRemaining,
    };
  }

  if (status === 503) {
    return {
      message: "Sign-in is temporarily unavailable. Please try again later.",
      backToPassword: false,
      status,
      code,
    };
  }

  return {
    message: rawMessage || "Verification failed. Please check your code.",
    backToPassword: false,
    status,
    code,
  };
}

export async function login(
  credentials: LoginCredentials,
): Promise<LoginApiResponse> {
  const { data } = await bffClient.post<LoginApiResponse>(
    "/api/auth/login",
    credentials,
  );
  return data;
}

export async function startEnrollment(
  enrollmentToken: string,
): Promise<EnrollmentSetup> {
  const { data } = await axiosInstance.post<EnrollmentSetup>(
    "/auth/login/2fa/enroll/start",
    { enrollment_token: enrollmentToken },
  );
  return data;
}

export async function confirmEnrollment(
  enrollmentToken: string,
  code: string,
  rememberDevice = false,
): Promise<LoginResponse> {
  const { data } = await bffClient.post<LoginResponse>(
    "/api/auth/login/2fa/enroll/confirm",
    {
      enrollment_token: enrollmentToken,
      code: code.trim(),
      ...(rememberDevice ? { remember_device: true } : {}),
    },
  );
  return data;
}

/** "Skip for now" on the setup screen: signs in without 2FA and is never offered again. */
export async function skipEnrollment(
  enrollmentToken: string,
): Promise<LoginResponse> {
  const { data } = await bffClient.post<LoginResponse>(
    "/api/auth/login/2fa/enroll/skip",
    { enrollment_token: enrollmentToken },
  );
  return data;
}

export async function verifyMfa(
  challengeToken: string,
  code: string,
  rememberDevice = false,
): Promise<LoginResponse> {
  const { data } = await bffClient.post<LoginResponse>(
    "/api/auth/login/2fa/verify",
    {
      challenge_token: challengeToken,
      code: code.trim(),
      ...(rememberDevice ? { remember_device: true } : {}),
    },
  );
  return data;
}

export async function verify2fa(
  reqData: TwoFactorVerifyRequest,
): Promise<LoginResponse> {
  return verifyMfa(reqData.challenge_token, reqData.code);
}

/** GET /auth/2fa/status for the signed-in user. */
export async function getTwoFactorStatus(): Promise<TwoFactorStatus> {
  const { data } = await axiosInstance.get<{ success: boolean; data: TwoFactorStatus }>(
    "/auth/2fa/status",
  );
  return data.data;
}

/**
 * Step 1 of turning 2FA on. Needs the account's current password (a wrong one is 401
 * MFA_PASSWORD_INCORRECT). Always a new secret and QR code; nothing is stored client-side.
 */
export async function startEnableTwoFactor(password: string): Promise<EnrollmentSetup> {
  const { data } = await axiosInstance.post<EnrollmentSetup>("/auth/2fa/enable/start", {
    password,
  });
  return data;
}

/** Step 2: the first code. Returns the 10 recovery codes, shown once. */
export async function confirmEnableTwoFactor(
  code: string,
): Promise<EnableTwoFactorConfirmResponse> {
  const { data } = await axiosInstance.post<EnableTwoFactorConfirmResponse>(
    "/auth/2fa/enable/confirm",
    { code: code.trim() },
  );
  return data;
}

/**
 * Posts a signed-in 2FA action through the BFF, which also drops the remembered-device cookie on
 * success. A 401 is retried once with a refreshed access token.
 */
async function postTwoFactorViaBff(
  path: string,
  body?: Record<string, unknown>,
): Promise<AuthMessageResponse> {
  const send = (token: string | null) =>
    bffClient.post<AuthMessageResponse>(path, body ?? {}, {
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    });
  try {
    const { data } = await send(getAccessToken());
    return data;
  } catch (err) {
    const status = (err as { response?: { status?: number } })?.response?.status;
    if (status !== 401) throw err;
    const refreshed = await restoreSession().catch(() => null);
    if (!refreshed) throw err;
    const { data } = await send(refreshed);
    return data;
  }
}

/** Turns 2FA off. `code` is a current authenticator code or a recovery code. */
export async function disableTwoFactor(code: string): Promise<AuthMessageResponse> {
  return postTwoFactorViaBff("/api/auth/2fa/disable", { code: code.trim() });
}

/** Every remembered browser asks for the code at its next sign-in. */
export async function forgetTrustedDevices(): Promise<AuthMessageResponse> {
  return postTwoFactorViaBff("/api/auth/2fa/trusted-devices/forget");
}

export async function getProfile(): Promise<User> {
  const { data } = await axiosInstance.get<UserResponse>("/auth/me");
  return mapUser(data.data);
}

interface TokenPayload {
  sessionId?: string;
  exp?: number;
  [key: string]: unknown;
}

function parseTokenPayload(token: string): TokenPayload | null {
  try {
    const parts = token.split(".");
    if (parts.length < 2) return null;
    const base64Url = parts[1];
    if (!base64Url) return null;
    const base64 = base64Url.replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64.padEnd(
      base64.length + ((4 - (base64.length % 4)) % 4),
      "=",
    );
    const jsonPayload = atob(padded);
    return JSON.parse(jsonPayload) as TokenPayload;
  } catch {
    return null;
  }
}

/**
 * Signs out through the BFF: it revokes the session on the backend with the access token and
 * always clears the HttpOnly session cookies.
 */
export async function logout(): Promise<void> {
  let accessToken = getAccessToken();
  let payload = accessToken ? parseTokenPayload(accessToken) : null;
  const isAccessExpired =
    typeof payload?.exp === "number"
      ? Date.now() >= payload.exp * 1000
      : !accessToken;

  // An expired or missing access token cannot revoke the session: refresh it first (A-9).
  // restoreSession never redirects, so a dead session just skips the backend call.
  if (isAccessExpired) {
    accessToken = await restoreSession().catch(() => null);
    payload = accessToken ? parseTokenPayload(accessToken) : null;
  }

  try {
    await bffClient.post(
      "/api/auth/logout",
      payload?.sessionId ? { sessionId: payload.sessionId } : {},
      accessToken ? { headers: { Authorization: `Bearer ${accessToken}` } } : undefined,
    );
  } catch {
    // Continue client-side session cleanup even if server-side logout encounters an error
  } finally {
    clearTokens();
  }
}

export async function forgotPassword(
  reqData: ForgotPasswordRequest,
): Promise<AuthMessageResponse> {
  const { data } = await axiosInstance.post<AuthMessageResponse>(
    "/auth/forgot-password/send-otp",
    reqData,
  );
  return data;
}

export async function verifyOtp(
  reqData: VerifyOtpRequest,
): Promise<VerifyOtpResponse> {
  const { data } = await axiosInstance.post<VerifyOtpResponse>(
    "/auth/forgot-password/verify-otp",
    reqData,
  );
  return data;
}

export async function resetPassword(
  reqData: ResetPasswordRequest,
): Promise<AuthMessageResponse> {
  const { data } = await axiosInstance.post<AuthMessageResponse>(
    "/auth/forgot-password/reset-password",
    reqData,
  );
  return data;
}

export async function changePassword(
  reqData: ChangePasswordRequest,
): Promise<AuthMessageResponse> {
  const { data } = await axiosInstance.post<AuthMessageResponse>(
    "/auth/change-password",
    reqData,
  );
  return data;
}

export async function setPassword(reqData: {
  email: string;
  token: string;
  password: string;
}): Promise<AuthMessageResponse> {
  const { data } = await axiosInstance.post<AuthMessageResponse>(
    "/auth/set-password",
    reqData,
  );
  return data;
}
