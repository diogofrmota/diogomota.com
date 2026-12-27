import "server-only";
import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { z } from "./zod";
import { recordActivity } from "./activity";
import { eventPartNames, eventParts, localParts, withParts, type CalendarEvent, type EventFields } from "./calendar";
import {
  asRepeating,
  byStart,
  changeRepeating,
  endBefore,
  isOccurrence,
  nextOrLast,
  occurrence,
  occurrenceId,
  occurrenceOf,
  occurrencesFrom,
  occurrencesIn,
  repeatProblem,
  repeats,
  repeatScopes,
  startDay,
  type RepeatingEvent,
  type RepeatScope,
  type StoredEvent,
} from "./event-repeats";
import { HttpError } from "./http";
import { foldText } from "./quick-add-words";
import { eventInput, instant, isUuid, uuid } from "./schemas";
import type { Group } from "./group-types";

// A group's events. Every function runs in inGroup's transaction (lib/groups.ts),
// with the group's rows locked for sharing, so its members can't change halfway.
//
// A repeating event is one row, its first date with its rule (lib/event-repeats.ts),
// and each date is worked out as it is read. A date changed on its own is a row too
// (series_id, series_day), and its day one of the ones the rule leaves out
// (repeat_skips), as a deleted date's is.

/**
 * An event changed: all its fields and, with `was`, the ones it had when the form
 * opened, so that only what was changed in it is (updateEvent). Without it (a page
 * from an older release), every field is replaced. `scope`: which dates of a repeating
 * one. `newId`: the id of the event the later dates become, when they are changed apart
 * from the ones before, so one sent twice is there once. `first`: when the repeating event's
 * first date started as the form opened, so one that moves them all isn't made twice.
 */
export const eventChange = z.intersection(
  eventInput,
  z.object({
    was: z.object(eventInput.shape).optional(),
    scope: z.enum(repeatScopes, { error: "Choose which dates to change." }).optional(),
    newId: uuid.optional(),
    first: instant.optional(),
  }),
);

/** A new event, with the id the browser gave it, so one sent twice (the first answer lost) is there once. */
export const eventCreate = z.intersection(eventInput, z.object({ id: uuid.optional() }));

const columns = `e.id, e.title, e.starts_at AS "startsAt", e.ends_at AS "endsAt", e.all_day AS "allDay",
    e.is_group AS "isGroup", e.source_id AS "sourceId", e.place, e.link, e.notes, e.time_zone AS "timeZone", e.repeat,
    e.repeat_skips::text[] AS skips, e.series_id AS "seriesId", e.series_day::text AS "seriesDay",
    (SELECT json_build_object('id', c.id, 'kind', c.kind, 'name', c.name, 'color', c.color)
      FROM followed_calendars c WHERE c.id = e.calendar_id) AS calendar,
    ARRAY(SELECT a.user_id FROM event_assignees a WHERE a.event_id = e.id ORDER BY a.user_id) AS "assigneeIds"`;

type Row = Omit<StoredEvent, "startsAt" | "endsAt" | "series" | "skips"> & {
  startsAt: Date;
  endsAt: Date;
  skips: string[];
  seriesId: string | null;
  seriesDay: string | null;
};
/** An event as its row has it. One changed on its own goes by its date's id, as the others of its event do. */
function toEvent({ seriesId, seriesDay, skips, ...row }: Row): StoredEvent {
  const changed = seriesId && seriesDay;
  return {
    ...row,
    ...(changed && { id: occurrenceId(seriesId, seriesDay), series: { id: seriesId, day: seriesDay, changed: true } }),
    ...(row.repeat && { skips }),
    startsAt: row.startsAt.toISOString(),
    endsAt: row.endsAt.toISOString(),
  };
}
async function readRows(db: PoolClient, group: Group, where: string, params: unknown[] = []): Promise<StoredEvent[]> {
  const { rows } = await db.query<Row>(`SELECT ${columns} FROM events e WHERE e.space_id = $1 AND ${where}`, [
    group.id,
    ...params,
  ]);
  return rows.map(toEvent);
}

