// What Fitness says of the user's goals: how far along each of the day's, the
// week's, a lift's and the body weight's is, the days in a row that count, the
// races to come and how the pace compared with the one aimed for. Pure, worked
// out from the app's data (lib/fitness-types.ts), so it is unit tested (test/).

import { datePlus, localParts } from "./calendar";
import {
  counts,
  dayOf,
  fitnessLimits,
  foldName,
  formatDuration,
  isTimed,
  kindOf,
  mondayOf,
  paceOf,
  type Day,
  type FitnessData,
  type Goals,
  type LiftGoal,
  type Race,
  type Run,
  type Supplement,
  type Workout,
} from "./fitness-types";

/** How far along, 0 to 1. */
export const shareOf = (value: number, goal: number) => (goal > 0 ? Math.max(0, Math.min(1, value / goal)) : 0);

// --- The day ----------------------------------------------------------------------

export type DayGoalId = "steps" | "water" | "supplements" | "weight";
export const dayGoalLabels: Record<DayGoalId, string> = {
  steps: "Steps",
  water: "Water",
  supplements: "Supplements",
  weight: "Weigh-in",
};

/** One of a day's goals: steps, water (ml), supplements taken, or the weigh-in (0 or 1 of 1). */
export type DayGoal = { id: DayGoalId; value: number; goal: number; share: number; done: boolean };

type DayData = Pick<FitnessData, "days" | "goals" | "supplements" | "settings" | "healthConsent">;

/** The day in Lisbon each supplement was added, worked out once: a streak asks for every day of the log. */
const addedDays = new WeakMap<Supplement, string>();
function addedOn(supplement: Supplement): string {
  const known = addedDays.get(supplement);
  if (known) return known;
  const { date } = localParts(supplement.createdAt);
  addedDays.set(supplement, date);
  return date;
}

/**
 * A day's goals, in the order they are shown: those of the cards shown on Today,
 * the weigh-in and supplements only once they may be kept. A supplement counts
 * from the day it was added, and on a day before that when it was taken.
 */
export function dayGoals(data: DayData, date: string, day: Day = dayOf(data.days, date)): DayGoal[] {
  const { goals, settings, healthConsent } = data;
  const shows = (card: "steps" | "water" | "weight" | "supplements") => !settings.hiddenCards.includes(card);
  const found: DayGoal[] = [];
  const add = (id: DayGoalId, value: number, goal: number) =>
    found.push({ id, value, goal, share: shareOf(value, goal), done: value >= goal });
  if (shows("steps")) add("steps", day.steps ?? 0, goals.steps);
  if (shows("water")) add("water", day.waterMl, goals.waterMl);
  if (healthConsent && shows("supplements")) {
    const taken = new Set(day.taken);
    const asked = data.supplements.filter((s) => taken.has(s.id) || addedOn(s) <= date);
    if (asked.length) add("supplements", asked.filter((s) => taken.has(s.id)).length, asked.length);
  }
  if (healthConsent && shows("weight")) add("weight", day.weightKg === null ? 0 : 1, 1);
  return found;
}

export type DayScore = {
  goals: DayGoal[];
  done: number;
  total: number;
  /** The mean of the goals' shares, 0 to 1. */
  share: number;
  /** Enough for the streak: at least half the goals met. */
  counts: boolean;
  /** Every goal met. */
  perfect: boolean;
};

export function dayScore(data: DayData, date: string, day?: Day): DayScore {
  const goals = dayGoals(data, date, day);
  const done = goals.filter((goal) => goal.done).length;
  return {
    goals,
    done,
    total: goals.length,
    share: goals.length ? goals.reduce((sum, goal) => sum + goal.share, 0) / goals.length : 0,
    counts: goals.length > 0 && done * 2 >= goals.length,
    perfect: goals.length > 0 && done === goals.length,
  };
}

/** The 7 days of the week `date` is in, Monday first. */
export const weekOf = (date: string): string[] => {
  const monday = mondayOf(date);
  return Array.from({ length: 7 }, (_, i) => datePlus(monday, i));
};

export type Streak = {
  /** Days in a row to today with at least half their goals met; today only adds to it, until it is over. */
  current: number;
  best: number;
  /** Whether today is one of them already. */
  today: boolean;
};

