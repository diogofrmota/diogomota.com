import { randomUUID } from "node:crypto";
import { afterAll, expect, it } from "vitest";
import type { z } from "zod";
import { readHomeToday } from "../lib/home-today";
import { calendarFeed, feedCalendar } from "../lib/calendar-feeds";
import { getPool } from "../lib/db";
import {
  createEvent,
  deleteEvent,
  eventChange,
  eventCreate,
  getEvent,
  getStoredEvents,
  listEvents,
  listStoredEvents,
  listUpcomingEvents,
  searchEvents,
  updateEvent,
} from "../lib/events";
import { createGroup, inGroup } from "../lib/groups";
import { parseIcs } from "../lib/ics";
import { plannerVersion } from "../lib/planner-version";
import { addTask, createList, updateTask } from "../lib/tasks";
import { calendarIcs } from "../lib/calendar-file";
import { assertTestIsolation } from "../e2e/isolation";

// Events that repeat (lib/event-repeats.ts), as the database keeps them, and what
// came with them: a place, a link, notes, a time zone, the search and the version
// an open calendar asks for. The days themselves are test/event-repeats.test.ts's.

assertTestIsolation();
afterAll(() => getPool().end());

async function person() {
  const id = randomUUID();
  const username = `test_${id.replaceAll("-", "").slice(0, 12)}`;
  await getPool().query("INSERT INTO users (id, username, email) VALUES ($1, $2, $3)", [
    id,
    username,
    `${id}@example.test`,
  ]);
  await createGroup(id);
  return id;
}
type Input = z.input<typeof eventCreate>;
/** Mondays at 19:00 from 5 January 2026, an hour each. */
const mondays: Input = {
  title: "Yoga",
  startsAt: "2026-01-05T19:00:00.000Z",
  endsAt: "2026-01-05T20:00:00.000Z",
  allDay: false,
  isGroup: true,
  repeat: { every: 1, unit: "week" },
};
const add = (user: string, fields: Partial<Input> = {}) =>
  inGroup(user, (db, group) => createEvent(db, group, user, eventCreate.parse({ ...mondays, ...fields })));
const january = { from: "2026-01-01T00:00:00.000Z", to: "2026-02-03T00:00:00.000Z" };
const list = (user: string, range = january) => inGroup(user, (db, group) => listEvents(db, group, range));
const read = (user: string, id: string) => inGroup(user, (db, group) => getEvent(db, group, id));
/** "05 19 Yoga": its day, its hour (UTC) and its title. */
const shown = async (user: string, range = january) =>
  (await list(user, range)).map(({ startsAt, title }) => `${startsAt.slice(8, 10)} ${startsAt.slice(11, 13)} ${title}`);
const rows = async (user: string) => (await inGroup(user, (db, group) => listStoredEvents(db, group))).length;

type Change = z.input<typeof eventChange>;
/** What the form sends: the date as it was opened, with what was changed in it. */
async function change(user: string, id: string, fields: Partial<Change>) {
  const { title, startsAt, endsAt, allDay, isGroup, assigneeIds, place, link, notes, timeZone, repeat } = await read(
    user,
    id,
  );
  const was = { title, startsAt, endsAt, allDay, isGroup, assigneeIds, place, link, notes, timeZone, repeat };
  const body = eventChange.parse({ ...was, was, ...fields });
  const send = () => inGroup(user, (db, group) => updateEvent(db, group, user, id, body));
  return { send, answer: await send() };
}
const remove = (user: string, id: string, scope?: "this" | "following" | "all") =>
  inGroup(user, (db, group) => deleteEvent(db, group, user, id, scope));
const at = (day: string, hour: string) => ({
  startsAt: `2026-01-${day}T${hour}:00:00.000Z`,
  endsAt: `2026-01-${day}T${hour}:30:00.000Z`,
});