/** The most dates of repeating events in one answer: far more than a calendar shows. */
const datesMax = 20_000;

/**
 * The group's events that overlap from..to (UTC instants), a repeating one on each of its
 * dates; without a range, all of them, a repeating one once, on its first date.
 */
export async function listEvents(
  db: PoolClient,
  group: Group,
  range?: { from: string; to: string },
): Promise<CalendarEvent[]> {
  if (!range) {
    const all = await readRows(db, group, "true");
    return all.flatMap((event) => (repeats(event) ? occurrencesFrom(event, event.startsAt, 1) : [event])).sort(byStart);
  }
  const { from, to } = range;
  const found = await readRows(db, group, "(e.ends_at > $2 OR e.repeat IS NOT NULL) AND e.starts_at < $3", [from, to]);
  const events: CalendarEvent[] = [];
  let dates = 0;
  for (const event of found) {
    const its = repeats(event) ? occurrencesIn(event, from, to) : [event];
    if (repeats(event)) dates += its.length;
    if (dates > datesMax) throw new HttpError("Too many events repeat in those days. Look at fewer at a time.");
    for (const each of its) events.push(each);
  }
  return events.sort(byStart);
}

/**
 * The events as they are stored, a repeating one with its rule, and with it its dates changed
 * on their own: for a calendar file, and Download my data (all of them, without a range).
 */
export async function listStoredEvents(
  db: PoolClient,
  group: Group,
  range?: { from: string; to: string },
): Promise<StoredEvent[]> {
  const inRange = `CASE WHEN e.repeat IS NOT NULL THEN e.starts_at < $3
      AND coalesce((e.repeat->>'until')::date >= ($2::timestamptz)::date - 1, true)
    ELSE e.series_id IS NOT NULL OR (e.ends_at > $2 AND e.starts_at < $3) END`;
  const order = "ORDER BY e.starts_at, e.id";
  if (!range) return readRows(db, group, `true ${order}`);
  const { from, to } = range;
  const found = await readRows(db, group, `${inRange} ${order}`, [from, to]);
  const repeating = new Set(found.filter(repeats).map(({ id }) => id));
  return found.filter(
    ({ series, startsAt, endsAt }) => !series || repeating.has(series.id) || (endsAt > from && startsAt < to),
  );
}

/** The agenda's: the group's first `limit` events that end after `from` (a UTC instant), by when they start. */
export async function listUpcomingEvents(
  db: PoolClient,
  group: Group,
  { from, limit }: { from: string; limit: number },
): Promise<CalendarEvent[]> {
  const once = await readRows(db, group, "e.repeat IS NULL AND e.ends_at > $2 ORDER BY e.starts_at, e.id LIMIT $3", [
    from,
    limit,
  ]);
  const repeating = (await readRows(db, group, "e.repeat IS NOT NULL")).filter(repeats);
  // Of each, only the dates before the last of those there are already.
  let events = once;
  for (const event of repeating)
    events = [...events, ...occurrencesFrom(event, from, limit, events[limit - 1]?.startsAt)]
      .sort(byStart)
      .slice(0, limit);
  return events;
}

/**
 * The group's events a user has pinned (lib/event-pins.ts) that aren't over at `now` (a UTC
 * instant): a repeating one once, on its next date, one changed on its own too.
 */
export async function listPinned(db: PoolClient, group: Group, userId: string, now: string): Promise<CalendarEvent[]> {
  const found = await readRows(
    db,
    group,
    `EXISTS (SELECT 1 FROM event_pins p WHERE p.user_id = $2 AND p.event_id IN (e.id, e.series_id))
       AND (e.repeat IS NOT NULL OR e.ends_at > $3)`,
    [userId, now],
  );
  const next = new Map<string, CalendarEvent>();
  for (const event of found
    .flatMap((event) => (repeats(event) ? occurrencesFrom(event, now, 1) : [event]))
    .sort(byStart)) {
    const pin = event.series?.id ?? event.id;
    if (!next.has(pin)) next.set(pin, event);
  }
  return [...next.values()];
}

