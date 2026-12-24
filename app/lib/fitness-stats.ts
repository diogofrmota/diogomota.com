// What Fitness's Progress says of a week, a month, a year or all of it: the
// periods and what each is compared with, their numbers, the series of the
// charts, the best race times and the milestones. Pure, worked out from the
// app's data each time (nothing here is stored), so it is unit tested (test/).
// Each function goes over the data once: several years of it stay quick.

import { dateLabel, datePlus } from "./calendar";
import {
  dayGoals,
  dayScore,
  daysUntil,
  goalPaceOf,
  liftGoalProgress,
  raceDistances,
  raceResults,
  trained,
  type DayScore,
} from "./fitness-goals";
import {
  average,
  bracketOf,
  emptyDay,
  foldName,
  formatDuration,
  mondayOf,
  oneRepMax,
  paceOf,
  workoutSummary,
  type Day,
  type FitnessData,
  type LiftGoal,
  type Measure,
  type Run,
  type RunBracket,
  type Workout,
} from "./fitness-types";

// --- Periods ----------------------------------------------------------------------

export const periodKinds = ["week", "month", "year", "all"] as const;
export type PeriodKind = (typeof periodKinds)[number];
export const periodLabels: Record<PeriodKind, string> = { week: "Week", month: "Month", year: "Year", all: "All" };

/** Days, both included. */
export type Range = { from: string; to: string };
/** A calendar week (from Monday), month or year, or everything from the first day logged to today. */
export type Period = Range & { kind: PeriodKind };

const within = (date: string, range: Range) => date >= range.from && date <= range.to;
const earlier = (a: string, b: string) => (a < b ? a : b);
const later = (a: string, b: string) => (a > b ? a : b);
const lengthOf = (range: Range) => daysUntil(range.to, range.from) + 1;

/** The last day of a month ("2027-02"). */
const monthEnd = (month: string) => {
  const [year, number] = month.split("-").map(Number);
  return new Date(Date.UTC(year, number, 0, 12)).toISOString().slice(0, 10);
};

/** The first day with anything logged, a workout or a run; null without any. */
export function firstDay(data: Pick<FitnessData, "days" | "workouts" | "runs">): string | null {
  let first: string | null = null;
  for (const list of [data.days, data.workouts, data.runs])
    for (const { date } of list) if (!first || date < first) first = date;
  return first;
}

/** The period of a kind that `date` is in; `first` is where All starts (`date`, without one). */
export function periodOf(kind: PeriodKind, date: string, first: string | null = null): Period {
  switch (kind) {
    case "week": {
      const from = mondayOf(date);
      return { kind, from, to: datePlus(from, 6) };
    }
    case "month":
      return { kind, from: `${date.slice(0, 7)}-01`, to: monthEnd(date.slice(0, 7)) };
    case "year":
      return { kind, from: `${date.slice(0, 4)}-01-01`, to: `${date.slice(0, 4)}-12-31` };
    case "all":
      return { kind, from: earlier(first ?? date, date), to: date };
  }
}

/** The period before (-1) or after (1); All has neither. */
export function shiftPeriod(period: Period, by: -1 | 1): Period {
  if (period.kind === "all") return period;
  return periodOf(period.kind, by < 0 ? datePlus(period.from, -1) : datePlus(period.to, 1));
}

/** What of a period has been: to today, while it isn't over. */
export const elapsed = (period: Range, today: string): Range => ({
  from: period.from,
  to: earlier(period.to, today),
});

/**
 * The period before, up to the same point: a month on its 12th is compared with
 * the 1st to the 12th of the one before (or to its end, if it is shorter), a
 * period that is over with all of it. Null for All.
 */
export function comparedWith(period: Period, today: string): Range | null {
  if (period.kind === "all") return null;
  const before = shiftPeriod(period, -1);
  if (today >= period.to) return { from: before.from, to: before.to };
  if (period.kind === "week") return { from: before.from, to: datePlus(today, -7) };
  const month = period.kind === "month" ? before.from.slice(0, 7) : `${before.from.slice(0, 4)}${today.slice(4, 7)}`;
  return { from: before.from, to: earlier(`${month}-${today.slice(8)}`, monthEnd(month)) };
}

