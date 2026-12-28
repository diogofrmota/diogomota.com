"use client";
import { byImportance, type Milestone } from "@/lib/tracker-progress";

// What a tick or a page just reached, waiting to be said (Celebrations.tsx). Here and not
// in a provider's state: Shows' and Books' data can both be on the page (a profile), and
// it is said once, whichever it came from.

/** What is said together: all that one change reached, the biggest first. */
export type Moment = { id: number; milestones: readonly Milestone[] };

/** Each is said once while the page is open: ticked, undone and ticked again isn't reached twice. */
const said = new Set<string>();
/** The most said of one change. */
const most = 3;
let waiting: readonly Moment[] = [];
let ids = 0;
const listeners = new Set<() => void>();
const set = (moments: readonly Moment[]) => {
  waiting = moments;
  for (const listener of listeners) listener();
};

export function celebrate(milestones: readonly Milestone[]) {
  const fresh = byImportance(milestones).filter((milestone) => !said.has(JSON.stringify(milestone)));
  if (!fresh.length) return;
  for (const milestone of fresh) said.add(JSON.stringify(milestone));
  navigator.vibrate?.([12, 60, 24]);
  set([...waiting, { id: ++ids, milestones: fresh.slice(0, most) }]);
}

/** The next to be said, if any. */
export const nextMoment = () => waiting[0] ?? null;
/** It has been said. */
export const momentOver = (id: number) => set(waiting.filter((moment) => moment.id !== id));
export function onMoments(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}