it("one that repeats is a row, and is on each of its dates, whatever days are asked for", async () => {
  const user = await person();
  const id = randomUUID();
  const first = await add(user, { id });
  // Sent again: once.
  await add(user, { id });
  expect(first).toMatchObject({ id: `${id}_2026-01-05`, repeat: { unit: "week", weekdays: [1], until: null } });
  expect(await rows(user)).toBe(1);
  expect(await shown(user)).toEqual(["05", "12", "19", "26", "02"].map((day) => `${day} 19 Yoga`));
  // At 19:00 in summer too, years on.
  expect((await list(user, { from: "2029-07-01T00:00:00.000Z", to: "2029-07-08T00:00:00.000Z" }))[0].startsAt).toBe(
    "2029-07-02T18:00:00.000Z",
  );
  await add(user, { title: "Dentist", ...at("13", "10"), repeat: null });
  const upcoming = await inGroup(user, (db, group) =>
    listUpcomingEvents(db, group, { from: "2026-01-12T20:00:00.000Z", limit: 3 }),
  );
  expect(upcoming.map(({ startsAt }) => startsAt.slice(8, 10))).toEqual(["13", "19", "26"]);
  // Nobody else's.
  const other = await person();
  expect(await list(other)).toEqual([]);
  await expect(read(other, `${id}_2026-01-12`)).rejects.toMatchObject({ status: 404 });
  await expect(remove(other, `${id}_2026-01-12`)).rejects.toMatchObject({ status: 404 });
  // Not one of its dates, nor a date at all.
  for (const day of ["2026-01-13", "2025-12-29", "2026-13-45"])
    await expect(read(user, `${id}_${day}`)).rejects.toMatchObject({ status: 404 });
});

it("one date changed or deleted leaves the others; sent twice, it is once", async () => {
  const user = await person();
  const { series } = await add(user);
  const { id } = series!;
  const { send, answer } = await change(user, `${id}_2026-01-12`, { title: "Yoga outside", ...at("13", "10") });
  expect(answer).toMatchObject({ id: `${id}_2026-01-12`, series: { id, day: "2026-01-12", changed: true } });
  expect(await send()).toEqual(answer);
  expect(await shown(user)).toEqual(["05 19 Yoga", "13 10 Yoga outside", "19 19 Yoga", "26 19 Yoga", "02 19 Yoga"]);
  // Changed again, by the same id.
  await change(user, `${id}_2026-01-12`, { title: "Yoga in the park" });
  await remove(user, `${id}_2026-01-19`);
  await expect(remove(user, `${id}_2026-01-19`)).rejects.toMatchObject({ status: 404 });
  expect(await shown(user)).toEqual(["05 19 Yoga", "13 10 Yoga in the park", "26 19 Yoga", "02 19 Yoga"]);
  await expect(change(user, `${id}_2026-01-12`, { title: "All", scope: "all" })).rejects.toThrow(/open another/);
  await remove(user, `${id}_2026-01-12`);
  expect(await rows(user)).toBe(1);
  expect(await shown(user)).toEqual(["05 19 Yoga", "26 19 Yoga", "02 19 Yoga"]);
});

it("all its dates changed: each deleted one stays deleted, and one changed on its own follows in what it had alike", async () => {
  const user = await person();
  const { series } = await add(user);
  const { id } = series!;
  await remove(user, `${id}_2026-01-19`);
  await change(user, `${id}_2026-01-12`, { ...at("12", "21") });
  await change(user, `${id}_2026-01-26`, { title: "Yoga outside" });
  await change(user, `${id}_2026-01-05`, { title: "Pilates", ...at("05", "20"), scope: "all" });
  expect(await shown(user)).toEqual(["05 20 Pilates", "12 21 Pilates", "26 20 Yoga outside", "02 20 Pilates"]);
  // On Tuesdays instead: other days, so they start over.
  const { answer } = await change(user, `${id}_2026-01-05`, {
    ...{ ...at("06", "20"), scope: "all" as const },
    repeat: { every: 1, unit: "week", weekdays: [2] },
  });
  expect(answer.id).toBe(`${id}_2026-01-06`);
  expect(await shown(user)).toEqual(["06", "13", "20", "27"].map((day) => `${day} 20 Pilates`));
  expect(await rows(user)).toBe(1);
});

it("one date and the ones after it: changed apart from those before, once however often it is sent", async () => {
  const user = await person();
  const { series } = await add(user);
  const { id } = series!;
  await change(user, `${id}_2026-01-12`, { title: "Early" });
  await change(user, `${id}_2026-01-26`, { title: "Late" });
  const newId = randomUUID();
  const { send, answer } = await change(user, `${id}_2026-01-19`, { ...at("19", "20"), scope: "following", newId });
  expect(answer.id).toBe(`${newId}_2026-01-19`);
  expect(await send()).toMatchObject({ id: `${newId}_2026-01-19` });
  // Its line in Notifications opens the ones changed, not those before.
  const { rows: told } = await getPool().query(
    "SELECT data->>'key' AS key FROM activity WHERE user_id = $1 AND data->>'dates' = 'following'",
    [user],
  );
  expect(told).toEqual([{ key: `event:${newId}` }]);
  expect(await shown(user)).toEqual(["05 19 Yoga", "12 19 Early", "19 20 Yoga", "26 20 Late", "02 20 Yoga"]);
  expect((await read(user, `${newId}_2026-01-26`)).title).toBe("Late");
  await remove(user, `${newId}_2026-01-26`, "following");
  expect(await shown(user)).toEqual(["05 19 Yoga", "12 19 Early", "19 20 Yoga"]);
  await remove(user, `${id}_2026-01-12`, "all");
  expect(await shown(user)).toEqual(["19 20 Yoga"]);
  // Its last date deleted, nothing of it is left.
  await remove(user, `${newId}_2026-01-19`);
  expect(await rows(user)).toBe(0);
});

