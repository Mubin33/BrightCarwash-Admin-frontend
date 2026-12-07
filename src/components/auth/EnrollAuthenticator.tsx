"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { ArrowLeft, Check, Copy, QrCode, RotateCw, ShieldPlus } from "lucide-react";
import { toast } from "react-toastify";
import {
  startEnrollment,
  confirmEnrollment,
  skipEnrollment,
  groupSecret,
  parseMfaError,
} from "@/services/auth.service";
import { useRetryLockout } from "@/hooks/useRetryLockout";
import { RecoveryCodesPanel, copyToClipboard } from "@/components/auth/RecoveryCodesPanel";
import type { EnrollmentSetup, LoginResponse } from "@/types/auth";

export interface EnrollAuthenticatorProps {
  enrollmentToken: string;
  email?: string;
  /**
   * 2FA is optional: when true the screen first offers "Set up now" and "Skip for now". Skipping
   * signs the user in without 2FA and the sign-in never offers the setup again.
   */
  skippable?: boolean;
  /** From the backend (`remember_device_allowed`): staff cannot remember a device. */
  canRememberDevice?: boolean;
  onDone: (result: LoginResponse) => void | Promise<void>;
  onCancel: () => void;
  onExpired?: () => void;
}

/** Statuses where calling enroll/start again can succeed (rate limit, MFA store unavailable). */
const RETRYABLE_START_STATUSES = new Set([429, 503]);

