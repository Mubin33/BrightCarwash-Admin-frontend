"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";

export interface ConfirmOptions {
  title: string;
  message: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  /** "danger" (default) paints the confirm button red, for deletes and suspends. */
  tone?: "danger" | "default";
}

export type ConfirmFn = (options: ConfirmOptions) => Promise<boolean>;

const ConfirmContext = createContext<ConfirmFn | null>(null);

/**
 * Branded replacement for window.confirm. Mount once near the root of the
 * dashboard; any component below it can `await confirm({...})`.
 */
export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [options, setOptions] = useState<ConfirmOptions | null>(null);
  const resolveRef = useRef<((value: boolean) => void) | null>(null);

  const settle = useCallback((value: boolean) => {
    resolveRef.current?.(value);
    resolveRef.current = null;
    setOptions(null);
  }, []);

  const confirm = useCallback<ConfirmFn>((next) => {
    // A second request replaces the first one, which counts as cancelled.
    resolveRef.current?.(false);
    return new Promise<boolean>((resolve) => {
      resolveRef.current = resolve;
      setOptions(next);
    });
  }, []);

  const danger = (options?.tone ?? "danger") === "danger";
  const value = useMemo(() => confirm, [confirm]);

  return (
    <ConfirmContext.Provider value={value}>
      {children}
      <Modal
        isOpen={options !== null}
        onClose={() => settle(false)}
        title={options?.title ?? ""}
        size="sm"
      >
        <div className="flex flex-col gap-4">
          <div className="flex items-start gap-3">
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                danger ? "bg-[#FEF3F2]" : "bg-[#EBF5FF]"
              }`}
              aria-hidden="true"
            >
              <AlertTriangle
                size={20}
                className={danger ? "text-[#D92D20]" : "text-[#0098E8]"}
              />
            </div>
            <div className="text-[#475467] font-inter text-sm leading-relaxed pt-1">
              {options?.message}
            </div>
          </div>
          <div className="flex gap-3 justify-end pt-3 border-t border-[#E8E8E9]">
            <Button
              type="button"
              variant="outline"
              onClick={() => settle(false)}
              className="w-auto px-5 rounded-xl"
            >
              {options?.cancelLabel ?? "Cancel"}
            </Button>
            <Button
              type="button"
              variant={danger ? "danger" : "primary"}
              onClick={() => settle(true)}
              className={`w-auto px-5 rounded-xl ${
                danger ? "bg-[#D92D20] hover:bg-[#B42318] text-white" : ""
              }`}
            >
              {options?.confirmLabel ?? "Confirm"}
            </Button>
          </div>
        </div>
      </Modal>
    </ConfirmContext.Provider>
  );
}

/** Used when no provider is mounted: never act without an explicit yes. */
const declineWithoutProvider: ConfirmFn = () => Promise.resolve(false);

export function useConfirm(): ConfirmFn {
  return useContext(ConfirmContext) ?? declineWithoutProvider;
}
