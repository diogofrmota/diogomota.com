import { randomUUID } from "node:crypto";
import { afterAll, expect, it } from "vitest";
import { homeBadges } from "../lib/badges";
import { datePlus, localParts } from "../lib/calendar";
import { getPool } from "../lib/db";
import {
  createLiftGoal,
  createMeal,
  createRace,
  createRoutine,
  createRun,
  createSupplement,
  createWorkout,
  deleteLiftGoal,
  deleteMeal,
  deleteRace,
  readFitness,
  setHealthConsent,
  setMaintenance,
  updateDay,
  updateExercise,
  updateGoals,
  updateLiftGoal,
  updateMeal,
  updateRace,
  updateRun,
  updateSettings,
  updateWorkout,
} from "../lib/fitness";
import { scoreDays, streakOf } from "../lib/fitness-goals";
import { defaultGoals, defaultSettings, fitnessLimits } from "../lib/fitness-types";
import { assertTestIsolation } from "../e2e/isolation";

// What Fitness does in the database: an exercise renamed everywhere it is
// written, and only for its user, how the app is set up, races and their
// results, the goals, the body weight's only with the consent, and what the days
// before a change of them were measured by.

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
    durationS: null,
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
  // Nothing is told until it is asked for.
  const start = { ...defaultSettings, eveningAt: null, trainDays: [], trainAt: null, recap: false };
  expect((await readFitness(ana)).settings).toEqual(start);
  expect(await updateSettings(ana, { hiddenCards: ["water"] })).toEqual({ ...start, hiddenCards: ["water"] });
  expect(await updateSettings(ana, { restSeconds: 0 })).toEqual({ ...start, hiddenCards: ["water"], restSeconds: 0 });
  expect(await updateSettings(ana, { hiddenCards: [], restSound: false })).toEqual({
    ...start,
    restSeconds: 0,
    restSound: false,
  });
  const told = { eveningAt: "20:30", trainDays: [1, 3, 5], trainAt: "18:00", recap: true };
  expect(await updateSettings(ana, told)).toEqual({ ...start, restSeconds: 0, restSound: false, ...told });
  expect(await updateSettings(ana, { eveningAt: null, trainAt: null, trainDays: [] })).toMatchObject({
    ...{ eveningAt: null, trainAt: null, trainDays: [], recap: true, restSeconds: 0 },
  });
  expect((await readFitness(rui)).settings).toEqual(start);
  await getPool().query("DELETE FROM users WHERE id = $1", [ana]);
  expect((await getPool().query("SELECT 1 FROM fitness_settings WHERE user_id = $1", [ana])).rowCount).toBe(0);
});

it("supplements to take aren't counted on home once their card is hidden", async () => {
  const ana = await user();
  await setHealthConsent(ana, true);
  await createSupplement(ana, { name: "Creatine" });
  expect((await homeBadges(ana)).fitness).toBe(1);
  await updateSettings(ana, { hiddenCards: ["supplements"] });
  expect((await homeBadges(ana)).fitness).toBe(0);
});

it("a day's steps are kept through other changes to it", async () => {
  const ana = await user();
  await updateDay(ana, "2026-12-01", { steps: 5000 });
  await updateDay(ana, "2026-12-01", { waterMl: 500 });
  await updateDay(ana, "2026-12-01", { waterMl: 0 });
  expect((await readFitness(ana)).days).toEqual([expect.objectContaining({ date: "2026-12-01", steps: 5000 })]);
});

const race = {
  date: "2027-03-14",
  name: "Lisbon Half",
  kind: "official",
  distanceM: 21_097,
  goalS: 6300,
  notes: "",
} as const;
const run = {
  date: "2026-12-01",
  distanceM: 5000,
  durationS: 1500,
  notes: "",
  kind: "casual",
  name: "Park race",
  goalPaceS: 310,
} as const;
const lift = { exercise: "Bench press", measure: "weight", target: 100, reps: 5, byDate: null } as const;

