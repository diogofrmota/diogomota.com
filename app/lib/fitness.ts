import "server-only";
import { query, transaction } from "./db";
import { randomUUID } from "node:crypto";
import type { PoolClient, QueryResultRow } from "pg";
import type { z } from "zod";
import {
  changeExercise,
  defaultGoals,
  defaultSettings,
  emptyDay,
  fitnessLimits,
  foldName,
  isEmptyDay,
  type Day,
  type FitnessData,
  type FitnessSettings,
  type Goals,
  type Routine,
  type Run,
  type Supplement,
  type Workout,
} from "./fitness-types";
import { HttpError } from "./http";
import {
  isDate,
  isUuid,
  type dayPatch,
  type exerciseChange,
  type fitnessSettingsPatch,
  type goalsPatch,
  type routineCreate,
  type routinePatch,
  type runCreate,
  type runPatch,
  type supplementCreate,
  type workoutCreate,
  type workoutPatch,
} from "./schemas";

// The Fitness app's data: each user's own routines, workouts, runs,
// supplements, daily log, goals and settings. Nobody else sees them, so every query is
// by the user's id, and another user's routine, workout, run or supplement
// answers 404 as one that doesn't exist. Clients may choose the ids of what
// they create, so they can keep working with it before the response arrives,
// offline too; creating it again with the same id (a change sent twice)
// answers with what is there.

const routineColumns = `id, name, exercises, notes, created_at AS "createdAt", updated_at AS "updatedAt"`;
const workoutColumns = `id, date::text AS date, name, routine_id AS "routineId", exercises, notes,
  created_at AS "createdAt", updated_at AS "updatedAt"`;
const runColumns = `id, date::text AS date, distance_m AS "distanceM", duration_s AS "durationS", notes,
  created_at AS "createdAt", updated_at AS "updatedAt"`;
// A supplement's dose (fitness_supplements.dose) is no longer asked for or shown: new ones get its default, ''.
const supplementColumns = `id, name, created_at AS "createdAt"`;
// Steps are no longer asked for or shown: those logged before are kept, and in Download my data.
const dayColumns = `date::text AS date, steps, water_ml AS "waterMl", weight_kg::float8 AS "weightKg",
  supplements_taken AS taken`;

/** Everything the app shows (GET /api/fitness), in the order of FitnessData. */
export async function readFitness(userId: string): Promise<FitnessData> {
  const [routines, workouts, runs, supplements, days, goals, healthConsent, settings] = await Promise.all([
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
    query<{ allowed: boolean }>(`SELECT health_consent_at IS NOT NULL AS allowed FROM users WHERE id = $1`, [userId]),
    readSettings(userId),
  ]);
  return {
    routines: routines.rows,
    workouts: workouts.rows,
    runs: runs.rows,
    supplements: supplements.rows,
    days: days.rows,
    goals,
    healthConsent: healthConsent.rows[0]?.allowed ?? false,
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
    `INSERT INTO fitness_workouts (id, user_id, date, name, routine_id, exercises, notes)
     VALUES ($1, $2, $3, $4, (SELECT r.id FROM fitness_routines r WHERE r.id = $5 AND r.user_id = $2), $6, $7)
     ON CONFLICT (id) DO NOTHING`,
    [id, userId, input.date, input.name, input.routineId, JSON.stringify(input.exercises), input.notes],
  );
  return readOwned<Workout>(workouts, userId, id).catch(alreadyTaken("workout"));
}

export function updateWorkout(userId: string, id: string, patch: z.output<typeof workoutPatch>): Promise<Workout> {
  const fields = { date: "date", name: "name", exercises: "exercises", notes: "notes" };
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
 * is sent twice.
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
    return null;
  });
}

// --- Runs ---------------------------------------------------------------------------

export async function createRun(userId: string, input: z.output<typeof runCreate>): Promise<Run> {
  const id = input.id ?? randomUUID();
  await query(
    `INSERT INTO fitness_runs (id, user_id, date, distance_m, duration_s, notes) VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (id) DO NOTHING`,
    [id, userId, input.date, input.distanceM, input.durationS, input.notes],
  );
  return readOwned<Run>(runs, userId, id).catch(alreadyTaken("run"));
}

