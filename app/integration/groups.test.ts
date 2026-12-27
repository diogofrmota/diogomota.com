import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, expect, it, vi } from "vitest";
import { groupActivity, socialActivity } from "../lib/activity";
import { feedCalendar, calendarFeed } from "../lib/calendar-feeds";
import { localParts } from "../lib/calendar";
import { getPool } from "../lib/db";
import { createEvent, deleteEvent, updateEvent, listUpcomingEvents } from "../lib/events";
import { HttpError } from "../lib/http";
import type { Change } from "../lib/notification-types";
import { listChanges, saveNotificationSettings, seeChanges, unseenChanges } from "../lib/notifications";
import { addDevice, removeDevice } from "../lib/push";
import { createRecipe, deleteRecipe } from "../lib/recipes";
import { sendChanges, sendReminders } from "../lib/reminders";
import {
  bringable,
  createInvite,
  createGroup,
  groupContents,
  inGroup,
  joinGroup,
  leaveGroup,
  listGroups,
  openGroup,
  openPlanner,
  readShownGroup,
  readGroup,
  renameGroup,
} from "../lib/groups";
import { addTask, createList, deleteList, deleteTask, renameList } from "../lib/tasks";
import { assertTestIsolation } from "../e2e/isolation";

// People in several groups (docs/decisions/0030), and what they are told: the
// others' changes and the reminders, up to the browser's push service (mocked).

const { sent } = vi.hoisted(() => ({ sent: [] as { endpoint: string; title: string; body: string; url: string }[] }));
vi.mock("web-push", () => ({
  default: {
    generateVAPIDKeys: () => ({ publicKey: "public", privateKey: "private" }),
    sendNotification: async ({ endpoint }: { endpoint: string }, message: string) => {
      if (endpoint.endsWith("/gone")) throw Object.assign(new Error("gone"), { statusCode: 410 });
      sent.push({ endpoint, ...JSON.parse(message) });
    },
  },
}));

assertTestIsolation();
beforeEach(() => void sent.splice(0));
afterAll(() => getPool().end());

async function person(name = "Someone") {
  const id = randomUUID();
  await getPool().query("INSERT INTO users (id, username, email, name) VALUES ($1, $2, $3, $4)", [
    id,
    `test_${id.replaceAll("-", "").slice(0, 12)}`,
    `${id}@example.test`,
    name,
  ]);
  return id;
}
async function groupOf(...people: string[]) {
  const group = await createGroup(people[0]);
  for (const other of people.slice(1)) await joinGroup(other, (await createInvite(people[0], group.id)).code);
  return group.id;
}
/** A device of the user with notifications on, on a login of its own. */
async function device(userId: string, path = randomUUID()) {
  const session = randomUUID();
  await getPool().query(
    "INSERT INTO sessions (id, user_id, token, expires_at) VALUES ($1, $2, $3, now() + interval '1 day')",
    [session, userId, session],
  );
  const endpoint = `https://fcm.googleapis.com/fcm/send/${path}`;
  await addDevice(userId, session, { endpoint, keys: { p256dh: "key", auth: "auth" } });
  return { endpoint, session };
}
const event = (title: string, startsAt: Date, assigneeIds: string[] = [], allDay = false) => ({
  title,
  startsAt: startsAt.toISOString(),
  endsAt: new Date(startsAt.getTime() + (allDay ? 24 : 1) * 3600_000).toISOString(),
  allDay,
  isGroup: !assigneeIds.length,
  assigneeIds,
});
const status = (promise: Promise<unknown>) =>
  promise.then(
    () => null,
    (error: unknown) => (error instanceof HttpError ? error.status : error),
  );

it("only a user's newest 20 devices get notifications, the one just added among them", async () => {
  const user = await person();
  const { endpoint: oldest } = await device(user);
  const { endpoint: second, session } = await device(user);
  for (let i = 0; i < 19; i++) await device(user);
  const kept = async () =>
    (await getPool().query("SELECT endpoint FROM push_subscriptions WHERE user_id = $1", [user])).rows.map(
      (row) => row.endpoint,
    );
  expect(await kept()).toHaveLength(20);
  expect(await kept()).not.toContain(oldest);
  // Known already, though the oldest now: Planner opened on it again.
  await addDevice(user, session, { endpoint: second, keys: { p256dh: "key", auth: "auth" } });
  expect(await kept()).toContain(second);
});