/** The days in a row that count (DayScore.counts), now and at best. */
export function streakOf(data: DayData, today: string): Streak {
  const met = new Set(
    data.days.filter((day) => day.date <= today && dayScore(data, day.date, day).counts).map((d) => d.date),
  );
  let best = 0;
  let run = 0;
  let previous = "";
  for (const date of [...met].sort()) {
    run = previous && datePlus(previous, 1) === date ? run + 1 : 1;
    best = Math.max(best, run);
    previous = date;
  }
  let current = met.has(today) ? 1 : 0;
  for (let date = datePlus(today, -1); met.has(date); date = datePlus(date, -1)) current += 1;
  return { current, best, today: met.has(today) };
}

// --- The week ----------------------------------------------------------------------

/** Whether something of a workout was done. */
export const trained = (workout: Pick<Workout, "exercises">) => workout.exercises.some((e) => e.sets.some(counts));

export type WeekGoals = {
  workouts: number;
  workoutsGoal: number;
  runs: number;
  distanceM: number;
  /** Null: no goal. */
  distanceGoalM: number | null;
};

/** The week `date` is in, Monday to Sunday, against its goals. */
export function weekGoals(data: Pick<FitnessData, "workouts" | "runs" | "goals">, date: string): WeekGoals {
  const monday = mondayOf(date);
  const inWeek = (item: { date: string }) => mondayOf(item.date) === monday;
  const runs = data.runs.filter(inWeek);
  return {
    workouts: data.workouts.filter((w) => inWeek(w) && trained(w)).length,
    workoutsGoal: data.goals.workoutsWeek,
    runs: runs.length,
    distanceM: runs.reduce((sum, run) => sum + run.distanceM, 0),
    distanceGoalM: data.goals.runWeekM,
  };
}

/** The weeks in a row with the workouts aimed for, to this one (which only adds to it until it is over). */
export function weekStreak(data: Pick<FitnessData, "workouts" | "goals">, today: string): number {
  const byWeek = new Map<string, number>();
  for (const workout of data.workouts)
    if (trained(workout)) byWeek.set(mondayOf(workout.date), (byWeek.get(mondayOf(workout.date)) ?? 0) + 1);
  const met = (monday: string) => (byWeek.get(monday) ?? 0) >= data.goals.workoutsWeek;
  const now = mondayOf(today);
  let weeks = met(now) ? 1 : 0;
  for (let monday = datePlus(now, -7); met(monday); monday = datePlus(monday, -7)) weeks += 1;
  return weeks;
}

// --- Body weight -------------------------------------------------------------------

export type WeightGoalProgress = {
  goalKg: number;
  startKg: number;
  latestKg: number;
  /** What is left, always 0 or more. */
  leftKg: number;
  share: number;
  reached: boolean;
};

/** How far the body weight is from where it was when its goal was set to the goal; null without a goal or a weigh-in. */
export function weightProgress(days: readonly Day[], goals: Goals): WeightGoalProgress | null {
  const latest = days.findLast((day) => day.weightKg !== null)?.weightKg ?? null;
  if (goals.weightKg === null || latest === null) return null;
  const start = goals.weightStartKg ?? latest;
  const goal = goals.weightKg;
  const down = goal < start;
  const reached = goal === start ? latest === goal : down ? latest <= goal : latest >= goal;
  return {
    goalKg: goal,
    startKg: start,
    latestKg: latest,
    leftKg: reached ? 0 : Math.round(Math.abs(latest - goal) * 10) / 10,
    share: reached ? 1 : goal === start ? 0 : Math.max(0, Math.min(1, (latest - start) / (goal - start))),
    reached,
  };
}

// --- Lifts -------------------------------------------------------------------------

export type LiftGoalProgress = {
  /** The best so far that says something of the goal: the heaviest weight for at least its reps, the most reps, the longest set. */
  best: number | null;
  share: number;
  /** The day it was first reached; null when it wasn't yet. */
  reachedOn: string | null;
};