/** "1–12 November", "28 Dec 2026 – 3 Jan 2027": days in short, with the years only where they differ or `year` asks. */
export function rangeLabel({ from, to }: Range, year = false): string {
  const years = from.slice(0, 4) !== to.slice(0, 4);
  const label = (date: string, withYear: boolean, withMonth = true) =>
    dateLabel(date, {
      day: "numeric",
      ...(withMonth ? { month: "short" } : {}),
      ...(withYear ? { year: "numeric" } : {}),
    });
  if (from === to) return label(to, year);
  if (years) return `${label(from, true)} – ${label(to, true)}`;
  if (from.slice(0, 7) === to.slice(0, 7)) return `${label(from, false, false)}–${label(to, year)}`;
  return `${label(from, false)} – ${label(to, year)}`;
}

/** "21–27 Dec 2026", "December 2026", "2026", "All time". */
export function periodTitle(period: Period): string {
  if (period.kind === "all") return "All time";
  if (period.kind === "year") return period.from.slice(0, 4);
  return period.kind === "month"
    ? dateLabel(period.from, { month: "long", year: "numeric" })
    : rangeLabel(period, true);
}

/** What a change is on: "last month" for this one's, "the month before" for an older one's. */
export const comparedLabel = (period: Period, today: string) =>
  within(today, period) ? `last ${period.kind}` : `the ${period.kind} before`;

/**
 * The days a chart by the week, or of something not done every day, shows: a
 * week or a month alone would be a bar or two, so 12 weeks to the period's end
 * (today, while it isn't over); a year or All as they are, a year's weeks to come too.
 */
export function chartRange(period: Period, today: string): Range {
  if (period.kind === "year" || period.kind === "all") return { from: period.from, to: period.to };
  const range = elapsed(period, today);
  return { from: datePlus(mondayOf(range.to), -7 * 11), to: range.to };
}

// --- A period's numbers -------------------------------------------------------------

export type Adherence = { taken: number; due: number };

/** Supplements taken, of those due that day (from when each was added, or first taken); null with none due. */
function adherenceOf(data: AdherenceData, date: string, day: Day): Adherence | null {
  // Shown on Today or not, what was taken counts here.
  const goal = dayGoals({ ...data, settings: { ...data.settings, hiddenCards: [] } }, date, day).find(
    ({ id }) => id === "supplements",
  );
  return goal ? { taken: goal.value, due: goal.goal } : null;
}
type AdherenceData = Pick<FitnessData, "days" | "goals" | "supplements" | "settings" | "healthConsent">;

/**
 * Each day's supplements, taken and due, over a range, the days nothing was
 * logged too. Today's still to take aren't due until it is over.
 */
export function adherenceDays(data: AdherenceData, range: Range, today: string): (Adherence & { date: string })[] {
  if (!data.healthConsent || !data.supplements.length) return [];
  const byDate = new Map(data.days.map((day) => [day.date, day]));
  const since = data.supplements.reduce((min, s) => earlier(min, s.createdAt.slice(0, 10)), today);
  const first = data.days.find((day) => day.taken.length)?.date ?? since;
  const found: (Adherence & { date: string })[] = [];
  const to = earlier(range.to, today);
  for (let date = later(range.from, earlier(since, first)); date <= to; date = datePlus(date, 1)) {
    const day = adherenceOf(data, date, byDate.get(date) ?? emptyDay(date));
    if (!day) continue;
    const due = date === today ? day.taken : day.due;
    if (due) found.push({ date, taken: day.taken, due });
  }
  return found;
}

export type PeriodStats = {
  workouts: number;
  volumeKg: number;
  /** Sets that counted. */
  sets: number;
  runs: number;
  distanceM: number;
  durationS: number;
  /** Over all of the distance, in seconds a km; null without a run. */
  paceS: number | null;
  /** Means of the days logged, and how many those are. */
  steps: number | null;
  stepsDays: number;
  waterMl: number | null;
  waterDays: number;
  /** 0 to 1; null with none due. */
  supplements: number | null;
  /** The first and last weigh-ins; null with fewer than two. */
  weight: { from: number; to: number; changeKg: number } | null;
  /** The days that counted for the streak, of the days there have been since the first one logged. */
  counted: number;
  days: number;
};