/** Letters without their accents, in SQL, as foldText does. */
const folded = (text: string) =>
  `translate(lower(${text}), 'áàâãäåçéèêëíìîïñóòôõöúùûüý', 'aaaaaaceeeeiiiinooooouuuuy')`;
/** The most events a search answers with, of those to come and of those past. */
const searchLimit = 50;

/**
 * The group's events with every one of the words in their title, place or notes, whatever
 * their accents: the ones to come, the soonest first, and the past ones, the latest first. A
 * repeating one is there once, on its next date (or its last).
 */
export async function searchEvents(
  db: PoolClient,
  group: Group,
  text: string,
  now = new Date().toISOString(),
): Promise<{ upcoming: CalendarEvent[]; past: CalendarEvent[] }> {
  const words = foldText(text).split(/\s+/).filter(Boolean);
  // The group's own rows only, by their index: a few thousand at most, so no index of the words.
  const matches = `NOT EXISTS (SELECT 1 FROM unnest($2::text[]) word
    WHERE strpos(${folded("e.title || ' ' || e.place || ' ' || e.notes")}, word) = 0)`;
  const once = (which: string) =>
    readRows(db, group, `${matches} AND e.repeat IS NULL AND ${which} LIMIT ${searchLimit}`, [words, now]);
  const upcoming = await once("e.ends_at > $3 ORDER BY e.starts_at, e.id");
  const past = await once("e.ends_at <= $3 ORDER BY e.starts_at DESC, e.id");
  const repeating = (await readRows(db, group, `${matches} AND e.repeat IS NOT NULL`, [words])).filter(repeats);
  // Not each date of it changed on its own too.
  const own = ({ series }: CalendarEvent) => !series || !repeating.some(({ id }) => id === series.id);
  const dates = repeating.flatMap((event) => nextOrLast(event, now) ?? []);
  return {
    upcoming: [...upcoming.filter(own), ...dates.filter((event) => event.endsAt > now)]
      .sort(byStart)
      .slice(0, searchLimit),
    past: [...past.filter(own), ...dates.filter((event) => event.endsAt <= now)]
      .sort((a, b) => byStart(b, a))
      .slice(0, searchLimit),
  };
}

const notFound = () => new HttpError("Event not found.", 404);

/**
 * One of the group's events, or one date of a repeating one (by its own id, the next
 * one); 404 for anything else (another group's, a deleted date, a malformed id).
 */
export async function getEvent(db: PoolClient, group: Group, id: string): Promise<CalendarEvent> {
  const date = occurrenceOf(id);
  if (!date) {
    const event = await getStored(db, group, id);
    if (!repeats(event)) return event;
    const next = nextOrLast(event, new Date().toISOString());
    if (!next) throw notFound();
    return next;
  }
  const [changed] = await readRows(db, group, "e.series_id = $2 AND e.series_day = $3::date", [date.id, date.day]);
  if (changed) return changed;
  const event = await getStored(db, group, date.id);
  if (!repeats(event) || !isOccurrence(event, date.day)) throw notFound();
  return occurrence(event, date.day);
}

/** An event by its own id, as it is stored. */
async function getStored(db: PoolClient, group: Group, id: string): Promise<StoredEvent> {
  if (!isUuid(id)) throw notFound();
  const [event] = await readRows(db, group, "e.id = $2", [id]);
  if (!event) throw notFound();
  return event;
}

/**
 * An event as a file has it (listStoredEvents): a repeating one whole, with its dates changed on
 * their own, whichever of its dates was asked for; one of those alone, by itself.
 */
export async function getStoredEvents(db: PoolClient, group: Group, id: string): Promise<StoredEvent[]> {
  const event = await getEvent(db, group, id);
  if (!event.series || event.series.changed) return [event];
  return readRows(db, group, "(e.id = $2 OR e.series_id = $2) ORDER BY e.starts_at, e.id", [event.series.id]);
}

