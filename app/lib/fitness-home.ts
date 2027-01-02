import "server-only";
import { datePlus } from "./calendar";
import { query } from "./db";
import { readFitnessDays } from "./fitness";
import { dayScore, scoreDays, streakOf, trainedDays, trainingDay, whatCounts } from "./fitness-goals";
import { quietAfter } from "./fitness-types";
import { nextRoutine } from "./fitness-workout";

/** What home says of Fitness (components/site/HomeToday.tsx). Nothing of what is health data. */
export type FitnessToday = {
  /** The days in a row that counted. */
  streak: number;
  /** Whether today is one of them already. */
  counts: boolean;
  /** What would make it one, to start a sentence: "1 more goal, a workout or a run". */
  needed: string;
  /** On a day they train, until they do: the routine that is next (null without any), and the way to start. */
  training: { routine: string | null; href: string } | null;
};

/** For who logged something in the last two weeks; null for anyone else, who has the app's icon there. */
export async function readFitnessToday(userId: string, day: string): Promise<FitnessToday | null> {
  const { rows } = await query<{ uses: boolean }>(
    `SELECT EXISTS (SELECT 1 FROM fitness_days WHERE user_id = $1 AND date >= $2)
       OR EXISTS (SELECT 1 FROM fitness_workouts WHERE user_id = $1 AND date >= $2)
       OR EXISTS (SELECT 1 FROM fitness_runs WHERE user_id = $1 AND date >= $2) AS uses`,
    [userId, datePlus(day, -quietAfter)],
  );
  if (!rows[0].uses) return null;
  const data = await readFitnessDays(userId);
  const score = dayScore(data, day);
  const needed = whatCounts(score);
  const trains = trainingDay(data.settings, day) && !trainedDays(data).has(day);
  return {
    streak: streakOf(scoreDays(data, day), day).current,
    counts: score.counts,
    needed: `${needed[0].toUpperCase()}${needed.slice(1)}`,
    training: trains
      ? {
          routine: nextRoutine(data.routines, data.workouts)?.name ?? null,
          href: `/fitness/workout?${new URLSearchParams({ p: `start:${day}` })}`,
        }
      : null,
  };
}
