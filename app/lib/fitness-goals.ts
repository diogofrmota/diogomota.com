// What Fitness says of the user's goals: how far along each of the day's, the
// week's, a lift's and the body weight's is, the days in a row that count, the
// races to come and how the pace compared with the one aimed for. Pure, worked
// out from the app's data (lib/fitness-types.ts), so it is unit tested (test/).

import { datePlus, localParts } from "./calendar";
import {
  countOf,
  counts,
  dayOf,
  emptyDay,
  fitnessLimits,
  foldName,
  formatDuration,
  goalCards,
  healthCards,
  isTimed,
  kindOf,
  mondayOf,
  paceOf,
  type Day,
  type EarlierGoals,
  type FitnessData,
  type FitnessSettings,
  type GoalCard,
  type Goals,
  type LiftGoal,
  type Race,
  type Run,
  type Supplement,
  type Targets,
  type Workout,
} from "./fitness-types";

/** How far along, 0 to 1. */
export const shareOf = (value: number, goal: number) => (goal > 0 ? Math.max(0, Math.min(1, value / goal)) : 0);

/** The first day with anything logged, a workout or a run; null without any. */
export function firstDay(data: Pick<FitnessData, "days" | "workouts" | "runs">): string | null {
  let first: string | null = null;
  for (const list of [data.days, data.workouts, data.runs])
    for (const { date } of list) if (!first || date < first) first = date;
  return first;
}

/** Days from `today` to a day: 0 today, negative once past. */
export const daysUntil = (date: string, today: string) =>
  Math.round((Date.parse(date) - Date.parse(today)) / 86_400_000);

// --- What days and weeks are measured by --------------------------------------------

type TargetData = Pick<FitnessData, "goals" | "settings" | "healthConsent">;

/** What they are measured by now: the goals, and the cards shown, those of health data only once it may be kept. */
export const targetsNow = ({ goals, settings, healthConsent }: TargetData): Targets => ({
  steps: goals.steps,
  waterMl: goals.waterMl,
  workoutsWeek: goals.workoutsWeek,
  cards: goalCards.filter(
    (card) => !settings.hiddenCards.includes(card) && (healthConsent || !healthCards.includes(card)),
  ),
});

/** What a day is measured by: what it was at the time, if that changed since (the earliest first). */
export const targetsOn = (data: TargetData & Pick<FitnessData, "earlierGoals">, date: string): Targets =>
  data.earlierGoals.find((earlier) => date <= earlier.until) ?? targetsNow(data);

const sameTargets = (a: Targets, b: Targets) =>
  a.steps === b.steps &&
  a.waterMl === b.waterMl &&
  a.workoutsWeek === b.workoutsWeek &&
  a.cards.length === b.cards.length &&
  a.cards.every((card) => b.cards.includes(card));

/**
 * What the days before today were measured by, to keep (EarlierGoals) when a change
 * of the goals, the cards or what may be kept would measure them by something else.
 * Null when it changes nothing of that, nothing was done before today, or today's
 * first change kept it already: the days before are as they were until then.
 */
export function goalsToKeep(
  before: TargetData & Pick<FitnessData, "earlierGoals">,
  after: TargetData,
  { today, since }: { today: string; /** The first day something was done; null for none. */ since: string | null },
): EarlierGoals | null {
  const was = targetsNow(before);
  const until = datePlus(today, -1);
  if (sameTargets(was, targetsNow(after)) || since === null || since > until) return null;
  return before.earlierGoals.some((earlier) => earlier.until >= until) ? null : { until, ...was };
}

/** Those kept, once health data may not be: its cards count for no day any more, as nothing is left to say they were met. */
export const withoutHealthCards = (earlier: readonly EarlierGoals[]): EarlierGoals[] =>
  earlier.map((goals) => ({ ...goals, cards: goals.cards.filter((card) => !healthCards.includes(card)) }));

// --- The day ----------------------------------------------------------------------

export type DayGoalId = GoalCard;
export const dayGoalLabels: Record<DayGoalId, string> = {
  steps: "Steps",
  water: "Water",
  supplements: "Supplements",
  weight: "Weigh-in",
};

/** One of a day's goals: steps, water (ml), supplements taken, or the weigh-in (0 or 1 of 1). */
export type DayGoal = { id: DayGoalId; value: number; goal: number; share: number; done: boolean };

/** What a day's score is worked out from. */
export type DayData = Pick<
  FitnessData,
  "days" | "goals" | "earlierGoals" | "supplements" | "settings" | "healthConsent" | "workouts" | "runs"
>;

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
 * The supplements asked for on a day, and how many of them were taken: each counts
 * from the day it was added, and on a day before that when it was taken. One removed
 * since is asked for no more, but counts where it was taken (its id is all that is
 * left of it): removing it takes nothing from the days it was part of.
 */