/** A period's numbers. `scores` are the days' (scoreDays), worked out once for every period. */
export function periodStats(
  data: FitnessData,
  scores: ReadonlyMap<string, DayScore>,
  period: Range,
  today: string,
): PeriodStats {
  const range = elapsed(period, today);
  const inside = (item: { date: string }) => within(item.date, range);
  const summaries = data.workouts.filter((w) => inside(w) && trained(w)).map(workoutSummary);
  const runs = data.runs.filter(inside);
  const days = data.days.filter(inside);
  const distanceM = runs.reduce((sum, run) => sum + run.distanceM, 0);
  const durationS = runs.reduce((sum, run) => sum + run.durationS, 0);
  const steps = days.map((day) => day.steps).filter((value) => value !== null);
  const water = days.map((day) => day.waterMl).filter((value) => value > 0);
  const weights = data.healthConsent ? days.map((day) => day.weightKg).filter((value) => value !== null) : [];
  const supplements = adherenceDays(data, range, today);
  const due = supplements.reduce((sum, day) => sum + day.due, 0);
  const counted = days.filter((day) => scores.get(day.date)?.counts).length;
  const first = firstDay(data);
  const since = first && later(first, range.from);
  // Today is one of the days once it counts: until it is over, it may still.
  const last = range.to === today && !scores.get(today)?.counts ? datePlus(today, -1) : range.to;
  return {
    workouts: summaries.length,
    volumeKg: summaries.reduce((sum, summary) => sum + summary.volumeKg, 0),
    sets: summaries.reduce((sum, summary) => sum + summary.done, 0),
    runs: runs.length,
    distanceM,
    durationS,
    paceS: distanceM ? paceOf({ distanceM, durationS }) : null,
    steps: average(steps),
    stepsDays: steps.length,
    waterMl: average(water),
    waterDays: water.length,
    supplements: due ? supplements.reduce((sum, day) => sum + day.taken, 0) / due : null,
    weight:
      weights.length > 1
        ? {
            from: weights[0],
            to: weights.at(-1)!,
            changeKg: Math.round((weights.at(-1)! - weights[0]) * 10) / 10,
          }
        : null,
    counted,
    days: since && since <= last ? lengthOf({ from: since, to: last }) : 0,
  };
}

/** A change, in words ("+12%", "2 more", "0:08 /km faster"), and whether it is up, down or neither. */
export type Change = { text: string; trend: "better" | "less" | "same" };

/** How a number changed, in percent; null when either has nothing to compare. */
export function percentChange(now: number | null, before: number | null): Change | null {
  if (!now || !before) return null;
  const percent = Math.round((now / before - 1) * 100);
  if (!percent) return { text: "Same as", trend: "same" };
  return {
    text: `${percent > 0 ? "+" : "−"}${Math.abs(percent)}% on`,
    trend: percent > 0 ? "better" : "less",
  };
}

/** How a count changed: "+2 on". In percent, 1 workout to 2 would be +100%. Null when there were none. */
export function countChange(now: number, before: number): Change | null {
  if (!before) return null;
  const more = now - before;
  if (!more) return { text: "Same as", trend: "same" };
  return { text: `${more > 0 ? "+" : "−"}${Math.abs(more)} on`, trend: more > 0 ? "better" : "less" };
}

/** How a pace changed: "0:08 /km faster than". */
export function paceChange(now: number | null, before: number | null): Change | null {
  if (now === null || before === null) return null;
  const gap = Math.round(now) - Math.round(before);
  if (!gap) return { text: "Same as", trend: "same" };
  return {
    text: `${formatDuration(Math.abs(gap))} /km ${gap < 0 ? "faster" : "slower"} than`,
    trend: gap < 0 ? "better" : "less",
  };
}

