"use client";
import { useEffect } from "react";

/**
 * Keeps the screen on while what calls it is shown: a recipe being cooked, a
 * workout. The browser lets go of it when the page is hidden, so it is asked for
 * again when it's back. Nothing where it isn't supported, or is refused (a low battery).
 */
export function useWakeLock() {
  useEffect(() => {
    if (!("wakeLock" in navigator)) return;
    let gone = false;
    let lock: WakeLockSentinel | null = null;
    const ask = async () => {
      if (document.visibilityState !== "visible" || (lock && !lock.released)) return;
      try {
        const next = await navigator.wakeLock.request("screen");
        if (gone || (lock && !lock.released)) void next.release();
        else lock = next;
      } catch {}
    };
    void ask();
    document.addEventListener("visibilitychange", ask);
    return () => {
      gone = true;
      document.removeEventListener("visibilitychange", ask);
      void lock?.release();
    };
  }, []);
}