it("all its dates moved a week later, and sent twice, are moved once; not over someone else's move", async () => {
  const user = await person();
  const { series } = await add(user);
  const id = `${series!.id}_2026-01-12`;
  const first = mondays.startsAt;
  const all = { scope: "all" as const, first };
  const { send } = await change(user, id, { ...at("19", "19"), ...all });
  expect((await list(user)).map(({ series }) => series!.day)).toEqual([
    "2026-01-12",
    "2026-01-19",
    "2026-01-26",
    "2026-02-02",
  ]);
  await send();
  expect((await list(user))[0].series!.day).toBe("2026-01-12");
  // The form opened before that, and moves them too.
  await expect(change(user, id, { ...at("26", "19"), ...all })).rejects.toMatchObject({ status: 409 });
  // On other days, the one opened isn't there any more: sent again, the answer is the same.
  const tuesdays = await change(user, id, {
    ...{ ...at("13", "19"), scope: "all" as const, first: "2026-01-12T19:00:00.000Z" },
    repeat: { every: 1, unit: "week", weekdays: [2] },
  });
  expect(tuesdays.answer.id).toBe(`${series!.id}_2026-01-13`);
  expect(await tuesdays.send()).toEqual(tuesdays.answer);
  // Stopped, and sent again.
  const once = await change(user, `${series!.id}_2026-01-20`, {
    repeat: null,
    scope: "all",
    first: "2026-01-13T19:00:00.000Z",
  });
  expect(await once.send()).toMatchObject({ id: series!.id, startsAt: once.answer.startsAt, repeat: null });
  expect(await rows(user)).toBe(1);
});

it("cut where every date before was deleted, nothing is left of what was before", async () => {
  const user = await person();
  const { series } = await add(user);
  await remove(user, `${series!.id}_2026-01-05`);
  await change(user, `${series!.id}_2026-01-12`, { title: "Pilates", scope: "following", newId: randomUUID() });
  expect(await rows(user)).toBe(1);
});

it("one too long to repeat is refused, and a calendar full of them is answered soon", async () => {
  const user = await person();
  await expect(add(user, { startsAt: "1900-01-01T10:00:00.000Z", endsAt: "2900-01-01T10:00:00.000Z" })).rejects.toThrow(
    /31 days/,
  );
  await getPool().query(
    `INSERT INTO events (space_id, title, starts_at, ends_at, is_group, all_day, repeat)
     SELECT (SELECT space_id FROM users WHERE id = $1), 'Daily ' || n, '2020-01-01T10:00Z', '2020-01-01T11:00Z', true, false,
       '{"every":1,"unit":"day","weekdays":[],"monthDay":null,"until":null}'
     FROM generate_series(1, 300) n`,
    [user],
  );
  const started = performance.now();
  const upcoming = await inGroup(user, (db, group) =>
    listUpcomingEvents(db, group, { from: january.from, limit: 500 }),
  );
  expect(upcoming).toHaveLength(500);
  expect(upcoming.at(-1)!.series!.day).toBe("2026-01-02");
  await expect(list(user, { from: "2026-01-01T00:00:00.000Z", to: "2027-01-01T00:00:00.000Z" })).rejects.toMatchObject({
    status: 400,
  });
  expect(await list(user)).toHaveLength(300 * 33);
  expect(performance.now() - started).toBeLessThan(5000);
});

