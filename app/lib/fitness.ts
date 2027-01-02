import "server-only";
import { query, transaction } from "./db";
import { randomUUID } from "node:crypto";
import type { PoolClient, QueryResultRow } from "pg";
import type { z } from "zod";
import { localParts } from "./calendar";
import { goalsToKeep, type DayData } from "./fitness-goals";
import {
  changeExercise,
  defaultGoals,
  defaultSettings,
  emptyDay,
  fitnessLimits,
  foldName,
  isEmptyDay,
  type Day,
  type EarlierGoals,
  type FitnessData,
  type FitnessSettings,
  type Goals,
  type LiftGoal,
  type Maintenance,
  type Meal,
  type Race,
  type Routine,
  type Run,
  type Supplement,
  type Workout,
  type WorkoutExercise,
} from "./fitness-types";
import { HttpError } from "./http";
import {
  isDate,
  isUuid,
  type dayPatch,
  type exerciseChange,
  type fitnessSettingsPatch,
  type goalsPatch,
  type liftGoalCreate,
  type liftGoalPatch,
  type maintenanceInput,
  type mealCreate,
  type mealPatch,
  type raceCreate,
  type racePatch,
  type routineCreate,
  type routinePatch,
  type runCreate,
  type runPatch,
  type supplementCreate,
  type workoutCreate,
  type workoutPatch,
} from "./schemas";

// The Fitness app's data: each user's own routines, workouts, runs, races,
// supplements, meals, daily log, goals and settings. Nobody else sees them, so every query is
// by the user's id, and another user's routine, workout, run, meal or supplement
// answers 404 as one that doesn't exist. Clients may choose the ids of what
// they create, so they can keep working with it before the response arrives,
// offline too; creating it again with the same id (a change sent twice)
// answers with what is there.

const routineColumns = `id, name, exercises, notes, created_at AS "createdAt", updated_at AS "updatedAt"`;
const workoutColumns = `id, date::text AS date, name, routine_id AS "routineId", exercises, notes,
  duration_s AS "durationS", created_at AS "createdAt", updated_at AS "updatedAt"`;
const runColumns = `id, date::text AS date, distance_m AS "distanceM", duration_s AS "durationS", notes,
  kind, name, goal_pace_s AS "goalPaceS", race_id AS "raceId", created_at AS "createdAt", updated_at AS "updatedAt"`;
// A supplement's dose (fitness_supplements.dose) is no longer asked for or shown: new ones get its default, ''.
const supplementColumns = `id, name, created_at AS "createdAt"`;
const raceColumns = `id, date::text AS date, name, kind, distance_m AS "distanceM", goal_s AS "goalS", notes,
  created_at AS "createdAt", updated_at AS "updatedAt"`;
const liftGoalColumns = `id, exercise, measure, target::float8 AS target, reps, by_date::text AS "byDate",
  created_at AS "createdAt", updated_at AS "updatedAt"`;
const mealColumns = `id, date::text AS date, title, kcal, created_at AS "createdAt", updated_at AS "updatedAt"`;
const dayColumns = `date::text AS date, steps, water_ml AS "waterMl", weight_kg::float8 AS "weightKg",
  supplements_taken AS taken`;
const earlierGoalColumns = `until::text AS until, steps, water_ml AS "waterMl", workouts_week AS "workoutsWeek", cards`;

