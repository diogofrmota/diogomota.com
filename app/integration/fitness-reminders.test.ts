import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, expect, it, vi } from "vitest";

// What Fitness tells to the devices of who asked for it (lib/fitness-reminders.ts), up
// to the browser's push service (mocked), and what home says of it (lib/fitness-home.ts).
const { sent } = vi.hoisted(() => ({
  sent: [] as { endpoint: string; title: string; body: string; url: string }[],
}));
vi.mock("web-push", () => ({
  default: {
    generateVAPIDKeys: () => ({ publicKey: "public", privateKey: "private" }),
    sendNotification: async ({ endpoint }: { endpoint: string }, message: string) => {
      sent.push({ endpoint, ...JSON.parse(message) });
    },
  },
}));
vi.mock("next/server", () => ({ after: () => {} }));

import { datePlus } from "../lib/calendar";
import { getPool } from "../lib/db";
import {
  createRoutine,
  createRun,
  createSupplement,
  createWorkout,
  readFitness,
  readFitnessDays,
  setHealthConsent,
  updateDay,
  updateSettings,
} from "../lib/fitness";
import { scoreDays, streakOf } from "../lib/fitness-goals";
import { readFitnessToday } from "../lib/fitness-home";
import { sendFitness } from "../lib/fitness-reminders";
import type { WorkoutSet } from "../lib/fitness-types";
import { addDevice } from "../lib/push";
import { assertTestIsolation } from "../e2e/isolation";

assertTestIsolation();
beforeEach(() => void sent.splice(0));
afterAll(() => getPool().end());

async function person() {
  const id = randomUUID();
  await getPool().query("INSERT INTO users (id, username, email) VALUES ($1, $2, $3)", [
    id,
    `test_${id.replaceAll("-", "").slice(0, 12)}`,
    `${id}@example.test`,
  ]);
  return id;
}
async function device(userId: string) {
  const session = randomUUID();
  await getPool().query(
    "INSERT INTO sessions (id, user_id, token, expires_at) VALUES ($1, $2, $3, now() + interval '1 day')",
    [session, userId, session],
  );
  const endpoint = `https://fcm.googleapis.com/fcm/send/${session}`;
  await addDevice(userId, session, { endpoint, keys: { p256dh: "key", auth: "auth" } });
  return endpoint;
}
/** A look a minute long, up to this time (UTC) of a day; what it told this device. */
async function look(endpoint: string, day: string, time: string) {
  sent.splice(0);
  const now = new Date(`${day}T${time}Z`);
  await sendFitness(new Date(now.getTime() - 60_000), now);
  return sent.filter((each) => each.endpoint === endpoint).map(({ title }) => title);
}
const workout = (userId: string, date: string, sets: WorkoutSet[], routineId: string | null = null) =>
  createWorkout(userId, {
    ...{ date, name: "Gym", routineId, notes: "", durationS: null },
    exercises: [{ id: randomUUID(), name: "Squat", sets }],
  });
const run = (userId: string, date: string) =>
  createRun(userId, {
    ...{ date, distanceM: 5000, durationS: 1500, notes: "", kind: "training", name: "" },
    ...{ goalPaceS: null, raceId: null },
  });
const done: WorkoutSet = { weightKg: 60, reps: 5, done: true };
// Mondays, one in winter and one in summer, when Lisbon is an hour ahead of UTC.
const [winter, summer] = ["2030-01-07", "2030-07-01"];

