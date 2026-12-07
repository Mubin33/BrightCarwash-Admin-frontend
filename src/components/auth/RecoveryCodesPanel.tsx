"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Check, Copy, Download, KeyRound } from "lucide-react";
import { toast } from "react-toastify";

export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (typeof navigator === "undefined" || !navigator.clipboard?.writeText) return false;
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export interface RecoveryCodesPanelProps {
  codes: string[];
  email?: string;
  continueLabel: string;
  onContinue: () => void;
}

/**
 * The 10 recovery codes, shown once, with Copy and Download and an "I have saved these codes"
 * checkbox that gates the continue button. Used by the sign-in setup and the settings wizard.
 */
export function RecoveryCodesPanel({
  codes,
  email,
  continueLabel,
  onContinue,
}: RecoveryCodesPanelProps) {
  const [hasSavedCodes, setHasSavedCodes] = useState(false);
  const [copiedCodes, setCopiedCodes] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);

  // Move focus here so screen readers announce the step
  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  async function copyAll() {
    if (await copyToClipboard(codes.join("\n"))) {
      setCopiedCodes(true);
      toast.info("Recovery codes copied to clipboard");
      setTimeout(() => setCopiedCodes(false), 2000);
    } else {
      toast.error("Could not copy the codes. Use Download instead.");
    }
  }

  function download() {
    const content = [
      "Bright Side Car Wash - Recovery Codes",
      "=====================================",
      `Account: ${email || "Staff Member"}`,
      `Date: ${new Date().toISOString()}`,
      "",
      "Each code below signs you in once if you lose your phone or authenticator app.",
      "Store them in a secure place (password manager or printed).",
      "",
      ...codes,
      "",
    ].join("\n");

    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "brightside-recovery-codes.txt";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    toast.success("Recovery codes downloaded");
  }

  return (
    <div className="flex flex-col gap-5 w-full">
      <div className="flex flex-col items-center text-center gap-2">
        <div className="w-12 h-12 rounded-full bg-[#0098E8]/15 border border-[#0098E8]/40 flex items-center justify-center text-[#0098E8] mb-1">
          <KeyRound size={24} />
        </div>
        <h2
          ref={headingRef}
          tabIndex={-1}
          className="text-white font-inter text-xl font-semibold outline-none"
        >
          Save Your Recovery Codes
        </h2>
        <p className="text-muted-on-dark font-inter text-xs sm:text-sm max-w-sm leading-relaxed">
          Each code can be used <span className="text-[#E9E9EA] font-medium">once</span> to sign in if you lose your phone. They will <span className="text-[#FF4345] font-medium">never be shown again</span>.
        </p>
      </div>

      <div className="p-3.5 bg-black/40 border border-white/15 rounded-xl">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {codes.map((c) => (
            <div
              key={c}
              className="py-1.5 px-3 bg-white/[0.06] border border-white/10 rounded-lg text-center font-mono text-sm tracking-wider text-[#E9E9EA] select-all"
            >
              {c}
            </div>
          ))}
        </div>
      </div>

      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={copyAll}
          className="flex-1 flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg border border-white/20 bg-white/[0.08] hover:bg-white/[0.15] text-[#E9E9EA] font-inter text-xs sm:text-sm font-medium transition-colors cursor-pointer"
        >
          {copiedCodes ? <Check size={16} className="text-[#10B981]" /> : <Copy size={16} />}
          <span>{copiedCodes ? "Copied" : "Copy All"}</span>
        </button>

        <button
          type="button"
          onClick={download}
          className="flex-1 flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg border border-white/20 bg-white/[0.08] hover:bg-white/[0.15] text-[#E9E9EA] font-inter text-xs sm:text-sm font-medium transition-colors cursor-pointer"
        >
          <Download size={16} />
          <span>Download (.txt)</span>
        </button>
      </div>

      <label className="flex items-start gap-2.5 cursor-pointer select-none py-1">
        <input
          type="checkbox"
          checked={hasSavedCodes}
          onChange={(e) => setHasSavedCodes(e.target.checked)}
          className="w-4 h-4 mt-0.5 rounded bg-white/[0.12] border-white/20 text-[#0098E8] focus:ring-[#0098E8] accent-[#0098E8] cursor-pointer"
        />
        <span className="text-xs sm:text-sm text-[#E9E9EA] leading-snug">
          I have saved these recovery codes in a secure location.
        </span>
      </label>

      <Button
        type="button"
        onClick={onContinue}
        disabled={!hasSavedCodes}
        className="w-full py-3 sm:py-4 px-4 justify-center items-center rounded-xl bg-[#0098E8] text-white font-inter text-sm sm:text-base font-medium hover:bg-[#0088D8] transition-all disabled:opacity-40 disabled:cursor-not-allowed"
      >
        {continueLabel}
      </Button>
    </div>
  );
}