it("what someone else changed meanwhile stays, and the same thing changed by both is refused", async () => {
  const user = await person();
  const { series } = await add(user);
  const id = `${series!.id}_2026-01-12`;
  const opened = await read(user, id);
  await change(user, id, { notes: "Bring a mat", scope: "all" });
  const { title, startsAt, endsAt, allDay, isGroup, assigneeIds, notes, repeat } = opened;
  const was = { title, startsAt, endsAt, allDay, isGroup, assigneeIds, notes, repeat };
  const save = (fields: Partial<Change>) =>
    inGroup(user, (db, group) => updateEvent(db, group, user, id, eventChange.parse({ ...was, was, ...fields })));
  expect(await save({ title: "Pilates" })).toMatchObject({ title: "Pilates", notes: "Bring a mat" });
  await expect(save({ notes: "Bring water" })).rejects.toMatchObject({
    status: 409,
    message: expect.stringContaining("notes"),
  });
  // A page from an older release, which knows nothing of notes, nor of repeating: the date it shows, and they stay.
  const old = { title: "Older", startsAt, endsAt, allDay, isGroup, assigneeIds };
  await inGroup(user, (db, group) => updateEvent(db, group, user, `${series!.id}_2026-01-26`, eventChange.parse(old)));
  expect((await read(user, `${series!.id}_2026-01-26`)).title).toBe("Older");
  expect((await read(user, `${series!.id}_2026-01-19`)).title).toBe("Yoga");
  await add(user, { id: undefined, title: "Plain", ...at("14", "10"), repeat: null, notes: "Kept", place: "Porto" });
  const plain = (await list(user)).find((event) => event.title === "Plain")!;
  await inGroup(user, (db, group) =>
    updateEvent(db, group, user, plain.id, eventChange.parse({ ...old, ...at("14", "11"), title: "Plain" })),
  );
  expect(await read(user, plain.id)).toMatchObject({
    notes: "Kept",
    place: "Porto",
    startsAt: at("14", "11").startsAt,
  });
});

it("an event can start to repeat, and stop", async () => {
  const user = await person();
  const event = await add(user, { repeat: null });
  const { answer } = await change(user, event.id, {
    repeat: { every: 2, unit: "week", weekdays: [4], until: "2026-01-29" },
  });
  // Written on a Monday, on Thursdays: from the first one.
  expect(answer.id).toBe(`${event.id}_2026-01-08`);
  expect(await shown(user)).toEqual(["08 19 Yoga", "22 19 Yoga"]);
  await change(user, `${event.id}_2026-01-22`, { repeat: null, scope: "all" });
  expect(await shown(user)).toEqual(["22 19 Yoga"]);
  expect((await list(user))[0]).toMatchObject({ id: event.id, repeat: null });
  await expect(add(user, { repeat: { every: 1, unit: "day", until: "2026-01-04" } })).rejects.toThrow(/last day/);
});

it("the subscribed calendar and an event's own file have every date, as the calendar does", async () => {
  const user = await person();
  const { series } = await add(user, { place: "Studio", link: "a.pt/yoga", notes: "Bring a mat" });
  const { id } = series!;
  await remove(user, `${id}_2026-01-19`);
  await change(user, `${id}_2026-01-12`, { title: "Yoga outside", ...at("13", "10") });
  const { url } = await calendarFeed(user);
  // The subscription starts three months ago: what is on from now on.
  const [from, to] = [new Date(), new Date(Date.now() + 300 * 86_400_000)];
  const range = { from: from.toISOString(), to: to.toISOString() };
  const own = (await list(user, range)).map(({ title, startsAt, endsAt }) => ({ title, startsAt, endsAt }));
  const feed = parseIcs((await feedCalendar(url.split("/").at(-1)!))!, { from, to, maxEvents: 500 });
  expect(own.length).toBeGreaterThan(40);
  expect(feed.events.map(({ title, startsAt, endsAt }) => ({ title, startsAt, endsAt }))).toEqual(own);

  for (const date of [`${id}_2026-01-05`, id]) {
    const file = calendarIcs(await inGroup(user, (db, group) => getStoredEvents(db, group, date)), new Map());
    const dates = parseIcs(file, { from: new Date(january.from), to: new Date(january.to), maxEvents: 50 }).events;
    expect(dates.map(({ startsAt }) => startsAt.slice(8, 10))).toEqual(["05", "13", "26", "02"]);
    expect(file).toContain("LOCATION:Studio\r\nURL:https://a.pt/yoga\r\n");
  }
  // One changed on its own, by itself.
  expect(await inGroup(user, (db, group) => getStoredEvents(db, group, `${id}_2026-01-12`))).toHaveLength(1);
});

