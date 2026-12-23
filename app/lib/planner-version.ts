import "server-only";
import type { PoolClient } from "pg";
import type { Group } from "./group-types";

/**
 * Says whether a group's calendar or its tasks changed, without sending them: an
 * open page asks every few seconds (components/planner/usePlannerVersion.ts) and
 * loads them again only when its part differs. Each says nothing by itself.
 */
export type PlannerVersion = { events: string; tasks: string };

/**
 * The versions, from the rows themselves: xmin is the transaction that last wrote
 * a row, so any write changes the sum, whoever makes it (a person, the daily check
 * of a followed calendar, the previous release), with no counter to keep. A
 * restored backup changes them all, which only loads everything once more.
 */
export async function plannerVersion(db: PoolClient, group: Group): Promise<PlannerVersion> {
  const rows = (table: string, id: string) =>
    `count(*) || '.' || coalesce(sum(hashtextextended(${id} || ':' || ${table}.xmin::text, 0)), 0)`;
  const { rows: found } = await db.query<PlannerVersion>(
    `SELECT
       (SELECT ${rows("e", "e.id::text")} FROM events e WHERE e.space_id = $1) || '-' ||
       (SELECT ${rows("a", "a.event_id::text || a.user_id::text")} FROM event_assignees a
          JOIN events e ON e.id = a.event_id WHERE e.space_id = $1) || '-' ||
       (SELECT ${rows("c", "c.id::text")} FROM followed_calendars c WHERE c.space_id = $1) AS events,
       (SELECT ${rows("l", "l.id::text")} FROM task_lists l WHERE l.space_id = $1) || '-' ||
       (SELECT ${rows("t", "t.id::text")} FROM tasks t JOIN task_lists l ON l.id = t.list_id WHERE l.space_id = $1) || '-' ||
       (SELECT ${rows("a", "a.task_id::text || a.user_id::text")} FROM task_assignees a
          JOIN tasks t ON t.id = a.task_id JOIN task_lists l ON l.id = t.list_id WHERE l.space_id = $1) AS tasks`,
    [group.id],
  );
  return found[0];
}
