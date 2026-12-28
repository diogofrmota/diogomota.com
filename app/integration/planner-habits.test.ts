import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, expect, it, vi } from "vitest";

// What someone ticks off, by day (lib/task-ticks.ts), and the evening's message about it
// (lib/planner-evening.ts), up to the push service (mocked).
const { sent } = vi.hoisted(() => ({ sent: [] as { endpoint: string; title: string; body: string; url: string }[] }));
vi.mock("web-push", () => ({
  default: {
    generateVAPIDKeys: () => ({ publicKey: "public", privateKey: "private" }),
    sendNotification: async ({ endpoint }: { endpoint: string }, message: string) => {
      sent.push({ endpoint, ...JSON.parse(message) });
    },
  },
}));
vi.mock("next/server", () => ({ after: () => {} }));

import { datePlus, localParts } from "../lib/calendar";
import { getPool } from "../lib/db";
import { createGroup, createInvite, inGroup, joinGroup } from "../lib/groups";
import { readHomeToday } from "../lib/home-today";
import { readNotificationSettings, saveNotificationSettings } from "../lib/notifications";
import { sendEvenings } from "../lib/planner-evening";
import { doneDays, plannerStreak } from "../lib/planner-progress";
import { addDevice } from "../lib/push";
import { taskCreate } from "../lib/schemas";
import { readProgress } from "../lib/task-ticks";
import { addTask, createList, taskChange, updateTask } from "../lib/tasks";
import { assertTestIsolation } from "../e2e/isolation";

assertTestIsolation();
beforeEach(() => void sent.splice(0));
afterAll(() => getPool().end());

const today = localParts(new Date()).date;

async function person() {
  const id = randomUUID();
  await getPool().query("INSERT INTO users (id, username, email) VALUES ($1, $2, $3)", [
    id,
    `test_${id.replaceAll("-", "").slice(0, 12)}`,
    `${id}@example.test`,
  ]);
  return id;
}
async function fixture() {
  const id = await person();
  const group = await createGroup(id);
  const list = await inGroup(id, (db, s) => createList(db, s, id, { name: "Home" }));
  return {
    id,
    group,
    add: (fields: object) =>
      inGroup(id, (db, s) => addTask(db, s, id, list.id, taskCreate.parse({ title: "Task", ...fields }))),
    change: (taskId: string, fields: object, by = id) =>
      inGroup(by, (db, s) => updateTask(db, s, by, taskId, taskChange.parse(fields))),
  };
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
const days = async (userId: string) => doneDays(await readProgress(userId));
/** Something ticked off `ago` days before `date`, whatever has become of it. */
const tickedOn = (userId: string, date: string) =>
  getPool().query("INSERT INTO task_ticks (user_id, task_id, done_on) VALUES ($1, gen_random_uuid(), $2)", [
    userId,
    date,
  ]);

it("a tick counts for who made it, once a day, and its Undo takes it back", async () => {
  const { id, group, add, change } = await fixture();
  const other = await person();
  await joinGroup(other, (await createInvite(id, group.id)).code);
  const [milk, bread] = [await add({ title: "Milk" }), await add({ title: "Bread" })];
  await change(milk.id, { isComplete: true });
  await change(milk.id, { isComplete: true });
  await change(bread.id, { isComplete: true }, other);
  expect(await days(id)).toEqual([{ date: today, done: 1 }]);
  expect(await days(other)).toEqual([{ date: today, done: 1 }]);
  await change(milk.id, { isComplete: false });
  expect(await days(id)).toEqual([]);
  // What the other ticked off is theirs, though it is put back by someone else.
  await change(bread.id, { isComplete: false });
  expect(await days(other)).toEqual([{ date: today, done: 1 }]);
});

it("one made offline counts for its own day, a repeating one each day, and what was done stays when the task is deleted", async () => {
  const { id, add, change } = await fixture();
  const start = datePlus(today, -3);
  const pill = await add({ dueDate: start, repeat: "daily" });
  for (const ago of [3, 2])
    await change(pill.id, {
      isComplete: true,
      expectedDueDate: datePlus(today, -ago),
      tickedAt: `${datePlus(today, -ago)}T12:00:00.000Z`,
    });
  expect(await days(id)).toEqual([
    { date: datePlus(today, -3), done: 1 },
    { date: datePlus(today, -2), done: 1 },
  ]);
  await getPool().query("DELETE FROM tasks WHERE id = $1", [pill.id]);
  expect(await days(id)).toHaveLength(2);
  // Undone today, a repeating one's tick of today goes, and those of before stay.
  const water = await add({ dueDate: today, repeat: "daily" });
  await change(water.id, { isComplete: true, expectedDueDate: today });
  expect(await days(id)).toHaveLength(3);
  await change(water.id, { dueDate: today, repeatDay: null });
  expect(await days(id)).toHaveLength(2);
});

it("home shows the days in a row by the tasks due", async () => {
  const { id, add } = await fixture();
  await add({ dueDate: today });
  expect((await readHomeToday(id))?.tasks).toMatchObject({ items: [{ dueDate: today }], streak: null });
  for (const ago of [1, 2]) await tickedOn(id, datePlus(today, -ago));
  const home = await readHomeToday(id);
  expect(home?.tasks?.streak).toMatchObject({ days: plannerStreak(await days(id), today).days, today: false });
});

it("the evening's message is off until it is asked for, goes at 20:00 to who still uses it, and says how the day went", async () => {
  const { id, add } = await fixture();
  const endpoint = await device(id);
  const day = "2030-01-16"; // Wednesday; Lisbon's time is UTC's in winter.
  await add({ dueDate: datePlus(day, 1) });
  await add({ dueDate: datePlus(day, 2) });
  await tickedOn(id, day);
  await tickedOn(id, day);
  const look = async (date: string, time: string) => {
    sent.splice(0);
    const now = new Date(`${date}T${time}Z`);
    await sendEvenings(new Date(now.getTime() - 60_000), now);
    return sent.filter((each) => each.endpoint === endpoint).map(({ title, body, url }) => [title, body, url]);
  };
  expect(await look(day, "20:00:30")).toEqual([]);
  const settings = await readNotificationSettings(id);
  expect(settings.evening).toBe(false);
  // A page from before it leaves it as it is.
  const { reminderMinutes, tasks, changes } = settings;
  await saveNotificationSettings(id, { ...settings, evening: true });
  expect(await saveNotificationSettings(id, { reminderMinutes, tasks, changes })).toMatchObject({ evening: true });
  expect(await look(day, "19:59:30")).toEqual([]);
  expect(await look(day, "20:00:30")).toEqual([
    ["2 tasks done today", "Tomorrow has 1 task. Pick the ones that matter.", "/tasks?p=plan"],
  ]);
  expect(await look(day, "20:02:00")).toEqual([]);
  // Someone who stopped ticking tasks off isn't told for ever.
  expect(await look(datePlus(day, 13), "20:00:30")).toHaveLength(1);
  expect(await look(datePlus(day, 15), "20:00:30")).toEqual([]);
});