it("races and lift goals: sent twice is once, each user's own, and a 404 or a refusal for anyone else's", async () => {
  const [ana, rui] = [await user(), await user()];
  const [raceId, goalId] = [randomUUID(), randomUUID()];
  for (let sent = 0; sent < 2; sent++) {
    expect(await createRace(ana, { id: raceId, ...race })).toMatchObject({ id: raceId, ...race });
    expect(await createLiftGoal(ana, { id: goalId, ...lift })).toMatchObject({ id: goalId, ...lift });
  }
  await expect(createRace(rui, { id: raceId, ...race })).rejects.toMatchObject({ status: 409 });
  await expect(createLiftGoal(rui, { id: goalId, ...lift })).rejects.toMatchObject({ status: 409 });
  await expect(updateRace(rui, raceId, { name: "Mine" })).rejects.toMatchObject({ status: 404 });
  await expect(deleteRace(rui, raceId)).rejects.toMatchObject({ status: 404 });
  await expect(updateLiftGoal(rui, goalId, { target: 1 })).rejects.toMatchObject({ status: 404 });
  await expect(deleteLiftGoal(rui, goalId)).rejects.toMatchObject({ status: 404 });
  await expect(deleteRace(ana, "not-an-id")).rejects.toMatchObject({ status: 404 });
  expect(await readFitness(rui)).toMatchObject({ races: [], liftGoals: [] });

  expect(await updateRace(ana, raceId, { goalS: null })).toMatchObject({ ...race, goalS: null });
  expect(await updateLiftGoal(ana, goalId, { target: 102.5, byDate: "2027-06-01" })).toMatchObject({
    ...lift,
    target: 102.5,
    byDate: "2027-06-01",
  });
  const kept = await readFitness(ana);
  expect(kept.races.map((r) => r.id)).toEqual([raceId]);
  expect(kept.liftGoals.map((g) => g.id)).toEqual([goalId]);
  await deleteRace(ana, raceId);
  await deleteLiftGoal(ana, goalId);
  expect(await readFitness(ana)).toMatchObject({ races: [], liftGoals: [] });
});

it("meals are kept by day, safe to send twice, and only their own user's", async () => {
  const [ana, rui] = [await user(), await user()];
  const id = randomUUID();
  const meal = { date: "2026-12-20", title: "Porridge", kcal: 320 };
  for (let i = 0; i < 2; i++) expect(await createMeal(ana, { id, ...meal })).toMatchObject({ id, ...meal });
  await createMeal(ana, { date: "2026-12-19", title: "Soup", kcal: 200 });
  await expect(createMeal(rui, { id, ...meal })).rejects.toMatchObject({ status: 409 });
  await expect(updateMeal(rui, id, { kcal: 1 })).rejects.toMatchObject({ status: 404 });
  await expect(deleteMeal(rui, id)).rejects.toMatchObject({ status: 404 });
  expect((await readFitness(rui)).meals).toEqual([]);

  expect(await updateMeal(ana, id, { kcal: 350 })).toMatchObject({ ...meal, kcal: 350 });
  const kept = await readFitness(ana);
  expect(kept.meals.map(({ title, kcal }) => [title, kcal])).toEqual([
    ["Soup", 200],
    ["Porridge", 350],
  ]);
  // Nothing of a meal is a day that counts.
  expect(streakOf(scoreDays(kept, "2026-12-20"), "2026-12-20").current).toBe(0);
  await deleteMeal(ana, id);
  expect((await readFitness(ana)).meals).toHaveLength(1);
});

it("a day has a limit of meals, which another day's and one sent again aren't over", async () => {
  const ana = await user();
  const last = randomUUID();
  await getPool().query(
    `INSERT INTO fitness_meals (user_id, date, title, kcal)
     SELECT $1, '2026-12-20', 'Nut', 10 FROM generate_series(2, $2::int)`,
    [ana, fitnessLimits.meals],
  );
  const meal = { date: "2026-12-20", title: "Nut", kcal: 10 };
  for (let i = 0; i < 2; i++) await createMeal(ana, { id: last, ...meal });
  await expect(createMeal(ana, meal)).rejects.toMatchObject({ status: 409 });
  await createMeal(ana, { ...meal, date: "2026-12-21" });
});