export function supplementsOn(
  { supplements }: Pick<FitnessData, "supplements">,
  date: string,
  day: Day,
): { asked: number; taken: number } {
  const taken = new Set(day.taken);
  const asked = supplements.filter((s) => taken.has(s.id) || addedOn(s) <= date);
  const had = asked.filter((s) => taken.has(s.id)).length;
  const removed = taken.size - had;
  return { asked: asked.length + removed, taken: had + removed };
}

/**
 * A day's goals, in the order they are shown: those of the cards shown in Diet and Workout (as
 * it was that day, if that changed since), the weigh-in and supplements only once
 * they may be kept.
 */
export function dayGoals(data: DayData, date: string, day: Day = dayOf(data.days, date)): DayGoal[] {
  const { steps, waterMl, cards } = targetsOn(data, date);
  const counted = (card: GoalCard) => cards.includes(card) && (data.healthConsent || !healthCards.includes(card));
  const found: DayGoal[] = [];
  const add = (id: DayGoalId, value: number, goal: number) =>
    found.push({ id, value, goal, share: shareOf(value, goal), done: value >= goal });
  if (counted("steps")) add("steps", day.steps ?? 0, steps);
  if (counted("water")) add("water", day.waterMl, waterMl);
  if (counted("supplements")) {
    const { asked, taken } = supplementsOn(data, date, day);
    if (asked) add("supplements", taken, asked);
  }
  if (counted("weight")) add("weight", day.weightKg === null ? 0 : 1, 1);
  return found;
}

/** Whether something of a workout was done. */
export const trained = (workout: Pick<Workout, "exercises">) => workout.exercises.some((e) => e.sets.some(counts));

/** The days with a workout or a run, worked out once for the same lists: a streak asks for every day of the log. */
const trainedKept = new WeakMap<readonly Workout[], { runs: readonly Run[]; dates: ReadonlySet<string> }>();
export function trainedDays({ workouts, runs }: Pick<FitnessData, "workouts" | "runs">): ReadonlySet<string> {
  const kept = trainedKept.get(workouts);
  if (kept?.runs === runs) return kept.dates;
  const dates = new Set([...workouts.filter(trained), ...runs].map(({ date }) => date));
  trainedKept.set(workouts, { runs, dates });
  return dates;
}

export type DayScore = {
  goals: DayGoal[];
  done: number;
  total: number;
  /** The mean of the goals' shares, 0 to 1. */
  share: number;
  /** Something of a workout was done, or a run. */
  trained: boolean;
  /** Enough for the streak: trained, or at least half the goals met. */
  counts: boolean;
  /** Every goal met. */
  perfect: boolean;
};

export function dayScore(data: DayData, date: string, day?: Day): DayScore {
  const goals = dayGoals(data, date, day);
  const done = goals.filter((goal) => goal.done).length;
  const training = trainedDays(data).has(date);
  return {
    goals,
    done,
    total: goals.length,
    share: goals.length ? goals.reduce((sum, goal) => sum + goal.share, 0) / goals.length : 0,
    trained: training,
    counts: training || (goals.length > 0 && done * 2 >= goals.length),
    perfect: goals.length > 0 && done === goals.length,
  };
}

/** How many more of a day's goals make it count: none once it does, nor with no goals (training does, whatever is met). */
export const goalsToCount = ({ done, total, counts }: DayScore) => (counts ? 0 : Math.ceil(total / 2) - done);

/** What makes a day count that doesn't yet, in words: "1 more goal, a workout or a run". */
export function whatCounts(score: DayScore): string {
  const goals = goalsToCount(score);
  return goals ? `${countOf(goals, score.done ? "more goal" : "goal")}, a workout or a run` : "a workout or a run";
}

/** The score of each day with something logged, a workout or a run, to today, in order. */
export function scoreDays(data: DayData, today: string): Map<string, DayScore> {
  const logged = new Map(data.days.map((day) => [day.date, day]));
  const dates = [...new Set([...logged.keys(), ...trainedDays(data)])].filter((date) => date <= today).sort();
  return new Map(dates.map((date) => [date, dayScore(data, date, logged.get(date) ?? emptyDay(date))]));
}

/** Whether a day is one of those the user chose to train on. */
export const trainingDay = ({ trainDays }: Pick<FitnessSettings, "trainDays">, date: string) =>
  trainDays.includes(new Date(`${date}T12:00:00Z`).getUTCDay());

/** The 7 days of the week `date` is in, Monday first. */
export const weekOf = (date: string): string[] => {
  const monday = mondayOf(date);
  return Array.from({ length: 7 }, (_, i) => datePlus(monday, i));
};

// --- Days in a row ------------------------------------------------------------------

/** Every 7 days that count earn a rest day, up to 2 kept: a day missed uses one, and the days in a row go on. */
export const restDays = { every: 7, kept: 2 } as const;

