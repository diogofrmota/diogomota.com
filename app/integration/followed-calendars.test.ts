import { randomUUID } from "node:crypto";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { feedCalendar } from "../lib/calendar-feeds";
import { getPool } from "../lib/db";
import { deleteEvent, listEvents, updateEvent } from "../lib/events";
import {
  changeFollowed,
  checkFollowed,
  followHolidays,
  followLink,
  listFollowed,
  syncDueCalendars,
  unfollow,
} from "../lib/followed-calendars";
import { createGroup, createInvite, inGroup, joinGroup, leaveGroup } from "../lib/groups";
import { calendarLink } from "../lib/schemas";
import { assertTestIsolation } from "../e2e/isolation";

assertTestIsolation();

// A calendar's site: https://local-<port>.test/… (lib/safe-fetch.ts).
let server: Server;
let site = "";
let answer = { status: 200, body: "" };
beforeAll(async () => {
  vi.stubEnv("E2E_TEST_HOOKS", "1");
  server = createServer((_request, response) => response.writeHead(answer.status).end(answer.body));
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  site = `https://local-${(server.address() as AddressInfo).port}.test`;
});
afterAll(async () => {
  server.close();
  await getPool().end();
});
afterEach(() => vi.restoreAllMocks());

async function user(name: string | null = null) {
  const id = randomUUID();
  await getPool().query("INSERT INTO users (id, username, email, name) VALUES ($1, $2, $3, $4)", [
    id,
    `test_${id.replaceAll("-", "").slice(0, 12)}`,
    `${id}@example.test`,
    name,
  ]);
  return id;
}
async function alone(name?: string) {
  const id = await user(name);
  return { id, group: await createGroup(id) };
}
async function pair() {
  const mine = await alone("Ana Silva");
  const other = await user("Rui");
  await joinGroup(other, (await createInvite(mine.id, mine.group.id)).code);
  return { ...mine, other };
}
const stamp = (days: number, hour = 10) => {
  const date = new Date(Date.now() + days * 86_400_000);
  return `${date.toISOString().slice(0, 10).replace(/-/g, "")}T${String(hour).padStart(2, "0")}0000Z`;
};
const calendar = (events: { uid: string; title: string; at: string }[], name = "Work") =>
  [
    "BEGIN:VCALENDAR",
    `X-WR-CALNAME:${name}`,
    ...events.flatMap(({ uid, title, at }) => [
      "BEGIN:VEVENT",
      `UID:${uid}`,
      `DTSTART:${at}`,
      "DURATION:PT1H",
      `SUMMARY:${title}`,
      "END:VEVENT",
    ]),
    "END:VCALENDAR",
  ].join("\r\n");
const link = (path: string, more: object = {}) => calendarLink.parse({ url: `${site}/${path}`, ...more });
const events = (id: string) => inGroup(id, (db, group) => listEvents(db, group));

it("a calendar followed by its link: its events in step, read-only, and gone with it", async () => {
  const { id, group } = await alone();
  answer = {
    status: 200,
    body: calendar([
      { uid: "a", title: "Meeting", at: stamp(2) },
      { uid: "b", title: "Review", at: stamp(3) },
    ]),
  };
  const followed = await followLink(id, id, link("secret.ics"));
  expect(followed).toMatchObject({ kind: "link", name: "Work", addedBy: id, problem: null });
  // The link never comes back, only its site.
  expect(JSON.stringify(followed)).not.toContain("secret");
  expect(followed.site).toBe(new URL(site).hostname);
  // Sent again: the one there already.
  expect((await followLink(id, id, link("secret.ics"))).id).toBe(followed.id);

  const [meeting] = await events(id);
  expect(meeting).toMatchObject({
    title: "Meeting",
    isGroup: true,
    calendar: { id: followed.id, kind: "link", name: "Work", color: followed.color },
  });
  const { title, startsAt, endsAt } = meeting;
  await expect(
    inGroup(id, (db, s) =>
      updateEvent(db, s, id, meeting.id, {
        title: `${title}!`,
        startsAt,
        endsAt,
        allDay: false,
        isGroup: true,
        assigneeIds: [],
      }),
    ),
  ).rejects.toMatchObject({ status: 403 });
  await expect(inGroup(id, (db, s) => deleteEvent(db, s, id, meeting.id))).rejects.toMatchObject({ status: 403 });

  // A day later: one moved (the same event still), one gone, one new.
  answer.body = calendar([
    { uid: "a", title: "Meeting", at: stamp(4) },
    { uid: "c", title: "Lunch", at: stamp(1) },
  ]);
  await syncDueCalendars();
  expect((await events(id)).map((event) => event.title)).toEqual(["Meeting", "Review"]);
  await syncDueCalendars(Date.now() + 25 * 3_600_000);
  const after = await events(id);
  expect(after.map((event) => event.title)).toEqual(["Lunch", "Meeting"]);
  expect(after[1].id).toBe(meeting.id);

  const renamed = await inGroup(id, (db, s) => changeFollowed(db, s, followed.id, { name: "Job", color: "#2D9C6F" }));
  expect(renamed.name).toBe("Job");
  expect((await events(id))[0].calendar).toMatchObject({ name: "Job", color: "#2D9C6F" });

  await inGroup(id, (db, s) => unfollow(db, s, followed.id));
  await inGroup(id, (db, s) => unfollow(db, s, followed.id));
  expect(await events(id)).toEqual([]);
  expect(await inGroup(id, listFollowed)).toEqual([]);
  expect(group.id).toBeTruthy();
});

