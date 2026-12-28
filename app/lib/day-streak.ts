import { datePlus } from "./calendar";

// Days in a row that forgive (docs/decisions/0046, 0048): each week, from Monday, has
// some days off, and only the days that count are counted. For Trackers
// (lib/tracker-progress.ts), with one a week, and Planner (lib/planner-progress.ts), with two.

/** The Monday of a day's week. */
export function mondayOf(date: string): string {
  const day = new Date(`${date}T00:00:00Z`).getUTCDay();
  return datePlus(date, -((day + 6) % 7));
}

/**
 * How a day went for the streak: `done`, it counts; `off`, a day without anything that the
 * streak goes on over; `missed`, one it doesn't; `today`, not over and nothing yet; `ahead`.
 */
export type StreakDay = { date: string; state: "done" | "off" | "missed" | "today" | "ahead" };

export type Run = {
  /** The days that count, one after another but for the days off. */
  days: number;
  /** The first of them. */
  since: string | null;
  /** The most there have been, the ones now included. */
  best: number;
  /** Today counts already. */
  today: boolean;
  /** The days off of this week that are taken. */
  daysOff: string[];
  /** Without anything today, it ends with the day: this week's days off are taken. */
  endsToday: boolean;
};

/**
 * The streak on a day: `dates`, the days that count, one after another, where each week can
 * have `off` without. Today is never one without: it isn't over.
 */
export function runOf(dates: readonly string[], today: string, off: number): Run {
  const all = [...new Set(dates)].filter((date) => date <= today).sort();
  // The days of the streak so far, and the days off in it.
  let run: string[] = [];
  let offs: string[] = [];
  let best = 0;
  /** The days without anything from the run's last to `until`. One more in a week than it has: it goes on only from that week's first. */
  const without = (until: string) => {
    const last = run.at(-1);
    if (!last) return;
    // So many in a row always have too many in one week.
    if (datePlus(last, 2 * off + 1) < until) {
      run = [];
      offs = [];
      return;
    }
    for (let day = datePlus(last, 1); day < until; day = datePlus(day, 1)) {
      const taken = offs.filter((date) => mondayOf(date) === mondayOf(day));
      if (taken.length >= off) {
        run = run.filter((date) => date > taken[0]);
        offs = offs.filter((date) => date > taken[0]);
      }
      offs.push(day);
    }
  };
  for (const date of all) {
    without(date);
    run.push(date);
    best = Math.max(best, run.length);
  }
  without(today);

  const countsToday = run.at(-1) === today;
  const daysOff = run.length ? offs.filter((date) => date > run[0] && date >= mondayOf(today)) : [];
  return {
    days: run.length,
    since: run[0] ?? null,
    best,
    today: countsToday,
    daysOff,
    endsToday: run.length > 0 && daysOff.length >= off && !countsToday,
  };
}

/** Some days from one on, each with how it went for the streak as it is on `today`. */
export function runDays(
  dates: readonly string[],
  since: string | null,
  today: string,
  from: string,
  length: number,
): StreakDay[] {
  const done = new Set(dates);
  return Array.from({ length }, (_, i) => {
    const date = datePlus(from, i);
    if (done.has(date) && date <= today) return { date, state: "done" };
    if (date >= today) return { date, state: date === today ? "today" : "ahead" };
    return { date, state: since && date > since ? "off" : "missed" };
  });
}

/** The lengths of a streak worth celebrating. */
export const streakMarks = [3, 7, 14, 30, 60, 100, 200, 365, 500, 730, 1000] as const;

/** The next of some marks, and how much more it takes; null past the last. */
export function nextMark(now: number, marks: readonly number[] = streakMarks): { mark: number; left: number } | null {
  const mark = marks.find((mark) => mark > now);
  return mark ? { mark, left: mark - now } : null;
}

/** The highest mark that a change from `before` to `after` reached. */
export const markReached = (before: number, after: number, marks: readonly number[] = streakMarks) =>
  marks.findLast((mark) => before < mark && after >= mark) ?? null;