/** Everything the app shows (GET /api/fitness), in the order of FitnessData. */
export async function readFitness(userId: string): Promise<FitnessData> {
  const [
    routines,
    workouts,
    runs,
    supplements,
    days,
    goals,
    healthConsent,
    settings,
    races,
    liftGoals,
    earlierGoals,
    meals,
    maintenance,
  ] = await Promise.all([
    query<Routine>(`SELECT ${routineColumns} FROM fitness_routines WHERE user_id = $1 ORDER BY created_at, id`, [
      userId,
    ]),
    query<Workout>(
      `SELECT ${workoutColumns} FROM fitness_workouts WHERE user_id = $1 ORDER BY date DESC, created_at DESC, id`,
      [userId],
    ),
    query<Run>(`SELECT ${runColumns} FROM fitness_runs WHERE user_id = $1 ORDER BY date DESC, created_at DESC, id`, [
      userId,
    ]),
    query<Supplement>(
      `SELECT ${supplementColumns} FROM fitness_supplements WHERE user_id = $1 ORDER BY created_at, id`,
      [userId],
    ),
    query<Day>(`SELECT ${dayColumns} FROM fitness_days WHERE user_id = $1 ORDER BY date`, [userId]),
    readGoals(userId),
    readConsent(userId),
    readSettings(userId),
    query<Race>(`SELECT ${raceColumns} FROM fitness_races WHERE user_id = $1 ORDER BY date, created_at, id`, [userId]),
    query<LiftGoal>(`SELECT ${liftGoalColumns} FROM fitness_lift_goals WHERE user_id = $1 ORDER BY created_at, id`, [
      userId,
    ]),
    query<EarlierGoals>(`SELECT ${earlierGoalColumns} FROM fitness_earlier_goals WHERE user_id = $1 ORDER BY until`, [
      userId,
    ]),
    query<Meal>(`SELECT ${mealColumns} FROM fitness_meals WHERE user_id = $1 ORDER BY date, created_at, id`, [userId]),
    readMaintenance(userId),
  ]);
  return {
    routines: routines.rows,
    workouts: workouts.rows,
    runs: runs.rows,
    supplements: supplements.rows,
    days: days.rows,
    goals,
    earlierGoals: earlierGoals.rows,
    healthConsent,
    settings,
    races: races.rows,
    liftGoals: liftGoals.rows,
    meals: meals.rows,
    maintenance,
  };
}

/**
 * What the days in a row and the next routine are worked out from (lib/fitness-home.ts):
 * all of the log, but of the workouts only when each was, from which routine, and whether
 * something was done in it, which a set done says. The sets of years are too much to read
 * for a line on home.
 */
export async function readFitnessDays(userId: string): Promise<DayData & Pick<FitnessData, "routines">> {
  const [routines, workouts, runs, supplements, days, goals, healthConsent, settings, earlierGoals] = await Promise.all(
    [
      query<Routine>(`SELECT ${routineColumns} FROM fitness_routines WHERE user_id = $1 ORDER BY created_at, id`, [
        userId,
      ]),
      query<Workout & { trained: boolean }>(
        // As lib/fitness-types.ts, counts.
        `SELECT id, date::text AS date, name, routine_id AS "routineId", '' AS notes,
           created_at AS "createdAt", updated_at AS "updatedAt", jsonb_path_exists(exercises,
             '$[*].sets[*] ? (@.done == true && (@.reps > 0 || @.seconds > 0))') AS trained
         FROM fitness_workouts WHERE user_id = $1 ORDER BY date DESC, created_at DESC, id`,
        [userId],
      ),
      query<Run>(`SELECT ${runColumns} FROM fitness_runs WHERE user_id = $1 ORDER BY date DESC, created_at DESC, id`, [
        userId,
      ]),
      query<Supplement>(
        `SELECT ${supplementColumns} FROM fitness_supplements WHERE user_id = $1 ORDER BY created_at, id`,
        [userId],
      ),
      query<Day>(`SELECT ${dayColumns} FROM fitness_days WHERE user_id = $1 ORDER BY date`, [userId]),
      readGoals(userId),
      readConsent(userId),
      readSettings(userId),
      query<EarlierGoals>(`SELECT ${earlierGoalColumns} FROM fitness_earlier_goals WHERE user_id = $1 ORDER BY until`, [
        userId,
      ]),
    ],
  );
  const done: WorkoutExercise = { id: "", name: "", sets: [{ reps: 1, weightKg: null, done: true }] };
  return {
    routines: routines.rows,
    workouts: workouts.rows.map(({ trained, ...workout }) => ({ ...workout, exercises: trained ? [done] : [] })),
    runs: runs.rows,
    supplements: supplements.rows,
    days: days.rows,
    goals,
    earlierGoals: earlierGoals.rows,
    healthConsent,
    settings,
  };
}

/** One kind of the user's own rows: its table and columns (constants, never from a request) and its 404. */
type Owned = { table: string; columns: string; notFound: () => HttpError };

const routines: Owned = {
  table: "fitness_routines",
  columns: routineColumns,
  notFound: () => new HttpError("Routine not found.", 404),
};
const workouts: Owned = {
  table: "fitness_workouts",
  columns: workoutColumns,
  notFound: () => new HttpError("Workout not found.", 404),
};
const runs: Owned = {
  table: "fitness_runs",
  columns: runColumns,
  notFound: () => new HttpError("Run not found.", 404),
};
const supplements: Owned = {
  table: "fitness_supplements",
  columns: supplementColumns,
  notFound: () => new HttpError("Supplement not found.", 404),
};