function checkFields(group: Group, event: EventFields, isGame = false) {
  // An all-day event runs from a day's start to a day's start, in the calendar's zone.
  if (event.allDay && [event.startsAt, event.endsAt].some((instant) => localParts(instant).time !== "00:00"))
    throw new HttpError("An all-day event starts and ends at midnight.");
  if (!event.assigneeIds.every((id) => group.members.some((member) => member.id === id)))
    throw new HttpError("Assign the event to current members or the whole group.");
  if (!event.repeat) return;
  // The fixtures say when it is (lib/calendar-imports.ts), each one an event.
  if (isGame) throw new HttpError("A game can't repeat.");
  const problem = repeatProblem(event);
  if (problem) throw new HttpError(problem);
  if (event.repeat.until && event.repeat.until < startDay(event))
    throw new HttpError("The last day it repeats must be on or after its first.");
}

/** A followed calendar's event is changed where it is from: here it would be put back at its next check. */
function refuseFollowed(event: CalendarEvent) {
  if (event.calendar)
    throw new HttpError(`This event is from “${event.calendar.name}”, so it can only be changed there.`, 403);
}

async function setAssignees(db: PoolClient, id: string, event: EventFields) {
  await db.query("DELETE FROM event_assignees WHERE event_id = $1", [id]);
  if (event.assigneeIds.length) {
    await db.query("INSERT INTO event_assignees (event_id, user_id) SELECT $1, unnest($2::uuid[])", [
      id,
      [...new Set(event.assigneeIds)],
    ]);
  }
}

/** The columns a form's fields are in, and their values, in the same order. */
const fieldColumns = [
  ...["title", "starts_at", "ends_at", "is_group", "all_day"],
  ...["place", "link", "notes", "time_zone", "repeat", "repeat_skips"],
];
const fieldValues = (event: EventFields & { skips?: string[] }) => [
  event.title,
  event.startsAt,
  event.endsAt,
  event.isGroup,
  event.allDay,
  event.place ?? "",
  event.link ?? null,
  event.notes ?? "",
  event.allDay ? null : (event.timeZone ?? null),
  event.repeat ?? null,
  event.repeat ? (event.skips ?? []) : [],
];

/** Adds an event's row, and who it is for; false when the id is there already. */
async function insertEvent(
  db: PoolClient,
  group: Group,
  id: string,
  event: EventFields & { skips?: string[] },
  series: { id: string; day: string } | null = null,
): Promise<boolean> {
  const values = [group.id, id, series?.id ?? null, series?.day ?? null, ...fieldValues(event)];
  const { rowCount } = await db.query(
    `INSERT INTO events (space_id, id, series_id, series_day, ${fieldColumns.join(", ")})
     VALUES (${values.map((_, i) => `$${i + 1}`).join(", ")}) ON CONFLICT (id) DO NOTHING`,
    values,
  );
  if (rowCount) await setAssignees(db, id, event);
  return !!rowCount;
}
/** Writes an event's fields and who it is for: by its own id, or as the date of a repeating one. */
async function writeEvent(db: PoolClient, event: StoredEvent) {
  const { rows } = await db.query<{ id: string }>(
    `UPDATE events SET ${fieldColumns.map((column, i) => `${column} = $${i + 3}`).join(", ")}
     WHERE CASE WHEN $2::date IS NULL THEN id = $1 ELSE series_id = $1 AND series_day = $2 END RETURNING id`,
    [event.series?.id ?? event.id, event.series?.day ?? null, ...fieldValues(event)],
  );
  await setAssignees(db, rows[0].id, event);
}

export async function createEvent(
  db: PoolClient,
  group: Group,
  userId: string,
  { id = randomUUID(), ...typed }: z.output<typeof eventCreate>,
): Promise<CalendarEvent> {
  checkFields(group, typed);
  const event = asRepeating(typed);
  checkFields(group, event);
  // Added already, by this same request sent before (and maybe changed since): that is the answer.
  // Another group's id is refused.
  if (!(await insertEvent(db, group, id, event)))
    return getEvent(db, group, id).catch((error) => {
      throw error instanceof HttpError ? new HttpError("Could not add the event. Try again.", 409) : error;
    });
  await recordActivity(db, {
    userId,
    groupId: group.id,
    kind: "event-added",
    key: `event:${id}`,
    data: {
      title: event.title,
      startsAt: event.startsAt,
      allDay: event.allDay,
      ...(event.repeat && { dates: "all" as const }),
    },
  });
  return getEvent(db, group, event.repeat ? occurrenceId(id, startDay(event)) : id);
}

