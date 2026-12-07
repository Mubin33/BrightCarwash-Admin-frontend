"use client";

import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { RecoveryCodesPanel, copyToClipboard } from "@/components/auth/RecoveryCodesPanel";
import { useRetryLockout } from "@/hooks/useRetryLockout";
import {
  confirmEnableTwoFactor,
  groupSecret,
  parseMfaError,
  startEnableTwoFactor,
} from "@/services/auth.service";
import type { EnrollmentSetup } from "@/types/auth";
import { Check, Copy } from "lucide-react";
import { useState } from "react";
import { toast } from "react-toastify";

const PASSWORD_INCORRECT_MESSAGE = "Incorrect password. Please try again.";

export interface EnableTwoFactorModalProps {
  email?: string;
  /** Called when the flow ends and the status should be reloaded (done, or already on). */
  onFinished: () => void;
  onClose: () => void;
}

/**
 * Wizard for turning 2FA on from Settings > Security: current password, then QR code and secret,
 * first code, then the 10 recovery codes (shown once). The password is asked first so a stolen
 * session cannot enrol someone else's authenticator (backend enable/start). Mount it only while
 * open: closing it drops the password and the secret from memory. Every run is a new setup.
 */
export function EnableTwoFactorModal({ email, onFinished, onClose }: EnableTwoFactorModalProps) {
  const [setup, setSetup] = useState<EnrollmentSetup | null>(null);
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isStarting, setIsStarting] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [copiedSecret, setCopiedSecret] = useState(false);
  const [hardLocked, setHardLocked] = useState(false);
  const { isLocked, secondsLeft, lockFor } = useRetryLockout();

  // enable/start replaces the secret on every call: it runs only from the password form.
  async function handleStart(e: React.FormEvent) {
    e.preventDefault();
    if (!password || isStarting || isLocked || hardLocked) return;
    setError(null);
    setIsStarting(true);
    try {
      const data = await startEnableTwoFactor(password);
      setSetup(data);
    } catch (err) {
      const parsed = parseMfaError(err);
      if (parsed.code === "MFA_ALREADY_ENABLED") {
        toast.info("Two-factor authentication is already on.");
        onFinished();
        return;
      }
      if (parsed.hardLocked) {
        setHardLocked(true);
        setError(parsed.message);
        return;
      }
      if (parsed.status === 429) lockFor(parsed.retryAfter ?? 60);
      setError(parsed.code === "MFA_PASSWORD_INCORRECT" ? PASSWORD_INCORRECT_MESSAGE : parsed.message);
    } finally {
      setPassword("");
      setIsStarting(false);
    }
  }

  function restart() {
    setSetup(null);
    setCode("");
    setPassword("");
    setError(null);
  }

  async function handleConfirm(e: React.FormEvent) {
    e.preventDefault();
    if (code.length !== 6 || isLocked || hardLocked) return;
    setError(null);
    setIsSubmitting(true);
    try {
      const res = await confirmEnableTwoFactor(code);
      setSetup(null); // drop the secret from memory
      setRecoveryCodes(res.recovery_codes);
    } catch (err) {
      const parsed = parseMfaError(err);
      if (parsed.code === "MFA_ALREADY_ENABLED") {
        toast.info("Two-factor authentication is already on.");
        onFinished();
        return;
      }
      if (parsed.code === "MFA_SETUP_NOT_STARTED") {
        // No pending setup, or another enable/start replaced it: begin again with a new QR code
        restart();
        setError("This setup is no longer valid. Enter your password to start again.");
        return;
      }
      if (parsed.hardLocked) {
        setHardLocked(true);
        setSetup(null);
        setError(parsed.message);
        setCode("");
        return;
      }
      if (parsed.status === 429) lockFor(parsed.retryAfter ?? 60);
      setError(parsed.message);
      setCode("");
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

  const onCodesStep = recoveryCodes !== null;

  return (
    <Modal
      isOpen
      // The recovery codes are shown once: closing is only possible through the Continue button
      onClose={() => {
        if (!onCodesStep && !isSubmitting) onClose();
      }}
      title={
        <span className="text-[#1B1B1B] font-inter text-lg font-semibold">
          {onCodesStep ? "Two-factor authentication is on" : "Turn on two-factor authentication"}
        </span>
      }
      size="md"
    >
      {onCodesStep ? (
        <div className="bg-[#0B1220] rounded-xl p-5">
          <RecoveryCodesPanel
            codes={recoveryCodes}
            email={email}
            continueLabel="Done"
            onContinue={() => {
              toast.success("Two-factor authentication is on. Your other sessions were signed out.");
              onFinished();
            }}
          />
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <p className="text-sm text-[#475467] leading-relaxed">
            {setup ? "Scan" : "Enter your password, then scan"} the QR code with an authenticator app (Google Authenticator, 1Password or
            Microsoft Authenticator), then enter the 6-digit code it shows. Turning this on signs
            out your other devices.
          </p>

          {error && (
            <p role="alert" className="text-sm text-[#D92D20]">
              {error}
            </p>
          )}

          {setup ? (
            <div className="flex flex-col items-center gap-3 p-4 bg-[#F8FAFB] border border-[#DFE1E7] rounded-xl">
              {/* eslint-disable-next-line @next/next/no-img-element -- backend-built data: URL holding the TOTP secret; next/image cannot optimise it and must not proxy it */}
              <img
                src={setup.qr_code_data_url}
                width={176}
                height={176}
                alt="Scan this QR code in your authenticator app"
                className="w-44 h-44 object-contain bg-white p-2 rounded-lg border border-[#DFE1E7]"
              />
              <div className="flex flex-col items-center gap-1.5 w-full text-center">
                <span className="text-[11px] uppercase tracking-wider text-muted-on-dark font-medium">
                  Or enter key manually:
                </span>
                <div className="flex items-center gap-2 bg-white border border-[#DFE1E7] px-3 py-1.5 rounded-lg max-w-full">
                  <code className="text-xs sm:text-sm font-mono text-[#0098E8] font-semibold tracking-wider break-all select-all">
                    {groupSecret(setup.secret)}
                  </code>
                  <button
                    type="button"
                    onClick={copySecret}
                    className="text-muted-on-dark hover:text-[#1B1B1B] p-1"
                    title="Copy secret key"
                    aria-label="Copy secret key"
                  >
                    {copiedSecret ? <Check size={14} className="text-[#10B981]" /> : <Copy size={14} />}
                  </button>
                </div>
              </div>
            </div>
          ) : null}

          {setup ? (
          <form onSubmit={handleConfirm} className="flex flex-col gap-4" noValidate>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="enable-2fa-code" className="text-sm font-medium text-[#344054]">
                Enter the 6-digit code shown in your app
              </label>
              <input
                id="enable-2fa-code"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                value={code}
                onChange={(e) => {
                  setCode(e.target.value.replace(/\D/g, "").slice(0, 6));
                  if (error) setError(null);
                }}
                placeholder="000000"
                disabled={isSubmitting || !setup}
                className="w-full px-3 py-2.5 border border-[#D0D5DD] rounded-lg font-mono text-lg tracking-[0.4em] text-center outline-none focus:border-[#0098E8] focus:ring-1 focus:ring-[#0098E8] disabled:opacity-50"
              />
            </div>

            <div className="flex gap-3 justify-end pt-3 border-t border-[#E8E8E9]">
              <Button
                type="button"
                variant="outline"
                onClick={onClose}
                disabled={isSubmitting}
                className="px-5 rounded-xl w-auto!"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                isLoading={isSubmitting}
                loadingText="Confirming..."
                disabled={isSubmitting || isLocked || hardLocked || code.length !== 6 || !setup}
                className="px-5 rounded-xl bg-[#0098E8] text-white hover:bg-[#0088D8] w-auto!"
              >
                {isLocked && setup ? `Try again in ${secondsLeft}s` : "Confirm and turn on"}
              </Button>
            </div>
          </form>
          ) : hardLocked ? (
            <div className="flex justify-end pt-3 border-t border-[#E8E8E9]">
              <Button type="button" variant="outline" onClick={onClose} className="px-5 rounded-xl w-auto!">
                Close
              </Button>
            </div>
          ) : (
            <form onSubmit={handleStart} className="flex flex-col gap-4" noValidate>
              <div className="flex flex-col gap-1.5">
                <label htmlFor="enable-2fa-password" className="text-sm font-medium text-[#344054]">
                  Confirm your password to continue
                </label>
                <input
                  id="enable-2fa-password"
                  type="password"
                  autoComplete="current-password"
                  maxLength={128}
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (error) setError(null);
                  }}
                  disabled={isStarting}
                  className="w-full px-3 py-2.5 border border-[#D0D5DD] rounded-lg text-sm outline-none focus:border-[#0098E8] focus:ring-1 focus:ring-[#0098E8] disabled:opacity-50"
                />
              </div>

              <div className="flex gap-3 justify-end pt-3 border-t border-[#E8E8E9]">
                <Button
                  type="button"
                  variant="outline"
                  onClick={onClose}
                  disabled={isStarting}
                  className="px-5 rounded-xl w-auto!"
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  isLoading={isStarting}
                  loadingText="Checking..."
                  disabled={isStarting || isLocked || !password}
                  className="px-5 rounded-xl bg-[#0098E8] text-white hover:bg-[#0088D8] w-auto!"
                >
                  {isLocked ? `Try again in ${secondsLeft}s` : "Continue"}
                </Button>
              </div>
            </form>
          )}
        </div>
      )}
    </Modal>
  );
}