it("what the kcal calculator is told is kept only with the consent, and goes with it; the meals stay", async () => {
  const ana = await user();
  const maintenance = { sex: "female", birthYear: 1990, heightCm: 165, activity: "light" } as const;
  await expect(setMaintenance(ana, { maintenance })).rejects.toMatchObject({ status: 403 });
  await createMeal(ana, { date: "2026-12-20", title: "Porridge", kcal: 320 });
  await setHealthConsent(ana, true);
  expect(await setMaintenance(ana, { maintenance })).toEqual(maintenance);
  await setMaintenance(ana, { maintenance: { ...maintenance, activity: "very" } });
  expect((await readFitness(ana)).maintenance).toEqual({ ...maintenance, activity: "very" });
  await setMaintenance(ana, { maintenance: null });
  expect((await readFitness(ana)).maintenance).toBeNull();

  await setMaintenance(ana, { maintenance });
  await setHealthConsent(ana, false);
  await setHealthConsent(ana, true);
  expect(await readFitness(ana)).toMatchObject({ maintenance: null, meals: [{ title: "Porridge" }] });
  // Gone with the account.
  await setMaintenance(ana, { maintenance });
  await getPool().query("DELETE FROM users WHERE id = $1", [ana]);
  const { rows } = await getPool().query(
    "SELECT user_id FROM fitness_meals WHERE user_id = $1 UNION ALL SELECT user_id FROM fitness_maintenance WHERE user_id = $1",
    [ana],
  );
  expect(rows).toEqual([]);
});

it("races and lift goals have a limit, which one sent again isn't over", async () => {
  const ana = await user();
  const [lastRace, lastGoal] = [randomUUID(), randomUUID()];
  await getPool().query(
    `INSERT INTO fitness_races (user_id, date, name, kind, distance_m)
     SELECT $1, '2027-01-01', 'Race', 'casual', 5000 FROM generate_series(2, $2::int)`,
    [ana, fitnessLimits.races],
  );
  await getPool().query(
    `INSERT INTO fitness_lift_goals (user_id, exercise, measure, target)
     SELECT $1, 'Squat', 'weight', 100 FROM generate_series(2, $2::int)`,
    [ana, fitnessLimits.liftGoals],
  );
  for (let sent = 0; sent < 2; sent++) {
    await createRace(ana, { id: lastRace, ...race });
    await createLiftGoal(ana, { id: lastGoal, ...lift });
  }
  await expect(createRace(ana, race)).rejects.toMatchObject({ status: 409 });
  await expect(createLiftGoal(ana, lift)).rejects.toMatchObject({ status: 409 });
});

it("a race's result: only of the user's own race, and it stays when the race goes", async () => {
  const [ana, rui] = [await user(), await user()];
  const [mine, theirs] = [await createRace(ana, race), await createRace(rui, race)];
  const result = await createRun(ana, { ...run, raceId: mine.id });
  expect(result).toMatchObject({ ...run, raceId: mine.id });
  expect((await createRun(ana, { ...run, raceId: theirs.id })).raceId).toBeNull();
  expect((await createRun(ana, { ...run, raceId: randomUUID() })).raceId).toBeNull();
  expect((await updateRun(ana, result.id, { notes: "Windy" })).raceId).toBe(mine.id);
  expect((await updateRun(ana, result.id, { raceId: theirs.id })).raceId).toBeNull();
  expect((await updateRun(ana, result.id, { raceId: mine.id })).raceId).toBe(mine.id);

  await deleteRace(ana, mine.id);
  const { races, runs } = await readFitness(ana);
  expect(races).toEqual([]);
  expect(runs).toHaveLength(3);
  expect(runs.find((r) => r.id === result.id)).toMatchObject({ ...run, notes: "Windy", raceId: null });
});

it("an exercise renamed takes its goals along, and nobody else's", async () => {
  const [ana, rui] = [await user(), await user()];
  await createLiftGoal(ana, { ...lift, exercise: "bench PRESS" });
  await createLiftGoal(ana, { ...lift, exercise: "Squat" });
  await createLiftGoal(rui, lift);
  for (let sent = 0; sent < 2; sent++) await updateExercise(ana, { from: "Bench press", to: "Flat bench" });
  expect((await readFitness(ana)).liftGoals.map((g) => g.exercise)).toEqual(["Flat bench", "Squat"]);
  expect((await readFitness(rui)).liftGoals.map((g) => g.exercise)).toEqual(["Bench press"]);
});

it("the goals: changed one at a time, and cleared with null", async () => {
  const ana = await user();
  expect((await readFitness(ana)).goals).toEqual(defaultGoals);
  expect(await updateGoals(ana, { runWeekM: 20_000, runPaceS: 330 })).toEqual({
    ...defaultGoals,
    runWeekM: 20_000,
    runPaceS: 330,
  });
  expect(await updateGoals(ana, { workoutsWeek: 4, steps: 8000 })).toMatchObject({
    runWeekM: 20_000,
    workoutsWeek: 4,
    steps: 8000,
    waterMl: 2000,
  });
  expect(await updateGoals(ana, { runWeekM: null, runPaceS: null })).toEqual({
    ...defaultGoals,
    workoutsWeek: 4,
    steps: 8000,
  });
});

