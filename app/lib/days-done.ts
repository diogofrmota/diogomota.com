import { datePlus } from "./calendar";

// Days with something done on them, for the recaps of Trackers (lib/tracker-progress.ts), and
// the round numbers worth celebrating, there and in Planner (lib/planner-progress.ts).

/** The Monday of a day's week. */
export function mondayOf(date: string): string {
  const day = new Date(`${date}T00:00:00Z`).getUTCDay();
  return datePlus(date, -((day + 6) % 7));
}

/** How a day went: `done`, something was; `missed`, nothing; `today`, not over and nothing yet; `ahead`. */
export type DoneState = { date: string; state: "done" | "missed" | "today" | "ahead" };

/** Some days from one on, each with how it went: `dates` are the ones with something done. */
export function daysFrom(dates: readonly string[], today: string, from: string, length: number): DoneState[] {
  const done = new Set(dates);
  return Array.from({ length }, (_, i) => {
    const date = datePlus(from, i);
    if (done.has(date) && date <= today) return { date, state: "done" };
    return { date, state: date < today ? "missed" : date === today ? "today" : "ahead" };
  });
}

/** The highest mark that a change from `before` to `after` reached. */
export const markReached = (before: number, after: number, marks: readonly number[]) =>
  marks.findLast((mark) => before < mark && after >= mark) ?? null;
