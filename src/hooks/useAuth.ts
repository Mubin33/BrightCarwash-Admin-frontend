"use client";

import { filterItemsByPermission } from "@/components/shared/Sidebar";
import { NAVIGATION_CONFIG } from "@/configs/navigation.config";
import { clearTokens, setAccessToken } from "@/lib/auth-client";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import { resetAllApiCaches, useAppDispatch, useAppSelector } from "@/lib/store";
import * as authService from "@/services/auth.service";
import {
  clearAuth,
  setUser,
} from "@/store/slices/authSlice";
import type { LoginCredentials, LoginResult, MfaChallengeData, LoginResponse } from "@/types/auth";
import { useRouter } from "next/navigation";
import { useCallback } from "react";
import { toast } from "react-toastify";

export type VerifyMfaResult = Extract<LoginResult, { success: true }> & {
  recovery_codes_remaining?: number;
};

/**
 * Strict internal relative redirect validator (AUTH-013, A-H1).
 * Guards against open redirect attacks including:
 * - Scheme-relative URLs: //evil.example
 * - Tab/newline stripping bypasses: /%09/evil.example, /\t/evil.example
 * - Backslash protocol escapes: /\evil.example
 * - Absolute URLs with schemes: javascript:, data:, https:
 */
export function isSafeInternalRedirect(url: string | null | undefined): url is string {
  if (!url || typeof url !== "string") return false;
  if (!url.startsWith("/") || url.startsWith("//") || url.startsWith("/\\")) {
    return false;
  }
  if (/[\s\x00-\x1F]/.test(url)) {
    return false;
  }
  if (url.includes("\\") || url.includes(":")) {
    return false;
  }
  try {
    const decoded = decodeURIComponent(url);
    if (
      decoded.startsWith("//") ||
      decoded.startsWith("/\\") ||
      decoded.includes("\\") ||
      decoded.includes(":") ||
      /[\s\x00-\x1F]/.test(decoded)
    ) {
      return false;
    }
  } catch {
    return false;
  }
  try {
    const parsed = new URL(url, "http://localhost");
    return (
      parsed.origin === "http://localhost" &&
      parsed.pathname.startsWith("/") &&
      !parsed.pathname.startsWith("//")
    );
  } catch {
    return false;
  }
}

