"use client";
import { useSyncExternalStore } from "react";
import { localParts } from "@/lib/calendar";
import { useClock } from "./calendar-data";

// Which day was planned last (PlanSheet), on this device: Tasks offers to plan a day until it
// is, then says how it goes (DayStrip). Nothing hangs on it, so it isn't kept on the server.

const key = "planner-planned";
let here: string | null = null;
const listeners = new Set<() => void>();

function planned(): string | null {
  try {
    return localStorage.getItem(key) ?? here;
  } catch {
    return here;
  }
}
function subscribe(onChange: () => void) {
  listeners.add(onChange);
  window.addEventListener("storage", onChange);
  return () => {
    listeners.delete(onChange);
    window.removeEventListener("storage", onChange);
  };
}

/** The last day planned (YYYY-MM-DD), if any. */
export const usePlanned = () => useSyncExternalStore(subscribe, planned, () => null);

/** `day` is planned now. Tomorrow's plan isn't lost to a later one of today's. */
export function dayPlanned(day: string) {
  here = [day, planned() ?? ""].sort().at(-1)!;
  try {
    localStorage.setItem(key, here);
  } catch {}
  for (const listener of listeners) listener();
}

/** From when on it is tomorrow that is planned, in Lisbon. */
const eveningFrom = "18:00";
export const useIsEvening = () => localParts(new Date(useClock())).time >= eveningFrom;
