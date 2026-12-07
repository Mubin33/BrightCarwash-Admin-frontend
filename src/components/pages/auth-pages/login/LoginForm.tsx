"use client";

import { useState, useRef, useEffect } from "react";
import { useAuth } from "@/hooks/useAuth";
import { EnrollAuthenticator } from "@/components/auth/EnrollAuthenticator";
import { VerifyAuthenticator } from "@/components/auth/VerifyAuthenticator";
import type { MfaChallengeData } from "@/types/auth";
import { Button } from "@/components/ui/Button";
import { Eye, EyeOff } from "lucide-react";
import Link from "next/link";
import { toast } from "react-toastify";

export function LoginForm() {
  const { login, completeLogin } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [enrollmentToken, setEnrollmentToken] = useState<string | null>(null);
  const [enrollmentSkippable, setEnrollmentSkippable] = useState(false);
  const [enrollmentCanRemember, setEnrollmentCanRemember] = useState(false);
  const [mfaChallenge, setMfaChallenge] = useState<MfaChallengeData | null>(null);
  // ?reauth=true: refresh answered 401 MFA_REAUTH_REQUIRED (the absolute sign-in age limit).
  // ?expired=true: any other refused refresh.
  const [sessionNotice] = useState<string | null>(() => {
    if (typeof window === "undefined") return null;
    const params = new URLSearchParams(window.location.search);
    if (params.get("reauth") === "true") {
      return "For your security, please sign in again with your authenticator code.";
    }
    if (params.get("expired") === "true") {
      return "Your session has expired. Please log in again to continue.";
    }
    return null;
  });
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (sessionNotice) {
      toast.info(sessionNotice);
    }
  }, [sessionNotice]);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    e.stopPropagation();
    setError(null);
    if (!email.trim() || !password.trim()) {
      setError("Please fill in all fields");
      return;
    }
    setIsSubmitting(true);
    try {
      const result = await login({ email, password });
      if (!result.success) {
        if (result.mfaEnrollmentRequired) {
          // First-time staff enrollment flow
          setEnrollmentSkippable(result.skippable === true);
          setEnrollmentCanRemember(result.rememberDeviceAllowed === true);
          setEnrollmentToken(result.enrollmentToken);
          return;
        }
        if (result.mfaRequired) {
          // Returning enrolled staff verification flow
          setMfaChallenge(
            result.challenge || {
              mfaRequired: true,
              challengeToken: result.challengeToken,
              method: "totp",
            }
          );
          return;
        }
        setPassword("");
        setError(result.error || "Invalid email or password");
      }
    } catch (e) {
      const err = e as { response?: { data?: { message?: string } }; message?: string };
      const message = err?.response?.data?.message || err?.message || "Login failed";
      setError(message);
    } finally {
      setIsSubmitting(false);
    }
  }

  // First-time enrollment: QR scan, secret, and 10 recovery codes
  if (enrollmentToken) {
    return (
      <EnrollAuthenticator
        enrollmentToken={enrollmentToken}
        skippable={enrollmentSkippable}
        canRememberDevice={enrollmentCanRemember}
        email={email}
        onDone={async (result) => {
          await completeLogin(result);
        }}
        onCancel={() => {
          setEnrollmentToken(null);
          setPassword("");
          setError(null);
        }}
        onExpired={() => {
          setEnrollmentToken(null);
          setPassword("");
          setError("Enrollment session expired. Please enter your password again.");
        }}
      />
    );
  }

  // Enrolled verification: 6-digit TOTP code or recovery code
  if (mfaChallenge) {
    return (
      <VerifyAuthenticator
        challengeToken={mfaChallenge.challengeToken || mfaChallenge.challenge_token || ""}
        canRememberDevice={mfaChallenge.rememberDeviceAllowed === true}
        email={email}
        onDone={async (result) => {
          await completeLogin(result);
        }}
        onCancel={() => {
          setMfaChallenge(null);
          setPassword("");
          setError(null);
        }}
        onExpired={(msg) => {
          setMfaChallenge(null);
          setPassword("");
          setError(msg || "Sign-in session expired. Please enter your password again.");
        }}
      />
    );
  }

  return (
    <form
      ref={formRef}
      onSubmit={handleSubmit}
      action="javascript:void(0);"
      className="flex flex-col gap-4 sm:gap-6 w-full"
      noValidate
    >
      {sessionNotice && (
        <div
          role="status"
          className="w-full p-3 bg-[#0098E8]/15 border border-[#0098E8]/40 rounded-lg text-[#0098E8] font-inter text-sm text-center"
        >
          {sessionNotice}
        </div>
      )}

      {error && (
        <div role="alert" className="w-full p-3 bg-[#FF4345]/20 border border-[#FF4345] rounded-lg text-[#FF4345] font-inter text-sm text-center">
          {error}
        </div>
      )}

      <div>
        <label htmlFor="email" className="block text-xs sm:text-sm font-medium text-[#E9E9EA] mb-1.5 sm:mb-2">
          Email Address
        </label>
        <input
          id="email"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
          placeholder="Enter your email"
          disabled={isSubmitting}
          className="w-full px-3 sm:px-4 py-3 sm:py-4 bg-white/[0.12] border border-white/20 rounded-lg text-white placeholder-[#777980] font-inter text-sm outline-none focus:border-[#0098E8] focus:ring-1 focus:ring-[#0098E8] transition-all disabled:opacity-50"
        />
      </div>

      <div>
        <label htmlFor="password" className="block text-xs sm:text-sm font-medium text-[#E9E9EA] mb-1.5 sm:mb-2">
          Password
        </label>
        <div className="relative">
          <input
            id="password"
            type={showPassword ? "text" : "password"}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            placeholder="Enter your password"
            disabled={isSubmitting}
            className="w-full px-3 sm:px-4 pr-11 py-3 sm:py-4 bg-white/[0.12] border border-white/20 rounded-lg text-white placeholder-[#777980] font-inter text-sm outline-none focus:border-[#0098E8] focus:ring-1 focus:ring-[#0098E8] transition-all disabled:opacity-50"
          />
          <button
            type="button"
            onClick={() => setShowPassword(!showPassword)}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-on-dark hover:text-white transition-colors"
            aria-label={showPassword ? "Hide password" : "Show password"}
            aria-pressed={showPassword}
          >
            {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
          </button>
        </div>
      </div>

      <div className="flex justify-end">
        <Link
          href="/forgot-password"
          className="text-[#E8625C] font-inter text-xs sm:text-sm font-medium underline underline-offset-[4px] decoration-[1.68px] hover:text-[#D14540] transition-colors"
        >
          Forget password?
        </Link>
      </div>

      <Button
        type="submit"
        isLoading={isSubmitting}
        loadingText="Logging in..."
        disabled={isSubmitting}
        className="w-full py-3 sm:py-4 px-4 sm:px-5 justify-center items-center gap-2 rounded-xl bg-[#0098E8] text-white font-inter text-sm sm:text-base font-medium hover:bg-[#0088D8] transition-all disabled:opacity-50 disabled:cursor-not-allowed"
      >
        Login
      </Button>
    </form>
  );
}
