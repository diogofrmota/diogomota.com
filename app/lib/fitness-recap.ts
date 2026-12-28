// What a week, and a year, of Fitness came to, to look back on: shown on Monday
// and at the end of the year (components/fitness/RecapDialog.tsx), and told in a
// notification (lib/fitness-reminders.ts). Never the body weight nor the
// supplements: a recap is there to be shown to others. Worked out from the data
// each time, as the rest (lib/fitness-stats.ts), and unit tested.

import { datePlus } from "./calendar";
import { countedDays, trained, walkDays, weekGoals, weekStreak, type DayScore } from "./fitness-goals";
import { pointsByDay } from "./fitness-levels";
import {
  milestones,
  periodOf,
  periodStats,
  within,
  type MilestoneId,
  type PeriodStats,
  type Range,
} from "./fitness-stats";
import {
  counts,
  countOf,
  foldName,
  formatKg,
  formatKm,
  formatNumber,
  isTimed,
  kindOf,
  mondayOf,
  recordsIn,
  type FitnessData,
  type RecordSet,
  type Run,
} from "./fitness-types";

/** The recaps Today offers on a day: last week's to Wednesday, and the year's from its last days to the middle of January. */
export function recapsOn(today: string): { monday: string | null; year: string | null } {
  const monday = mondayOf(today);
  const [year, day] = [today.slice(0, 4), today.slice(5)];
  return {
    monday: today <= datePlus(monday, 2) ? datePlus(monday, -7) : null,
    year: day >= "12-26" ? year : day <= "01-15" ? String(Number(year) - 1) : null,
  };
}

/** The records set in a range of days, the latest first; of an exercise with several, the last. */
function recordsOver(data: FitnessData, range: Range): (RecordSet & { workoutId: string })[] {
  const seen = new Set<string>();
  return data.workouts
    .filter(({ date }) => within(date, range))
    .flatMap((workout) => recordsIn(workout, data.workouts).map((record) => ({ ...record, workoutId: workout.id })))
    .filter(({ name }) => !seen.has(foldName(name)) && seen.add(foldName(name)));
}

const pointsOver = (points: ReadonlyMap<string, number>, range: Range) =>
  [...points].reduce((sum, [date, day]) => (within(date, range) ? sum + day : sum), 0);

// --- A week ---------------------------------------------------------------------------

export type WeekRecap = Range & {
  stats: PeriodStats;
  /** The week before it, whole. */
  before: PeriodStats;
  workoutsGoal: number;
  /** The weeks in a row with the workouts aimed for, to this one; 0 when it isn't one. */
  weeks: number;
  records: (RecordSet & { workoutId: string })[];
  points: number;
  /** More points than any week before it, of at least one with some. */
  best: boolean;
};

/** The week from `monday`, once it is over or up to today; null when nothing in it counted for anything. */
export function weekRecap(
  data: FitnessData,
  scores: ReadonlyMap<string, DayScore>,
  monday: string,
  today: string,
): WeekRecap | null {
  const range = { from: monday, to: datePlus(monday, 6) };
  const byDay = pointsByDay(data, scores);
  const points = pointsOver(byDay, range);
  if (!points) return null;
  const byWeek = new Map<string, number>();
  for (const [date, day] of byDay)
    if (date < monday) byWeek.set(mondayOf(date), (byWeek.get(mondayOf(date)) ?? 0) + day);
  const { workouts, workoutsGoal } = weekGoals(data, monday);
  const last = range.to < today ? range.to : today;
  return {
    ...range,
    stats: periodStats(data, scores, range, today),
    before: periodStats(data, scores, { from: datePlus(monday, -7), to: datePlus(monday, -1) }, today),
    workoutsGoal,
    weeks: workouts >= workoutsGoal ? weekStreak(data, last) : 0,
    records: recordsOver(data, range),
    points,
    best: byWeek.size > 0 && points > Math.max(...byWeek.values()),
  };
}

/** A week in a line: "3 workouts · 12.4 km run · 5 of 7 days counted". */
export function weekLine({ stats }: Pick<WeekRecap, "stats">): string {
  const parts = [];
  if (stats.workouts) parts.push(countOf(stats.workouts, "workout"));
  if (stats.runs) parts.push(`${formatKm(stats.distanceM)} run`);
  if (stats.counted) parts.push(`${stats.counted} of ${countOf(stats.days, "day")} counted`);
  return parts.length ? parts.join(" · ") : "A start: the next one builds on it.";
}

