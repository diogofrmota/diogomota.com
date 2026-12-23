import "server-only";
import type { PoolClient } from "pg";
import type { z } from "./zod";
import { allDayInstants, calendarColors, type FollowedCalendarInfo } from "./calendar";
import { query, transaction } from "./db";
import type { Group } from "./group-types";
import { idOf, inGroup, type Who } from "./groups";
import { portugueseHolidays } from "./holidays";
import { HttpError } from "./http";
import { IcsError, parseIcs, type IcsEvent } from "./ics";
import { safeFetch, SafeFetchError } from "./safe-fetch";
import { isUuid, type calendarChange, type calendarLink } from "./schemas";

// The calendars a group follows by their link (.ics), and Portugal's holidays
// (followed_calendars, 041_followed_calendars.sql). Their events are events of the
// group's that know their calendar (events.calendar_id): shown to everyone in the
// group, changed by nobody (lib/events.ts), and gone with it. They are read when
// the calendar is followed, once a day after that (lib/calendar-imports.ts looks
// every hour) and when someone asks.
//
// A link is often a secret: whoever has it reads that calendar. It is never sent
// to a browser again (only its site is: "calendar.google.com"), nor written in the
// log: what goes wrong with one is said without it.

/** The most calendars a group follows, besides Benfica's games and the holidays. */
export const maxLinks = 10;
const maxBytes = 5_000_000;
const maxEvents = 2000;
/** What of a calendar is kept: from three months ago to a little over a year from now. */
const keepPast = 92 * 86_400_000;
const keepNext = 400 * 86_400_000;
/** How long after the last check another is due, and after one that failed. */
const checkEvery = 24 * 60 * 60_000;
const retryEvery = 6 * 60 * 60_000;

type Row = Omit<FollowedCalendarInfo, "site" | "syncedAt"> & { url: string | null; syncedAt: Date | null };
const columns = `id, kind, url, name, color, created_by AS "addedBy", synced_at AS "syncedAt", problem`;
const toInfo = ({ url, syncedAt, ...row }: Row): FollowedCalendarInfo => ({
  ...row,
  site: url && new URL(url).hostname,
  syncedAt: syncedAt?.toISOString() ?? null,
});

/** The calendars the group follows by link, and the holidays, the first followed first. */
export async function listFollowed(db: PoolClient, group: Pick<Group, "id">): Promise<FollowedCalendarInfo[]> {
  const { rows } = await db.query<Row>(
    `SELECT ${columns} FROM followed_calendars WHERE space_id = $1 ORDER BY created_at, id`,
    [group.id],
  );
  return rows.map(toInfo);
}

async function oneOf(db: PoolClient, group: Group, id: string, lock = ""): Promise<Row> {
  const { rows } = isUuid(id)
    ? await db.query<Row>(`SELECT ${columns} FROM followed_calendars WHERE space_id = $1 AND id = $2 ${lock}`, [
        group.id,
        id,
      ])
    : { rows: [] };
  if (!rows[0]) throw new HttpError("Your group doesn't follow this calendar any more.", 404);
  return rows[0];
}

type Loaded = { name: string | null; events: IcsEvent[] };

// A name may be written with a dot at its end, and is the same site.
const siteOf = (url: string) => new URL(url).hostname.replace(/\.$/, "");
const thisSite = () => siteOf(process.env.AUTH_URL ?? "http://localhost:3000");

/** What is in the calendar a link opens. Refused with what to do about it, never naming the link. */
async function loadLink(url: string, now = Date.now()): Promise<Loaded> {
  try {
    // Planner's own link would bring the group's events back in as copies, and copies of those the next day.
    const own = () => new HttpError("That is this site's own calendar link. Its events are already here.");
    if (siteOf(url) === thisSite()) throw own();
    const response = await safeFetch(url, {
      maxBytes,
      timeoutMs: 20_000,
      accept: "text/calendar, text/plain;q=0.5, */*;q=0.1",
    });
    if (siteOf(response.url) === thisSite()) throw own();
    if ([401, 403, 404, 410].includes(response.status))
      throw new HttpError("That link doesn't open a calendar, or not any more. Copy it again from where it is from.");
    if (response.status !== 200)
      throw new HttpError("That calendar's site isn't answering as it should. Try again later.");
    return parseIcs(response.body.toString("utf8"), {
      from: new Date(now - keepPast),
      to: new Date(now + keepNext),
      maxEvents,
    });
  } catch (error) {
    if (error instanceof HttpError) throw error;
    if (error instanceof IcsError) throw new HttpError(error.message);
    if (error instanceof SafeFetchError)
      throw new HttpError(
        error.reason === "too-large" ? "That calendar is too large to follow (over 5 MB)." : error.message,
      );
    // Its message could have the link, or what is in the calendar, in it: only what kind of error it was.
    console.error("Reading a followed calendar failed", error instanceof Error ? error.name : typeof error);
    throw new HttpError("That calendar couldn't be read.");
  }
}