export function useAuth() {
  const dispatch = useAppDispatch();
  const { user, isAuthenticated, isLoading } = useAppSelector(
    (state) => state.auth,
  );
  const router = useRouter();

  const completeLogin = useCallback(
    async (accessTokenOrResponse: string | LoginResponse) => {
      // Only the access token reaches the page, and only into memory. The BFF already stored
      // the refresh token in an HttpOnly cookie (F-07).
      const accessToken =
        typeof accessTokenOrResponse === "string"
          ? accessTokenOrResponse
          : accessTokenOrResponse.authorization.access_token;

      setAccessToken(accessToken);
      const profile = await authService.getProfile();
      dispatch(setUser(profile));
      toast.success("Login successful");

      // Check for safe redirect param from proxy.ts (AUTH-013, A-H1)
      let targetUrl: string | null = null;
      if (typeof window !== "undefined") {
        const searchParams = new URLSearchParams(window.location.search);
        const redirectParam = searchParams.get("redirect");
        if (isSafeInternalRedirect(redirectParam)) {
          targetUrl = redirectParam;
        }
      }

      const canDashboard = hasPermission(profile, [
        PERMISSIONS.dashboard.view,
        "dashboard:*",
      ]);

      if (targetUrl) {
        router.replace(targetUrl);
      } else if (canDashboard) {
        router.replace("/dashboard");
      } else {
        const filteredSections = NAVIGATION_CONFIG.map((section) => ({
          ...section,
          items: filterItemsByPermission(
            section.items,
            profile.permissions || [],
            profile.role,
            profile.roles,
          ),
        })).filter((s) => s.items.length > 0);
        const firstItem = filteredSections[0]?.items[0];
        const target =
          firstItem?.href || firstItem?.subItems?.[0]?.href || "/dashboard";
        router.replace(target);
      }
      return profile;
    },
    [dispatch, router],
  );

  const login = useCallback(
    async (credentials: LoginCredentials): Promise<LoginResult> => {
      try {
        const response = await authService.login({
          email: credentials.email.trim(),
          password: credentials.password,
        });

        // First sign-in of a staff member without an authenticator: enroll before any tokens
        if ("mfa_enrollment_required" in response && response.mfa_enrollment_required) {
          const enrollmentToken =
            typeof response.enrollment_token === "string" ? response.enrollment_token : "";
          if (!enrollmentToken) {
            throw new Error("Unexpected login response format");
          }
          const challengeData: MfaChallengeData = {
            mfaEnrollmentRequired: true,
            skippable: response.skippable === true,
            rememberDeviceAllowed: response.remember_device_allowed === true,
            enrollmentToken,
            enrollment_token: enrollmentToken,
            method: "totp",
            expires_in: response.expires_in,
            message: response.message,
          };
          return {
            success: false,
            mfaEnrollmentRequired: true,
            enrollmentToken,
            skippable: challengeData.skippable,
            rememberDeviceAllowed: challengeData.rememberDeviceAllowed,
            expiresIn: challengeData.expires_in,
            message: challengeData.message,
            challenge: challengeData,
          };
        }

        // Enrolled staff member: authenticator or recovery code step
        if ("mfa_required" in response && response.mfa_required) {
          const challengeToken =
            typeof response.challenge_token === "string" ? response.challenge_token : "";
          if (!challengeToken) {
            throw new Error("Unexpected login response format");
          }
          const challengeData: MfaChallengeData = {
            mfaRequired: true,
            rememberDeviceAllowed: response.remember_device_allowed === true,
            challengeToken,
            challenge_token: challengeToken,
            method: "totp",
            expires_in: response.expires_in,
            message: response.message,
          };
          return {
            success: false,
            mfaRequired: true,
            challengeToken,
            expiresIn: challengeData.expires_in,
            message: challengeData.message,
            challenge: challengeData,
          };
        }

        if ("authorization" in response && response.authorization) {
          const profile = await completeLogin(response.authorization.access_token);
          return { success: true, user: profile };
        }

        throw new Error("Unexpected login response format");
      } catch (err) {
        const error = err as {
          response?: { data?: { message?: string } };
          message?: string;
        };
        clearTokens();
        try {
          sessionStorage.clear();
        } catch {
          // Ignore if sessionStorage is not accessible
        }
        resetAllApiCaches(dispatch);
        dispatch(clearAuth());
        const message = authService.isHardLocked(err)
          ? authService.HARD_LOCKED_MESSAGE
          : error?.response?.data?.message ||
            error?.message ||
            "Login failed. Please check your credentials.";
        toast.error(message);
        return { success: false, error: message };
      }
    },
    [completeLogin, dispatch],
  );

  const verifyMfa = useCallback(
    async (
      challengeToken: string,
      code: string,
      rememberDevice = false,
    ): Promise<VerifyMfaResult> => {
      try {
        const response = await authService.verifyMfa(challengeToken, code, rememberDevice);
        if ("authorization" in response && response.authorization) {
          if (
            response.recovery_codes_remaining !== undefined &&
            response.recovery_codes_remaining <= 3
          ) {
            toast.warning(
              `You have ${response.recovery_codes_remaining} recovery ${
                response.recovery_codes_remaining === 1 ? "code" : "codes"
              } left. Ask an admin to reset your authenticator to get new ones.`,
              { autoClose: 8000 }
            );
          }

          const profile = await completeLogin(response.authorization.access_token);
          return {
            success: true,
            user: profile,
            recovery_codes_remaining: response.recovery_codes_remaining,
          };
        }
        throw new Error("Invalid response from multi-factor verification");
      } catch (err) {
        clearTokens();
        // Preserve original Axios error so UI can inspect code, attempts_remaining, and retry_after
        throw err;
      }
    },
    [completeLogin],
  );

  const cancelMfa = useCallback(() => {
    // Invariant: cancel returns to sign-in with no session or token kept
    clearTokens();
    try {
      sessionStorage.clear();
    } catch {}
    resetAllApiCaches(dispatch);
    dispatch(clearAuth());
  }, [dispatch]);

  const startEnrollment = useCallback(async (token: string) => {
    return authService.startEnrollment(token);
  }, []);

  const confirmEnrollment = useCallback(
    async (token: string, code: string, rememberDevice = false) => {
      return authService.confirmEnrollment(token, code, rememberDevice);
    },
    [],
  );

  const skipEnrollment = useCallback(async (token: string) => {
    return authService.skipEnrollment(token);
  }, []);

  const logout = useCallback(async () => {
    try {
      await authService.logout();
    } catch {
      // cleanup anyway
    } finally {
      clearTokens();
      try {
        sessionStorage.clear();
      } catch {
        // Ignore if sessionStorage is not accessible
      }
      resetAllApiCaches(dispatch);
      dispatch(clearAuth());

      // Broadcast logout event to synchronize other open tabs
      if (typeof window !== "undefined" && "BroadcastChannel" in window) {
        try {
          const channel = new BroadcastChannel("auth_permissions_sync");
          channel.postMessage("logout");
          channel.close();
        } catch {
          // Ignore BroadcastChannel errors
        }
      }

      toast.info("Logged out successfully");

      if (typeof window !== "undefined") {
        window.location.assign("/login");
      } else {
        router.push("/login");
      }
    }
  }, [dispatch, router]);

  return {
    user,
    isAuthenticated,
    isLoading,
    login,
    completeLogin,
    startEnrollment,
    confirmEnrollment,
    skipEnrollment,
    verifyMfa,
    verify2fa: verifyMfa,
    cancelMfa,
    logout,
  };
}