/**
 * The event with what was changed in the form: each part that differs from what the
 * form opened with (`was`), over the event as it is now, so what the other one changed
 * meanwhile is kept. A part both changed, each their own way, is refused (409): the
 * form says so (or the calendar, when it was sent later), and saved again puts this one (EventDialog).
 */
function mergeChange(group: Group, now: CalendarEvent, change: EventFields, was: EventFields): EventFields {
  const members = group.members.map((member) => member.id);
  const [theirs, mine, opened] = [now, change, was].map((event) => eventParts(event, members));
  const clash = eventPartNames.filter(
    (part) => mine[part] !== opened[part] && theirs[part] !== opened[part] && theirs[part] !== mine[part],
  );
  if (clash.length)
    throw new HttpError(
      `The ${new Intl.ListFormat("en-GB").format(clash)} of this event changed while you were editing it.`,
      409,
    );
  return withParts(now, change, (part) => mine[part] !== opened[part]);
}

/** Tells the others an event changed: when it was before, too, if it moved. `id`: what its line opens. */
const recordChange = (
  db: PoolClient,
  group: Group,
  userId: string,
  now: CalendarEvent,
  event: EventFields,
  dates?: "following" | "all",
  id = dates && now.series ? now.series.id : now.id,
) =>
  recordActivity(db, {
    userId,
    groupId: group.id,
    kind: "event-changed",
    key: `event:${id}`,
    data: {
      title: event.title,
      startsAt: event.startsAt,
      allDay: event.allDay,
      ...(dates && { dates }),
      ...((Date.parse(event.startsAt) !== Date.parse(now.startsAt) || event.allDay !== now.allDay) && {
        was: { startsAt: now.startsAt, allDay: now.allDay },
      }),
    },
  });

/**
 * What a change to all of a repeating event's dates (or from its first on) was already, when it was
 * sent before and its answer lost: moved a week later, they would be moved another. Null when it
 * wasn't made; refused (409) when it moves them and someone else has moved them since the form opened.
 */
async function madeBefore(
  db: PoolClient,
  group: Group,
  { id, day }: { id: string; day: string },
  { was, first, ...change }: { was: EventFields; first: string; scope: "following" | "all"; event: EventFields },
): Promise<CalendarEvent | null> {
  const [now] = await readRows(db, group, "e.id = $2 AND e.series_id IS NULL", [id]);
  if (!now || !was.repeat) return null;
  // The event as the form opened on it.
  const endsAt = new Date(Date.parse(first) + Date.parse(was.endsAt) - Date.parse(was.startsAt)).toISOString();
  const opened: RepeatingEvent = { ...now, ...was, id, repeat: was.repeat, startsAt: first, endsAt, skips: [] };
  const { before, after } = changeRepeating(opened, { ...change, day, was, newId: id });
  if (before) return null;
  const [has, had, asked] = [now, opened, after].map((event) => eventParts(event, []));
  const changed = eventPartNames.filter((part) => asked[part] !== had[part]);
  // What is only words is the same made twice.
  const moves = changed.includes("time") || changed.includes("repeat");
  if (moves && changed.every((part) => has[part] === asked[part])) {
    if (!repeats(now)) return now;
    return isOccurrence(now, day) ? occurrence(now, day) : (occurrencesFrom(now, now.startsAt, 1)[0] ?? null);
  }
  if (asked.time !== had.time && Date.parse(now.startsAt) !== Date.parse(first))
    throw new HttpError("The time of this event changed while you were editing it.", 409);
  return null;
}

/**
 * Changes an event: only what was changed in the form with `was`, otherwise all its
 * fields. Of a repeating one, `scope`'s dates: a page from an older release, which
 * doesn't say, means the one it shows.
 */
