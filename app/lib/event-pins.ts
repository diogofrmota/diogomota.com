import "server-only";
import type { PoolClient } from "pg";
import { query } from "./db";
import type { Group } from "./group-types";
import { HttpError } from "./http";
import { isUuid } from "./schemas";

// The events each person has pinned: home counts down to them, for them alone
// (lib/home-today.ts, components/site/Countdowns.tsx). An event's own id, so a
// repeating one is pinned whole. Which of them are still to come is read with the
// events (lib/events.ts, listPinned).

/** The user's pins, by the events' ids. */
export async function readPins(userId: string): Promise<string[]> {
  const { rows } = await query<{ id: string }>(
    `SELECT p.event_id AS id FROM event_pins p JOIN events e ON e.id = p.event_id
       JOIN space_members m ON m.space_id = e.space_id AND m.user_id = p.user_id
     WHERE p.user_id = $1 ORDER BY p.created_at, p.event_id`,
    [userId],
  );
  return rows.map(({ id }) => id);
}

/** Pins one of the group's events (pinned already: the same); 404 for any other. */
export async function pinEvent(db: PoolClient, group: Group, userId: string, id: string): Promise<null> {
  const found =
    isUuid(id) &&
    (await db.query("SELECT 1 FROM events WHERE id = $1 AND space_id = $2 FOR KEY SHARE", [id, group.id])).rowCount;
  if (!found) throw new HttpError("Event not found.", 404);
  await db.query("INSERT INTO event_pins (user_id, event_id) VALUES ($1, $2) ON CONFLICT DO NOTHING", [userId, id]);
  return null;
}

/** Nothing to do when it isn't pinned, or the event has gone. */
export async function unpinEvent(userId: string, id: string): Promise<null> {
  if (isUuid(id)) await query("DELETE FROM event_pins WHERE user_id = $1 AND event_id = $2", [userId, id]);
  return null;
}