const newTask = (title: string) => ({
  title,
  notes: "",
  dueDate: null,
  assigneeId: null,
  isComplete: false,
  repeat: null,
});
const newRecipe = (title: string) => ({
  title,
  servings: 2,
  ingredients: ["1 leek"],
  steps: [],
  notes: "",
  sourceUrl: null,
  tags: [],
});
/** Opens the notifications: sees up to the newest shown, as the page does. */
async function look(userId: string) {
  const [newest] = await listChanges(userId);
  if (newest) await seeChanges(userId, newest.createdAt);
}
/** As if it was all done two minutes ago: the others' changes wait for a quiet minute. */
const later = (groupId: string) =>
  Promise.all([
    getPool().query("UPDATE activity SET created_at = created_at - interval '2 minutes' WHERE space_id = $1", [
      groupId,
    ]),
    getPool().query(
      `UPDATE space_members SET activity_seen_at = activity_seen_at - interval '2 minutes',
         notified_at = notified_at - interval '2 minutes' WHERE space_id = $1`,
      [groupId],
    ),
  ]);

it("Planner opens on a group ready to use, one however many pages open at once", async () => {
  const user = await person();
  const opened = await Promise.all([openPlanner(user), openPlanner(user), openPlanner(user)]);
  expect(new Set(opened.map(({ group }) => group.id)).size).toBe(1);
  expect((await openPlanner(user)).groups).toHaveLength(1);
});

it("someone in several groups: each keeps its own things, and a request is about the group it names", async () => {
  const [ana, rui, flatmate] = [await person("Ana"), await person("Rui"), await person("Eva")];
  const first = await groupOf(ana, rui);
  const flat = await groupOf(flatmate, ana);
  // Joining opens it; the other stays.
  expect((await readGroup(ana))?.id).toBe(flat);
  expect((await listGroups(ana)).map(({ id }) => id)).toEqual([first, flat]);

  const inFirst = { id: ana, group: first };
  await inGroup(inFirst, (db, group) => createEvent(db, group, ana, event("Anniversary", new Date(Date.now() + 1e8))));
  const titles = (who: Parameters<typeof inGroup>[0]) =>
    inGroup(who, async (db, group) =>
      (await listUpcomingEvents(db, group, { from: new Date().toISOString(), limit: 10 })).map(({ title }) => title),
    );
  expect(await titles(inFirst)).toEqual(["Anniversary"]);
  expect(await titles(ana)).toEqual([]);
  expect(await titles(flatmate)).toEqual([]);

  // A group of others: refused, wherever it is named.
  expect(await status(titles({ id: rui, group: flat }))).toBe(403);
  expect(await status(titles({ id: rui, group: "nonsense" }))).toBe(403);
  expect(await status(openGroup(rui, flat))).toBe(404);
  expect(await status(renameGroup(rui, flat, "Mine"))).toBe(404);
  expect(await status(groupContents(rui, flat))).toBe(404);
  expect(await readShownGroup({ id: rui, group: flat })).toBeNull();
  // A link's group that isn't theirs: the one they have open.
  expect((await openPlanner(rui, flat)).group.id).toBe(first);
  expect((await openPlanner(ana, first)).group.id).toBe(first);

  // Left: the other is open, and what was in this one is out of reach.
  await leaveGroup(ana, first);
  expect((await readGroup(ana))?.id).toBe(flat);
  expect(await status(titles(inFirst))).toBe(403);
  expect(await titles(rui)).toEqual(["Anniversary"]);
});

