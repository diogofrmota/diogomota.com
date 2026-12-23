import "server-only";
import { query, transaction } from "./db";
import { randomBytes } from "node:crypto";
import { calendarIcs } from "./calendar-file";
import type { StoredEvent } from "./event-repeats";
import { listStoredEvents } from "./events";
import { memberName } from "./names";
import { groupLabel } from "./group-types";
import { readGroupsInTransaction } from "./groups";

// Calendar subscriptions (017_calendar_feeds_invite_links.sql): one secret link
// per user, which calendar apps (Google, Apple, Outlook) check every few hours
// for what the user's groups have planned. Whoever has the link can read that
// calendar, nothing more; a new link stops the old one.

/** The feed's address: https (to paste in Google Calendar) and webcal (to open in Apple's and Outlook). */
export type CalendarFeed = { url: string; webcal: string };

function feedOf(token: string): CalendarFeed {
  const url = new URL(`/api/calendar/${token}`, process.env.AUTH_URL ?? "http://localhost:3000").href;
  return { url, webcal: url.replace(/^https?:/, "webcal:") };
}

const newToken = () => randomBytes(24).toString("base64url");

/** Makes the user's feed with a new token or, if they have one, changes it with `update`. */
async function saveFeed(
  userId: string,
  update: "token = calendar_feeds.token" | "token = EXCLUDED.token, created_at = now()",
): Promise<CalendarFeed> {
  const { rows } = await query<{ token: string }>(
    `INSERT INTO calendar_feeds (user_id, token) VALUES ($1, $2)
     ON CONFLICT (user_id) DO UPDATE SET ${update} RETURNING token`,
    [userId, newToken()],
  );
  return feedOf(rows[0].token);
}

/** The user's feed, made the first time it is asked for. */
export function calendarFeed(userId: string): Promise<CalendarFeed> {
  return saveFeed(userId, "token = calendar_feeds.token");
}

/** A new link for the user's feed; the old one stops working. */
export function newCalendarFeed(userId: string): Promise<CalendarFeed> {
  return saveFeed(userId, "token = EXCLUDED.token, created_at = now()");
}

/** How often calendar apps are asked to check again. */
const refreshHours = 3;

/**
 * The calendar file of a feed's token: the events of all its user's groups from 3
 * months ago on, with an alarm for each that is for them, as long before as they
 * chose (lib/notifications.ts), and whose it is in the title of each that isn't. Null for a token nobody has; an empty calendar for a
 * user without a group (the link keeps working if they join one).
 */
export async function feedCalendar(token: string): Promise<string | null> {
  if (!/^[A-Za-z0-9_-]{32}$/.test(token)) return null;
  return transaction(async (db) => {
    const { rows } = await db.query<{ userId: string; reminderMinutes: number | null }>(
      `SELECT u.id AS "userId", u.event_reminder_minutes AS "reminderMinutes"
       FROM calendar_feeds f JOIN users u ON u.id = f.user_id WHERE f.token = $1 FOR SHARE OF u`,
      [token],
    );
    if (!rows[0]) return null;
    const { userId, reminderMinutes } = rows[0];
    const groups = await readGroupsInTransaction(db, userId);
    // Match the application's user -> group lock order, then protect the
    // token. Recheck rotation after acquiring membership authorization.
    const tokenStillValid = await db.query("SELECT 1 FROM calendar_feeds WHERE user_id = $1 AND token = $2 FOR SHARE", [
      userId,
      token,
    ]);
    if (!tokenStillValid.rowCount) return null;
    const names = new Map(groups.flatMap((group) => group.members.map((member) => [member.id, memberName(member)])));
    const from = new Date(Date.now() - 92 * 86_400_000).toISOString();
    const to = new Date(Date.now() + 5 * 365 * 86_400_000).toISOString();
    const events: StoredEvent[] = [];
    const labels = new Map<string, string>();
    for (const group of groups) {
      // Not the holidays: calendar apps have their own, and someone in three groups would have each three times.
      const its = (await listStoredEvents(db, group, { from, to })).filter(
        (event) => event.calendar?.kind !== "holidays",
      );
      events.push(...its);
      // Which group each is of, for someone in several.
      if (groups.length > 1) for (const event of its) labels.set(event.id, groupLabel(group, userId));
    }
    return calendarIcs(events, names, {
      feed: { name: "Shared calendar", refreshHours },
      groups: labels,
      reminder: { userId, minutes: reminderMinutes },
      viewerId: userId,
    });
  });
}