// --- Consistency ----------------------------------------------------------------------

/** The score of each day logged, to today. */
export function scoreDays(data: AdherenceData, today: string): Map<string, DayScore> {
  const scores = new Map<string, DayScore>();
  for (const day of data.days) if (day.date <= today) scores.set(day.date, dayScore(data, day.date, day));
  return scores;
}

/** How full a day of the calendar is: nothing, something, enough for the streak, or every goal. */
export const scoreLevel = (score: DayScore | undefined): 0 | 1 | 2 | 3 =>
  !score || !score.share ? 0 : score.perfect ? 3 : score.counts ? 2 : 1;

/** The weeks of the calendar of days, by their Mondays: the year to the period's end (or today). */
export function calendarWeeks(end: string, count = 53): string[] {
  const last = mondayOf(end);
  return Array.from({ length: count }, (_, i) => datePlus(last, 7 * (i - count + 1)));
}

// --- The charts' series -----------------------------------------------------------------

export type Bucket = "day" | "week" | "month";
export type Series = { by: Bucket; bars: { date: string; value: number | null }[] };

/** The day, or the first of the week or month, a date is drawn at. */
export const bucketOf = (by: Bucket, date: string) =>
  by === "day" ? date : by === "week" ? mondayOf(date) : `${date.slice(0, 7)}-01`;
const nextBucket = (by: Bucket, date: string) =>
  by === "day" ? datePlus(date, 1) : by === "week" ? datePlus(date, 7) : datePlus(monthEnd(date.slice(0, 7)), 1);

/** The bars a range is drawn in: each day up to a month, each week up to a year, then each month. */
const daysOrLonger = (range: Range): Bucket => {
  const days = lengthOf(range);
  return days <= 31 ? "day" : days <= 371 ? "week" : "month";
};

function bucketsIn(range: Range, by: Bucket): string[] {
  const found: string[] = [];
  for (let date = bucketOf(by, range.from); date <= range.to; date = nextBucket(by, date)) found.push(date);
  return found;
}

/**
 * Something logged each day (steps, water) over a range: each day, or over more
 * than a month the mean of the days logged of each week or month, so the daily
 * goal holds for every bar. Null where nothing was logged.
 */
export function dailySeries(days: readonly Day[], range: Range, pick: (day: Day) => number | null): Series {
  const by = daysOrLonger(range);
  const found = new Map<string, number[]>();
  for (const day of days) {
    if (!within(day.date, range)) continue;
    const value = pick(day);
    if (value === null) continue;
    const key = bucketOf(by, day.date);
    found.set(key, [...(found.get(key) ?? []), value]);
  }
  return {
    by,
    bars: bucketsIn(range, by).map((date) => {
      const mean = average(found.get(date) ?? []);
      return { date, value: mean === null ? null : Math.round(mean) };
    }),
  };
}

/** The supplements taken of those due, in percent, each day, week or month of a range. */
export function adherenceSeries(data: AdherenceData, range: Range, today: string): Series {
  const by = daysOrLonger(range);
  const found = new Map<string, Adherence>();
  for (const { date, taken, due } of adherenceDays(data, range, today)) {
    const known = found.get(bucketOf(by, date)) ?? { taken: 0, due: 0 };
    found.set(bucketOf(by, date), { taken: known.taken + taken, due: known.due + due });
  }
  return {
    by,
    bars: bucketsIn(range, by).map((date) => {
      const bucket = found.get(date);
      return { date, value: bucket ? Math.round((bucket.taken / bucket.due) * 100) : null };
    }),
  };
}

/**
 * Something added up each week (volume, workouts, distance) over a range: each
 * whole week's total, or over more than a year each month's average week, so the
 * week's goal holds for every bar.
 */