it("joining leaves what is in one's own group there, unless it is brought; an empty one just goes", async () => {
  const [owner, joiner] = [await person(), await person()];
  const theirs = await groupOf(owner);
  const { group: mine } = await openPlanner(joiner);
  expect(await bringable(joiner)).toBeNull();
  await createRecipe(joiner, {
    title: "Soup",
    servings: 2,
    ingredients: ["1 leek"],
    steps: [],
    notes: "",
    sourceUrl: null,
    tags: [],
  });
  expect(await bringable(joiner)).toEqual({ events: 0, lists: 0, tasks: 0, recipes: 1 });
  await joinGroup(joiner, (await createInvite(owner, theirs)).code);
  expect((await listGroups(joiner)).map(({ id }) => id)).toEqual([mine.id, theirs]);
  expect(await groupContents(joiner, mine.id)).toMatchObject({ recipes: 1 });
  expect(await groupContents(joiner, theirs)).toMatchObject({ recipes: 0 });

  const newcomer = await person();
  const { group: empty } = await openPlanner(newcomer);
  await joinGroup(newcomer, (await createInvite(owner, theirs)).code);
  expect((await listGroups(newcomer)).map(({ id }) => id)).toEqual([theirs]);
  expect((await getPool().query("SELECT 1 FROM spaces WHERE id = $1", [empty.id])).rowCount).toBe(0);
});

it("the previous release's writes keep the members right", async () => {
  const [owner, other] = [await person(), await person()];
  const group = await groupOf(owner);
  await getPool().query(
    "UPDATE users SET space_id = $2, space_color = '#EE6677', space_joined_at = now() WHERE id = $1",
    [other, group],
  );
  expect((await readGroup(owner))?.members.map(({ id }) => id)).toEqual([owner, other]);
  await getPool().query("UPDATE users SET space_id = NULL, space_color = NULL, space_joined_at = NULL WHERE id = $1", [
    other,
  ]);
  expect((await readGroup(owner))?.members.map(({ id }) => id)).toEqual([owner]);
});

it("what the others add, move and delete is told, until it is seen; not one's own", async () => {
  const [ana, rui] = [await person("Ana"), await person("Rui")];
  const group = await groupOf(ana, rui);
  await look(ana);
  const at = new Date("2027-01-15T20:00:00Z");
  const change = <T>(fn: Parameters<typeof inGroup<T>>[1]) => inGroup(rui, fn);

  const dinner = await change((db, s) => createEvent(db, s, rui, event("Dinner", at)));
  expect(await unseenChanges(ana)).toBe(1);
  expect(await unseenChanges(rui)).toBe(0);
  await look(ana);
  expect(await unseenChanges(ana)).toBe(0);

  await change((db, s) => updateEvent(db, s, rui, dinner.id, event("Dinner", new Date(at.getTime() + 3600_000))));
  const [moved] = await listChanges(ana);
  expect(moved).toMatchObject({
    kind: "event-changed",
    isNew: true,
    group: { id: group },
    data: { title: "Dinner", was: { startsAt: at.toISOString() } },
  });
  await change((db, s) => deleteEvent(db, s, rui, dinner.id));
  expect((await listChanges(ana))[0]).toMatchObject({ kind: "event-deleted", data: { title: "Dinner" } });

  // Added and deleted before she looked: nothing happened, for her.
  await look(ana);
  const list = await change((db, s) => createList(db, s, rui, { name: "Home" }));
  await look(ana);
  const task = await change((db, s) =>
    addTask(db, s, rui, list.id, {
      title: "Typo",
      notes: "",
      dueDate: null,
      assigneeId: null,
      isComplete: false,
      repeat: null,
    }),
  );
  await change((db, s) => deleteTask(db, s, rui, task.id));
  expect(await unseenChanges(ana)).toBe(0);
});

