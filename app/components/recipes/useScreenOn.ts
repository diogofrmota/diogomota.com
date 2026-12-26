"use client";
import { useEffect, useState } from "react";

/**
 * Keeps the screen on, as hooks/useWakeLock.ts does, and answers whether it does:
 * a phone low on battery, or a browser without it, refuses, and cook mode says so
 * rather than let the screen go dark in the middle of a step. Asked again when the
 * page is back, and at the next tap while it isn't held. Null until it is known.
 */
export function useScreenOn(): boolean | null {
  const [on, setOn] = useState<boolean | null>(null);
  useEffect(() => {
    let gone = false;
    let asking = false;
    let lock: WakeLockSentinel | null = null;
    const ask = async () => {
      if (asking || document.visibilityState !== "visible" || (lock && !lock.released)) return;
      asking = true;
      try {
        const next = await navigator.wakeLock.request("screen");
        if (gone) return void next.release();
        lock = next;
        setOn(true);
        // Let go by the phone itself, with the page still there: hidden, it is asked for again on coming back.
        next.addEventListener("release", () => {
          if (!gone && lock === next && document.visibilityState === "visible") setOn(false);
        });
      } catch {
        // Refused, or not there at all.
        if (!gone) setOn(false);
      } finally {
        asking = false;
      }
    };
    void ask();
    document.addEventListener("visibilitychange", ask);
    document.addEventListener("click", ask);
    return () => {
      gone = true;
      document.removeEventListener("visibilitychange", ask);
      document.removeEventListener("click", ask);
      void lock?.release();
    };
  }, []);
  return on;
}
