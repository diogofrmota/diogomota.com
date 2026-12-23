import "server-only";
import type { PoolClient } from "pg";
import { benficaPrefix } from "./calendar";
import { query, transaction } from "./db";
import { benficaSchedule } from "./football-data";
import type { BenficaImport, BenficaMatch, BenficaSchedule, BenficaSync } from "./football-types";
import type { Space } from "./space-types";
import { testHooksEnabled } from "./test-hooks";

// Calendars a group follows (calendar_imports, 034_calendar_imports.sql): for
// now Benfica's games, from football-data.org (lib/football-data.ts). Following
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
 * after the space's row (see lib/spaces.ts, Locking), before calendar_imports'.
 */
async function lockImports(db: PoolClient, spaceId: string) {
  await db.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [`benfica-import:${spaceId}`]);
}

/**
 * Brings the group's Benfica games in step with `matches`, the games to come:
 * each one event at its kickoff, found by its game (or, the first time, by its
 * title and kickoff: an event imported before events knew their game, or typed
 * in the same), and the events of games to come that are no longer in the
 * fixtures removed. Games already played are left as they are. In the caller's
 * transaction, after the space's row is locked.
 */
export async function syncBenficaGames(db: PoolClient, spaceId: string, matches: BenficaMatch[]): Promise<BenficaSync> {
  await lockImports(db, spaceId);
  let added = 0;
  let moved = 0;
  for (const match of matches) {
    const sourceId = `${benficaPrefix}${match.id}`;
    const title = `${match.homeTeam} vs ${match.awayTeam}`;
    const startsAt = new Date(match.kickoff);
    const endsAt = new Date(startsAt.getTime() + matchMinutes * 60_000);
    const { rows } = await db.query<{ id: string; sourceId: string | null; title: string; startsAt: Date }>(
      `SELECT id, source_id AS "sourceId", title, starts_at AS "startsAt" FROM events
       WHERE space_id = $1 AND (source_id = $2 OR (source_id IS NULL AND title = $3 AND starts_at = $4))
       ORDER BY source_id NULLS LAST LIMIT 1`,
      [spaceId, sourceId, title, startsAt],
    );
    const event = rows[0];
    if (!event) {
      await db.query(
        `INSERT INTO events (space_id, title, starts_at, ends_at, is_group, all_day, source_id)
         VALUES ($1, $2, $3, $4, true, false, $5)`,
        [spaceId, title, startsAt, endsAt, sourceId],
      );
      added++;
    } else if (event.sourceId === null) {
      await db.query("UPDATE events SET source_id = $2 WHERE id = $1", [event.id, sourceId]);
    } else if (event.title !== title || event.startsAt.getTime() !== startsAt.getTime()) {
      await db.query("UPDATE events SET title = $2, starts_at = $3, ends_at = $4 WHERE id = $1", [
        event.id,
        title,
        startsAt,
        endsAt,
      ]);
      moved++;
    }
  }
  const { rowCount: removed } = await db.query(
    `DELETE FROM events
     WHERE space_id = $1 AND starts_at > now() AND starts_with(source_id, $2) AND NOT (source_id = ANY($3::text[]))`,
    [spaceId, benficaPrefix, matches.map((match) => `${benficaPrefix}${match.id}`)],
  );
  await db.query("UPDATE calendar_imports SET synced_at = now() WHERE space_id = $1 AND source = 'benfica'", [spaceId]);
  return { added, moved, removed: removed ?? 0 };
}

/** Whether the group follows Benfica's games, and when they were last brought in step. */
export async function readBenficaImport(db: PoolClient, space: Space): Promise<BenficaImport> {
  const { rows } = await db.query<{ syncedAt: Date | null }>(
    `SELECT synced_at AS "syncedAt" FROM calendar_imports WHERE space_id = $1 AND source = 'benfica'`,
    [space.id],
  );
  return { following: rows.length > 0, syncedAt: rows[0]?.syncedAt?.toISOString() ?? null };
}

/** Follows Benfica's games: the games to come are added now, and kept in step every day. */
export async function followBenfica(
  db: PoolClient,
  space: Space,
  userId: string,
  matches: BenficaMatch[],
): Promise<BenficaSync & BenficaImport> {
  await lockImports(db, space.id);
  await db.query(
    `INSERT INTO calendar_imports (space_id, source, created_by) VALUES ($1, 'benfica', $2)
     ON CONFLICT (space_id, source) DO NOTHING`,
    [space.id, userId],
  );
  const result = await syncBenficaGames(db, space.id, matches);
  return { ...result, ...(await readBenficaImport(db, space)) };
}

/**
 * Moves a group's events into another, and the calendars it follows: a game both
 * have stays once. In the caller's transaction, after both spaces' rows are locked.
 */
export async function moveGroupEvents(db: PoolClient, from: string, to: string): Promise<void> {
  await db.query(
    `DELETE FROM events mine USING events theirs
     WHERE mine.space_id = $1 AND theirs.space_id = $2 AND mine.source_id = theirs.source_id`,
    [from, to],
  );
  await db.query("UPDATE events SET space_id = $2 WHERE space_id = $1", [from, to]);
  await db.query(
    `UPDATE calendar_imports mine SET space_id = $2 WHERE space_id = $1
       AND NOT EXISTS (SELECT 1 FROM calendar_imports theirs WHERE theirs.space_id = $2 AND theirs.source = mine.source)`,
    [from, to],
  );
}

/** Stops following Benfica's games: the games to come go from the calendar; the ones played stay. */
export async function unfollowBenfica(db: PoolClient, space: Space): Promise<{ removed: number }> {
  await lockImports(db, space.id);
  await db.query("DELETE FROM calendar_imports WHERE space_id = $1 AND source = 'benfica'", [space.id]);
  const { rowCount } = await db.query(
    "DELETE FROM events WHERE space_id = $1 AND starts_at > now() AND starts_with(source_id, $2)",
    [space.id, benficaPrefix],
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
  const { rows } = await query<{ spaceId: string }>(
    `SELECT space_id AS "spaceId" FROM calendar_imports
     WHERE source = 'benfica' AND (synced_at IS NULL OR synced_at <= $1) ORDER BY synced_at NULLS FIRST`,
    [dueBefore],
  );
  if (!rows.length) return 0;
  const { matches } = await load();
  let synced = 0;
  for (const { spaceId } of rows) {
    try {
      const done = await transaction(async (db) => {
        // The space's row first, as a request's would be (lib/spaces.ts, Locking):
        // a group being deleted is waited for, and then gone.
        const space = await db.query("SELECT 1 FROM spaces WHERE id = $1 FOR KEY SHARE", [spaceId]);
        if (!space.rowCount) return false;
        await lockImports(db, spaceId);
        // Still followed, and still due: a member may have stopped or synced meanwhile.
        const due = await db.query(
          `SELECT 1 FROM calendar_imports
           WHERE space_id = $1 AND source = 'benfica' AND (synced_at IS NULL OR synced_at <= $2)`,
          [spaceId, dueBefore],
        );
        if (!due.rowCount) return false;
        await syncBenficaGames(db, spaceId, matches);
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
 * syncDueImports themselves (integration/shared.test.ts).
 */
export function startCalendarImports() {
  if (globalForImports.calendarImports || testHooksEnabled()) return;
  const look = () => {
    syncDueImports().catch((error) => console.error("Checking the followed calendars failed", error));
  };
  globalForImports.calendarImports = setInterval(look, lookEvery);
  globalForImports.calendarImports.unref();
  setTimeout(look, 60_000).unref();
}