const races: Owned = {
  table: "fitness_races",
  columns: raceColumns,
  notFound: () => new HttpError("Race not found.", 404),
};
const meals: Owned = {
  table: "fitness_meals",
  columns: mealColumns,
  notFound: () => new HttpError("Meal not found.", 404),
};
const liftGoals: Owned = {
  table: "fitness_lift_goals",
  columns: liftGoalColumns,
  notFound: () => new HttpError("Goal not found.", 404),
};

/** One of the user's rows of `kind`; a 404 for anyone else's, or an id nobody has. */
async function readOwned<T extends QueryResultRow>(kind: Owned, userId: string, id: string): Promise<T> {
  if (!isUuid(id)) throw kind.notFound();
  const { rows } = await query<T>(`SELECT ${kind.columns} FROM ${kind.table} WHERE id = $1 AND user_id = $2`, [
    id,
    userId,
  ]);
  if (!rows[0]) throw kind.notFound();
  return rows[0];
}

/**
 * Sets the fields of `patch` that `fields` maps to a column, and updated_at,
 * and answers with the row; a 404 for anyone else's.
 */
async function updateOwned<T extends QueryResultRow>(
  kind: Owned,
  userId: string,
  id: string,
  patch: Record<string, unknown>,
  fields: Record<string, string>,
): Promise<T> {
  if (!isUuid(id)) throw kind.notFound();
  const changed = Object.entries(patch).filter(([key, value]) => value !== undefined && key in fields);
  const sets = changed.map(([key], i) => `${fields[key]} = $${i + 3}`);
  sets.push("updated_at = now()");
  const values = changed.map(([key, value]) => (fields[key] === "exercises" ? JSON.stringify(value) : value));
  const { rowCount } = await query(`UPDATE ${kind.table} SET ${sets.join(", ")} WHERE id = $1 AND user_id = $2`, [
    id,
    userId,
    ...values,
  ]);
  if (!rowCount) throw kind.notFound();
  return readOwned<T>(kind, userId, id);
}

/** Deletes one of the user's rows of `kind`; a 404 for anyone else's. */
async function deleteOwned(kind: Owned, userId: string, id: string): Promise<null> {
  if (!isUuid(id)) throw kind.notFound();
  const { rowCount } = await query(`DELETE FROM ${kind.table} WHERE id = $1 AND user_id = $2`, [id, userId]);
  if (!rowCount) throw kind.notFound();
  return null;
}

/** Whether one of the user's rows of `kind` has this id. */
const owns = async (kind: Owned, userId: string, id: string): Promise<boolean> =>
  !!(await query(`SELECT 1 FROM ${kind.table} WHERE id = $1 AND user_id = $2`, [id, userId])).rowCount;

/** At most `limit` of the user's rows of `kind`, but for the one being added again. */
async function underLimit(
  db: PoolClient,
  kind: Owned,
  userId: string,
  id: string,
  limit: number,
  what: string,
  /** Of this day's only. */
  date: string | null = null,
) {
  const { rows } = await db.query<{ count: number }>(
    `SELECT count(*)::int AS count FROM ${kind.table} WHERE user_id = $1 AND id <> $2${date ? " AND date = $3" : ""}`,
    date ? [userId, id, date] : [userId, id],
  );
  if (rows[0].count >= limit) throw new HttpError(`You can keep up to ${limit} ${what}.`, 409);
}

/** A create sent twice is answered with what is there; someone else's id is refused. */
const alreadyTaken = (what: string) => (error: unknown) => {
  throw error instanceof HttpError ? new HttpError(`Could not save the ${what}. Try again.`, 409) : error;
};

// --- Routines ---------------------------------------------------------------------

export async function createRoutine(userId: string, input: z.output<typeof routineCreate>): Promise<Routine> {
  const id = input.id ?? randomUUID();
  await query(
    `INSERT INTO fitness_routines (id, user_id, name, exercises, notes) VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (id) DO NOTHING`,
    [id, userId, input.name, JSON.stringify(input.exercises), input.notes],
  );
  return readOwned<Routine>(routines, userId, id).catch(alreadyTaken("routine"));
}

export function updateRoutine(userId: string, id: string, patch: z.output<typeof routinePatch>): Promise<Routine> {
  return updateOwned<Routine>(routines, userId, id, patch, { name: "name", exercises: "exercises", notes: "notes" });
}