export function weeklySeries<T extends { date: string }>(
  items: readonly T[],
  range: Range,
  amount: (item: T) => number,
): Series {
  const by = daysOrLonger(range) === "month" ? "month" : "week";
  const buckets = bucketsIn(range, by);
  // A week shown is shown whole, also where the range starts in the middle of it.
  const whole = { from: by === "week" ? buckets[0] : range.from, to: range.to };
  const found = new Map<string, number>();
  for (const item of items) {
    if (!within(item.date, whole)) continue;
    const key = bucketOf(by, item.date);
    found.set(key, (found.get(key) ?? 0) + amount(item));
  }
  return {
    by,
    bars: buckets.map((date) => {
      const total = found.get(date) ?? 0;
      if (by === "week") return { date, value: total };
      const days = lengthOf({
        from: later(date, whole.from),
        to: earlier(datePlus(nextBucket(by, date), -1), whole.to),
      });
      return { date, value: total / Math.max(1, days / 7) };
    }),
  };
}

/** The body weight's mean over the 7 days to each weigh-in (of those there are): what is under the day to day. */
export function weightTrend(points: readonly { date: string; value: number }[]): { date: string; value: number }[] {
  let start = 0;
  let sum = 0;
  return points.map((point, i) => {
    sum += point.value;
    const since = datePlus(point.date, -6);
    while (points[start].date < since) sum -= points[start++].value;
    return { date: point.date, value: Math.round((sum / (i - start + 1)) * 10) / 10 };
  });
}

/** The days of a bracket's pace chart with a race on them, and its name. */
export function raceDays(runs: readonly Run[], bracket: RunBracket): Map<string, string> {
  const found = new Map<string, string>();
  for (const run of raceResults(runs))
    if (bracketOf(run) === bracket)
      found.set(run.date, run.name || (run.kind === "official" ? "Official race" : "Casual race"));
  return found;
}

/**
 * Where a lift's goal is on its chart: its weight, reps or time; on the
 * estimated one-rep max's, the estimate of its weight for its reps. Null when
 * that chart says nothing of the goal.
 */
export function goalOnChart(goal: LiftGoal, measure: Measure): number | null {
  if (measure === "oneRepMax") return goal.measure === "weight" ? oneRepMax(goal.target, goal.reps) : null;
  return goal.measure === measure ? goal.target : null;
}

// --- Races ---------------------------------------------------------------------------------

export type RaceBest = {
  label: string;
  distanceM: number;
  official: Run | null;
  casual: Run | null;
};

/** A race's distance as run, by a watch, is a little off its own: within 2% is that one. */
const near = (run: Run, distanceM: number) => Math.abs(run.distanceM - distanceM) <= distanceM * 0.02;

/** The best time of each usual distance raced, official and casual apart (the first, at the same time). */
export function raceBests(runs: readonly Run[]): RaceBest[] {
  const races = [...raceResults(runs)].sort((a, b) => a.date.localeCompare(b.date));
  const best = (distanceM: number, kind: Run["kind"]) =>
    races
      .filter((run) => run.kind === kind && near(run, distanceM))
      .reduce<Run | null>((fastest, run) => (fastest && fastest.durationS <= run.durationS ? fastest : run), null);
  return raceDistances
    .map(({ label, distanceM }) => ({
      label,
      distanceM,
      official: best(distanceM, "official"),
      casual: best(distanceM, "casual"),
    }))
    .filter((row) => row.official || row.casual);
}

// --- Milestones ----------------------------------------------------------------------------

export type MilestoneId = "workouts" | "lifted" | "streak" | "distance" | "races" | "lift-goals" | "race-goals";
export type MilestoneFamily = {
  id: MilestoneId;
  /** How far along: a count, km or tonnes. */
  value: number;
  /** Those reached, the first one first, with the day each was. */
  reached: { at: number; date: string }[];
  /** The next one; null past the last. */
  next: number | null;
};

export const milestoneSteps: Record<MilestoneId, readonly number[]> = {
  workouts: [1, 10, 25, 50, 100, 200, 365, 500, 1000],
  lifted: [1, 10, 50, 100, 250, 500, 1000],
  streak: [3, 7, 14, 30, 60, 100, 200, 365],
  distance: [10, 50, 100, 250, 500, 1000, 2500, 5000],
  races: [1, 5, 10, 25, 50],
  "lift-goals": [1, 3, 5, 10, 25],
  "race-goals": [1, 3, 5, 10, 25],
};