export function EnrollAuthenticator({
  enrollmentToken,
  email,
  skippable = false,
  canRememberDevice = false,
  onDone,
  onCancel,
  onExpired,
}: EnrollAuthenticatorProps) {
  // A skippable setup waits for "Set up now": enroll/start replaces the secret on every call.
  const [started, setStarted] = useState(!skippable);
  const [setup, setSetup] = useState<EnrollmentSetup | null>(null);
  const [code, setCode] = useState("");
  const [rememberDevice, setRememberDevice] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [canRetryStart, setCanRetryStart] = useState(false);
  const [startAttempt, setStartAttempt] = useState(0);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSkipping, setIsSkipping] = useState(false);
  const [result, setResult] = useState<LoginResponse | null>(null);
  const [copiedSecret, setCopiedSecret] = useState(false);
  const [hardLocked, setHardLocked] = useState(false);
  const startedAttempt = useRef<number | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const { isLocked, secondsLeft, lockFor } = useRetryLockout();

  // enroll/start replaces the secret on every call, so call it once per attempt (StrictMode runs
  // effects twice in development). A new attempt only comes from the Try again button.
  useEffect(() => {
    if (!started || startedAttempt.current === startAttempt) return;
    startedAttempt.current = startAttempt;

    startEnrollment(enrollmentToken)
      .then((data) => {
        setSetup(data);
        setError(null);
        setCanRetryStart(false);
      })
      .catch((err) => {
        const parsed = parseMfaError(err);
        if (parsed.hardLocked) {
          setHardLocked(true);
          setError(parsed.message);
          setCanRetryStart(false);
          return;
        }
        if (parsed.backToPassword) {
          toast.error(parsed.message);
          if (onExpired) onExpired();
          else onCancel();
          return;
        }
        if (parsed.status === 429) lockFor(parsed.retryAfter ?? 60);
        setError(parsed.message);
        setCanRetryStart(parsed.status !== undefined && RETRYABLE_START_STATUSES.has(parsed.status));
      });
  }, [started, enrollmentToken, startAttempt, onCancel, onExpired, lockFor]);

  function retryStart() {
    setError(null);
    setCanRetryStart(false);
    setStartAttempt((n) => n + 1);
  }

  async function handleSkip() {
    setError(null);
    setIsSkipping(true);
    try {
      const signedIn = await skipEnrollment(enrollmentToken);
      await onDone(signedIn);
    } catch (err) {
      const parsed = parseMfaError(err);
      if (parsed.hardLocked) {
        setHardLocked(true);
        setError(parsed.message);
        return;
      }
      if (parsed.backToPassword) {
        toast.error(parsed.message);
        if (onExpired) onExpired();
        else onCancel();
        return;
      }
      if (parsed.status === 429) lockFor(parsed.retryAfter ?? 60);
      setError(parsed.message);
    } finally {
      setIsSkipping(false);
    }
  }

  async function handleConfirm(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (code.length !== 6 || isLocked || hardLocked) return;

    setIsSubmitting(true);
    try {
      const loginSuccess = await confirmEnrollment(
        enrollmentToken,
        code,
        canRememberDevice && rememberDevice,
      );
      setSetup(null); // Clear secret from memory for security
      setResult(loginSuccess);
      toast.success("Authenticator app confirmed successfully!");
    } catch (err) {
      const parsed = parseMfaError(err);
      if (parsed.hardLocked) {
        // 423: no retry until an administrator resets the authenticator
        setHardLocked(true);
        setSetup(null);
        setError(parsed.message);
        setCode("");
        return;
      }
      if (parsed.backToPassword) {
        toast.error(parsed.message);
        if (onExpired) onExpired();
        else onCancel();
        return;
      }
      if (parsed.status === 429) lockFor(parsed.retryAfter ?? 60);
      setError(parsed.message);
      setCode("");
      inputRef.current?.focus();
    } finally {
      setIsSubmitting(false);
    }
  }

  async function copySecret() {
    if (!setup?.secret) return;
    if (await copyToClipboard(setup.secret)) {
      setCopiedSecret(true);
      toast.info("Secret key copied to clipboard");
      setTimeout(() => setCopiedSecret(false), 2000);
    } else {
      toast.error("Could not copy the key. Select it and copy it by hand.");
    }
  }

  // Step 3: Show Recovery Codes (shown once, user must confirm)
  if (result) {
    return (
      <RecoveryCodesPanel
        codes={result.recovery_codes ?? []}
        email={email}
        continueLabel="Continue to Dashboard"
        onContinue={() => onDone(result)}
      />
    );
  }

  // Step 1 (optional 2FA): offer the setup or skip it
  if (!started) {
    return (
      <div className="flex flex-col gap-5 w-full">
        <div className="flex flex-col items-center text-center gap-2">
          <div className="w-12 h-12 rounded-full bg-[#0098E8]/15 border border-[#0098E8]/40 flex items-center justify-center text-[#0098E8] mb-1">
            <ShieldPlus size={24} />
          </div>
          <h2 className="text-white font-inter text-xl font-semibold">
            Protect your account with an authenticator app
          </h2>
          <p className="text-muted-on-dark font-inter text-xs sm:text-sm max-w-sm leading-relaxed">
            Two-factor authentication adds a 6-digit code from an app such as Google Authenticator,
            1Password or Microsoft Authenticator to your sign-in. You can turn this on later in
            Settings &gt; Security.
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="w-full p-3 bg-[#FF4345]/20 border border-[#FF4345] rounded-lg text-[#FF4345] font-inter text-sm text-center"
          >
            {error}
          </div>
        )}

        <div className="flex flex-col sm:flex-row gap-3">
          <Button
            type="button"
            onClick={() => setStarted(true)}
            disabled={isSkipping || hardLocked}
            className="flex-1 py-3 sm:py-4 px-4 justify-center items-center rounded-xl bg-[#0098E8] text-white font-inter text-sm sm:text-base font-medium hover:bg-[#0088D8] transition-all disabled:opacity-50 disabled:cursor-not-allowed"
          >
            Set up now
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={handleSkip}
            isLoading={isSkipping}
            loadingText="Signing in..."
            disabled={isSkipping || isLocked || hardLocked}
            className="flex-1 py-3 sm:py-4 px-4 justify-center items-center rounded-xl font-inter text-sm sm:text-base font-medium disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isLocked ? `Try again in ${secondsLeft}s` : "Skip for now"}
          </Button>
        </div>

        <button
          type="button"
          onClick={onCancel}
          disabled={isSkipping}
          className="flex items-center justify-center gap-2 text-muted-on-dark hover:text-[#E9E9EA] font-inter text-sm font-medium transition-colors py-1.5 disabled:opacity-50 cursor-pointer"
        >
          <ArrowLeft size={16} />
          Cancel and return to sign in
        </button>
      </div>
    );
  }

  // Step 2: Scan QR and enter first code
  return (
    <div className="flex flex-col gap-5 w-full">
      <div className="flex flex-col items-center text-center gap-2">
        <div className="w-12 h-12 rounded-full bg-[#0098E8]/15 border border-[#0098E8]/40 flex items-center justify-center text-[#0098E8] mb-1">
          <QrCode size={24} />
        </div>
        <h2 className="text-white font-inter text-xl font-semibold">
          Set Up Authenticator App
        </h2>
        <p className="text-muted-on-dark font-inter text-xs sm:text-sm max-w-sm leading-relaxed">
          {skippable
            ? "Scan the QR code with an authenticator app (e.g. Google Authenticator, 1Password, or Microsoft Authenticator)."
            : "Staff accounts require two-factor authentication via an authenticator app (e.g. Google Authenticator, 1Password, or Microsoft Authenticator)."}
        </p>
      </div>

      {error && (
        <div
          role="alert"
          className="w-full p-3 bg-[#FF4345]/20 border border-[#FF4345] rounded-lg text-[#FF4345] font-inter text-sm text-center"
        >
          {error}
        </div>
      )}

      {!setup && canRetryStart && (
        <button
          type="button"
          onClick={retryStart}
          disabled={isLocked}
          className="flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg border border-white/20 bg-white/[0.08] hover:bg-white/[0.15] text-[#E9E9EA] font-inter text-sm font-medium transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
        >
          <RotateCw size={16} />
          {isLocked ? `Try again in ${secondsLeft}s` : "Try again"}
        </button>
      )}

      {/* QR Code and Key */}
      {setup ? (
        <div className="flex flex-col items-center gap-3 p-4 bg-white/[0.06] border border-white/15 rounded-2xl">
          <div className="bg-white p-2.5 rounded-xl shadow-md">
            {/* eslint-disable-next-line @next/next/no-img-element -- backend-built data: URL holding the TOTP secret; next/image cannot optimise it and must not proxy it */}
            <img
              src={setup.qr_code_data_url}
              width={180}
              height={180}
              alt="Scan this QR code in your authenticator app"
              className="w-[160px] h-[160px] sm:w-[180px] sm:h-[180px] object-contain"
            />
          </div>

          <div className="flex flex-col items-center gap-1.5 w-full text-center">
            <span className="text-[11px] uppercase tracking-wider text-muted-on-dark font-inter font-medium">
              Or enter key manually:
            </span>
            <div className="flex items-center gap-2 bg-black/40 border border-white/10 px-3 py-1.5 rounded-lg max-w-full">
              <code className="text-xs sm:text-sm font-mono text-[#0098E8] font-semibold tracking-wider break-all select-all">
                {groupSecret(setup.secret)}
              </code>
              <button
                type="button"
                onClick={copySecret}
                className="text-muted-on-dark hover:text-white transition-colors p-1"
                title="Copy secret key"
                aria-label="Copy secret key"
              >
                {copiedSecret ? <Check size={14} className="text-[#10B981]" /> : <Copy size={14} />}
              </button>
            </div>
          </div>
        </div>
      ) : (
        !error && (
          <div
            role="status"
            aria-live="polite"
            className="flex items-center justify-center p-8 text-muted-on-dark font-inter text-sm animate-pulse"
          >
            Generating setup key and QR code...
          </div>
        )
      )}

      {/* Confirmation form */}
      <form onSubmit={handleConfirm} className="flex flex-col gap-4 w-full" noValidate>
        <div>
          <label
            htmlFor="enroll-code-input"
            className="block text-xs sm:text-sm font-medium text-[#E9E9EA] mb-1.5 text-center"
          >
            Enter the 6-digit code shown in your app
          </label>
          <input
            id="enroll-code-input"
            ref={inputRef}
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            value={code}
            onChange={(e) => {
              const val = e.target.value.replace(/\D/g, "").slice(0, 6);
              setCode(val);
              if (error) setError(null);
            }}
            placeholder="000000"
            disabled={isSubmitting || !setup}
            className="w-full px-4 py-3 sm:py-3.5 bg-white/[0.12] border border-white/20 rounded-lg text-white text-center tracking-[0.5em] text-xl font-mono placeholder-[#777980] outline-none focus:border-[#0098E8] focus:ring-1 focus:ring-[#0098E8] transition-all disabled:opacity-50"
          />
        </div>

        {canRememberDevice && (
          <label className="flex items-start gap-2.5 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={rememberDevice}
              onChange={(e) => setRememberDevice(e.target.checked)}
              disabled={isSubmitting || !setup}
              className="w-4 h-4 mt-0.5 rounded bg-white/[0.12] border-white/20 accent-[#0098E8] cursor-pointer"
            />
            <span className="text-xs sm:text-sm text-[#E9E9EA] leading-snug">
              Remember this device for 30 days
            </span>
          </label>
        )}

        <Button
          type="submit"
          isLoading={isSubmitting}
          loadingText="Confirming..."
          disabled={isSubmitting || isLocked || code.length !== 6 || !setup}
          className="w-full py-3 sm:py-4 px-4 justify-center items-center rounded-xl bg-[#0098E8] text-white font-inter text-sm sm:text-base font-medium hover:bg-[#0088D8] transition-all disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {isLocked && setup ? `Try again in ${secondsLeft}s` : "Confirm & Save Codes"}
        </Button>

        <button
          type="button"
          onClick={onCancel}
          disabled={isSubmitting}
          className="flex items-center justify-center gap-2 text-muted-on-dark hover:text-[#E9E9EA] font-inter text-sm font-medium transition-colors py-1.5 disabled:opacity-50 cursor-pointer"
        >
          <ArrowLeft size={16} />
          Cancel and return to sign in
        </button>
      </form>
    </div>
  );
}