it("home's Today has the date that is today, with its own link, and another zone's hour", async () => {
  const user = await person();
  const { series } = await add(user, { timeZone: "America/New_York" });
  const today = async (day: string) => (await readHomeToday(user, new Date(`${day}T08:00:00Z`)))!.events!.items;
  expect(await today("2026-07-06")).toEqual([
    // 14:00 there on 5 January; in July both have moved on an hour.
    expect.objectContaining({ title: "Yoga", when: "19:00 (14:00 in New York)" }),
  ]);
  expect((await today("2026-07-06"))[0].href).toContain(encodeURIComponent(`event:${series!.id}_2026-07-06`));
  // Between the two changes of the clocks, in March, an hour apart from the rest.
  expect((await today("2026-03-16"))[0].when).toBe("18:00 (14:00 in New York)");
  expect(await today("2026-07-07")).toEqual([]);
});

it("the search finds every word in titles, places and notes, past and to come, whatever the accents", async () => {
  const user = await person();
  const once = (title: string, day: string, fields: Partial<Input> = {}) =>
    add(user, { title, startsAt: `${day}T10:00:00.000Z`, endsAt: `${day}T11:00:00.000Z`, repeat: null, ...fields });
  await once("Jantar de São João", "2025-06-24");
  await once("Jantar", "2026-08-01", { place: "Porto", notes: "Pagar 50% ao João" });
  await once("Almoço", "2026-09-01");
  const { series } = await add(user, { title: "Jantar do João" });
  await change(user, `${series!.id}_2026-01-12`, { title: "Jantar do João Pedro" });
  const search = async (text: string, group = user) => {
    const { upcoming, past } = await inGroup(group, (db, s) => searchEvents(db, s, text, "2026-07-01T00:00:00.000Z"));
    return [upcoming, past].map((events) => events.map(({ title, startsAt }) => `${startsAt.slice(0, 10)} ${title}`));
  };
  expect(await search("joao jantar")).toEqual([
    ["2026-07-06 Jantar do João", "2026-08-01 Jantar"],
    ["2025-06-24 Jantar de São João"],
  ]);
  expect(await search("ALMOCO")).toEqual([["2026-09-01 Almoço"], []]);
  expect(await search("50%")).toEqual([["2026-08-01 Jantar"], []]);
  expect(await search("5_%")).toEqual([[], []]);
  expect(await search("jantar", await person())).toEqual([[], []]);
});

it("links are to sites, and zones are real", () => {
  const check = (fields: Partial<Input>) => eventCreate.safeParse({ ...mondays, ...fields });
  expect(check({ link: "javascript:alert(1)" }).success).toBe(false);
  expect(check({ link: "" }).data!.link).toBeNull();
  expect(check({ link: `https://a.pt/${"é".repeat(1000)}` }).error!.issues[0].message).toMatch(/too long/);
  expect(check({ timeZone: "Mars/Base" }).success).toBe(false);
  // Not a name: a colon in it would break the calendar file.
  expect(check({ timeZone: "+01:00" }).success).toBe(false);
  expect(check({ timeZone: "Europe/Lisbon" }).data!.timeZone).toBeNull();
  for (const repeat of [
    { every: 0, unit: "day" as const },
    { every: 1, unit: "week" as const, weekdays: [7] },
    { every: 1, unit: "day" as const, until: "2026-02-31" },
  ])
    expect(check({ repeat }).success).toBe(false);
});

it("the version changes with any change to the calendar or the tasks, and only that part's", async () => {
  const user = await person();
  const version = () => inGroup(user, plannerVersion);
  let last = await version();
  expect(await version()).toEqual(last);
  const changes = async (part: "events" | "tasks", make: () => Promise<unknown>) => {
    await make();
    const now = await version();
    const other = part === "events" ? "tasks" : "events";
    expect(now[part]).not.toBe(last[part]);
    expect(now[other]).toBe(last[other]);
    last = now;
  };
  let id = "";
  await changes("events", async () => (id = (await add(user, { repeat: null })).id));
  await changes("events", () => change(user, id, { title: "Pilates" }));
  await changes("events", () => remove(user, id));
  let listId = "";
  await changes(
    "tasks",
    async () => (listId = (await inGroup(user, (db, s) => createList(db, s, user, { name: "Home" }))).id),
  );
  const task = { title: "Bins", notes: "", dueDate: null, assigneeId: null, isComplete: false, repeat: null };
  let taskId = "";
  await changes(
    "tasks",
    async () => (taskId = (await inGroup(user, (db, s) => addTask(db, s, user, listId, task))).id),
  );
  await changes("tasks", () => inGroup(user, (db, s) => updateTask(db, s, user, taskId, { assigneeIds: [user] })));
  // Another group's says nothing here.
  await add(await person());
  expect(await version()).toEqual(last);
});
