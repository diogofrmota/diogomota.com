"use client";
import { useSyncExternalStore } from "react";

// The recaps opened, or put off, on this device: Today offers each until then
// (RecapDialog.tsx). Named as their panels are: week:<monday>, year:<year>.

/** With the prefix of what the apps keep here, so logging out clears it too (lib/offline-journals.ts). */
const key = "diogomota-cache:recaps";
/** Where localStorage can't be used: until the page goes. */
let here = "";
const listeners = new Set<() => void>();

function read(): string {
  try {
    return localStorage.getItem(key) ?? here;
  } catch {
    return here;
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

export function markSeen(name: string) {
  const others = read()
    .split(" ")
    .filter((other) => other && other !== name);
  // The last few: a week's is offered for three days, a year's for three weeks.
  here = [...others, name].slice(-5).join(" ");
  try {
    localStorage.setItem(key, here);
  } catch {
    // Kept in `here`.
  }
  for (const listener of listeners) listener();
}

/** Which of them were seen; null on the server, which can't know. */
export function useSeen(): ReadonlySet<string> | null {
  const seen = useSyncExternalStore(subscribe, read, () => null);
  return seen === null ? null : new Set(seen.split(" "));
}