it("devices are sent what the others changed once, together, while logged in and wanted", async () => {
  const [ana, rui] = [await person("Ana"), await person("Rui")];
  const group = await groupOf(ana, rui);
  const { endpoint, session } = await device(ana);
  await device(ana, `${randomUUID()}/gone`);
  const add = (title: string) =>
    inGroup(rui, (db, s) => createEvent(db, s, rui, event(title, new Date("2027-01-15T20:00:00Z"))));
  await add("Dinner");
  await add("Cinema");
  // He may be adding more.
  await sendChanges();
  expect(sent).toEqual([]);
  await later(group);
  await sendChanges();
  await sendChanges();
  expect(sent).toEqual([
    expect.objectContaining({
      endpoint,
      title: "Planner: Rui",
      body: "Rui added 2 events",
      url: `/calendar?group=${group}`,
    }),
  ]);
  // The one whose browser took its address back is forgotten.
  const devices = await getPool().query("SELECT endpoint FROM push_subscriptions WHERE user_id = $1", [ana]);
  expect(devices.rows).toEqual([{ endpoint }]);

  // Turned off, then on: what was done meanwhile isn't sent.
  sent.splice(0);
  const settings = { reminderMinutes: 30, tasks: true };
  await saveNotificationSettings(ana, { ...settings, changes: false });
  await add("Secret");
  await later(group);
  await sendChanges();
  await saveNotificationSettings(ana, { ...settings, changes: true });
  await sendChanges();
  expect(sent).toEqual([]);

  // Logged out: its login takes it along.
  await getPool().query("DELETE FROM sessions WHERE id = $1", [session]);
  expect((await getPool().query("SELECT 1 FROM push_subscriptions WHERE user_id = $1", [ana])).rowCount).toBe(0);
});

it("reminders: each event as long before as chosen, once, to those it is for; all-day ones and tasks at 09:00", async () => {
  const [ana, rui] = [await person("Ana"), await person("Rui")];
  const group = await groupOf(ana, rui);
  const { endpoint } = await device(ana);
  const { endpoint: his } = await device(rui);
  await saveNotificationSettings(ana, { reminderMinutes: 60, tasks: true, changes: true });
  await saveNotificationSettings(rui, { reminderMinutes: null, tasks: false, changes: true });
  // Summer time in Lisbon: 09:00 is 08:00 UTC.
  await inGroup(ana, async (db, s) => {
    await createEvent(db, s, ana, event("Dentist", new Date("2030-07-10T14:00:00Z"), [ana]));
    await createEvent(db, s, ana, event("His run", new Date("2030-07-10T14:00:00Z"), [rui]));
    await createEvent(db, s, ana, event("Holiday", new Date("2030-07-09T23:00:00Z"), [], true));
    const list = await createList(db, s, ana, { name: "Home" });
    for (const [title, assigneeId] of [
      ["Bins", null],
      ["His shirts", rui],
    ] as const)
      await addTask(db, s, ana, list.id, {
        title,
        notes: "",
        dueDate: "2030-07-10",
        assigneeId,
        assigneeIds: assigneeId ? [assigneeId] : [],
        isComplete: false,
        repeat: null,
      });
  });
  const at = (time: string) => sendReminders(new Date(`2030-07-10T${time}Z`));
  await at("07:59:30");
  expect(sent).toEqual([]);
  await at("08:00:30");
  await at("08:00:30");
  expect(sent.map(({ title, body }) => [title, body]).sort()).toEqual([
    ["1 task due", "Bins"],
    ["Holiday", "Today, all day"],
  ]);
  sent.splice(0);
  await at("12:59:30");
  expect(sent).toEqual([]);
  await at("13:00:00");
  await at("13:01:00");
  expect(sent).toEqual([expect.objectContaining({ endpoint, title: "Dentist", body: "Today at 15:00" })]);
  expect(sent[0].url).toContain(`group=${group}`);
  await Promise.all([removeDevice(ana, endpoint), removeDevice(rui, his)]);
});

