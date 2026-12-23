import { randomUUID } from "node:crypto";
import { afterAll, expect, it } from "vitest";
import { homeBadges } from "../lib/badges";
import { getPool } from "../lib/db";
import {
  createRoutine,
  createSupplement,
  createWorkout,
  readFitness,
  setHealthConsent,
  updateDay,
  updateExercise,
  updateSettings,
} from "../lib/fitness";
import { assertTestIsolation } from "../e2e/isolation";

// What Fitness does in the database: an exercise renamed everywhere it is
// written, and only for its user, and how the app is set up.

assertTestIsolation();
afterAll(() => getPool().end());

async function user(): Promise<string> {
  const id = randomUUID();
  await getPool().query("INSERT INTO users (id, username, email, name) VALUES ($1, $2, $3, 'Ana')", [
    id,
    `test_${id.replaceAll("-", "").slice(0, 12)}`,
    `${id}@example.test`,
  ]);
  return id;
}

const set = (weightKg: number | null, reps: number) => ({ weightKg, reps, done: true });
const workout = (userId: string, name: string, date = "2026-12-01") =>
  createWorkout(userId, {
    date,
    name: "Push day",
    routineId: null,
    notes: "",
    exercises: [
      { id: randomUUID(), name, sets: [set(60, 8)] },
      { id: randomUUID(), name: "Dips", sets: [set(null, 12)] },
    ],
  });

it("an exercise renamed in every workout and routine, its sets kept, twice as once, and nobody else's", async () => {
  const [ana, rui] = [await user(), await user()];
  await workout(ana, "bench press");
  await workout(ana, "Flat bench", "2026-12-08");
  await createRoutine(ana, { name: "Push", notes: "", exercises: [{ name: "Bench Press", sets: 3, reps: 8 }] });
  await workout(rui, "Bench press");

  for (let sent = 0; sent < 2; sent++)
    await updateExercise(ana, { from: "Bench press", to: "Flat Bench", kind: "bodyweight" });
  const data = await readFitness(ana);
  expect(data.workouts.map((w) => w.exercises.map((e) => [e.name, e.kind]))).toEqual([
    [
      ["Flat Bench", "bodyweight"],
      ["Dips", undefined],
    ],
    [
      ["Flat Bench", "bodyweight"],
      ["Dips", undefined],
    ],
  ]);
  expect(data.workouts[0].exercises[0].sets).toEqual([set(60, 8)]);
  expect(data.routines[0].exercises).toEqual([{ name: "Flat Bench", sets: 3, reps: 8, kind: "bodyweight" }]);
  expect((await readFitness(rui)).workouts[0].exercises[0].name).toBe("Bench press");
});

it("the settings: what they start as, changed one at a time, each user's own", async () => {
  const [ana, rui] = [await user(), await user()];
  const start = { hiddenCards: [], restSeconds: 90, restSound: true };
  expect((await readFitness(ana)).settings).toEqual(start);
  expect(await updateSettings(ana, { hiddenCards: ["water"] })).toEqual({ ...start, hiddenCards: ["water"] });
  expect(await updateSettings(ana, { restSeconds: 0 })).toEqual({ ...start, hiddenCards: ["water"], restSeconds: 0 });
  expect(await updateSettings(ana, { hiddenCards: [], restSound: false })).toEqual({
    hiddenCards: [],
    restSeconds: 0,
    restSound: false,
  });
  expect((await readFitness(rui)).settings).toEqual(start);
  await getPool().query("DELETE FROM users WHERE id = $1", [ana]);
  expect((await getPool().query("SELECT 1 FROM fitness_settings")).rowCount).toBe(0);
});

it("supplements to take aren't counted on home once their card is hidden", async () => {
  const ana = await user();
  await setHealthConsent(ana, true);
  await createSupplement(ana, { name: "Creatine" });
  expect((await homeBadges(ana)).fitness).toBe(1);
  await updateSettings(ana, { hiddenCards: ["supplements"] });
  expect((await homeBadges(ana)).fitness).toBe(0);
});

it("steps logged before are kept through other changes to their day, and still read for Download my data", async () => {
  const ana = await user();
  await updateDay(ana, "2026-12-01", { steps: 5000 });
  await updateDay(ana, "2026-12-01", { waterMl: 500 });
  await updateDay(ana, "2026-12-01", { waterMl: 0 });
  expect((await readFitness(ana)).days).toEqual([expect.objectContaining({ date: "2026-12-01", steps: 5000 })]);
});