export async function updateEvent(
  db: PoolClient,
  group: Group,
  userId: string,
  id: string,
  { was, scope = "this", newId, first, ...change }: z.output<typeof eventChange>,
): Promise<CalendarEvent> {
  const date = occurrenceOf(id);
  const ownId = date?.id ?? id;
  if (!isUuid(ownId)) throw notFound();
  // Locked before it is read, so two changes at once are one after the other. A date's is its repeating event's.
  await db.query("SELECT 1 FROM events WHERE space_id = $1 AND id = $2 FOR UPDATE", [group.id, ownId]);
  // Sent before, its answer lost: the dates from that one on are an event of their own already.
  if (date && scope === "following" && newId) {
    const [cut] = await readRows(db, group, "e.id = $2", [newId]);
    if (cut) return repeats(cut) ? (occurrencesFrom(cut, cut.startsAt, 1)[0] ?? cut) : cut;
  }
  if (date && scope !== "this" && was && first) {
    const made = await madeBefore(db, group, date, { was, first, scope, event: change });
    if (made) return made;
  }
  const now = await getEvent(db, group, id);
  refuseFollowed(now);
  const members = group.members.map((member) => member.id);
  const event = was ? mergeChange(group, now, change, was) : withParts(now, change, () => true);
  const whole = scope !== "this" && now.series && !now.series.changed ? scope : null;
  if (scope !== "this" && now.series?.changed)
    throw new HttpError("This one was changed on its own. To change them all, open another of its dates.");
  // One date alone doesn't repeat.
  if (now.series && !whole) event.repeat = now.series.changed ? null : now.repeat;
  // Nothing left to change: sent before, its answer lost. The others hear of it once.
  const [before, after] = [now, event].map((each) => eventParts(each, members));
  if (eventPartNames.every((part) => before[part] === after[part])) return now;
  checkFields(group, whole ? event : { ...event, repeat: now.series ? null : event.repeat }, !!now.sourceId);

  if (whole) return changeDates(db, group, userId, now, { scope: whole, event, newId: newId ?? randomUUID() });

  if (now.series && !now.series.changed) {
    const { id: seriesId, day } = now.series;
    await skipDays(db, seriesId, [day]);
    await insertEvent(db, group, randomUUID(), { ...event, repeat: null }, { id: seriesId, day });
    await recordChange(db, group, userId, now, event);
    return getEvent(db, group, id);
  }
  const stored = asRepeating(event);
  checkFields(group, stored);
  await writeEvent(db, { ...now, ...stored });
  await recordChange(db, group, userId, now, stored, stored.repeat ? "all" : undefined);
  return getEvent(db, group, stored.repeat ? occurrenceId(id, startDay(stored)) : id);
}

/** Leaves days out of a repeating event. */
const skipDays = (db: PoolClient, id: string, days: string[]) =>
  db.query(
    `UPDATE events SET repeat_skips = ARRAY(SELECT DISTINCT day FROM unnest(repeat_skips || $2::date[]) day ORDER BY day)
     WHERE id = $1`,
    [id, days],
  );

