import "server-only";
import type { PoolClient } from "pg";
import { allDayInstants, benficaPrefix, localParts } from "./calendar";
import { query, transaction } from "./db";
import { benficaSchedule } from "./football-data";
import { syncDueCalendars } from "./followed-calendars";
import type { BenficaImport, BenficaMatch, BenficaSchedule, BenficaSync } from "./football-types";
import type { Group } from "./group-types";
import { testHooksEnabled } from "./test-hooks";

// Benfica's games, which a group follows (calendar_imports, 034_calendar_imports.sql;
// any other calendar is in lib/followed-calendars.ts), from football-data.org (lib/football-data.ts). Following
// them adds the games to come to the group's calendar, as events for the whole
// group; once a day after that, they are brought in step with the fixtures: a
// game moved to another day or hour moves its event, a new one is added, and
// one no longer scheduled (postponed, cancelled) goes. Each game's event knows
// which game it is (events.source_id), so it is never there twice.

/** A match's length on the calendar: about two hours of football and the walk in. */
const matchMinutes = 120;
/** How long after its last check a group's games are checked again. */
export const syncEvery = 24 * 60 * 60_000;
/** How often the server looks for groups due a check. */
const lookEvery = 60 * 60_000;

/**
 * Imports serialize per group, independently of ordinary calendar work. Taken
 * after the group's row (see lib/groups.ts, Locking), before calendar_imports'.
 */
async function lockImports(db: PoolClient, groupId: string) {
  await db.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [`benfica-import:${groupId}`]);
}

/** A game as its source says it is, and as it last said (events.source_said). */
type Said = { title: string; startsAt: string; allDay: boolean; confirmed: boolean };
function saysOf(match: BenficaMatch): Said {
  const title = `${match.homeTeam} vs ${match.awayTeam}`;
  // Only its day is known: that day, all day, until there is an hour.
  if (match.time === "unknown") {
    const date = match.kickoff.slice(0, 10);
    return { title, startsAt: allDayInstants(date, date)!.startsAt, allDay: true, confirmed: false };
  }
  return { title, startsAt: new Date(match.kickoff).toISOString(), allDay: false, confirmed: !match.time };
}
function endOf({ startsAt, allDay }: Pick<Said, "startsAt" | "allDay">, minutes = matchMinutes): Date {
  const date = localParts(startsAt).date;
  return new Date(allDay ? allDayInstants(date, date)!.endsAt : Date.parse(startsAt) + minutes * 60_000);
}

type GameEvent = { id: string; sourceId: string | null; title: string; startsAt: Date; endsAt: Date; allDay: boolean };

/**
 * A game's event brought in step with what the source says now, given what it said
 * before. What someone changed here stays: their title, and their day and time
 * until the source has news of them (another day or hour, or the hour confirmed for
 * a game they put on All day). Null when nothing changes. Without what it said
 * before (an event from before that was kept), it is as the source says.
 */
export function gameChange(
  event: Pick<GameEvent, "title" | "startsAt" | "endsAt" | "allDay">,
  says: Said,
  said: Said | null,
): Pick<GameEvent, "title" | "startsAt" | "endsAt" | "allDay"> | null {
  const title = !said || event.title === said.title ? says.title : event.title;
  const startsAt = event.startsAt.toISOString();
  const untouched = !!said && startsAt === said.startsAt && event.allDay === said.allDay;
  const news =
    !said ||
    says.startsAt !== said.startsAt ||
    says.allDay !== said.allDay ||
    (event.allDay && says.confirmed && !said.confirmed);
  const follows = (untouched || news) && (startsAt !== says.startsAt || event.allDay !== says.allDay);
  if (!follows) return title === event.title ? null : { ...event, title };
  // Made longer or shorter here, it stays so.
  const minutes =
    untouched && !event.allDay ? (event.endsAt.getTime() - event.startsAt.getTime()) / 60_000 : matchMinutes;
  return { title, startsAt: new Date(says.startsAt), endsAt: endOf(says, minutes), allDay: says.allDay };
}