it("a link that stops working keeps its events and says so, without the link anywhere", async () => {
  const logged = vi.spyOn(console, "error").mockImplementation(() => {});
  const { id } = await alone();
  answer = { status: 200, body: calendar([{ uid: "a", title: "Meeting", at: stamp(2) }]) };
  const followed = await followLink(id, id, link("secret.ics", { name: "Mine" }));
  answer = { status: 404, body: "" };
  const refused = await checkFollowed(id, followed.id).catch((error: Error) => error);
  expect((refused as Error).message).toContain("doesn't open a calendar");
  const [now] = await inGroup(id, listFollowed);
  expect(now).toMatchObject({ name: "Mine", problem: (refused as Error).message });
  expect(await events(id)).toHaveLength(1);
  answer = { status: 200, body: "<html>Log in</html>" };
  await expect(followLink(id, id, link("other-secret.ics"))).rejects.toMatchObject({ status: 400 });
  expect(JSON.stringify([now, logged.mock.calls])).not.toContain("secret");

  answer = { status: 200, body: calendar([]) };
  expect((await checkFollowed(id, followed.id)).problem).toBeNull();
  expect(await events(id)).toEqual([]);
});

it("this site's own link isn't followed, however its name is written", async () => {
  const before = process.env.AUTH_URL;
  vi.stubEnv("AUTH_URL", "https://planner.test");
  try {
    const { id } = await alone();
    for (const host of ["planner.test", "PLANNER.test", "planner.test."]) {
      const own = calendarLink.parse({ url: `https://${host}/feed.ics` });
      await expect(followLink(id, id, own), host).rejects.toThrow("this site's own calendar link");
    }
  } finally {
    vi.stubEnv("AUTH_URL", before);
  }
});

it("another group can't see, check, change or remove a calendar", async () => {
  const { id } = await alone();
  const stranger = await alone();
  answer = { status: 200, body: calendar([{ uid: "a", title: "Meeting", at: stamp(2) }]) };
  const { id: calendarId } = await followLink(id, id, link("a.ics"));
  expect(await inGroup(stranger.id, listFollowed)).toEqual([]);
  await expect(checkFollowed(stranger.id, calendarId)).rejects.toMatchObject({ status: 404 });
  await expect(
    inGroup(stranger.id, (db, s) => changeFollowed(db, s, calendarId, { name: "X", color: "#2D9C6F" })),
  ).rejects.toMatchObject({ status: 404 });
  await inGroup(stranger.id, (db, s) => unfollow(db, s, calendarId));
  expect(await events(id)).toHaveLength(1);
});

it("the holidays are followed once; a link leaves with whoever added it, the holidays stay", async () => {
  const { id, other } = await pair();
  const follow = () => inGroup(id, (db, s) => followHolidays(db, s, other));
  const [one, two] = await Promise.all([follow(), follow()]);
  expect(one.id).toBe(two.id);
  answer = { status: 200, body: calendar([{ uid: "a", title: "Rui's shift", at: stamp(2) }]) };
  await followLink(other, other, link("rui.ics"));
  const year = new Date().getUTCFullYear();
  const holidays = (await events(id)).filter((event) => event.calendar?.kind === "holidays");
  expect(holidays).toHaveLength(39);
  expect(holidays.some((event) => event.title === "Christmas Day" && event.startsAt.startsWith(`${year}-12-25`))).toBe(
    true,
  );
  await leaveGroup(other, (await inGroup(id, async (_db, s) => s)).id);
  expect((await inGroup(id, listFollowed)).map((calendar) => calendar.kind)).toEqual(["holidays"]);
  expect((await events(id)).some((event) => event.title === "Rui's shift")).toBe(false);
});

it("joining a group with everything along: a calendar both follow stays once", async () => {
  const mine = await alone();
  const theirs = await alone();
  answer = { status: 200, body: calendar([{ uid: "a", title: "Match", at: stamp(2) }], "Club") };
  await followLink(mine.id, mine.id, link("club.ics"));
  await followLink(mine.id, mine.id, link("mine.ics"));
  await followLink(theirs.id, theirs.id, link("club.ics"));
  await joinGroup(mine.id, (await createInvite(theirs.id, theirs.group.id)).code, { bring: true });
  expect(await inGroup(theirs.id, listFollowed)).toHaveLength(2);
  expect(await events(theirs.id)).toHaveLength(2);
});

it("in the subscribed calendar, the other's events have their name, and followed ones no alarm", async () => {
  const { id, other, group } = await pair();
  answer = { status: 200, body: calendar([{ uid: "a", title: "Shift", at: stamp(2) }]) };
  await followLink(id, id, link("shifts.ics"));
  await inGroup(id, (db, s) => followHolidays(db, s, id));
  for (const [title, who] of [
    ["Dentist", other],
    ["Haircut", id],
  ]) {
    const { rows } = await getPool().query(
      `INSERT INTO events (space_id, title, starts_at, ends_at, is_group)
       VALUES ($1, $2, now() + interval '1 day', now() + interval '25 hours', false) RETURNING id`,
      [group.id, title],
    );
    await getPool().query("INSERT INTO event_assignees (event_id, user_id) VALUES ($1, $2)", [rows[0].id, who]);
  }
  const token = randomUUID().replaceAll("-", "");
  await getPool().query("INSERT INTO calendar_feeds (user_id, token) VALUES ($1, $2)", [id, token]);
  const feed = (await feedCalendar(token))!;
  expect(feed).toContain("SUMMARY:Rui: Dentist\r\n");
  expect(feed).toContain("SUMMARY:Haircut\r\n");
  expect(feed).toContain("SUMMARY:Shift\r\nDESCRIPTION:From: Work\r\n");
  expect(feed).not.toContain("Christmas Day");
  expect(feed.match(/BEGIN:VALARM/g)).toHaveLength(1);
});