/** Changes all of a repeating event's dates, or the one open (`now`) and the ones after it, to `event`. */
async function changeDates(
  db: PoolClient,
  group: Group,
  userId: string,
  now: CalendarEvent,
  change: { scope: "following" | "all"; event: EventFields; newId: string },
): Promise<CalendarEvent> {
  const { id, day } = now.series!;
  const old = (await getStored(db, group, id)) as RepeatingEvent;
  const alone = await readRows(db, group, "e.series_id = $2 ORDER BY e.series_day", [id]);
  const { before, after, newDays } = changeRepeating(old, { ...change, day, was: now });
  checkFields(group, after);
  if (before) {
    await writeEvent(db, before);
    if (!(await insertEvent(db, group, after.id, after)))
      throw new HttpError("Could not change the event. Try again.", 409);
    // Whoever counts down to it goes on with the dates to come.
    await db.query(
      "INSERT INTO event_pins (user_id, event_id) SELECT user_id, $2 FROM event_pins WHERE event_id = $1",
      [id, after.id],
    );
  } else await writeEvent(db, after);

  // The dates changed on their own, from the first that changes on: with other days they have no place
  // any more; else they follow in what they had as the others did.
  const theirs = alone.filter(({ series }) => !before || series!.day >= day);
  const until = after.repeat?.until;
  const gone = theirs
    .filter(({ series }) => newDays || (until && series!.day > until))
    .map(({ series }) => series!.day);
  await db.query("DELETE FROM events WHERE series_id = $1 AND series_day = ANY($2::date[])", [id, gone]);
  if (before)
    await db.query("UPDATE events SET series_id = $2 WHERE series_id = $1 AND series_day >= $3::date", [
      id,
      after.id,
      day,
    ]);
  if (repeats(after))
    for (const event of theirs) {
      const { day: own } = event.series!;
      if (gone.includes(own)) continue;
      const [then, next] = [occurrence(old, own), occurrence(after, own)];
      const [has, had, will] = [event, then, next].map((each) => eventParts({ ...each, repeat: null }, []));
      const follows = (part: (typeof eventPartNames)[number]) => has[part] === had[part] && had[part] !== will[part];
      if (!eventPartNames.some(follows)) continue;
      await writeEvent(db, {
        ...event,
        ...withParts(event, { ...next, repeat: null }, follows),
        series: { id: after.id, day: own, changed: true },
      });
    }
  // Every date before was deleted: nothing of it is left.
  if (before) await deleteIfOver(db, group, id);
  const [first] = repeats(after) ? occurrencesFrom(after, after.startsAt, 1) : [after];
  // Cut in two, the changed ones are an event of their own: its line opens that one.
  await recordChange(db, group, userId, now, before ? (first ?? after) : change.event, change.scope, after.id);
  // The one open, as it is now; or the first, when it is on other days.
  const open = repeats(after) && isOccurrence(after, day) ? occurrence(after, day) : first;
  return open ?? after;
}

/** Deletes an event; of a repeating one, `scope`'s dates (the one open, without it). */
export async function deleteEvent(
  db: PoolClient,
  group: Group,
  userId: string,
  id: string,
  scope: RepeatScope = "this",
): Promise<null> {
  const ownId = occurrenceOf(id)?.id ?? id;
  if (!isUuid(ownId)) throw notFound();
  await db.query("SELECT 1 FROM events WHERE space_id = $1 AND id = $2 FOR UPDATE", [group.id, ownId]);
  const event = await getEvent(db, group, id);
  refuseFollowed(event);
  const { series } = event;
  let dates: "following" | "all" | undefined;
  if (!series) await db.query("DELETE FROM events WHERE id = $1 AND space_id = $2", [id, group.id]);
  // By its own id: all of it, as a page from an older release has it.
  else if (scope === "all" || ownId === id) {
    dates = "all";
    await db.query("DELETE FROM events WHERE id = $1 AND space_id = $2", [ownId, group.id]);
  } else {
    if (scope === "following") {
      const before = endBefore((await getStored(db, group, ownId)) as RepeatingEvent, series.day);
      dates = before ? "following" : "all";
      if (before) {
        await writeEvent(db, before);
        await db.query("DELETE FROM events WHERE series_id = $1 AND series_day >= $2::date", [ownId, series.day]);
      } else await db.query("DELETE FROM events WHERE id = $1", [ownId]);
    } else {
      await skipDays(db, ownId, [series.day]);
      await db.query("DELETE FROM events WHERE series_id = $1 AND series_day = $2::date", [ownId, series.day]);
    }
    await deleteIfOver(db, group, ownId);
  }
  await recordActivity(db, {
    userId,
    groupId: group.id,
    kind: "event-deleted",
    key: `event:${dates ? ownId : id}`,
    data: { title: event.title, startsAt: event.startsAt, allDay: event.allDay, ...(dates && { dates }) },
  });
  return null;
}

/** A repeating event whose every date was deleted goes too. */
async function deleteIfOver(db: PoolClient, group: Group, id: string) {
  const [event, ...alone] = await readRows(
    db,
    group,
    "(e.id = $2 OR e.series_id = $2) ORDER BY e.series_id NULLS FIRST",
    [id],
  );
  if (event && repeats(event) && !alone.length && !occurrencesFrom(event, event.startsAt, 1).length)
    await db.query("DELETE FROM events WHERE id = $1", [id]);
}
