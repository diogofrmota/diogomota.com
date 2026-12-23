"use client";
import { useSyncExternalStore } from "react";
import { localParts } from "@/lib/calendar";

const today = () => localParts(new Date()).date;
function subscribe(onChange: () => void) {
  // A phone keeps an app open for days, asleep, and shows it again as it was: looked at then too.
  const timer = setInterval(onChange, 30_000);
  document.addEventListener("visibilitychange", onChange);
  window.addEventListener("pageshow", onChange);
  return () => {
    clearInterval(timer);
    document.removeEventListener("visibilitychange", onChange);
    window.removeEventListener("pageshow", onChange);
  };
}

/** Today in Lisbon, 2026-12-23: the next day once it has come, with the page left open. */
export const useToday = () => useSyncExternalStore(subscribe, today, today);
