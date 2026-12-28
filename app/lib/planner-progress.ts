// What Planner makes of the tasks someone ticks off (docs/decisions/0048): how many each day,
// the days in a row, and what to celebrate. Only worked out here, for the server
// (lib/task-ticks.ts, lib/planner-evening.ts) and the browser (components/planner/progress.ts);
// nobody else in the group sees any of it.

import { datePlus, localParts } from "./calendar";
import { markReached, mondayOf, runDays, runOf, type Run, type StreakDay } from "./day-streak";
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

// --- The streak ---------------------------------------------------------------------

/** How many days of each week can go by without anything done: a weekend, or any other two. */
export const daysOffAWeek = 2;

const datesOf = (days: readonly DoneDay[]) => days.map(({ date }) => date);

/** The days in a row with a task ticked off: one is enough, so a day with a long list is no harder to keep than another. */
export const plannerStreak = (days: readonly DoneDay[], today: string): Run =>
  runOf(datesOf(days), today, daysOffAWeek);

/** Some days from one on, each with how it went for the streak. */
export const plannerDays = (
  days: readonly DoneDay[],
  { since }: Run,
  today: string,
  from: string,
  length: number,
): StreakDay[] => runDays(datesOf(days), since, today, from, length);

/** The streak in a sentence: how it stands today, and what keeps it going. */
export function plannerStreakLine({ days, best, today, endsToday }: Run): string {
  if (!days)
    return best
      ? `Tick off a task and a new one starts. Your best is ${best.toLocaleString("en-GB")} ${best === 1 ? "day" : "days"}.`
      : "Tick off a task, and your streak starts.";
  if (today) return days === best && days > 2 ? "Today counts. It’s your best one yet." : "Today counts.";
  if (endsToday) return "One task today keeps it.";
  return "Nothing yet today. Two days off a week don’t end it.";
}

// --- The week -----------------------------------------------------------------------

/** What was done this week, and last week by the same day of it. */
export function weekDone(days: readonly DoneDay[], today: string): { done: number; before: number } {
  const monday = mondayOf(today);
  const between = (from: string, to: string) => doneInAll(days.filter(({ date }) => date >= from && date <= to));
  return { done: between(monday, today), before: between(datePlus(monday, -7), datePlus(today, -7)) };
}

/** How the week goes next to the last one, without a word about fewer. */
export function weekLine({ done, before }: { done: number; before: number }): string {
  if (!before) return done ? "A good start." : "It starts with one.";
  if (done > before) return `${(done - before).toLocaleString("en-GB")} more than by this day last week.`;
  if (done === before) return "As many as by this day last week.";
  return `By this day last week it was ${before.toLocaleString("en-GB")}.`;
}

/** The day with the most done; the last one of several. Null without any. */
export const bestDay = (days: readonly DoneDay[]): DoneDay | null =>
  days.reduce<DoneDay | null>((best, day) => (!best || day.done >= best.done ? day : best), null);

// --- What to celebrate ----------------------------------------------------------------

/** How many tasks done in all are worth a moment. */
export const doneMarks = [10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10_000] as const;

export type PlannerMoment =
  /** Nothing due is left, with so many done today. */
  { kind: "clear"; done: number } | { kind: "tasks"; mark: number } | { kind: "streak"; days: number };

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
  const days = markReached(plannerStreak(before.days, today).days, plannerStreak(after.days, today).days);
  if (days) reached.push({ kind: "streak", days });
  return reached;
}

/** A moment in words. */
export function plannerMomentText(moment: PlannerMoment): { title: string; line: string } {
  switch (moment.kind) {
    case "clear":
      return { title: "All done for today", line: `${tasksText(moment.done)} ticked off, and nothing else is due` };
    case "tasks":
      return { title: `${tasksText(moment.mark)} done`, line: "Ticked off by you, one at a time" };
    case "streak":
      return { title: `${moment.days}-day streak`, line: "Something done, day after day" };
  }
}
