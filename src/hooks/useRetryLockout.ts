"use client";

import { useEffect, useState } from "react";

/**
 * Countdown for a 429 lockout. `lockFor(seconds)` starts it; `secondsLeft` reaches 0 when the
 * user may try again. Used by the MFA screens to honour `retry_after` / `Retry-After`.
 */
export function useRetryLockout() {
  const [lockedUntil, setLockedUntil] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (lockedUntil === null) return;
    const id = window.setInterval(() => {
      const current = Date.now();
      setNow(current);
      if (current >= lockedUntil) {
        setLockedUntil(null);
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [lockedUntil]);

  const secondsLeft =
    lockedUntil === null ? 0 : Math.max(0, Math.ceil((lockedUntil - now) / 1000));

  function lockFor(seconds: number) {
    const start = Date.now();
    setNow(start);
    setLockedUntil(start + Math.max(1, seconds) * 1000);
  }

  return { isLocked: secondsLeft > 0, secondsLeft, lockFor };
}
