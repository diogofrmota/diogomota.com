import { randomUUID } from "node:crypto";
import { afterAll, expect, it } from "vitest";
import { datePlus, localParts } from "../lib/calendar";
import { getPool } from "../lib/db";
import { pinEvent, readPins, unpinEvent } from "../lib/event-pins";
import { createEvent, deleteEvent, updateEvent } from "../lib/events";
import { createGroup, createInvite, inGroup, joinGroup, leaveGroup } from "../lib/groups";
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
  expect(await readHomeToday(id, now)).toEqual({
    day: today,
    events: null,
    tasks: null,
    shows: null,
    fitness: null,
    countdowns: [],
  });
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

it("counts down to the events pinned, the soonest first, for who pinned them", async () => {
  const [ana, rui] = [await person(), await person()];
  const group = await createGroup(ana);
  await joinGroup(rui, (await createInvite(ana, group.id)).code);
  const add = (title: string, inDays: number, length = 1, fields: object = {}) =>
    inGroup(ana, (db, s) =>
      createEvent(db, s, ana, {
        title,
        startsAt: `${datePlus(today, inDays)}T18:00:00Z`,
        endsAt: `${datePlus(today, inDays + length - 1)}T19:00:00Z`,
        allDay: false,
        isGroup: true,
        assigneeIds: [],
        ...fields,
      }),
    );
  const pin = (id: string, by = ana) => inGroup(by, (db, s) => pinEvent(db, s, by, id));
  const countdowns = async (by = ana, at = now) => (await readHomeToday(by, at))!.countdowns;
  const trip = await add("Trip", 12, 7);
  const party = await add("Party", 5);
  await add("Not pinned", 6);
  const weekly = { every: 1, unit: "week" as const, weekdays: [], monthDay: null, until: null };
  // Since last week: today at 18:00, then every week.
  const yoga = await add("Yoga", -7, 1, { repeat: weekly });
  for (const id of [trip.id, trip.id, party.id, yoga.series!.id]) await pin(id);
  expect(await readPins(ana)).toEqual([trip.id, party.id, yoga.series!.id]);
  expect((await countdowns()).map(({ title }) => title)).toEqual(["Yoga", "Party", "Trip"]);
  expect((await countdowns())[0]).toMatchObject({
    id: `${yoga.series!.id}_${today}`,
    startsAt: `${today}T18:00:00.000Z`,
    otherGroup: false,
  });
  expect(await countdowns(rui)).toEqual([]);
  await pin(trip.id, rui);
  expect((await countdowns(rui)).map(({ title }) => title)).toEqual(["Trip"]);

  // Over, the next date of the one that repeats; gone while the trip is on, still there.
  const later = new Date(`${datePlus(today, 15)}T12:00:00Z`);
  expect((await countdowns(ana, later)).map(({ title }) => title)).toEqual(["Trip", "Yoga"]);

  // Its later dates changed: they are an event of their own, and still pinned.
  const next = `${yoga.series!.id}_${datePlus(today, 7)}`;
  const moved = await inGroup(ana, (db, s) =>
    updateEvent(db, s, ana, next, {
      ...{ title: "Pilates", startsAt: `${datePlus(today, 7)}T18:00:00Z`, endsAt: `${datePlus(today, 7)}T19:00:00Z` },
      ...{ allDay: false, isGroup: true, assigneeIds: [], repeat: weekly, scope: "following" as const },
    }),
  );
  expect(moved.title).toBe("Pilates");
  expect((await countdowns()).map(({ title }) => title)).toEqual(["Yoga", "Party", "Pilates", "Trip"]);

  await unpinEvent(ana, party.id);
  await unpinEvent(ana, party.id);
  await inGroup(ana, (db, s) => deleteEvent(db, s, ana, trip.id));
  expect((await countdowns()).map(({ title }) => title)).toEqual(["Yoga", "Pilates"]);

  // Another group's can't be, and one's own go with the group.
  const eva = await person();
  await createGroup(eva);
  await expect(pin(yoga.series!.id, eva)).rejects.toMatchObject({ status: 404 });
  await expect(pin(`${yoga.series!.id}_${today}`)).rejects.toMatchObject({ status: 404 });
  await pin(yoga.series!.id, rui);
  await leaveGroup(rui, group.id);
  expect(await countdowns(rui)).toEqual([]);
  expect(await readPins(rui)).toEqual([]);
});