export function updateRun(userId: string, id: string, patch: z.output<typeof runPatch>): Promise<Run> {
  const fields = { date: "date", distanceM: "distance_m", durationS: "duration_s", notes: "notes" };
  return updateOwned<Run>(runs, userId, id, patch, fields);
}

export function deleteRun(userId: string, id: string): Promise<null> {
  return deleteOwned(runs, userId, id);
}

// --- Health data -------------------------------------------------------------------

/**
 * The user's row, locked, so one change at a time per user; with `health`, a 403
 * unless they allowed their body weight and supplements to be kept.
 */
async function lockUser(db: PoolClient, userId: string, health: boolean): Promise<void> {
  const { rows } = await db.query<{ allowed: boolean }>(
    "SELECT health_consent_at IS NOT NULL AS allowed FROM users WHERE id = $1 FOR UPDATE",
    [userId],
  );
  if (health && !rows[0]?.allowed)
    throw new HttpError("Allow body weight and supplements to be kept first, on Today.", 403);
}

/** Records that the user allows their body weight and supplements to be kept, or no longer does, which deletes them. */
export async function setHealthConsent(userId: string, allowed: boolean): Promise<{ allowed: boolean }> {
  return transaction(async (db) => {
    await lockUser(db, userId, false);
    if (allowed) {
      await db.query("UPDATE users SET health_consent_at = coalesce(health_consent_at, now()) WHERE id = $1", [userId]);
      return { allowed };
    }
    await db.query("UPDATE users SET health_consent_at = NULL WHERE id = $1", [userId]);
    await db.query("DELETE FROM fitness_supplements WHERE user_id = $1", [userId]);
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

const settingsColumns = `hidden_cards AS "hiddenCards", rest_seconds AS "restSeconds", rest_sound AS "restSound"`;

async function readSettings(userId: string): Promise<FitnessSettings> {
  const { rows } = await query<FitnessSettings>(`SELECT ${settingsColumns} FROM fitness_settings WHERE user_id = $1`, [
    userId,
  ]);
  return rows[0] ?? defaultSettings;
}

export async function updateSettings(
  userId: string,
  patch: z.output<typeof fitnessSettingsPatch>,
): Promise<FitnessSettings> {
  const { hiddenCards, restSeconds, restSound } = defaultSettings;
  const { rows } = await query<FitnessSettings>(
    `INSERT INTO fitness_settings (user_id, hidden_cards, rest_seconds, rest_sound)
     VALUES ($1, coalesce($2::text[], $5::text[]), coalesce($3::int, $6::int), coalesce($4::boolean, $7::boolean))
     ON CONFLICT (user_id) DO UPDATE SET hidden_cards = coalesce($2::text[], fitness_settings.hidden_cards),
       rest_seconds = coalesce($3::int, fitness_settings.rest_seconds),
       rest_sound = coalesce($4::boolean, fitness_settings.rest_sound)
     RETURNING ${settingsColumns}`,
    [
      userId,
      patch.hiddenCards ?? null,
      patch.restSeconds ?? null,
      patch.restSound ?? null,
      hiddenCards,
      restSeconds,
      restSound,
    ],
  );
  return rows[0];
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

async function readGoals(userId: string): Promise<Goals> {
  const { rows } = await query<Goals>(`SELECT water_ml AS "waterMl", steps FROM fitness_goals WHERE user_id = $1`, [
    userId,
  ]);
  return rows[0] ?? defaultGoals;
}

export async function updateGoals(userId: string, patch: z.output<typeof goalsPatch>): Promise<Goals> {
  const { rows } = await query<Goals>(
    // Typed: in coalesce(), parameters alone would be text.
    `INSERT INTO fitness_goals (user_id, water_ml, steps)
     VALUES ($1, coalesce($2::int, $4::int), coalesce($3::int, $5::int))
     ON CONFLICT (user_id) DO UPDATE SET water_ml = coalesce($2::int, fitness_goals.water_ml),
       steps = coalesce($3::int, fitness_goals.steps)
     RETURNING water_ml AS "waterMl", steps`,
    [userId, patch.waterMl ?? null, patch.steps ?? null, defaultGoals.waterMl, defaultGoals.steps],
  );
  return rows[0];
}