/** The holidays of last year, this one and the next. */
function holidays(now = Date.now()): Loaded {
  const year = new Date(now).getUTCFullYear();
  return {
    name: null,
    events: [year - 1, year, year + 1]
      .flatMap(portugueseHolidays)
      .map(({ date, name }) => ({ key: date, title: name, allDay: true, ...allDayInstants(date, date)! })),
  };
}

/**
 * Brings a calendar's events in step with what was read: each known by its key, so
 * one that moved is still the same event. In the caller's transaction, after the
 * group's row and then the calendar's are locked.
 */
async function storeEvents(db: PoolClient, groupId: string, calendarId: string, events: IcsEvent[]) {
  const ids = events.map((event) => `${calendarId}:${event.key}`);
  await db.query(
    `INSERT INTO events (space_id, calendar_id, is_group, source_id, title, starts_at, ends_at, all_day)
     SELECT DISTINCT ON (source_id) $1::uuid, $2::uuid, true, source_id, title, starts_at, ends_at, all_day
     FROM unnest($3::text[], $4::text[], $5::timestamptz[], $6::timestamptz[], $7::boolean[])
       AS e (source_id, title, starts_at, ends_at, all_day)
     ON CONFLICT (space_id, source_id) WHERE source_id IS NOT NULL DO UPDATE
       SET title = EXCLUDED.title, starts_at = EXCLUDED.starts_at, ends_at = EXCLUDED.ends_at, all_day = EXCLUDED.all_day
       WHERE (events.title, events.starts_at, events.ends_at, events.all_day)
         IS DISTINCT FROM (EXCLUDED.title, EXCLUDED.starts_at, EXCLUDED.ends_at, EXCLUDED.all_day)`,
    [
      groupId,
      calendarId,
      ids,
      events.map((event) => event.title),
      events.map((event) => event.startsAt),
      events.map((event) => event.endsAt),
      events.map((event) => event.allDay),
    ],
  );
  await db.query("DELETE FROM events WHERE calendar_id = $1 AND NOT (source_id = ANY($2::text[]))", [calendarId, ids]);
  await db.query("UPDATE followed_calendars SET synced_at = now(), checked_at = now(), problem = NULL WHERE id = $1", [
    calendarId,
  ]);
}

/** One group's changes to what it follows, one after the other: the limit holds, and nothing is there twice. */
async function lockFollowing(db: PoolClient, groupId: string) {
  await db.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [`followed-calendars:${groupId}`]);
}

/** A color none of the group's other calendars has, while there is one. */
async function freeColor(db: PoolClient, group: Group): Promise<string> {
  const taken = (await listFollowed(db, group)).map((calendar) => calendar.color);
  return (calendarColors.find(({ hex }) => !taken.includes(hex)) ?? calendarColors[0]).hex;
}

/** Follows the calendar of a link: read first, so one that can't be is refused. Again, it is the one there already. */
export async function followLink(
  who: Who,
  userId: string,
  { url, name, color }: z.output<typeof calendarLink>,
): Promise<FollowedCalendarInfo> {
  const already = async (db: PoolClient, group: Group) => {
    const { rows } = await db.query<Row>(`SELECT ${columns} FROM followed_calendars WHERE space_id = $1 AND url = $2`, [
      group.id,
      url,
    ]);
    if (rows[0]) return toInfo(rows[0]);
    const links = (await listFollowed(db, group)).filter((calendar) => calendar.kind === "link");
    if (links.length >= maxLinks)
      throw new HttpError(`A group can follow up to ${maxLinks} calendars. Remove one first.`, 409);
    return null;
  };
  // Before reading it, which takes a while; no lock is held meanwhile.
  const [there, groupId] = await inGroup(who, async (db, group) => [await already(db, group), group.id] as const);
  if (there) return there;
  const loaded = await loadLink(url);
  return inGroup({ id: userId, group: groupId }, async (db, group) => {
    await lockFollowing(db, group.id);
    const there = await already(db, group);
    if (there) return there;
    const { rows } = await db.query<{ id: string }>(
      `INSERT INTO followed_calendars (space_id, kind, url, name, color, created_by)
       VALUES ($1, 'link', $2, $3, $4, $5) RETURNING id`,
      [
        group.id,
        url,
        name ?? loaded.name ?? new URL(url).hostname.slice(0, 60),
        color ?? (await freeColor(db, group)),
        userId,
      ],
    );
    await storeEvents(db, group.id, rows[0].id, loaded.events);
    return toInfo(await oneOf(db, group, rows[0].id));
  });
}