/**
 * Brings the group's Benfica games in step with `matches`, the games to come:
 * each one event at its kickoff (gameChange says what of it changes), found by its
 * game (or, the first time, by its title and kickoff: an event imported before
 * events knew their game, or typed in the same), and the events of games to come
 * that are no longer in the fixtures removed. Games already played are left as they
 * are. In the caller's transaction, after the group's row is locked.
 */
export async function syncBenficaGames(db: PoolClient, groupId: string, matches: BenficaMatch[]): Promise<BenficaSync> {
  await lockImports(db, groupId);
  let added = 0;
  let moved = 0;
  for (const match of matches) {
    const sourceId = `${benficaPrefix}${match.id}`;
    const says = saysOf(match);
    const { rows } = await db.query<GameEvent & { said: Said | null }>(
      `SELECT id, source_id AS "sourceId", title, starts_at AS "startsAt", ends_at AS "endsAt", all_day AS "allDay",
         source_said AS said FROM events
       WHERE space_id = $1 AND (source_id = $2 OR (source_id IS NULL AND title = $3 AND starts_at = $4))
       ORDER BY source_id NULLS LAST LIMIT 1 FOR UPDATE`,
      [groupId, sourceId, says.title, says.startsAt],
    );
    const event = rows[0];
    if (!event) {
      await db.query(
        `INSERT INTO events (space_id, title, starts_at, ends_at, is_group, all_day, source_id, source_said)
         VALUES ($1, $2, $3, $4, true, $5, $6, $7)`,
        [groupId, says.title, says.startsAt, endOf(says), says.allDay, sourceId, says],
      );
      added++;
      continue;
    }
    const change = event.sourceId === null ? null : gameChange(event, says, event.said);
    if (change) moved++;
    const { title, startsAt, endsAt, allDay } = change ?? event;
    await db.query(
      `UPDATE events SET source_id = $2, source_said = $3, title = $4, starts_at = $5, ends_at = $6, all_day = $7
       WHERE id = $1 AND ($8 OR source_said IS DISTINCT FROM $3)`,
      [event.id, sourceId, says, title, startsAt, endsAt, allDay, !!change],
    );
  }
  const { rowCount: removed } = await db.query(
    `DELETE FROM events
     WHERE space_id = $1 AND starts_at > now() AND starts_with(source_id, $2) AND NOT (source_id = ANY($3::text[]))`,
    [groupId, benficaPrefix, matches.map((match) => `${benficaPrefix}${match.id}`)],
  );
  await db.query("UPDATE calendar_imports SET synced_at = now() WHERE space_id = $1 AND source = 'benfica'", [groupId]);
  return { added, moved, removed: removed ?? 0 };
}

/** Whether the group follows Benfica's games, and when they were last brought in step. */
export async function readBenficaImport(db: PoolClient, group: Group): Promise<BenficaImport> {
  const { rows } = await db.query<{ syncedAt: Date | null }>(
    `SELECT synced_at AS "syncedAt" FROM calendar_imports WHERE space_id = $1 AND source = 'benfica'`,
    [group.id],
  );
  return { following: rows.length > 0, syncedAt: rows[0]?.syncedAt?.toISOString() ?? null };
}

/** Follows Benfica's games: the games to come are added now, and kept in step every day. */
export async function followBenfica(
  db: PoolClient,
  group: Group,
  userId: string,
  matches: BenficaMatch[],
): Promise<BenficaSync & BenficaImport> {
  await lockImports(db, group.id);
  await db.query(
    `INSERT INTO calendar_imports (space_id, source, created_by) VALUES ($1, 'benfica', $2)
     ON CONFLICT (space_id, source) DO NOTHING`,
    [group.id, userId],
  );
  const result = await syncBenficaGames(db, group.id, matches);
  return { ...result, ...(await readBenficaImport(db, group)) };
}

/**
 * Moves a group's events into another, and the calendars it follows: a game both
 * have stays once. In the caller's transaction, after both groups' rows are locked.
 */
