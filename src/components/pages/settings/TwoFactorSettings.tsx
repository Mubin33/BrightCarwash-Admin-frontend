"use client";

import { Button } from "@/components/ui/Button";
import { useAppSelector } from "@/lib/store";
import { forgetTrustedDevices, getTwoFactorStatus } from "@/services/auth.service";
import type { TwoFactorStatus } from "@/types/auth";
import { ShieldCheck, ShieldAlert } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "react-toastify";
import { DisableTwoFactorModal } from "./DisableTwoFactorModal";
import { EnableTwoFactorModal } from "./EnableTwoFactorModal";

/** Warn when this many recovery codes (or fewer) are left. */
const LOW_RECOVERY_CODES = 3;

type Dialog = "enable" | "disable" | null;

/**
 * Settings > Security: the two-factor toggle (on opens the setup wizard, off asks for a code),
 * the recovery codes left, and "Sign out remembered devices".
 */
export function TwoFactorSettings() {
  const email = useAppSelector((state) => state.auth.user?.email);
  const [status, setStatus] = useState<TwoFactorStatus | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [isForgetting, setIsForgetting] = useState(false);

  const loadStatus = useCallback(async () => {
    try {
      setStatus(await getTwoFactorStatus());
      setLoadFailed(false);
    } catch {
      setLoadFailed(true);
    }
  }, []);

  useEffect(() => {
    // Fetch on mount; the setters run after the request resolves
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadStatus();
  }, [loadStatus]);

  const finishDialog = useCallback(() => {
    setDialog(null);
    void loadStatus();
  }, [loadStatus]);

  async function handleForget() {
    setIsForgetting(true);
    try {
      await forgetTrustedDevices();
      toast.success("Remembered devices signed out. They will ask for a code at the next sign-in.");
    } catch (err) {
      const message = (err as { response?: { data?: { message?: string | string[] } } })?.response
        ?.data?.message;
      toast.error(
        (Array.isArray(message) ? message.join(", ") : message) ||
          "Could not sign out remembered devices. Please try again.",
      );
    } finally {
      setIsForgetting(false);
    }
  }

  const enabled = status?.enabled === true;
  // Staff: two-factor authentication is mandatory, so there is no off switch, no disable dialog
  // and no remembered devices (the backend refuses all three with 403).
  const required = status?.required === true;
  const lowCodes = enabled && status.recovery_codes_remaining <= LOW_RECOVERY_CODES;

  return (
    <section
      aria-labelledby="two-factor-heading"
      className="p-6 bg-[#F8FAFB] rounded-lg border border-[#DFE1E7] flex flex-col gap-4"
    >
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#0098E8]/10 flex items-center justify-center text-[#0098E8] shrink-0">
            {enabled ? <ShieldCheck size={20} /> : <ShieldAlert size={20} />}
          </div>
          <div className="flex flex-col gap-0.5">
            <h3 id="two-factor-heading" className="text-[#1B1B1B] font-inter text-base font-semibold">
              Two-factor authentication
            </h3>
            <p className="text-muted font-inter text-sm">
              Sign in with a 6-digit code from an authenticator app as well as your password.
            </p>
          </div>
        </div>

        {required && (
          <span className="shrink-0 text-xs font-medium text-[#0B5E8E] bg-[#0098E8]/10 border border-[#0098E8]/30 rounded-full px-3 py-1">
            Required for your role
          </span>
        )}

        {status && !required && (
          <button
            type="button"
            role="switch"
            aria-checked={enabled}
            aria-label="Two-factor authentication"
            onClick={() => setDialog(enabled ? "disable" : "enable")}
            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#0098E8] focus:ring-offset-2 ${
              enabled ? "bg-[#0098E8]" : "bg-[#D0D5DD]"
            }`}
          >
            <span
              className={`inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ${
                enabled ? "translate-x-5" : "translate-x-0.5"
              }`}
            />
          </button>
        )}
      </div>

      {!status && !loadFailed && (
        <p role="status" className="text-sm text-muted animate-pulse">
          Loading...
        </p>
      )}

      {loadFailed && (
        <div role="alert" className="flex items-center justify-between gap-3 text-sm text-[#D92D20]">
          <span>Could not load your two-factor settings.</span>
          <Button
            type="button"
            variant="outline"
            onClick={() => void loadStatus()}
            className="px-3 py-1.5 w-auto! text-sm"
          >
            Try again
          </Button>
        </div>
      )}

      {status && !enabled && status.setup_skipped && (
        <p className="text-sm text-[#0B5E8E] bg-[#0098E8]/10 border border-[#0098E8]/30 rounded-lg px-3 py-2">
          Protect your account: turn on two-factor authentication to keep it safe if your password
          leaks.
        </p>
      )}

      {enabled && status && (
        <div className="flex flex-col gap-3">
          <p
            className={`text-sm ${lowCodes ? "text-[#B54708] font-medium" : "text-[#475467]"}`}
            role={lowCodes ? "alert" : undefined}
          >
            Recovery codes left: {status.recovery_codes_remaining}
            {lowCodes &&
              (required
                ? ". Running low: ask an administrator to reset your authenticator to get new codes."
                : ". Running low: the only way to get new codes is to turn two-factor authentication off and on again.")}
          </p>
          {!required && (
            <div>
              <Button
                type="button"
                variant="outline"
                onClick={handleForget}
                isLoading={isForgetting}
                loadingText="Signing out..."
                className="px-4 py-2 w-auto! text-sm"
              >
                Sign out remembered devices
              </Button>
            </div>
          )}
        </div>
      )}

      {dialog === "enable" && !required && (
        <EnableTwoFactorModal
          email={email}
          onFinished={finishDialog}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === "disable" && !required && (
        <DisableTwoFactorModal onFinished={finishDialog} onClose={() => setDialog(null)} />
      )}
    </section>
  );
}