export function liftGoalProgress(goal: LiftGoal, workouts: readonly Workout[]): LiftGoalProgress {
  const folded = foldName(goal.exercise);
  let best: number | null = null;
  let reachedOn: string | null = null;
  for (const workout of workouts)
    for (const exercise of workout.exercises) {
      if (foldName(exercise.name) !== folded) continue;
      for (const set of exercise.sets) {
        if (!counts(set)) continue;
        // A set keeps the time it had before its exercise was counted in reps, which is no longer what was done.
        if (isTimed(set, kindOf(exercise)) !== (goal.measure === "seconds")) continue;
        const value =
          goal.measure === "weight"
            ? (set.reps ?? 0) >= goal.reps
              ? set.weightKg
              : null
            : goal.measure === "reps"
              ? set.reps
              : (set.seconds ?? null);
        if (!value) continue;
        best = Math.max(best ?? 0, value);
        if (value >= goal.target && (!reachedOn || workout.date < reachedOn)) reachedOn = workout.date;
      }
    }
  return { best, share: shareOf(best ?? 0, goal.target), reachedOn };
}

// --- Races and pace ------------------------------------------------------------------

/** Days from `today` to a day: 0 today, negative once past. */
export const daysUntil = (date: string, today: string) =>
  Math.round((Date.parse(`${date}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) / 86_400_000);

/** "Today", "Tomorrow", "In 12 days", "3 days ago". */
export function countdown(date: string, today: string): string {
  const days = daysUntil(date, today);
  if (days === 0) return "Today";
  if (days === 1) return "Tomorrow";
  if (days === -1) return "Yesterday";
  return days > 0 ? `In ${days} days` : `${-days} days ago`;
}

/** The pace a race's goal time asks for, in seconds a km; null without one. */
export const goalPaceOf = (race: Pick<Race, "distanceM" | "goalS">): number | null =>
  race.goalS === null ? null : (race.goalS / race.distanceM) * 1000;

/** That pace as a run keeps it (Run.goalPaceS): in whole seconds; null without one, or out of what a run can aim for. */
export function runGoalPaceOf(race: Pick<Race, "distanceM" | "goalS">): number | null {
  const pace = Math.round(goalPaceOf(race) ?? 0);
  return pace >= fitnessLimits.paceMinS && pace <= fitnessLimits.paceMaxS ? pace : null;
}

/** The races not run yet: those to come (the soonest first), and those whose day has passed, to log (the latest first). */
export function plannedRaces(
  data: Pick<FitnessData, "races" | "runs">,
  today: string,
): { coming: Race[]; toLog: Race[] } {
  const run = new Set(data.runs.map((r) => r.raceId));
  const open = data.races.filter((race) => !run.has(race.id)).sort((a, b) => a.date.localeCompare(b.date));
  return {
    coming: open.filter((race) => race.date >= today),
    toLog: open.filter((race) => race.date < today).reverse(),
  };
}

/** Runs that were races, newest first as runs are. */
export const raceResults = (runs: readonly Run[]) => runs.filter((run) => run.kind !== "training");

/** How a run's pace compared with the one aimed for, in whole seconds a km: negative is faster. Null without a goal. */
export const paceGap = (run: Pick<Run, "distanceM" | "durationS" | "goalPaceS">): number | null =>
  run.goalPaceS === null ? null : Math.round(paceOf(run)) - run.goalPaceS;

/** "0:12 /km faster than your goal", "On your goal pace", "0:05 /km slower than your goal". */
export const paceGapText = (gap: number) =>
  gap === 0
    ? "On your goal pace"
    : `${formatDuration(Math.abs(gap))} /km ${gap < 0 ? "faster" : "slower"} than your goal`;

/**
 * What a race would take on current form, in seconds: from the runs of the last
 * 90 days of at least 1 km and a quarter of its distance, the best of what each
 * says by Riegel's formula (time × (distance ratio) ^ 1.06). Null without one.
 */
export function raceForecast(runs: readonly Run[], distanceM: number, today: string): number | null {
  const since = datePlus(today, -90);
  const times = runs
    .filter((run) => run.date >= since && run.date <= today && run.distanceM >= Math.max(1000, distanceM / 4))
    .map((run) => run.durationS * (distanceM / run.distanceM) ** 1.06);
  return times.length ? Math.round(Math.min(...times)) : null;
}

/** The distances races usually are, to pick from. */
export const raceDistances = [
  { label: "5K", distanceM: 5000 },
  { label: "10K", distanceM: 10_000 },
  { label: "15K", distanceM: 15_000 },
  { label: "Half", distanceM: 21_097 },
  { label: "Marathon", distanceM: 42_195 },
] as const;
