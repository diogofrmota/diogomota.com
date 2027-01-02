// What Planner makes of the tasks someone ticks off (docs/decisions/0048): how many each day,
// and what to celebrate. Only worked out here, for the server
// (lib/task-ticks.ts, lib/planner-evening.ts) and the browser (components/planner/progress.ts);
// nobody else in the group sees any of it.

import { localParts } from "./calendar";
import { markReached } from "./days-done";
import type { TaskFields } from "./task-types";

/** A day (YYYY-MM-DD, in Lisbon) and how many tasks were ticked off on it. */
export type DoneDay = { date: string; done: number };
/** A task ticked off on a day. */
export type Tick = { taskId: string; date: string };

/** GET /api/planner/progress. */
export type PlannerProgress = {
  /** The days before yesterday with something done, the first first. */
  days: DoneDay[];
  /** What was ticked off yesterday and today, one by one, so an Undo takes back the right one. */
  ticks: Tick[];
};
export const noProgress: PlannerProgress = { days: [], ticks: [] };

/** "3 tasks", "1 task". */
export const tasksText = (count: number) => `${count.toLocaleString("en-GB")} ${count === 1 ? "task" : "tasks"}`;

/** What a change to a task is, for what was done: ticked off, put back (its Undo), or neither. */
function tickOf(fields: TaskFields): "ticked" | "unticked" | null {
  if (fields.isComplete) return "ticked";
  // The Undo of a repeating one, which alone says the day it repeats on: its date is back.
  return fields.isComplete === false || fields.repeatDay !== undefined ? "unticked" : null;
}

/**
 * The progress with a change to a task made: at once with it, before the server has it.
 * Safe to repeat: a task is there once a day.
 */
export function withTaskChange(
  progress: PlannerProgress,
  change: { id: string; fields: TaskFields; today: string },
): PlannerProgress {
  const what = tickOf(change.fields);
  if (!what) return progress;
  if (what === "unticked") {
    const ticks = progress.ticks.filter((tick) => tick.taskId !== change.id);
    return ticks.length === progress.ticks.length ? progress : { ...progress, ticks };
  }
  const date = change.fields.tickedAt ? localParts(change.fields.tickedAt).date : change.today;
  if (progress.ticks.some((tick) => tick.taskId === change.id && tick.date === date)) return progress;
  return { ...progress, ticks: [...progress.ticks, { taskId: change.id, date }] };
}

/** Every day with something done, the first first. */
export function doneDays({ days, ticks }: PlannerProgress): DoneDay[] {
  const done = new Map(days.map((day) => [day.date, day.done]));
  for (const { date } of ticks) done.set(date, (done.get(date) ?? 0) + 1);
  return [...done].map(([date, done]) => ({ date, done })).sort((a, b) => a.date.localeCompare(b.date));
}

export const doneOn = (days: readonly DoneDay[], date: string) => days.find((day) => day.date === date)?.done ?? 0;
export const doneInAll = (days: readonly DoneDay[]) => days.reduce((sum, { done }) => sum + done, 0);

// --- What to celebrate ----------------------------------------------------------------

/** How many tasks done in all are worth a moment. */
export const doneMarks = [10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10_000] as const;

export type PlannerMoment =
  /** Nothing due is left, with so many done today. */
  { kind: "clear"; done: number } | { kind: "tasks"; mark: number };

/** With fewer done than this, a day cleared is said without confetti: a list of one is not a feat. */
export const manyInADay = 3;

/** What ticking off reached, from the days before it and after; `due`: how many tasks were due and are. */
export function plannerMoments(
  before: { days: readonly DoneDay[]; due: number },
  after: { days: readonly DoneDay[]; due: number },
  today: string,
): PlannerMoment[] {
  const reached: PlannerMoment[] = [];
  if (before.due && !after.due) reached.push({ kind: "clear", done: doneOn(after.days, today) });
  const mark = markReached(doneInAll(before.days), doneInAll(after.days), doneMarks);
  if (mark) reached.push({ kind: "tasks", mark });
  return reached;
}

/** A moment in words. */
export function plannerMomentText(moment: PlannerMoment): { title: string; line: string } {
  switch (moment.kind) {
    case "clear":
      return { title: "All done for today", line: `${tasksText(moment.done)} ticked off, and nothing else is due` };
    case "tasks":
      return { title: `${tasksText(moment.mark)} done`, line: "Ticked off by you, one at a time" };
  }
}