// --- A year ---------------------------------------------------------------------------

export type YearRecap = Range & {
  year: string;
  stats: PeriodStats;
  /** The days with a workout or a run. */
  trainedDays: number;
  /** The most days in a row that counted, of those that got there in it. */
  streak: number;
  points: number;
  /** Personal records set in it. */
  records: number;
  /** The exercise done in the most workouts. */
  favourite: { name: string; workouts: number } | null;
  /** The heaviest set that counted; not one with a weight added to the body's. */
  heaviest: { name: string; kg: number; reps: number } | null;
  longestRun: Run | null;
  /** The month with the most days trained, "2026-11"; null with none. */
  bestMonth: { month: string; days: number } | null;
  /** The milestones reached in it, the latest first. */
  milestones: { id: MilestoneId; at: number; date: string }[];
};

/** A year up to today, or all of one that is over; null when nothing in it counted for anything. */
export function yearRecap(
  data: FitnessData,
  scores: ReadonlyMap<string, DayScore>,
  year: string,
  today: string,
): YearRecap | null {
  const { from, to } = periodOf("year", `${year}-06-15`);
  const range = { from, to };
  const inside = (item: { date: string }) => within(item.date, range) && item.date <= today;
  const points = pointsOver(pointsByDay(data, scores), range);
  if (!points) return null;
  const workouts = data.workouts.filter((workout) => inside(workout) && trained(workout));
  const runs = data.runs.filter(inside);

  const done = new Map<string, { name: string; workouts: number }>();
  let heaviest: YearRecap["heaviest"] = null;
  // Newest first, so an exercise is called what it was called last.
  for (const workout of workouts) {
    const names = new Set<string>();
    for (const exercise of workout.exercises) {
      const kind = kindOf(exercise);
      const sets = exercise.sets.filter(counts);
      if (!sets.length) continue;
      const key = foldName(exercise.name);
      if (!names.has(key)) {
        names.add(key);
        const known = done.get(key);
        done.set(key, { name: known?.name ?? exercise.name, workouts: (known?.workouts ?? 0) + 1 });
      }
      if (kind === "weight")
        for (const set of sets)
          if (!isTimed(set, kind) && set.weightKg && set.weightKg >= (heaviest?.kg ?? 0))
            heaviest = { name: exercise.name, kg: set.weightKg, reps: set.reps ?? 0 };
    }
  }

  const days = new Set([...workouts, ...runs].map(({ date }) => date));
  const byMonth = new Map<string, number>();
  for (const date of days) byMonth.set(date.slice(0, 7), (byMonth.get(date.slice(0, 7)) ?? 0) + 1);
  const months = [...byMonth].map(([month, days]) => ({ month, days })).sort((a, b) => b.days - a.days);

  return {
    ...range,
    year,
    stats: periodStats(data, scores, range, today),
    trainedDays: days.size,
    streak: walkDays(countedDays(scores))
      .rows.filter(inside)
      .reduce((most, row) => Math.max(most, row.days), 0),
    points,
    records: workouts.reduce((sum, workout) => sum + recordsIn(workout, data.workouts).length, 0),
    favourite: [...done.values()].sort((a, b) => b.workouts - a.workouts || a.name.localeCompare(b.name))[0] ?? null,
    heaviest,
    longestRun: runs.reduce<Run | null>((far, run) => (far && far.distanceM >= run.distanceM ? far : run), null),
    // The latest of two as good.
    bestMonth:
      months.filter(({ days }) => days === months[0].days).sort((a, b) => b.month.localeCompare(a.month))[0] ?? null,
    milestones: milestones(data, scores, today)
      .flatMap(({ id, reached }) => reached.map((step) => ({ id, ...step })))
      .filter(inside)
      .sort((a, b) => b.date.localeCompare(a.date) || b.at - a.at),
  };
}

/** A weight lifted in all, in what it is quickest read in: "8,240 kg", "124 tonnes". */
export const liftedText = (kg: number) =>
  kg >= 10_000 ? `${formatNumber(Math.round(kg / 1000))} tonnes` : formatKg(kg);

/** An African elephant, about. */
const elephantKg = 6000;

/** What a weight lifted in all is as heavy as: "about 21 elephants"; "" for less than two. */
export const liftedLike = (kg: number) =>
  kg >= 2 * elephantKg ? `about ${formatNumber(Math.round(kg / elephantKg))} elephants` : "";
