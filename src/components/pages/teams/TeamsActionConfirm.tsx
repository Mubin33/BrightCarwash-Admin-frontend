"use client";

import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import type { TeamMember } from "@/types/team";
import {
  AlertTriangle,
  CheckCircle2,
  ShieldAlert,
  UserCheck,
  UserMinus,
  UserX,
} from "lucide-react";
import { useState, type ReactNode } from "react";

export type TeamsActionType = "revoke" | "block" | "unblock" | "reset_2fa" | "custom";

export interface TeamsActionConfirmProps {
  isOpen: boolean;
  onClose: () => void;
  actionType: TeamsActionType;
  member: TeamMember | null;
  /**
   * For "reset_2fa", `extra.mfaCode` is the acting admin's own authenticator or recovery code.
   * Throw an Error to keep the dialog open and show its message.
   */
  onConfirm: (member: TeamMember, extra?: { mfaCode?: string }) => Promise<void> | void;
  isLoading?: boolean;

  // Optional dynamic overrides
  title?: string;
  subtitle?: string;
  description?: ReactNode;
  noticeTitle?: string;
  noticeDescription?: ReactNode;
  confirmText?: string;
  loadingText?: string;
  confirmVariant?: "primary" | "secondary" | "outline" | "danger";
  confirmButtonClassName?: string;
  icon?: ReactNode;
  iconBgClassName?: string;
}

