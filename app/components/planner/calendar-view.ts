"use client";
import { useSyncExternalStore } from "react";
import { dateLabel, datePlus } from "@/lib/calendar";

// What the calendar's views share: which is picked, and how days and times read.

export type Mode = "agenda" | "week" | "month";
export const modes: readonly { id: Mode; label: string }[] = [
  { id: "month", label: "Month" },
  { id: "week", label: "Week" },
  { id: "agenda", label: "Agenda" },
];
/** A phone has no week: its seven days of hours are too narrow there. */
export const phoneModes = modes.filter((option) => option.id !== "week");

// The view last picked with the switch, on this device: the calendar opens on
// it. Kept in localStorage (in memory where that can't be written); the server
// can't know, so the page comes with the month and switches once hydrated.
const viewKey = "shared-calendar-view";
let viewHere: Mode | null = null;
const viewListeners = new Set<() => void>();
function subscribeView(onChange: () => void) {
  viewListeners.add(onChange);
  window.addEventListener("storage", onChange);
  return () => {
    viewListeners.delete(onChange);
    window.removeEventListener("storage", onChange);
  };
}
function storedView(): Mode | null {
  try {
    const value = localStorage.getItem(viewKey);
    return modes.find((option) => option.id === value)?.id ?? viewHere;
  } catch {
    return viewHere;
  }
}
export function storeView(mode: Mode) {
  viewHere = mode;
  try {
    localStorage.setItem(viewKey, mode);
  } catch {}
  for (const listener of viewListeners) listener();
}
/** The view last picked on this device, or null. */
export const useSavedView = () => useSyncExternalStore(subscribeView, storedView, () => null);

/** A week's days, as its heading says them: "14 – 20 December 2026", "28 Dec 2026 – 3 Jan 2027". */
export function weekHeading(first: string, month: "long" | "short") {
  const last = datePlus(first, 6);
  const end = dateLabel(last, { day: "numeric", month, year: "numeric" });
  if (first.slice(0, 7) === last.slice(0, 7)) return `${Number(first.slice(8))} – ${end}`;
  const sameYear = first.slice(0, 4) === last.slice(0, 4);
  return `${dateLabel(first, { day: "numeric", month, ...(!sameYear && { year: "numeric" }) })} – ${end}`;
}
export const clockMinutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
export const clockTime = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

/** "Today", "Tomorrow" or "Sat 14 Nov", for a day of the agenda. */
export function agendaDay(day: string, now: string) {
  if (day === now) return "Today";
  if (day === datePlus(now, 1)) return "Tomorrow";
  return dateLabel(day, {
    weekday: "short",
    day: "numeric",
    month: "short",
    ...(day.slice(0, 4) !== now.slice(0, 4) && { year: "numeric" }),
  });
}
