import "server-only";
import { DatabaseError } from "pg";
import type { z } from "zod";
import { query } from "./db";
import { HttpError } from "./http";
import { importLimit } from "./rate-limit";
import type { importLookup, importSave } from "./schemas";
import { titleKey, today } from "./show-types";
import type { FoundTitle } from "./social-types";
import { cachedTitle } from "./shows";
import { matchTitle, TmdbError } from "./tmdb";

// Bringing one's movies from Letterboxd (components/social/ImportTitles.tsx, which
// reads the file in the browser: it never comes here). They come in small batches,
// to be looked up on TMDB and then, the ones chosen, to be added. What is in the
// library already is left as it is, so the same file can come again. Friends'
// feeds say nothing of it.

/** Titles asked of TMDB at once, of the 40 or so a second it allows everyone here together. */
const atOnce = 4;

/** `each` of the items, a few at a time, in their order. */
async function fewAtATime<T, R>(items: readonly T[], each: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = [];
  for (let i = 0; i < items.length; i += atOnce)
    results.push(...(await Promise.all(items.slice(i, i + atOnce).map(each))));
  return results;
}

function countBatch(userId: string) {
  if (!importLimit(userId))
    throw new HttpError("Too many titles at once. Wait a minute and try again.", 429, importLimit.retryAfter(userId));
}

/** The TMDB title of each one, in their order, and whether it is in the user's library already; null when not found. */
export async function lookUpTitles(
  userId: string,
  { titles }: z.output<typeof importLookup>,
): Promise<(FoundTitle | null)[]> {
  countBatch(userId);
  const found = await fewAtATime(titles, ({ type, title, year }) => matchTitle(type, title, year));
  const { rows } = await query<{ type: "tv" | "movie"; tmdbId: number }>(
    `SELECT s.type, s.tmdb_id AS "tmdbId" FROM user_shows us JOIN shows s ON s.id = us.show_id
     WHERE us.user_id = $1 AND s.tmdb_id = ANY ($2)`,
    [userId, found.flatMap((match) => (match ? [match.title.tmdbId] : []))],
  );
  const there = new Set(rows.map(titleKey));
  return found.map((match) => match && { ...match, there: there.has(titleKey(match.title)) });
}

type Imported = z.output<typeof importSave>["titles"][number];

async function saveOne(userId: string, item: Imported): Promise<"added" | "there" | "gone"> {
  let show;
  try {
    show = await cachedTitle(item.type, item.tmdbId);
  } catch (error) {
    if (error instanceof TmdbError && error.status === 404) return "gone";
    throw error;
  }
  const notAhead = (day: string | null) => (day && day > today() ? today() : day);
  const { rowCount } = await query(
    `INSERT INTO user_shows (user_id, show_id, status, finished_on, thumb, updated_at)
     VALUES ($1, $2, $3, $4, $5, coalesce($6::date::timestamptz, now()))
     ON CONFLICT (user_id, show_id) DO NOTHING`,
    [
      userId,
      show.id,
      item.status,
      item.status === "completed" ? notAhead(item.finishedOn) : null,
      item.thumb,
      // The library shows the latest first: as it was there, not all from today.
      notAhead(item.finishedOn ?? item.addedOn),
    ],
  );
  return rowCount ? "added" : "there";
}

/** Adds the titles chosen: how many were added, and how many were in the library already or are gone from TMDB. */
export async function saveImported(
  userId: string,
  { titles }: z.output<typeof importSave>,
): Promise<{ added: number; there: number; gone: number }> {
  countBatch(userId);
  const counts = { added: 0, there: 0, gone: 0 };
  try {
    for (const result of await fewAtATime(titles, (item) => saveOne(userId, item))) counts[result]++;
  } catch (error) {
    // The account was deleted after the session was checked.
    if (error instanceof DatabaseError && error.code === "23503") throw new HttpError("Please log in again.", 401);
    throw error;
  }
  return counts;
}