/** Follows Portugal's holidays, once. */
export async function followHolidays(db: PoolClient, group: Group, userId: string): Promise<FollowedCalendarInfo> {
  await lockFollowing(db, group.id);
  const there = (await listFollowed(db, group)).find((calendar) => calendar.kind === "holidays");
  if (there) return there;
  const { rows } = await db.query<{ id: string }>(
    `INSERT INTO followed_calendars (space_id, kind, name, color, created_by)
     VALUES ($1, 'holidays', 'Portuguese holidays', $2, $3) RETURNING id`,
    [group.id, await freeColor(db, group), userId],
  );
  await storeEvents(db, group.id, rows[0].id, holidays().events);
  return toInfo(await oneOf(db, group, rows[0].id));
}

/** Another name or color. */
export async function changeFollowed(
  db: PoolClient,
  group: Group,
  id: string,
  { name, color }: z.output<typeof calendarChange>,
): Promise<FollowedCalendarInfo> {
  await oneOf(db, group, id, "FOR UPDATE");
  await db.query("UPDATE followed_calendars SET name = $2, color = $3 WHERE id = $1", [id, name, color]);
  return toInfo(await oneOf(db, group, id));
}

/** Stops following it: all its events go with it (events.calendar_id cascades). */
export async function unfollow(db: PoolClient, group: Group, id: string): Promise<null> {
  if (isUuid(id)) await db.query("DELETE FROM followed_calendars WHERE space_id = $1 AND id = $2", [group.id, id]);
  return null;
}

/**
 * Reads a calendar again and brings its events in step. What was wrong is kept, to
 * say it in the group's settings, and the events stay as they were. Null when it is
 * no longer followed.
 */
async function check(id: string, now = Date.now()): Promise<HttpError | null> {
  const { rows } = await query<{ url: string | null }>("SELECT url FROM followed_calendars WHERE id = $1", [id]);
  if (!rows[0]) return null;
  const { url } = rows[0];
  const loaded = url ? await loadLink(url, now).catch((error: HttpError) => error) : holidays(now);
  if (loaded instanceof Error) {
    await query("UPDATE followed_calendars SET checked_at = now(), problem = $2 WHERE id = $1", [id, loaded.message]);
    return loaded;
  }
  await transaction(async (db) => {
    // The group's row before the calendar's (lib/groups.ts, Locking); both may have gone, or moved, meanwhile.
    const group = await db.query<{ id: string }>(
      "SELECT id FROM spaces WHERE id = (SELECT space_id FROM followed_calendars WHERE id = $1) FOR KEY SHARE",
      [id],
    );
    if (!group.rows[0]) return;
    const calendar = await db.query("SELECT 1 FROM followed_calendars WHERE id = $1 AND space_id = $2 FOR UPDATE", [
      id,
      group.rows[0].id,
    ]);
    if (calendar.rowCount) await storeEvents(db, group.rows[0].id, id, loaded.events);
  });
  return null;
}

/** Check now, for one of the group's: refused with what was wrong. */
export async function checkFollowed(who: Who, id: string): Promise<FollowedCalendarInfo> {
  const groupId = await inGroup(who, async (db, group) => {
    await oneOf(db, group, id);
    return group.id;
  });
  const problem = await check(id);
  if (problem) throw problem;
  return inGroup({ id: idOf(who), group: groupId }, async (db, group) => toInfo(await oneOf(db, group, id)));
}

/** The daily check of every group's: those due, one at a time. Returns how many were read well. */
export async function syncDueCalendars(now = Date.now()): Promise<number> {
  const { rows } = await query<{ id: string }>(
    `SELECT id FROM followed_calendars
     WHERE checked_at IS NULL OR checked_at <= $1 OR (problem IS NOT NULL AND checked_at <= $2)
     ORDER BY checked_at NULLS FIRST`,
    [new Date(now - checkEvery), new Date(now - retryEvery)],
  );
  let synced = 0;
  for (const { id } of rows) {
    try {
      if (!(await check(id, now))) synced++;
    } catch (error) {
      console.error("Bringing a followed calendar in step failed", error instanceof Error ? error.name : typeof error);
    }
  }
  return synced;
}