it("reminders: each date of a repeating event, at the hour of its clock; a deleted or moved one's isn't sent then", async () => {
  const ana = await person("Ana");
  await groupOf(ana, await person("Rui"));
  const { endpoint } = await device(ana);
  await saveNotificationSettings(ana, { reminderMinutes: 60, tasks: false, changes: false });
  const weekly = { every: 1, unit: "week" as const, weekdays: [], monthDay: null, until: null };
  // Thursdays at 14:00 in Lisbon, from 10 October 2030; the clocks go back on the 27th.
  const [yoga] = await inGroup(ana, async (db, s) => [
    await createEvent(db, s, ana, { ...event("Yoga", new Date("2030-10-10T13:00:00Z")), repeat: weekly }),
    await createEvent(db, s, ana, { ...event("Bins", new Date("2030-10-09T23:00:00Z"), [], true), repeat: weekly }),
  ]);
  const { id } = yoga.series!;
  await inGroup(ana, (db, s) => deleteEvent(db, s, ana, `${id}_2030-10-17`));
  const at = async (time: string) => {
    sent.splice(0);
    await sendReminders(new Date(`2030-${time}Z`));
    return sent.map(({ title, body }) => `${title}: ${body}`);
  };
  expect(await at("10-10T11:59:30")).toEqual([]);
  expect(await at("10-10T12:00:30")).toEqual(["Yoga: Today at 14:00"]);
  expect(await at("10-10T12:01:30")).toEqual([]);
  expect(await at("10-17T07:59:30")).toEqual([]);
  expect(await at("10-17T08:00:30")).toEqual(["Bins: Today, all day"]);
  expect(await at("10-17T12:00:30")).toEqual([]);
  // Winter time: an hour later on the world's clock.
  expect(await at("10-31T13:00:30")).toEqual(["Yoga: Today at 14:00"]);
  expect(new URL(sent[0].url, "https://x.pt").searchParams.get("p")).toBe(`event:${id}_2030-10-31`);
  await removeDevice(ana, endpoint);
});

it("the subscribed calendar has every group's events, each with its alarm for who it is for", async () => {
  const [ana, rui] = [await person("Ana"), await person("Rui")];
  await groupOf(ana, rui);
  const soon = new Date(Date.now() + 86_400_000);
  await inGroup(ana, (db, s) => createEvent(db, s, ana, event("Ours", soon)));
  await inGroup(ana, (db, s) => createEvent(db, s, ana, event("His", soon, [rui])));
  const flat = await createGroup(ana, "Flat");
  await inGroup({ id: ana, group: flat.id }, (db, s) => createEvent(db, s, ana, event("Cleaning", soon)));
  const token = new URL((await calendarFeed(ana)).url).pathname.split("/").at(-1)!;
  const parts = async () =>
    new Map(
      (await feedCalendar(token))!
        .split("BEGIN:VEVENT")
        .slice(1)
        .map((part) => [part.match(/SUMMARY:(.*)\r/)![1], part]),
    );
  let events = await parts();
  expect([...events.keys()].sort()).toEqual(["Cleaning", "Ours", "Rui: His"]);
  expect(events.get("Ours")).toContain("TRIGGER:-PT30M");
  expect(events.get("Cleaning")).toContain("BEGIN:VALARM");
  expect(events.get("Rui: His")).not.toContain("VALARM");
  await saveNotificationSettings(ana, { reminderMinutes: null, tasks: true, changes: true });
  events = await parts();
  expect(events.get("Ours")).not.toContain("VALARM");
});