/** Deletes a routine; the workouts started from it stay, from no routine. */
export function deleteRoutine(userId: string, id: string): Promise<null> {
  return deleteOwned(routines, userId, id);
}

// --- Workouts ---------------------------------------------------------------------

/** Adds a workout; a routine that isn't the user's (or is gone) is left off it. */
export async function createWorkout(userId: string, input: z.output<typeof workoutCreate>): Promise<Workout> {
  const id = input.id ?? randomUUID();
  await query(
    `INSERT INTO fitness_workouts (id, user_id, date, name, routine_id, exercises, notes, duration_s)
     VALUES ($1, $2, $3, $4, (SELECT r.id FROM fitness_routines r WHERE r.id = $5 AND r.user_id = $2), $6, $7, $8)
     ON CONFLICT (id) DO NOTHING`,
    [
      id,
      userId,
      input.date,
      input.name,
      input.routineId,
      JSON.stringify(input.exercises),
      input.notes,
      input.durationS,
    ],
  );
  return readOwned<Workout>(workouts, userId, id).catch(alreadyTaken("workout"));
}

export function updateWorkout(userId: string, id: string, patch: z.output<typeof workoutPatch>): Promise<Workout> {
  const fields = { date: "date", name: "name", exercises: "exercises", notes: "notes", durationS: "duration_s" };
  return updateOwned<Workout>(workouts, userId, id, patch, fields);
}

export function deleteWorkout(userId: string, id: string): Promise<null> {
  return deleteOwned(workouts, userId, id);
}

// --- Exercises ----------------------------------------------------------------------

/**
 * Changes an exercise wherever the user wrote it, in workouts and routines (they
 * are matched by name, there is no list of them): its name, so its history and
 * records stay with it, and how it is counted. An exercise that already has the
 * new name joins it: asking first is the app's. Nothing is left to do when it
 * is sent twice. The goals for it follow.
 */
export async function updateExercise(userId: string, change: z.output<typeof exerciseChange>): Promise<null> {
  const names = [foldName(change.from), foldName(change.to)];
  return transaction(async (db) => {
    for (const { table } of [workouts, routines]) {
      const { rows } = await db.query<{ id: string; exercises: { name: string }[] }>(
        `SELECT id, exercises FROM ${table} WHERE user_id = $1 ORDER BY id FOR UPDATE`,
        [userId],
      );
      const changed = rows
        .filter((row) => row.exercises.some((exercise) => names.includes(foldName(exercise.name))))
        .map((row) => ({ id: row.id, exercises: JSON.stringify(changeExercise(row.exercises, change)) }));
      if (changed.length)
        await db.query(
          `UPDATE ${table} t SET exercises = c.exercises::jsonb, updated_at = now()
           FROM unnest($2::uuid[], $3::text[]) AS c (id, exercises) WHERE t.id = c.id AND t.user_id = $1`,
          [userId, changed.map((row) => row.id), changed.map((row) => row.exercises)],
        );
    }
    const { rows: goals } = await db.query<{ id: string; exercise: string }>(
      "SELECT id, exercise FROM fitness_lift_goals WHERE user_id = $1 ORDER BY id FOR UPDATE",
      [userId],
    );
    const renamed = goals.filter((goal) => names.includes(foldName(goal.exercise))).map((goal) => goal.id);
    if (renamed.length)
      await db.query(
        "UPDATE fitness_lift_goals SET exercise = $3, updated_at = now() WHERE user_id = $1 AND id = ANY ($2::uuid[])",
        [userId, renamed, change.to],
      );
    return null;
  });
}

// --- Runs ---------------------------------------------------------------------------

/** Adds a run; a race that isn't the user's (or is gone) is left off it. */
export async function createRun(userId: string, input: z.output<typeof runCreate>): Promise<Run> {
  const id = input.id ?? randomUUID();
  await query(
    `INSERT INTO fitness_runs (id, user_id, date, distance_m, duration_s, notes, kind, name, goal_pace_s, race_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, (SELECT r.id FROM fitness_races r WHERE r.id = $10 AND r.user_id = $2))
     ON CONFLICT (id) DO NOTHING`,
    [
      id,
      userId,
      input.date,
      input.distanceM,
      input.durationS,
      input.notes,
      input.kind,
      input.name,
      input.goalPaceS,
      input.raceId,
    ],
  );
  return readOwned<Run>(runs, userId, id).catch(alreadyTaken("run"));
}

