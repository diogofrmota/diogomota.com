// Fitness's levels: points for the goals met and the training done, day by day, and
// the level they come to. Like the rest, worked out from the app's data each time
// and never stored. Only what is worth doing again counts: the points for a workout
// or a run are a day's, so training twice brings no more, and none are for the
// body weight itself, only for logging it.

import { trained, type DayScore } from "./fitness-goals";
import { recordsByWorkout, type FitnessData } from "./fitness-types";

export const points = {
  /** Each of a day's goals met. */
  goal: 10,
  /** A day with a workout, and one with a run. */
  workout: 50,
  run: 50,
  /** A personal record, up to `recordsADay` of them. */
  record: 10,
} as const;
export const recordsADay = 3;

/** The points of each day that has any. `scores`: every day's (scoreDays). */
export function pointsByDay(
  { workouts, runs }: Pick<FitnessData, "workouts" | "runs">,
  scores: ReadonlyMap<string, DayScore>,
): Map<string, number> {
  const records = recordsByWorkout(workouts);
  const beaten = new Map<string, number>();
  for (const workout of workouts)
    if (trained(workout))
      beaten.set(workout.date, (beaten.get(workout.date) ?? 0) + (records.get(workout.id)?.size ?? 0));
  const ran = new Set(runs.map((run) => run.date));
  const found = new Map<string, number>();
  for (const [date, score] of scores) {
    const lifted = beaten.get(date);
    const sum =
      score.done * points.goal +
      (lifted === undefined ? 0 : points.workout + Math.min(recordsADay, lifted) * points.record) +
      (ran.has(date) ? points.run : 0);
    if (sum) found.set(date, sum);
  }
  return found;
}

/** The points a level starts at: 0, 100, 300, 600, 1,000. Each takes 100 more than the one before. */
export const levelStart = (level: number) => 50 * level * (level - 1);

export type Level = {
  level: number;
  /** All the points so far. */
  points: number;
  /** Those since this level began, of what it takes to the next. */
  into: number;
  size: number;
};

export function levelAt(total: number): Level {
  let level = 1;
  while (total >= levelStart(level + 1)) level += 1;
  return {
    level,
    points: total,
    into: total - levelStart(level),
    size: levelStart(level + 1) - levelStart(level),
  };
}

/** The level all of the days' points come to. */
export const levelOf = (byDay: ReadonlyMap<string, number>): Level =>
  levelAt([...byDay.values()].reduce((sum, day) => sum + day, 0));