it("a line about something says which, while it is there to open; Trackers' feeds never do", async () => {
  const [ana, rui] = [await person("Ana"), await person("Rui")];
  const group = await groupOf(ana, rui);
  const change = <T>(fn: Parameters<typeof inGroup<T>>[1]) => inGroup(rui, fn);
  const day = (ahead: number) => new Date(Date.now() + ahead * 86_400_000);
  const date = (at: Date) => localParts(at).date;
  const weekly = { every: 1, unit: "week" as const, weekdays: [], monthDay: null, until: null };
  const abouts = async () => new Map((await listChanges(ana)).map((item) => [described(item), item.about]));
  const described = (item: Change) => `${item.kind} ${"title" in item.data ? item.data.title : ""}`.trim();

  const dinner = await change((db, s) => createEvent(db, s, rui, event("Dinner", day(3))));
  // Weekly since two weeks ago: its next date, not the first.
  const yoga = await change((db, s) => createEvent(db, s, rui, { ...event("Yoga", day(-13)), repeat: weekly }));
  const series = yoga.series!.id;
  const list = await change((db, s) => createList(db, s, rui, { name: "Home" }));
  const task = await change((db, s) => addTask(db, s, rui, list.id, newTask("Bins")));
  const soup = await createRecipe(rui, newRecipe("Soup"));
  let about = await abouts();
  expect(about.get("event-added Dinner")).toEqual({ app: "calendar", id: dinner.id });
  expect(about.get("event-added Yoga")).toEqual({ app: "calendar", id: series, day: date(day(1)) });
  expect(about.get("list-added")).toEqual({ app: "tasks", id: list.id });
  expect(about.get("task-added Bins")).toEqual({ app: "tasks", id: task.id });
  expect(about.get("recipe-added Soup")).toEqual({ app: "recipes", id: soup.id });
  expect(about.has("joined")).toBe(true);
  expect(about.get("joined")).toBeUndefined();
  // The same in Recent activity, one's own too; what it was recorded with is never sent.
  const recent = await inGroup(rui, (db, s) => groupActivity(db, s.id, rui));
  expect(recent.find((item) => item.kind === "recipe-added")?.about).toEqual({ app: "recipes", id: soup.id });
  expect(JSON.stringify([recent, await listChanges(ana)])).not.toContain('"key"');

  // One date moved on its own: that one.
  const moved = `${series}_${date(day(8))}`;
  await change((db, s) => updateEvent(db, s, rui, moved, event("Yoga", day(9))));
  about = await abouts();
  expect(about.get("event-changed Yoga")).toEqual({ app: "calendar", id: series, day: date(day(8)) });

  // Gone, or in the bin: told, with nothing to open. Another group's thing of the same id isn't given either.
  await look(ana);
  await change((db, s) => deleteEvent(db, s, rui, series, "all"));
  await deleteRecipe(rui, soup.id);
  await change((db, s) => deleteList(db, s, rui, list.id));
  const flat = await createGroup(rui, "Flat");
  await getPool().query("UPDATE events SET space_id = $2 WHERE id = $1", [dinner.id, flat.id]);
  const left = await listChanges(ana);
  expect(left.map(({ kind }) => kind)).toEqual(
    expect.arrayContaining(["event-deleted", "recipe-deleted", "event-added"]),
  );
  expect(left.filter((item) => item.about)).toEqual([]);

  // Trackers' share the table: nothing of the kind there.
  await getPool().query(
    "INSERT INTO activity (user_id, space_id, kind, data) VALUES ($1, NULL, 'book-planned', $2::jsonb)",
    [rui, JSON.stringify({ title: "Emma", key: `book:${randomUUID()}` })],
  );
  await getPool().query("INSERT INTO friendships (user_id, friend_id, status) VALUES ($1, $2, 'accepted')", [ana, rui]);
  for (const item of await socialActivity(ana)) expect(item).not.toHaveProperty("about");
  expect((await listChanges(ana)).every((item) => item.group.id === group)).toBe(true);
});

it("a new member reads what happened since they joined, not before; one's own stays", async () => {
  const [ana, rui, eva] = [await person("Ana"), await person("Rui"), await person("Eva")];
  const group = await groupOf(ana);
  const change = <T>(fn: Parameters<typeof inGroup<T>>[1]) => inGroup(ana, fn);
  const list = await change((db, s) => createList(db, s, ana, { name: "Rui's presents" }));
  await change((db, s) => renameList(db, s, ana, list.id, "Garden"));
  await joinGroup(rui, (await createInvite(ana, group)).code);
  expect(await listChanges(rui)).toEqual([]);
  const recent = (who: string) =>
    inGroup(who, async (db, s) => (await groupActivity(db, s.id, who)).map((item) => item.kind));
  expect(await recent(rui)).toEqual(["joined"]);
  expect(await recent(ana)).toEqual(expect.arrayContaining(["list-added", "list-renamed", "joined"]));
  await change((db, s) => createList(db, s, ana, { name: "Flat" }));
  expect((await listChanges(rui)).map(({ kind }) => kind)).toEqual(["list-added"]);

  // A member from before joining was kept has their account's day (039): nothing is cut off for them.
  await joinGroup(eva, (await createInvite(ana, group)).code);
  await getPool().query(
    "UPDATE space_members SET joined_at = now() - interval '1 year' WHERE space_id = $1 AND user_id = $2",
    [group, eva],
  );
  expect((await listChanges(eva)).map(({ kind }) => kind)).toEqual(
    expect.arrayContaining(["list-renamed", "joined", "list-added"]),
  );
  // Back after leaving: from now on.
  await leaveGroup(rui, group);
  await joinGroup(rui, (await createInvite(ana, group)).code);
  expect(await listChanges(rui)).toEqual([]);
});