export async function updateRun(userId: string, id: string, patch: z.output<typeof runPatch>): Promise<Run> {
  const fields = {
    date: "date",
    distanceM: "distance_m",
    durationS: "duration_s",
    notes: "notes",
    kind: "kind",
    name: "name",
    goalPaceS: "goal_pace_s",
    raceId: "race_id",
  };
  // As in createRun: a race that isn't theirs is no race.
  const raceId = patch.raceId && (await owns(races, userId, patch.raceId)) ? patch.raceId : null;
  return updateOwned<Run>(runs, userId, id, patch.raceId === undefined ? patch : { ...patch, raceId }, fields);
}

export function deleteRun(userId: string, id: string): Promise<null> {
  return deleteOwned(runs, userId, id);
}

// --- Races --------------------------------------------------------------------------

/** Plans a race, up to fitnessLimits.races; one sent twice is answered as it is. */
export async function createRace(userId: string, input: z.output<typeof raceCreate>): Promise<Race> {
  const id = input.id ?? randomUUID();
  await transaction(async (db) => {
    // One request at a time per user, so the limit holds.
    await lockUser(db, userId, false);
    await underLimit(db, races, userId, id, fitnessLimits.races, "races");
    await db.query(
      `INSERT INTO fitness_races (id, user_id, date, name, kind, distance_m, goal_s, notes)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) ON CONFLICT (id) DO NOTHING`,
      [id, userId, input.date, input.name, input.kind, input.distanceM, input.goalS, input.notes],
    );
  });
  return readOwned<Race>(races, userId, id).catch(alreadyTaken("race"));
}

export function updateRace(userId: string, id: string, patch: z.output<typeof racePatch>): Promise<Race> {
  const fields = {
    date: "date",
    name: "name",
    kind: "kind",
    distanceM: "distance_m",
    goalS: "goal_s",
    notes: "notes",
  };
  return updateOwned<Race>(races, userId, id, patch, fields);
}

/** Deletes a planned race; the run that was its result stays. */
export function deleteRace(userId: string, id: string): Promise<null> {
  return deleteOwned(races, userId, id);
}

// --- Goals for lifts ---------------------------------------------------------------

/** Adds a goal for an exercise, up to fitnessLimits.liftGoals; one sent twice is answered as it is. */
export async function createLiftGoal(userId: string, input: z.output<typeof liftGoalCreate>): Promise<LiftGoal> {
  const id = input.id ?? randomUUID();
  await transaction(async (db) => {
    await lockUser(db, userId, false);
    await underLimit(db, liftGoals, userId, id, fitnessLimits.liftGoals, "goals");
    await db.query(
      `INSERT INTO fitness_lift_goals (id, user_id, exercise, measure, target, reps, by_date)
       VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT (id) DO NOTHING`,
      [id, userId, input.exercise, input.measure, input.target, input.reps, input.byDate],
    );
  });
  return readOwned<LiftGoal>(liftGoals, userId, id).catch(alreadyTaken("goal"));
}

export function updateLiftGoal(userId: string, id: string, patch: z.output<typeof liftGoalPatch>): Promise<LiftGoal> {
  const fields = { exercise: "exercise", measure: "measure", target: "target", reps: "reps", byDate: "by_date" };
  return updateOwned<LiftGoal>(liftGoals, userId, id, patch, fields);
}

export function deleteLiftGoal(userId: string, id: string): Promise<null> {
  return deleteOwned(liftGoals, userId, id);
}

// --- Meals --------------------------------------------------------------------------

/** Adds a meal to a day, up to fitnessLimits.meals on each; one sent twice is answered as it is. */
export async function createMeal(userId: string, input: z.output<typeof mealCreate>): Promise<Meal> {
  const id = input.id ?? randomUUID();
  await transaction(async (db) => {
    await lockUser(db, userId, false);
    await underLimit(db, meals, userId, id, fitnessLimits.meals, "meals in a day", input.date);
    await db.query(
      `INSERT INTO fitness_meals (id, user_id, date, title, kcal) VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (id) DO NOTHING`,
      [id, userId, input.date, input.title, input.kcal],
    );
  });
  return readOwned<Meal>(meals, userId, id).catch(alreadyTaken("meal"));
}

export function updateMeal(userId: string, id: string, patch: z.output<typeof mealPatch>): Promise<Meal> {
  return updateOwned<Meal>(meals, userId, id, patch, { title: "title", kcal: "kcal" });
}

export function deleteMeal(userId: string, id: string): Promise<null> {
  return deleteOwned(meals, userId, id);
}

