"use client";
import type { ReactNode } from "react";
import type { Pieces } from "./confetti";

// What was just reached, waiting to be said (Celebrations.tsx), in Trackers and in Planner.
// Here and not in a provider's state: Shows' and Books' data can both be on the page (a
// profile), and it is said once, whichever it came from. Each app says what is worth one
// (components/trackers/moments.ts, components/planner/progress.ts).

/** One thing reached: its icon, what it is, and a line to go with it, sometimes two. */
export type MomentLine = {
  icon: () => ReactNode;
  title: string;
  line: string;
  more?: string;
  /** In the green of what is done, not in the accent. */
  done?: boolean;
};
/** What is said together: all that one change reached, the biggest first. `confetti`: what falls all over the screen for it. */
export type Moment = { id: number; lines: readonly MomentLine[]; confetti: Pieces | null };

/** The most said of one change. */
const most = 3;
let waiting: readonly Moment[] = [];
let ids = 0;
const listeners = new Set<() => void>();
const set = (moments: readonly Moment[]) => {
  waiting = moments;
  for (const listener of listeners) listener();
};

export function sayMoment(lines: readonly MomentLine[], confetti: Pieces | null = null) {
  if (!lines.length) return;
  navigator.vibrate?.([12, 60, 24]);
  set([...waiting, { id: ++ids, lines: lines.slice(0, most), confetti }]);
}

/** The next to be said, if any. */
export const nextMoment = () => waiting[0] ?? null;
/** It has been said. */
export const momentOver = (id: number) => set(waiting.filter((moment) => moment.id !== id));
export function onMoments(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}