it("what something was before a member joined reaches them by no route, though its changes are told as one", async () => {
  const [ana, rui] = [await person("Ana"), await person("Rui")];
  const group = await groupOf(ana);
  const change = <T>(fn: Parameters<typeof inGroup<T>>[1]) => inGroup(ana, fn);
  const day = (days: number) => new Date(Date.now() + days * 24 * 3600_000);
  const dinner = await change((db, s) => createEvent(db, s, ana, event("Surprise", day(3))));
  // Known to nobody yet, it would still be told as added: seen, so it is told as moved.
  await getPool().query("UPDATE activity SET created_at = now() - interval '1 hour' WHERE space_id = $1", [group]);
  await change((db, s) => updateEvent(db, s, ana, dinner.id, event("Surprise", day(4))));
  const list = await change((db, s) => createList(db, s, ana, { name: "Rui's presents" }));
  await change((db, s) => renameList(db, s, ana, list.id, "Misc"));
  await joinGroup(rui, (await createInvite(ana, group)).code);
  await device(rui);
  await change((db, s) => updateEvent(db, s, ana, dinner.id, event("Dinner", day(5))));
  await change((db, s) => renameList(db, s, ana, list.id, "Stuff"));

  const told = await listChanges(rui);
  const recent = await inGroup(rui, (db, s) => groupActivity(db, s.id, rui));
  for (const feed of [told, recent]) {
    expect(feed.find(({ kind }) => kind === "list-renamed")?.data).toEqual({ name: "Stuff", was: "Misc" });
    const change = feed.find(({ kind }) => kind === "event-changed");
    // From the day it was on as they joined, not the one before that.
    const { was, startsAt } = change?.data as { was: { startsAt: string }; startsAt: string };
    expect(Math.round((Date.parse(startsAt) - Date.parse(was.startsAt)) / 3600_000)).toBe(24);
    expect(JSON.stringify(feed)).not.toMatch(/presents|Surprise/);
  }
  await getPool().query("UPDATE activity SET created_at = created_at - interval '1 hour' WHERE space_id = $1", [group]);
  await getPool().query(
    "UPDATE space_members SET notified_at = notified_at - interval '1 hour', activity_seen_at = activity_seen_at - interval '1 hour' WHERE space_id = $1 AND user_id = $2",
    [group, rui],
  );
  await sendChanges();
  const push = sent.map(({ body }) => body).join("\n");
  expect(push).toContain("renamed the list Misc to Stuff");
  expect(push).toContain("moved Dinner from");
  expect(push).not.toMatch(/presents|Surprise/);
});

it("a group's new name says what it was: one typed over somebody else's newer one is refused", async () => {
  const [ana, rui] = [await person("Ana"), await person("Rui")];
  const group = await groupOf(ana, rui);
  expect((await renameGroup(ana, group, "Casa", { name: null })).name).toBe("Casa");
  await expect(renameGroup(rui, group, "Home", { name: null })).rejects.toMatchObject({
    status: 409,
    message: "Somebody else named the group “Casa” meanwhile.",
  });
  // Sent twice, or typed by both: there already.
  expect((await renameGroup(rui, group, "Casa", { name: null })).name).toBe("Casa");
  expect((await renameGroup(rui, group, "Home", { name: "Casa" })).name).toBe("Home");
  await renameGroup(ana, group, null, { name: "Home" });
  expect(await status(renameGroup(rui, group, "Flat", { name: "Home" }))).toBe(409);
  // An older page doesn't say: the last one stays.
  expect((await renameGroup(rui, group, "Flat")).name).toBe("Flat");
});