// --- Health data -------------------------------------------------------------------

/**
 * The user's row, locked, so one change at a time per user; with `health`, a 403
 * unless they allowed their health data to be kept.
 */
async function lockUser(db: PoolClient, userId: string, health: boolean): Promise<void> {
  const { rows } = await db.query<{ allowed: boolean }>(
    "SELECT health_consent_at IS NOT NULL AS allowed FROM users WHERE id = $1 FOR UPDATE",
    [userId],
  );
  if (health && !rows[0]?.allowed)
    throw new HttpError("Allow body weight and supplements to be kept first, in Diet.", 403);
}

/** `query`, in a transaction. */
const queryIn =
  (db: PoolClient): typeof query =>
  (text, params) =>
    db.query(text, params);

const readConsent = async (userId: string, ask = query): Promise<boolean> =>
  (
    await ask<{ allowed: boolean }>("SELECT health_consent_at IS NOT NULL AS allowed FROM users WHERE id = $1", [
      userId,
    ])
  ).rows[0]?.allowed ?? false;

/** What the user's days and weeks are measured by now (lib/fitness-goals.ts, targetsNow). */
const readTargets = async (db: PoolClient, userId: string) => ({
  goals: await readGoals(userId, queryIn(db)),
  settings: await readSettings(userId, queryIn(db)),
  healthConsent: await readConsent(userId, queryIn(db)),
});

/**
 * Makes a change that may measure the days and weeks by something else, and then
 * keeps what those before today were measured by. For a transaction with the user locked.
 */
async function keepingGoals<T>(db: PoolClient, userId: string, change: () => Promise<T>): Promise<T> {
  const before = await readTargets(db, userId);
  const answer = await change();
  const { rows } = await db.query<{ since: string | null }>(
    `SELECT least((SELECT min(date) FROM fitness_days WHERE user_id = $1), (SELECT min(date) FROM fitness_workouts
       WHERE user_id = $1), (SELECT min(date) FROM fitness_runs WHERE user_id = $1))::text AS since`,
    [userId],
  );
  const kept = goalsToKeep({ ...before, earlierGoals: [] }, await readTargets(db, userId), {
    today: localParts(new Date()).date,
    since: rows[0].since,
  });
  if (kept)
    // The first change of a day keeps them: another the same day finds its row there.
    await db.query(
      `INSERT INTO fitness_earlier_goals (user_id, until, steps, water_ml, workouts_week, cards)
       VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT DO NOTHING`,
      [userId, kept.until, kept.steps, kept.waterMl, kept.workoutsWeek, kept.cards],
    );
  return answer;
}

const maintenanceColumns = `sex, birth_year AS "birthYear", height_cm AS "heightCm", activity`;

const readMaintenance = async (userId: string): Promise<Maintenance | null> =>
  (await query<Maintenance>(`SELECT ${maintenanceColumns} FROM fitness_maintenance WHERE user_id = $1`, [userId]))
    .rows[0] ?? null;

/** Keeps what the daily maintenance is worked out from, once health data may be; null deletes it. Answers with it. */
export async function setMaintenance(
  userId: string,
  { maintenance }: z.output<typeof maintenanceInput>,
): Promise<Maintenance | null> {
  return transaction(async (db) => {
    await lockUser(db, userId, maintenance !== null);
    if (!maintenance) {
      await db.query("DELETE FROM fitness_maintenance WHERE user_id = $1", [userId]);
      return null;
    }
    const { sex, birthYear, heightCm, activity } = maintenance;
    const { rows } = await db.query<Maintenance>(
      `INSERT INTO fitness_maintenance (user_id, sex, birth_year, height_cm, activity) VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (user_id) DO UPDATE SET sex = EXCLUDED.sex, birth_year = EXCLUDED.birth_year,
         height_cm = EXCLUDED.height_cm, activity = EXCLUDED.activity, updated_at = now()
       RETURNING ${maintenanceColumns}`,
      [userId, sex, birthYear, heightCm, activity],
    );
    return rows[0];
  });
}

/**
 * Records that the user allows their body weight, supplements and what their maintenance is
 * worked out from to be kept, or no longer does, which deletes them.
 */
