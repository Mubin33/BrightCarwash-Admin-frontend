export interface LoginCredentials {
  email: string;
  password: string;
}

export interface LoginResponse {
  success: boolean;
  message?: string;
  authorization: {
    type: string;
    access_token: string;
    /** Never present in the browser: the BFF keeps it in an HttpOnly cookie (F-07). */
    refresh_token?: string;
    device_proof?: string;
  };
  roles: string[];
  recovery_codes?: string[];          // Only returned from enroll/confirm, shown once
  recovery_codes_remaining?: number;  // Only returned when verify used a recovery code
  /** Seconds the remembered device stays valid. The token itself stays in the BFF cookie. */
  trusted_device_expires_in?: number;
}

export interface MfaEnrollmentRequiredResponse {
  success: boolean;
  message?: string;
  mfa_enrollment_required: true;
  /** Non-staff only: the setup screen may offer "Skip for now". Staff never get it. */
  skippable?: boolean;
  /** Non-staff only: the "Remember this device" checkbox may be shown. */
  remember_device_allowed?: boolean;
  method: "totp";
  enrollment_token: string;
  expires_in?: number;
}

export interface MfaRequiredResponse {
  success: boolean;
  message?: string;
  mfa_required: true;
  /** Non-staff only: the "Remember this device" checkbox may be shown. */
  remember_device_allowed?: boolean;
  method: "totp";
  challenge_token: string;
  expires_in?: number;
}

export interface EnrollmentSetup {
  success: boolean;
  method: "totp";
  secret: string;
  otpauth_uri: string;
  qr_code_data_url: string;
}

export interface MfaChallengeData {
  mfaRequired?: boolean;
  mfaEnrollmentRequired?: boolean;
  skippable?: boolean;
  rememberDeviceAllowed?: boolean;
  challengeToken?: string;
  challenge_token?: string;
  enrollmentToken?: string;
  enrollment_token?: string;
  method?: "totp";
  expires_in?: number;
  message?: string;
}

export interface TwoFactorVerifyRequest {
  challenge_token: string;
  code: string;
}

export type AuthErrorCode =
  | "CODE_EXPIRED"
  | "LOGIN_CHALLENGE_INVALID"
  | "MFA_CHALLENGE_INVALID"
  | "MFA_CODE_REQUIRED"
  | "MFA_ENROLLMENT_REQUIRED_CONTACT_ADMIN"
  | "MFA_REQUIRED_FOR_ROLE"
  | "MFA_ALREADY_ENABLED"
  | "MFA_NOT_ENABLED"
  | "MFA_SETUP_NOT_STARTED";

/** GET /auth/2fa/status */
export interface TwoFactorStatus {
  enabled: boolean;
  /** True for staff: two-factor authentication is mandatory and cannot be turned off. */
  required: boolean;
  recovery_codes_remaining: number;
  setup_skipped: boolean;
}

/** POST /auth/2fa/enable/confirm */
export interface EnableTwoFactorConfirmResponse {
  success: boolean;
  message?: string;
  recovery_codes: string[];
}

export interface TwoFactorErrorData {
  success?: boolean;
  message?: string | string[];
  error?: string;
  statusCode?: number;
  requestId?: string;
  code?: AuthErrorCode | (string & {});
  attempts_remaining?: number;
  retry_after?: number;
}

/** Body of POST /auth/login (backend #97): tokens, or an enrollment / verify step. */
export type LoginApiResponse =
  | LoginResponse
  | MfaEnrollmentRequiredResponse
  | MfaRequiredResponse;

export type LoginResult =
  | { success: true; user: User; mfaRequired?: false; mfaEnrollmentRequired?: false; challenge?: never; error?: never }
  | {
      success: false;
      mfaEnrollmentRequired: true;
      mfaRequired?: false;
      enrollmentToken: string;
      skippable?: boolean;
      rememberDeviceAllowed?: boolean;
      expiresIn?: number;
      message?: string;
      challenge?: MfaChallengeData;
      error?: never;
    }
  | {
      success: false;
      mfaRequired: true;
      mfaEnrollmentRequired?: false;
      challengeToken: string;
      expiresIn?: number;
      message?: string;
      challenge?: MfaChallengeData;
      error?: never;
    }
  | { success: false; mfaRequired?: false; mfaEnrollmentRequired?: false; error: string; challenge?: never };

export interface UserResponse {
  success: boolean;
  data: {
    id: string;
    first_name: string;
    last_name: string;
    email: string;
    avatar: string | null;
    avatar_url?: string | undefined;
    phone_number?: string | null;
    roleUsers: {
      role: {
        id: string;
        name: string;
      };
    }[];
    permissions?: string[];
  };
}

export interface User {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  avatar: string | null;
  avatar_url?: string | undefined;
  role: string;
  roleId?: string;
  roles?: string[];
  roleIds?: string[];
  permissions: string[];
}

export interface AuthState {
  user: User | null;
  isAuthenticated: boolean;
  isLoading: boolean;
}

export interface ForgotPasswordRequest {
  email: string;
}

export interface VerifyOtpRequest {
  email: string;
  otp: string;
}

export interface VerifyOtpResponse {
  success: boolean;
  message: string;
  mfa_required?: boolean;
}

export interface ResetPasswordRequest {
  email: string;
  otp: string;
  new_password: string;
  mfa_code?: string;
}

export interface ChangePasswordRequest {
  old_password: string;
  new_password: string;
}

export interface AuthMessageResponse {
  success: boolean;
  message: string;
}