it("each is told once, at its time in Lisbon, and only to who asked for it", async () => {
  const [ana, rui] = [await person(), await person()];
  const [hers, his] = [await device(ana), await device(rui)];
  for (const id of [ana, rui])
    for (const monday of [winter, summer]) await updateDay(id, datePlus(monday, -2), { steps: 10_000 });
  await updateSettings(ana, { eveningAt: "20:30", trainDays: [1], trainAt: "18:00", recap: true });

  expect(await look(hers, winter, "08:59:30")).toEqual([]);
  expect(await look(hers, winter, "09:00:30")).toEqual(["Your week in Fitness"]);
  expect(await look(hers, winter, "09:01:30")).toEqual([]);
  expect(await look(hers, winter, "18:00:00")).toEqual(["It's a training day"]);
  expect(await look(hers, winter, "20:30:10")).toEqual(["How was today?"]);
  // On Lisbon's clock.
  expect(await look(hers, summer, "20:30:10")).toEqual([]);
  expect(await look(hers, summer, "19:30:10")).toEqual(["How was today?"]);
  // Tuesday: no day to train, and no recap.
  expect(await look(hers, datePlus(winter, 1), "09:00:30")).toEqual([]);
  expect(await look(hers, datePlus(winter, 1), "18:00:30")).toEqual([]);
  for (const time of ["09:00:30", "18:00:30", "20:30:30"]) expect(await look(his, winter, time)).toEqual([]);

  // The day counts: there is nothing to say in the evening.
  await run(ana, winter);
  expect(await look(hers, winter, "18:00:00")).toEqual([]);
  expect(await look(hers, winter, "20:30:10")).toEqual([]);
});

it("after two weeks with nothing logged they stop, until something is or they are asked for again", async () => {
  const ana = await person();
  const phone = await device(ana);
  await updateDay(ana, winter, { steps: 10_000 });
  await updateSettings(ana, { eveningAt: "20:30" });
  expect(await look(phone, datePlus(winter, 14), "20:30:10")).toEqual(["How was today?"]);
  expect(await look(phone, datePlus(winter, 15), "20:30:10")).toEqual([]);
  await getPool().query("UPDATE fitness_settings SET updated_at = $2 WHERE user_id = $1", [
    ana,
    `${datePlus(winter, 10)}T12:00:00Z`,
  ]);
  expect(await look(phone, datePlus(winter, 15), "20:30:10")).toEqual(["How was today?"]);
});

it("home says the days in a row as the app does, and the routine that is next on a day to train", async () => {
  const ana = await person();
  expect(await readFitnessToday(ana, winter)).toBeNull();
  const push = await createRoutine(ana, { name: "Push", exercises: [], notes: "" });
  await createRoutine(ana, { name: "Pull", exercises: [], notes: "" });
  await setHealthConsent(ana, true);
  const creatine = await createSupplement(ana, { name: "Creatine" });

  // A workout, a hold in seconds, a run and a day of goals; and before them a workout with nothing done.
  await workout(ana, datePlus(winter, -5), [
    { ...done, done: false },
    { ...done, reps: 0 },
  ]);
  await workout(ana, datePlus(winter, -4), [done], push.id);
  await workout(ana, datePlus(winter, -3), [{ weightKg: null, reps: null, seconds: 45, done: true }]);
  await run(ana, datePlus(winter, -2));
  await updateDay(ana, datePlus(winter, -1), { steps: 10_000, waterMl: 2000, weightKg: 70, taken: [creatine.id] });

  const [all, light] = [await readFitness(ana), await readFitnessDays(ana)];
  expect(streakOf(scoreDays(light, winter), winter)).toEqual(streakOf(scoreDays(all, winter), winter));
  expect(await readFitnessToday(ana, winter)).toEqual({
    ...{ streak: 4, counts: false, training: null },
    needed: "2 goals, a workout or a run",
  });

  await updateSettings(ana, { trainDays: [1] });
  expect((await readFitnessToday(ana, winter))!.training).toEqual({
    routine: "Pull",
    href: `/fitness/workout?p=${encodeURIComponent(`start:${winter}`)}`,
  });
  await workout(ana, winter, [done]);
  expect(await readFitnessToday(ana, winter)).toMatchObject({ streak: 5, counts: true, training: null });
  // Nothing for two weeks: nothing is said of it.
  expect(await readFitnessToday(ana, datePlus(winter, 15))).toBeNull();
});