export async function moveGroupEvents(db: PoolClient, from: string, to: string): Promise<void> {
  await db.query(
    `DELETE FROM events mine USING events theirs
     WHERE mine.space_id = $1 AND theirs.space_id = $2 AND mine.source_id = theirs.source_id`,
    [from, to],
  );
  // So does a calendar both follow: the one that comes goes, with its events.
  await db.query(
    `DELETE FROM followed_calendars mine USING followed_calendars theirs
     WHERE mine.space_id = $1 AND theirs.space_id = $2 AND mine.kind = theirs.kind AND mine.url IS NOT DISTINCT FROM theirs.url`,
    [from, to],
  );
  await db.query("UPDATE followed_calendars SET space_id = $2 WHERE space_id = $1", [from, to]);
  await db.query("UPDATE events SET space_id = $2 WHERE space_id = $1", [from, to]);
  await db.query(
    `UPDATE calendar_imports mine SET space_id = $2 WHERE space_id = $1
       AND NOT EXISTS (SELECT 1 FROM calendar_imports theirs WHERE theirs.space_id = $2 AND theirs.source = mine.source)`,
    [from, to],
  );
}

/** Stops following Benfica's games: the games to come go from the calendar; the ones played stay. */
export async function unfollowBenfica(db: PoolClient, group: Group): Promise<{ removed: number }> {
  await lockImports(db, group.id);
  await db.query("DELETE FROM calendar_imports WHERE space_id = $1 AND source = 'benfica'", [group.id]);
  const { rowCount } = await db.query(
    "DELETE FROM events WHERE space_id = $1 AND starts_at > now() AND starts_with(source_id, $2)",
    [group.id, benficaPrefix],
  );
  return { removed: rowCount ?? 0 };
}

/**
 * The daily check: every group following Benfica's games whose games were last
 * brought in step `syncEvery` ago or more, brought in step, from one read of
 * the fixtures. A group that fails is logged and tried again at the next look.
 * Returns how many groups were brought in step.
 */
export async function syncDueImports(
  load: () => Promise<BenficaSchedule> = benficaSchedule,
  now = Date.now(),
): Promise<number> {
  const dueBefore = new Date(now - syncEvery);
  const { rows } = await query<{ groupId: string }>(
    `SELECT space_id AS "groupId" FROM calendar_imports
     WHERE source = 'benfica' AND (synced_at IS NULL OR synced_at <= $1) ORDER BY synced_at NULLS FIRST`,
    [dueBefore],
  );
  if (!rows.length) return 0;
  const { matches } = await load();
  let synced = 0;
  for (const { groupId } of rows) {
    try {
      const done = await transaction(async (db) => {
        // The group's row first, as a request's would be (lib/groups.ts, Locking):
        // a group being deleted is waited for, and then gone.
        const group = await db.query("SELECT 1 FROM spaces WHERE id = $1 FOR KEY SHARE", [groupId]);
        if (!group.rowCount) return false;
        await lockImports(db, groupId);
        // Still followed, and still due: a member may have stopped or synced meanwhile.
        const due = await db.query(
          `SELECT 1 FROM calendar_imports
           WHERE space_id = $1 AND source = 'benfica' AND (synced_at IS NULL OR synced_at <= $2)`,
          [groupId, dueBefore],
        );
        if (!due.rowCount) return false;
        await syncBenficaGames(db, groupId, matches);
        return true;
      });
      if (done) synced++;
    } catch (error) {
      console.error("Bringing a group's Benfica games in step failed", error);
    }
  }
  return synced;
}

const globalForImports = globalThis as typeof globalThis & { calendarImports?: ReturnType<typeof setInterval> };

/**
 * Looks for groups due their daily check every hour, from a minute after the
 * server starts (instrumentation.ts). Not while the e2e tests run: they check
 * syncDueImports themselves (integration/planner.test.ts).
 */
export function startCalendarImports() {
  if (globalForImports.calendarImports || testHooksEnabled()) return;
  const look = () => {
    syncDueImports().catch((error) => console.error("Checking Benfica's games failed", error));
    syncDueCalendars().catch((error) => console.error("Checking the followed calendars failed", error));
  };
  globalForImports.calendarImports = setInterval(look, lookEvery);
  globalForImports.calendarImports.unref();
  setTimeout(look, 60_000).unref();
}
