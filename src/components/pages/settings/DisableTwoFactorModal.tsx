"use client";

import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { useRetryLockout } from "@/hooks/useRetryLockout";
import { disableTwoFactor, parseMfaError } from "@/services/auth.service";
import { useState } from "react";
import { toast } from "react-toastify";

export interface DisableTwoFactorModalProps {
  /** Called when 2FA is off (turned off now, or it already was): reload the status. */
  onFinished: () => void;
  onClose: () => void;
}

/** Turns 2FA off. Needs a current authenticator code or a recovery code. */
export function DisableTwoFactorModal({ onFinished, onClose }: DisableTwoFactorModalProps) {
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [hardLocked, setHardLocked] = useState(false);
  const { isLocked, secondsLeft, lockFor } = useRetryLockout();

  async function handleSubmit() {
    if (isSubmitting || isLocked || hardLocked) return;
    const trimmed = code.trim();
    if (!trimmed) {
      setError("Enter a code from your authenticator app or a recovery code.");
      return;
    }
    setError(null);
    setIsSubmitting(true);
    try {
      await disableTwoFactor(trimmed);
      toast.success(
        "Two-factor authentication is off. You can delete the entry from your authenticator app.",
      );
      onFinished();
    } catch (err) {
      const parsed = parseMfaError(err);
      if (parsed.code === "MFA_NOT_ENABLED") {
        toast.info("Two-factor authentication is already off.");
        onFinished();
        return;
      }
      if (parsed.hardLocked) setHardLocked(true);
      if (parsed.status === 429) lockFor(parsed.retryAfter ?? 60);
      setError(parsed.message);
      setCode("");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <Modal
      isOpen
      onClose={() => {
        if (!isSubmitting) onClose();
      }}
      title={
        <span className="text-[#1B1B1B] font-inter text-lg font-semibold">
          Turn off two-factor authentication
        </span>
      }
      size="md"
    >
      <form
        className="flex flex-col gap-4"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void handleSubmit();
        }}
      >
        <p className="text-sm text-[#475467] leading-relaxed">
          Enter a code from your authenticator app or a recovery code. This removes the
          authenticator, your recovery codes and every remembered device. You stay signed in.
        </p>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="disable-2fa-code" className="text-sm font-medium text-[#344054]">
            Authenticator or recovery code
          </label>
          <input
            id="disable-2fa-code"
            type="text"
            inputMode="text"
            autoComplete="one-time-code"
            maxLength={32}
            value={code}
            onChange={(e) => {
              setCode(e.target.value);
              if (error) setError(null);
            }}
            disabled={isSubmitting || hardLocked}
            aria-invalid={!!error}
            aria-describedby={error ? "disable-2fa-error" : undefined}
            placeholder="000000"
            className="w-full px-3 py-2.5 border border-[#D0D5DD] rounded-lg font-mono text-sm tracking-wider outline-none focus:border-[#0098E8] focus:ring-1 focus:ring-[#0098E8] disabled:opacity-50"
          />
        </div>

        {error && (
          <p id="disable-2fa-error" role="alert" className="text-sm text-[#D92D20]">
            {error}
          </p>
        )}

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
            variant="danger"
            isLoading={isSubmitting}
            loadingText="Turning off..."
            disabled={isSubmitting || isLocked || hardLocked}
            className="px-5 rounded-xl text-white bg-[#D92D20] hover:bg-[#B42318] w-auto!"
          >
            {isLocked ? `Try again in ${secondsLeft}s` : "Turn off"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
