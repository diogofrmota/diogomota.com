import "server-only";
import { DatabaseError } from "pg";
import type { z } from "zod";
import { query } from "./db";
import { HttpError } from "./http";
import { importLimit } from "./rate-limit";
import type { importLookup, importSave } from "./schemas";
import { completedNow, hasEpisode, titleKey, today, upNext, type Episode, type LibraryStatus } from "./show-types";
import type { FoundTitle } from "./social-types";
import { cachedTitle } from "./shows";
import { matchTitle, TmdbError } from "./tmdb";

// Bringing a library from Letterboxd or TV Time (components/social/ImportTitles.tsx,
// which reads the file in the browser: it never comes here). Its titles come in
// small batches, to be looked up on TMDB and then, the ones chosen, to be added.
// What is in the library already is left as it is, so the same file can come
// again. Friends' feeds say nothing of it.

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

/** The last episode watched as TMDB counts them: some shows are split into seasons differently. */
function episodeOf(seasons: readonly number[], { season, episode }: Imported): Episode | null {
  if (!season || !episode) return null;
  if (hasEpisode(seasons, { season, episode })) return { season, episode };
  for (let s = Math.min(season, seasons.length); s > 0; s--)
    if (seasons[s - 1]) return { season: s, episode: seasons[s - 1] };
  return null;
}

async function saveOne(userId: string, item: Imported): Promise<"added" | "there" | "gone"> {
  let show;
  try {
    show = await cachedTitle(item.type, item.tmdbId);
  } catch (error) {
    if (error instanceof TmdbError && error.status === 404) return "gone";
    throw error;
  }
  const notAhead = (day: string | null) => (day && day > today() ? today() : day);
  let status: LibraryStatus = item.status;
  const progress = item.type === "tv" && status === "watching" ? episodeOf(show.episodesPerSeason ?? [], item) : null;
  // Up to date with one that has nothing more to come.
  if (progress && !upNext(show, progress)) status = "completed";
  const watching = status === "watching" ? progress : null;
  const finishedOn = status === "completed" ? notAhead(item.finishedOn) : null;
  const { rowCount } = await query(
    `INSERT INTO user_shows (user_id, show_id, status, current_season, current_episode, is_favourite,
       completed_episodes, finished_on, thumb, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, coalesce($10::date::timestamptz, now()))
     ON CONFLICT (user_id, show_id) DO NOTHING`,
    [
      userId,
      show.id,
      status,
      watching?.season ?? null,
      watching?.episode ?? null,
      item.isFavourite,
      status === "completed" && item.type === "tv" ? completedNow(show) : null,
      finishedOn,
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
