import "server-only";
import type { Pool, PoolClient } from "pg";
import type { About, ActivityItem } from "./activity-types";
import { localParts, type EventRepeat } from "./calendar";
import {
  isOccurrence,
  nextOrLast,
  occurrenceOf,
  repeats,
  startDay,
  type RepeatingEvent,
  type StoredEvent,
} from "./event-repeats";
import { isUuid } from "./schemas";

// What each line of a group's feed is about, so that it opens it. The id is kept with
// each change (`key`, lib/activity.ts): "event:<id>", "event:<id>_<day>" for one date of
// a repeating one, "task:<id>", "task-done:<id>", "task-moved:<id>", "list:<id>" and
// "recipe:<id>". It is given only for what is still there, in that same group.

/** A line's group, and the key it was recorded with. */
export type Keyed = Pick<ActivityItem, "kind"> & {
  data: object;
  key: string | null;
  groupId: string;
};

type Kind = "event" | "task" | "list" | "recipe";
type Thing = { kind: Kind; id: string; day?: string };

/** What a key says; null for what has nothing to open: someone who joined, a thing deleted. */
function thingOf({ kind, key }: Keyed): Thing | null {
  const [what, own] = key?.split(":") ?? [];
  if (!own || kind.endsWith("-deleted")) return null;
  const type = what.split("-")[0] as Kind;
  const { id, day } = occurrenceOf(own) ?? { id: own, day: undefined };
  if (!["event", "task", "list", "recipe"].includes(type) || !isUuid(id)) return null;
  return { kind: type, id, day };
}

type EventRow = {
  id: string;
  groupId: string;
  seriesId: string | null;
  seriesDay: string | null;
  startsAt: Date;
  endsAt: Date;
  allDay: boolean;
  timeZone: string | null;
  repeat: EventRepeat | null;
  skips: string[];
};

/** A repeating event's row, for its days (lib/event-repeats.ts). */
const repeating = (row: EventRow): RepeatingEvent | null => {
  const event: StoredEvent = {
    ...{ id: row.id, title: "", allDay: row.allDay, timeZone: row.timeZone, repeat: row.repeat, skips: row.skips },
    ...{ startsAt: row.startsAt.toISOString(), endsAt: row.endsAt.toISOString(), isGroup: true, assigneeIds: [] },
  };
  return repeats(event) ? event : null;
};

/** The event a line is about, or the date of it, among `events`, its group's. */
function eventAbout({ data }: Keyed, { id, day }: Thing, events: readonly EventRow[], now: string): About | undefined {
  const app = "calendar";
  // A date changed on its own is a row of its own, and left out of the ones its event repeats on.
  const isDate = (on: string, event: RepeatingEvent | null) =>
    events.some((row) => row.seriesId === id && row.seriesDay === on) || (!!event && isOccurrence(event, on));
  const row = events.find((row) => row.id === id && !row.seriesId);
  const event = row ? repeating(row) : null;
  if (day) return isDate(day, event) ? { app, id, day } : undefined;
  if (!row) return undefined;
  if (!event) return { app, id };
  // About all of them, or that one and the ones after it: the date it was done from, while
  // it is to come; else the next one.
  const { startsAt, dates } = data as { startsAt?: string; dates?: "following" | "all" };
  const from = startsAt && startDay({ ...event, startsAt });
  if (from && from >= localParts(now).date && isDate(from, event)) return { app, id, day: from };
  // The dates from one on are another event's when they were changed apart (lib/events.ts): this one is over.
  if (from && dates === "following" && !isDate(from, event)) return undefined;
  const next = nextOrLast(event, now)?.series?.day;
  return next ? { app, id, day: next } : undefined;
}

const apps = { task: "tasks", list: "tasks", recipe: "recipes" } as const;

/** What each of `rows` is about, in their order: nothing for what can't be opened (any more). */
export async function aboutOf(rows: readonly Keyed[], db: Pool | PoolClient): Promise<(About | undefined)[]> {
  const things = rows.map(thingOf);
  const ids = (kind: Kind) => [...new Set(things.flatMap((thing) => (thing?.kind === kind ? thing.id : [])))];
  if (!things.some(Boolean)) return rows.map(() => undefined);
  const { rows: events } = await db.query<EventRow>(
    `SELECT id, space_id AS "groupId", series_id AS "seriesId", series_day::text AS "seriesDay",
       starts_at AS "startsAt", ends_at AS "endsAt", all_day AS "allDay", time_zone AS "timeZone", repeat,
       repeat_skips::text[] AS skips
     FROM events WHERE id = ANY($1::uuid[]) OR series_id = ANY($1::uuid[])`,
    [ids("event")],
  );
  // A recipe in the bin isn't there to open.
  const { rows: others } = await db.query<{ kind: Kind; id: string; groupId: string }>(
    `SELECT 'task' AS kind, t.id, l.space_id AS "groupId" FROM tasks t JOIN task_lists l ON l.id = t.list_id
       WHERE t.id = ANY($1::uuid[])
     UNION ALL SELECT 'list', id, space_id FROM task_lists WHERE id = ANY($2::uuid[])
     UNION ALL SELECT 'recipe', id, space_id FROM recipes WHERE id = ANY($3::uuid[]) AND deleted_at IS NULL`,
    [ids("task"), ids("list"), ids("recipe")],
  );
  const there = new Set(others.map(({ kind, id, groupId }) => `${kind}:${id}:${groupId}`));
  const now = new Date().toISOString();
  return rows.map((row, i) => {
    const thing = things[i];
    if (!thing) return undefined;
    if (thing.kind === "event")
      return eventAbout(
        row,
        thing,
        events.filter(({ groupId }) => groupId === row.groupId),
        now,
      );
    return there.has(`${thing.kind}:${thing.id}:${row.groupId}`) ? { app: apps[thing.kind], id: thing.id } : undefined;
  });
}