/** The days in a row to each of some days that counted (in order), and the rest days earned and used on the way. */
type Walk = {
  /** `earned`: that day earned a rest day. */
  rows: { date: string; days: number; earned: boolean }[];
  /** Rest days left after the last of them. */
  rests: number;
  /** Every day missed that one was used for. */
  rested: Set<string>;
};

/** The days that counted, in order. */
export const countedDays = (scores: ReadonlyMap<string, DayScore>): string[] =>
  [...scores].filter(([, score]) => score.counts).map(([date]) => date);

export function walkDays(dates: readonly string[]): Walk {
  const rows: Walk["rows"] = [];
  const rested = new Set<string>();
  let days = 0;
  let rests = 0;
  let previous = "";
  for (const date of dates) {
    const missed = previous ? daysUntil(date, previous) - 1 : 0;
    if (missed > rests) {
      days = 0;
      rests = 0;
    } else {
      rests -= missed;
      for (let i = 1; i <= missed; i++) rested.add(datePlus(previous, i));
    }
    days += 1;
    const earned = days % restDays.every === 0 && rests < restDays.kept;
    if (earned) rests += 1;
    rows.push({ date, days, earned });
    previous = date;
  }
  return { rows, rests, rested };
}

export type Streak = {
  /** The days that counted in a row to today, those a rest day was used for not among them; today only adds to it, until it is over. */
  current: number;
  best: number;
  /** Whether today is one of them already. */
  today: boolean;
  /** Whether today earned a rest day. */
  earned: boolean;
  /** The rest days left. */
  rests: number;
  /** How many more days that count earn the next one; null while no more can be kept. */
  toRest: number | null;
  /** The days missed that a rest day was used for, now or in an earlier row. */
  rested: ReadonlySet<string>;
};

/** The days in a row that count (DayScore.counts), now and at best, from every day's score (scoreDays). */
export function streakOf(scores: ReadonlyMap<string, DayScore>, today: string): Streak {
  const { rows, rests, rested } = walkDays(countedDays(scores));
  const best = rows.reduce((most, row) => Math.max(most, row.days), 0);
  const last = rows.at(-1);
  // The days between the last one that counted and today were missed; today isn't, until it is over.
  const missed = last ? Math.max(0, daysUntil(today, last.date) - 1) : 0;
  if (!last || missed > rests)
    return { current: 0, best, today: false, earned: false, rests: 0, toRest: restDays.every, rested };
  for (let i = 1; i <= missed; i++) rested.add(datePlus(last.date, i));
  return {
    current: last.days,
    best,
    today: last.date === today,
    earned: last.earned && last.date === today,
    rests: rests - missed,
    toRest: rests - missed < restDays.kept ? restDays.every - (last.days % restDays.every) : null,
    rested,
  };
}

// --- The week ----------------------------------------------------------------------

type WeekGoals = {
  workouts: number;
  workoutsGoal: number;
  runs: number;
  distanceM: number;
  /** Null: no goal. */
  distanceGoalM: number | null;
};

type WeekData = TargetData & Pick<FitnessData, "workouts" | "earlierGoals">;

/** The workouts a week (its Monday) is measured by: the goal it ended with. */
const workoutsGoalOf = (data: WeekData, monday: string) => targetsOn(data, datePlus(monday, 6)).workoutsWeek;

/** The week `date` is in, Monday to Sunday, against its goals. */
export function weekGoals(data: WeekData & Pick<FitnessData, "runs">, date: string): WeekGoals {
  const monday = mondayOf(date);
  const sunday = datePlus(monday, 6);
  const inWeek = (item: { date: string }) => item.date >= monday && item.date <= sunday;
  const runs = data.runs.filter(inWeek);
  return {
    workouts: data.workouts.filter((w) => inWeek(w) && trained(w)).length,
    workoutsGoal: workoutsGoalOf(data, monday),
    runs: runs.length,
    distanceM: runs.reduce((sum, run) => sum + run.distanceM, 0),
    distanceGoalM: data.goals.runWeekM,
  };
}

/** The weeks in a row with the workouts aimed for, to this one (which only adds to it until it is over). */
export function weekStreak(data: WeekData, today: string): number {
  const now = mondayOf(today);
  // By how many weeks ago they were: 0 is this one.
  const byWeek = new Map<number, number>();
  for (const workout of data.workouts) {
    if (!trained(workout)) continue;
    const ago = Math.ceil(daysUntil(now, workout.date) / 7);
    byWeek.set(ago, (byWeek.get(ago) ?? 0) + 1);
  }
  const met = (ago: number) => (byWeek.get(ago) ?? 0) >= workoutsGoalOf(data, datePlus(now, -7 * ago));
  let ago = 1;
  while (met(ago)) ago += 1;
  return ago - 1 + (met(0) ? 1 : 0);
}

// --- Body weight -------------------------------------------------------------------

type WeightGoalProgress = {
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