/**
 * A family from what was added on each day, in the days' order: in whole metres
 * or kilograms, `per` 1,000 of them, as km added up drift (0.1 + 0.2).
 */
function addingUp(id: MilestoneId, added: readonly { date: string; amount: number }[], per = 1): MilestoneFamily {
  const steps = milestoneSteps[id];
  const reached: MilestoneFamily["reached"] = [];
  let total = 0;
  for (const { date, amount } of [...added].sort((a, b) => a.date.localeCompare(b.date))) {
    total += amount;
    while (reached.length < steps.length && total >= steps[reached.length] * per)
      reached.push({ at: steps[reached.length], date });
  }
  return { id, value: total / per, reached, next: steps[reached.length] ?? null };
}

/** The best run of days that counted, each step reached on the day a run first got to it. */
function streakFamily(scores: ReadonlyMap<string, DayScore>): MilestoneFamily {
  const steps = milestoneSteps.streak;
  const reached: MilestoneFamily["reached"] = [];
  let best = 0;
  let run = 0;
  let expected = "";
  for (const date of [...scores]
    .filter(([, score]) => score.counts)
    .map(([day]) => day)
    .sort()) {
    run = date === expected ? run + 1 : 1;
    expected = datePlus(date, 1);
    best = Math.max(best, run);
    if (run === steps[reached.length]) reached.push({ at: run, date });
  }
  return { id: "streak", value: best, reached, next: steps[reached.length] ?? null };
}

/** The workouts each exercise was in, with that exercise's sets only: a goal is looked for in its own. */
function byExercise(workouts: readonly Workout[]): Map<string, Workout[]> {
  const found = new Map<string, Workout[]>();
  for (const workout of workouts)
    for (const exercise of workout.exercises) {
      const key = foldName(exercise.name);
      const known = found.get(key);
      const only = { ...workout, exercises: [exercise] };
      if (known) known.push(only);
      else found.set(key, [only]);
    }
  return found;
}

/**
 * What was reached so far, by family, and what is next in each. A workout, run
 * or day changed or deleted changes them with it: they are only ever what the
 * data says.
 */
export function milestones(data: FitnessData, scores: ReadonlyMap<string, DayScore>, today: string): MilestoneFamily[] {
  const past = (item: { date: string }) => item.date <= today;
  const workouts = data.workouts.filter((workout) => past(workout) && trained(workout));
  const runs = data.runs.filter(past);
  const races = raceResults(runs);
  const planned = new Map(data.races.map((race) => [race.id, race]));
  const metGoal = (run: Run) => {
    // The pace written with the result, or else the one its planned time asked for.
    const race = run.raceId ? planned.get(run.raceId) : undefined;
    const goal = run.goalPaceS ?? (race ? goalPaceOf(race) : null);
    return goal !== null && Math.round(paceOf(run)) <= Math.round(goal);
  };
  const lifts = data.liftGoals.length ? byExercise(workouts) : new Map<string, Workout[]>();
  const liftGoals = data.liftGoals
    .map((goal) => liftGoalProgress(goal, lifts.get(foldName(goal.exercise)) ?? []).reachedOn)
    .filter((date) => date !== null);
  const once = (date: string) => ({ date, amount: 1 });
  return [
    addingUp(
      "workouts",
      workouts.map(({ date }) => once(date)),
    ),
    addingUp(
      "lifted",
      workouts.map((workout) => ({ date: workout.date, amount: workoutSummary(workout).volumeKg })),
      1000,
    ),
    streakFamily(scores),
    addingUp(
      "distance",
      runs.map((run) => ({ date: run.date, amount: run.distanceM })),
      1000,
    ),
    addingUp(
      "races",
      races.map(({ date }) => once(date)),
    ),
    addingUp("lift-goals", liftGoals.map(once)),
    addingUp(
      "race-goals",
      races.filter(metGoal).map(({ date }) => once(date)),
    ),
  ];
}