export function TeamsActionConfirm({
  isOpen,
  onClose,
  actionType,
  member,
  onConfirm,
  isLoading,
  title,
  subtitle,
  description,
  noticeTitle,
  noticeDescription,
  confirmText,
  loadingText,
  confirmVariant,
  confirmButtonClassName,
  icon,
  iconBgClassName,
}: TeamsActionConfirmProps) {
  const [internalLoading, setInternalLoading] = useState(false);
  const [mfaCode, setMfaCode] = useState("");
  const [actionError, setActionError] = useState<string | null>(null);
  const isSubmitting = isLoading ?? internalLoading;
  const needsMfaCode = actionType === "reset_2fa";

  if (!member) return null;

  const close = () => {
    setMfaCode("");
    setActionError(null);
    onClose();
  };

  const memberName =
    member.first_name && member.last_name
      ? `${member.first_name} ${member.last_name}`
      : member.name || member.username || member.email || "this member";

  const getActionConfig = () => {
    switch (actionType) {
      case "revoke":
        return {
          icon: <UserX className="text-[#D92D20]" size={20} />,
          iconBg: "bg-[#FEF3F2]",
          title: "Revoke Invitation",
          subtitle: "Confirm revoking member invitation",
          description: (
            <>
              Are you sure you want to revoke the invitation for{" "}
              <strong>&quot;{memberName}&quot;</strong>? This action cannot be
              undone.
            </>
          ),
          bannerBg: "bg-[#FFF4F3]",
          bannerBorder: "border-[#FECDCA]",
          bannerIcon: (
            <AlertTriangle
              size={18}
              className="text-[#D92D20] shrink-0 mt-0.5"
            />
          ),
          bannerTextColor: "text-[#B42318]",
          noticeTitle: "Notice regarding invitation:",
          noticeDescription:
            "Revoking this invitation will immediately expire the invite link. The recipient will not be able to join the team using the previously sent invitation.",
          buttonVariant: "danger" as const,
          buttonClass: "bg-[#D92D20] hover:bg-[#B42318]",
          confirmText: "Revoke Invite",
          loadingText: "Revoking...",
        };

      case "block":
        return {
          icon: <UserMinus className="text-[#D92D20]" size={20} />,
          iconBg: "bg-[#FEF3F2]",
          title: "Block Member",
          subtitle: "Confirm blocking member access",
          description: (
            <>
              Are you sure you want to block{" "}
              <strong>&quot;{memberName}&quot;</strong>? They will temporarily
              lose access to the system.
            </>
          ),
          bannerBg: "bg-[#FFF4F3]",
          bannerBorder: "border-[#FECDCA]",
          bannerIcon: (
            <AlertTriangle
              size={18}
              className="text-[#D92D20] shrink-0 mt-0.5"
            />
          ),
          bannerTextColor: "text-[#B42318]",
          noticeTitle: "Notice regarding member access:",
          noticeDescription:
            "Blocking this member will immediately suspend their dashboard access. They will be prevented from signing in until unblocked.",
          buttonVariant: "danger" as const,
          buttonClass: "bg-[#D92D20] hover:bg-[#B42318]",
          confirmText: "Block Member",
          loadingText: "Blocking...",
        };

      case "unblock":
        return {
          icon: <UserCheck className="text-[#027A48]" size={20} />,
          iconBg: "bg-[#EDFDF5]",
          title: "Unblock Member",
          subtitle: "Confirm restoring member access",
          description: (
            <>
              Are you sure you want to unblock{" "}
              <strong>&quot;{memberName}&quot;</strong>? Their access to the
              system will be restored.
            </>
          ),
          bannerBg: "bg-[#EDFDF5]",
          bannerBorder: "border-[#ABEFC6]",
          bannerIcon: (
            <CheckCircle2
              size={18}
              className="text-[#027A48] shrink-0 mt-0.5"
            />
          ),
          bannerTextColor: "text-[#067647]",
          noticeTitle: "Notice regarding member access:",
          noticeDescription:
            "Unblocking this member will reactivate their account, restoring all permissions and dashboard access.",
          buttonVariant: "primary" as const,
          buttonClass: "bg-[#079455] hover:bg-[#067647]",
          confirmText: "Unblock Member",
          loadingText: "Unblocking...",
        };

      case "reset_2fa":
        return {
          icon: <ShieldAlert className="text-[#D92D20]" size={20} />,
          iconBg: "bg-[#FEF3F2]",
          title: "Reset Two-Factor Authentication",
          subtitle: "Confirm resetting member's 2FA state",
          description: (
            <>
              Are you sure you want to reset the authenticator for{" "}
              <strong>&quot;{memberName}&quot;</strong>?
            </>
          ),
          bannerBg: "bg-[#FFF4F3]",
          bannerBorder: "border-[#FECDCA]",
          bannerIcon: (
            <AlertTriangle
              size={18}
              className="text-[#D92D20] shrink-0 mt-0.5"
            />
          ),
          bannerTextColor: "text-[#B42318]",
          noticeTitle: "Notice regarding 2FA reset:",
          noticeDescription:
            "This removes the member's authenticator and recovery codes and signs them out. They will set up a new authenticator at their next sign-in. To confirm, enter the code from your own authenticator app (or one of your recovery codes).",
          buttonVariant: "danger" as const,
          buttonClass: "bg-[#D92D20] hover:bg-[#B42318]",
          confirmText: "Reset 2FA",
          loadingText: "Resetting...",
        };

      default:
        return {
          icon: <AlertTriangle className="text-[#D92D20]" size={20} />,
          iconBg: "bg-[#FEF3F2]",
          title: "Confirm Action",
          subtitle: "Please confirm your action",
          description: (
            <>
              Are you sure you want to proceed with this action for{" "}
              <strong>&quot;{memberName}&quot;</strong>?
            </>
          ),
          bannerBg: "bg-[#FFF4F3]",
          bannerBorder: "border-[#FECDCA]",
          bannerIcon: (
            <AlertTriangle
              size={18}
              className="text-[#D92D20] shrink-0 mt-0.5"
            />
          ),
          bannerTextColor: "text-[#B42318]",
          noticeTitle: "Notice regarding this action:",
          noticeDescription:
            "Please confirm that you want to apply these changes.",
          buttonVariant: "danger" as const,
          buttonClass: "bg-[#D92D20] hover:bg-[#B42318]",
          confirmText: "Confirm",
          loadingText: "Processing...",
        };
    }
  };

  const config = getActionConfig();

  const handleConfirm = async () => {
    if (!member) return;
    if (needsMfaCode && !mfaCode.trim()) {
      setActionError("Enter your authenticator code or a recovery code.");
      return;
    }
    setActionError(null);
    setInternalLoading(true);
    try {
      await onConfirm(member, needsMfaCode ? { mfaCode: mfaCode.trim() } : undefined);
      close();
    } catch (err) {
      console.error("Action confirmation failed:", err);
      setActionError(
        err instanceof Error && err.message ? err.message : "Action failed. Please try again."
      );
      if (needsMfaCode) setMfaCode("");
    } finally {
      setInternalLoading(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => {
        if (!isSubmitting) close();
      }}
      title={
        <div className="flex items-center gap-3">
          <div
            className={`w-10 h-10 rounded-xl ${
              iconBgClassName || config.iconBg
            } flex items-center justify-center shrink-0`}
          >
            {icon || config.icon}
          </div>
          <div>
            <span className="text-[#1B1B1B] font-inter text-lg font-semibold block">
              {title || config.title}
            </span>
            <p className="text-muted font-inter text-xs">
              {subtitle || config.subtitle}
            </p>
          </div>
        </div>
      }
      size="md"
    >
      <div className="flex flex-col gap-4">
        <p className="text-[#475467] text-sm leading-relaxed">
          {description || config.description}
        </p>

        {/* Warning banner */}
        <div
          className={`p-3.5 rounded-xl ${config.bannerBg} border ${config.bannerBorder} flex items-start gap-2.5`}
        >
          {config.bannerIcon}
          <div
            className={`flex flex-col gap-0.5 text-xs ${config.bannerTextColor} leading-relaxed`}
          >
            <span className="font-semibold">
              {noticeTitle || config.noticeTitle}
            </span>
            <span>{noticeDescription || config.noticeDescription}</span>
          </div>
        </div>

        {needsMfaCode && (
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="reset-2fa-admin-code"
              className="text-sm font-medium text-[#344054]"
            >
              Your authenticator or recovery code
            </label>
            <input
              id="reset-2fa-admin-code"
              type="text"
              inputMode="text"
              autoComplete="one-time-code"
              maxLength={32}
              value={mfaCode}
              onChange={(e) => {
                setMfaCode(e.target.value);
                if (actionError) setActionError(null);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  void handleConfirm();
                }
              }}
              disabled={isSubmitting}
              aria-invalid={!!actionError}
              aria-describedby={actionError ? "reset-2fa-error" : undefined}
              placeholder="000000"
              className="w-full px-3 py-2.5 border border-[#D0D5DD] rounded-lg font-mono text-sm tracking-wider outline-none focus:border-[#0098E8] focus:ring-1 focus:ring-[#0098E8] disabled:opacity-50"
            />
          </div>
        )}

        {actionError && (
          <p id="reset-2fa-error" role="alert" className="text-sm text-[#D92D20]">
            {actionError}
          </p>
        )}

        {/* Modal Buttons */}
        <div className="flex gap-3 justify-end pt-3 border-t border-[#E8E8E9]">
          <Button
            type="button"
            variant="outline"
            onClick={close}
            disabled={isSubmitting}
            className="px-5 rounded-xl w-auto!"
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant={confirmVariant || config.buttonVariant}
            onClick={handleConfirm}
            isLoading={isSubmitting}
            loadingText={loadingText || config.loadingText}
            className={`px-5 rounded-xl text-white w-auto! ${
              confirmButtonClassName || config.buttonClass
            }`}
          >
            {confirmText || config.confirmText}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