export async function setHealthConsent(userId: string, allowed: boolean): Promise<{ allowed: boolean }> {
  return transaction(async (db) => {
    await lockUser(db, userId, false);
    if (allowed)
      return keepingGoals(db, userId, async () => {
        await db.query("UPDATE users SET health_consent_at = coalesce(health_consent_at, now()) WHERE id = $1", [
          userId,
        ]);
        return { allowed };
      });
    await db.query("UPDATE users SET health_consent_at = NULL WHERE id = $1", [userId]);
    await db.query("DELETE FROM fitness_supplements WHERE user_id = $1", [userId]);
    await db.query("DELETE FROM fitness_maintenance WHERE user_id = $1", [userId]);
    await db.query("UPDATE fitness_goals SET weight_kg = NULL, weight_start_kg = NULL WHERE user_id = $1", [userId]);
    // Nothing is left to say they were met: they count for no day any more.
    await db.query(
      `UPDATE fitness_earlier_goals SET cards = array_remove(array_remove(cards, 'weight'), 'supplements')
       WHERE user_id = $1`,
      [userId],
    );
    // A day with nothing else logged has no row.
    await db.query("DELETE FROM fitness_days WHERE user_id = $1 AND steps IS NULL AND water_ml = 0", [userId]);
    await db.query("UPDATE fitness_days SET weight_kg = NULL, supplements_taken = '{}' WHERE user_id = $1", [userId]);
    return { allowed };
  });
}

// --- Supplements -------------------------------------------------------------------

/** Adds a supplement, up to fitnessLimits.supplements; one sent twice is answered as it is. */
export async function createSupplement(userId: string, input: z.output<typeof supplementCreate>): Promise<Supplement> {
  const id = input.id ?? randomUUID();
  return transaction(async (db) => {
    // One request at a time per user, so the limit holds.
    await lockUser(db, userId, true);
    const { rows: counted } = await db.query<{ count: number }>(
      "SELECT count(*)::int AS count FROM fitness_supplements WHERE user_id = $1 AND id <> $2",
      [userId, id],
    );
    if (counted[0].count >= fitnessLimits.supplements)
      throw new HttpError(`You can keep up to ${fitnessLimits.supplements} supplements.`, 409);
    await db.query(
      `INSERT INTO fitness_supplements (id, user_id, name) VALUES ($1, $2, $3) ON CONFLICT (id) DO NOTHING`,
      [id, userId, input.name],
    );
    const { rows } = await db.query<Supplement>(
      `SELECT ${supplementColumns} FROM fitness_supplements WHERE id = $1 AND user_id = $2`,
      [id, userId],
    );
    if (!rows[0]) throw new HttpError("Could not save the supplement. Try again.", 409);
    return rows[0];
  });
}

/** Deletes a supplement; the days it was taken on forget it. */
export function deleteSupplement(userId: string, id: string): Promise<null> {
  return deleteOwned(supplements, userId, id);
}

// --- Settings --------------------------------------------------------------------------

const settingsColumns = `hidden_cards AS "hiddenCards", rest_seconds AS "restSeconds", rest_sound AS "restSound",
  to_char(evening_at, 'HH24:MI') AS "eveningAt", train_days AS "trainDays", to_char(train_at, 'HH24:MI') AS "trainAt",
  recap`;

async function readSettings(userId: string, ask = query): Promise<FitnessSettings> {
  const { rows } = await ask<FitnessSettings>(`SELECT ${settingsColumns} FROM fitness_settings WHERE user_id = $1`, [
    userId,
  ]);
  return rows[0] ?? defaultSettings;
}

/** Changes the settings given, and answers with all of them. */
export async function updateSettings(
  userId: string,
  patch: z.output<typeof fitnessSettingsPatch>,
): Promise<FitnessSettings> {
  return transaction(async (db) => {
    // One change at a time per user, so two don't undo each other.
    await lockUser(db, userId, false);
    const changed = Object.fromEntries(Object.entries(patch).filter(([, value]) => value !== undefined));
    const settings: FitnessSettings = { ...(await readSettings(userId, queryIn(db))), ...changed };
    return keepingGoals(db, userId, async () => {
      const { rows } = await db.query<FitnessSettings>(
        `INSERT INTO fitness_settings (user_id, hidden_cards, rest_seconds, rest_sound, evening_at, train_days, train_at, recap)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         ON CONFLICT (user_id) DO UPDATE SET hidden_cards = EXCLUDED.hidden_cards, rest_seconds = EXCLUDED.rest_seconds,
           rest_sound = EXCLUDED.rest_sound, evening_at = EXCLUDED.evening_at, train_days = EXCLUDED.train_days,
           train_at = EXCLUDED.train_at, recap = EXCLUDED.recap, updated_at = now()
         RETURNING ${settingsColumns}`,
        [
          userId,
          settings.hiddenCards,
          settings.restSeconds,
          settings.restSound,
          settings.eveningAt,
          settings.trainDays,
          settings.trainAt,
          settings.recap,
        ],
      );
      return rows[0];
    });
  });
}