it("the goal weight: only with the consent, its start goes with it, and both go with the consent", async () => {
  const ana = await user();
  await expect(updateGoals(ana, { weightKg: 75 })).rejects.toMatchObject({ status: 403 });
  await expect(updateGoals(ana, { weightStartKg: 80 })).rejects.toMatchObject({ status: 403 });
  expect(await updateGoals(ana, { weightKg: null })).toEqual(defaultGoals);

  await setHealthConsent(ana, true);
  expect(await updateGoals(ana, { weightKg: 74.5, weightStartKg: 80 })).toMatchObject({
    weightKg: 74.5,
    weightStartKg: 80,
  });
  expect(await updateGoals(ana, { weightKg: null })).toMatchObject({ weightKg: null, weightStartKg: null });

  await updateGoals(ana, { weightKg: 75, weightStartKg: 80, steps: 8000 });
  await updateDay(ana, "2026-12-01", { weightKg: 80, steps: 5000 });
  await setHealthConsent(ana, false);
  const left = await readFitness(ana);
  expect(left.goals).toEqual({ ...defaultGoals, steps: 8000 });
  expect(left.days).toEqual([{ date: "2026-12-01", steps: 5000, waterMl: 0, weightKg: null, taken: [] }]);
});

const today = localParts(new Date()).date;

it("a harder goal, or one more card, counts from today: the days before are measured by what they were", async () => {
  const ana = await user();
  await updateGoals(ana, { steps: 8000 });
  // Nothing was done before: nothing to keep.
  expect((await readFitness(ana)).earlierGoals).toEqual([]);
  for (let ago = 1; ago <= 10; ago++) await updateDay(ana, datePlus(today, -ago), { steps: 8000 });
  expect(streakOf(scoreDays(await readFitness(ana), today), today).current).toBe(10);

  const was = { until: datePlus(today, -1), steps: 8000, waterMl: 2000, workoutsWeek: 3, cards: ["steps", "water"] };
  for (let sent = 0; sent < 2; sent++) await updateGoals(ana, { steps: 12_000 });
  // The same day again: what yesterday was measured by is kept already.
  await updateGoals(ana, { steps: 15_000, workoutsWeek: 5 });
  await setHealthConsent(ana, true);
  await updateSettings(ana, { hiddenCards: ["water"] });
  const data = await readFitness(ana);
  expect(data.earlierGoals).toEqual([was]);
  expect(data.goals).toMatchObject({ steps: 15_000, workoutsWeek: 5 });
  expect(streakOf(scoreDays(data, today), today)).toMatchObject({ current: 10, best: 10 });
});

it("what isn't measured keeps nothing, and the health data's cards go with the consent", async () => {
  const [ana, rui] = [await user(), await user()];
  await workout(ana, "Squat");
  await updateGoals(ana, { runWeekM: 20_000 });
  await updateSettings(ana, { restSeconds: 60, hiddenCards: ["training"], recap: true });
  expect((await readFitness(ana)).earlierGoals).toEqual([]);

  await setHealthConsent(ana, true);
  await getPool().query("UPDATE fitness_earlier_goals SET until = '2026-12-05' WHERE user_id = $1", [ana]);
  await updateGoals(ana, { waterMl: 3000 });
  const cards = async () => (await readFitness(ana)).earlierGoals.map((goals) => goals.cards);
  expect(await cards()).toEqual([
    ["steps", "water"],
    ["steps", "water", "supplements", "weight"],
  ]);
  await setHealthConsent(ana, false);
  expect(await cards()).toEqual([
    ["steps", "water"],
    ["steps", "water"],
  ]);
  expect((await readFitness(rui)).earlierGoals).toEqual([]);
  await getPool().query("DELETE FROM users WHERE id = $1", [ana]);
  expect((await getPool().query("SELECT 1 FROM fitness_earlier_goals WHERE user_id = $1", [ana])).rowCount).toBe(0);
});

it("how long a workout took is kept with it", async () => {
  const ana = await user();
  const { id, durationS } = await workout(ana, "Squat");
  expect(durationS).toBeNull();
  expect(await updateWorkout(ana, id, { durationS: 3120 })).toMatchObject({ durationS: 3120, name: "Push day" });
  expect(await updateWorkout(ana, id, { name: "Legs" })).toMatchObject({ durationS: 3120, name: "Legs" });
  expect(await updateWorkout(ana, id, { durationS: null })).toMatchObject({ durationS: null });
});
