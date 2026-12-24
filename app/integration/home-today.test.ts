import { randomUUID } from "node:crypto";
import { afterAll, expect, it } from "vitest";
import { datePlus, localParts } from "../lib/calendar";
import { getPool } from "../lib/db";
import { createEvent } from "../lib/events";
import { createGroup, createInvite, inGroup, joinGroup } from "../lib/groups";
import { readHomeToday } from "../lib/home-today";
import { addTask, createList } from "../lib/tasks";
import { assertTestIsolation } from "../e2e/isolation";

assertTestIsolation();
afterAll(() => getPool().end());

// Noon of the real today: the tasks due are counted by the database's clock (lib/badges.ts).
const today = localParts(new Date()).date;
const now = new Date(`${today}T12:00:00Z`);
async function person() {
  const id = randomUUID();
  await getPool().query("INSERT INTO users (id, username, email) VALUES ($1, $2, $3)", [
    id,
    `test_${id.replaceAll("-", "").slice(0, 12)}`,
    `${id}@example.test`,
  ]);
  return id;
}
/** An event today, for these people (nobody: for all). */
const event = (id: string, title: string, from: string, to: string, assigneeIds: string[] = []) =>
  inGroup(id, (db, s) =>
    createEvent(db, s, id, {
      title,
      startsAt: `${today}T${from}:00Z`,
      endsAt: `${today}T${to}:00Z`,
      allDay: false,
      isGroup: !assigneeIds.length,
      assigneeIds,
    }),
  );
const task = (id: string, listId: string, title: string, dueDate: string | null, assigneeId: string | null = null) =>
  inGroup(id, (db, s) =>
    addTask(db, s, id, listId, { title, notes: "", dueDate, assigneeId, isComplete: false, repeat: null }),
  );
const titles = (part: { items: { title: string }[] } | null) => part?.items.map((item) => item.title);

it("has only the parts someone uses", async () => {
  const id = await person();
  expect(await readHomeToday(id, now)).toEqual({ day: today, events: null, tasks: null, shows: null });
  await createGroup(id);
  await event(id, "Breakfast", "08:00", "09:00");
  // Used, with nothing more today.
  expect(await readHomeToday(id, now)).toMatchObject({ events: { items: [], more: 0 }, tasks: null, shows: null });
});

it("has what is for the user in every group of theirs, and nothing of anyone else's", async () => {
  const [ana, rui, eva] = [await person(), await person(), await person()];
  const first = await createGroup(ana);
  await event(ana, "In the first group", "18:00", "19:00");
  const list = await inGroup(ana, (db, s) => createList(db, s, ana, { name: "Home" }));
  await task(ana, list.id, "Late", datePlus(today, -3));
  await task(ana, list.id, "Tomorrow", datePlus(today, 1));
  await task(ana, list.id, "Some day", null);

  const second = await createGroup(ana);
  await joinGroup(rui, (await createInvite(ana, second.id)).code);
  await event(ana, "Over", "09:00", "10:00");
  await event(ana, "On now", "11:00", "13:00");
  await event(ana, "Rui's", "15:00", "16:00", [rui]);
  await event(ana, "Ana's", "17:00", "18:00", [ana]);
  const shop = await inGroup(ana, (db, s) => createList(db, s, ana, { name: "Shop" }));
  await task(ana, shop.id, "Rui's task", today, rui);
  for (let i = 1; i <= 5; i++) await task(ana, shop.id, `Today ${i}`, today);

  await createGroup(eva);
  await event(eva, "Eva's", "17:00", "18:00");

  const home = (await readHomeToday(ana, now))!;
  expect(titles(home.events)).toEqual(["On now", "Ana's", "In the first group"]);
  // The one in the group that isn't open opens that group.
  expect(home.events!.items.map((item) => item.otherGroup)).toEqual([false, false, true]);
  expect(home.events!.items[2].href).toContain(`group=${first.id}`);
  expect(home.events!.items[0].href).not.toContain("group=");
  expect(home.events!.items.every((item) => item.group)).toBe(true);
  // The most overdue first, and how many more there are.
  expect(titles(home.tasks)).toEqual(["Late", "Today 1", "Today 2", "Today 3", "Today 4"]);
  expect(home.tasks!.more).toBe(1);

  const ruis = (await readHomeToday(rui, now))!;
  expect(titles(ruis.events)).toEqual(["On now", "Rui's"]);
  expect(titles(ruis.tasks)).toContain("Rui's task");
  expect(titles((await readHomeToday(eva, now))!.events)).toEqual(["Eva's"]);
});