// --- Days and goals -------------------------------------------------------------------

async function readDay(db: PoolClient, userId: string, date: string): Promise<Day> {
  const { rows } = await db.query<Day>(`SELECT ${dayColumns} FROM fitness_days WHERE user_id = $1 AND date = $2`, [
    userId,
    date,
  ]);
  return rows[0] ?? emptyDay(date);
}

/**
 * Changes the fields given of a day of the log (a Lisbon date), and answers
 * with the day. A day with nothing logged any more has no row.
 */
export async function updateDay(userId: string, date: string, patch: z.output<typeof dayPatch>): Promise<Day> {
  if (!isDate(date)) throw new HttpError("Enter a date as dd/mm/yyyy.", 404);
  return transaction(async (db) => {
    // One change at a time per user, so two changes to a day don't undo each other.
    await lockUser(db, userId, patch.weightKg != null || !!patch.taken?.length);
    const day = { ...(await readDay(db, userId, date)) };
    if (patch.steps !== undefined) day.steps = patch.steps;
    if (patch.waterMl !== undefined) day.waterMl = patch.waterMl;
    if (patch.weightKg !== undefined) day.weightKg = patch.weightKg;
    if (patch.taken !== undefined) day.taken = patch.taken;
    if (isEmptyDay(day)) {
      await db.query("DELETE FROM fitness_days WHERE user_id = $1 AND date = $2", [userId, date]);
      return day;
    }
    await db.query(
      `INSERT INTO fitness_days (user_id, date, steps, water_ml, weight_kg, supplements_taken)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (user_id, date) DO UPDATE SET steps = EXCLUDED.steps, water_ml = EXCLUDED.water_ml,
         weight_kg = EXCLUDED.weight_kg, supplements_taken = EXCLUDED.supplements_taken`,
      [userId, date, day.steps, day.waterMl, day.weightKg, day.taken],
    );
    return readDay(db, userId, date);
  });
}

const goalColumns = `water_ml AS "waterMl", steps, weight_kg::float8 AS "weightKg",
  weight_start_kg::float8 AS "weightStartKg", workouts_week AS "workoutsWeek", run_week_m AS "runWeekM",
  run_pace_s AS "runPaceS"`;

async function readGoals(userId: string, ask = query): Promise<Goals> {
  const { rows } = await ask<Goals>(`SELECT ${goalColumns} FROM fitness_goals WHERE user_id = $1`, [userId]);
  return rows[0] ?? defaultGoals;
}

/** Changes the goals given, and answers with all of them. */
export async function updateGoals(userId: string, patch: z.output<typeof goalsPatch>): Promise<Goals> {
  return transaction(async (db) => {
    // One change at a time per user, so two don't undo each other; the body weight's only once allowed.
    await lockUser(db, userId, patch.weightKg != null || patch.weightStartKg != null);
    const changed = Object.fromEntries(Object.entries(patch).filter(([, value]) => value !== undefined));
    const goals: Goals = { ...(await readGoals(userId, queryIn(db))), ...changed };
    // Without a goal weight there is no reason to keep what it was measured from.
    if (patch.weightKg === null) goals.weightStartKg = null;
    return keepingGoals(db, userId, async () => {
      const { rows } = await db.query<Goals>(
        `INSERT INTO fitness_goals (user_id, water_ml, steps, weight_kg, weight_start_kg, workouts_week, run_week_m, run_pace_s)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         ON CONFLICT (user_id) DO UPDATE SET water_ml = EXCLUDED.water_ml, steps = EXCLUDED.steps,
           weight_kg = EXCLUDED.weight_kg, weight_start_kg = EXCLUDED.weight_start_kg,
           workouts_week = EXCLUDED.workouts_week, run_week_m = EXCLUDED.run_week_m, run_pace_s = EXCLUDED.run_pace_s
         RETURNING ${goalColumns}`,
        [
          userId,
          goals.waterMl,
          goals.steps,
          goals.weightKg,
          goals.weightStartKg,
          goals.workoutsWeek,
          goals.runWeekM,
          goals.runPaceS,
        ],
      );
      return rows[0];
    });
  });
}
