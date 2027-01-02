import "server-only";
import type { PoolClient } from "pg";
import type { z } from "zod";
import type { Book } from "./book-types";
import { calendarZone, datePlus } from "./calendar";
import { query } from "./db";
import { HttpError } from "./http";
import { recapPeriod, type trackerGoals } from "./schemas";
import { minutesOfEpisodes, today, type Episode, type TitleLengths } from "./show-types";
import { friendsCte } from "./shows";
import {
  giveBack,
  lastDayOf,
  paceDays,
  readSince,
  type Goals,
  type Journal,
  type ReadingDay,
  type Recap,
  type RecapBook,
  type RecapTitle,
  type TrackedDay,
  type YearGoals,
} from "./tracker-progress";

// What the user watched and read each day, their goals for the year and a look back at
// one (lib/tracker-progress.ts works the rest out of it). It is all theirs alone: friends
// see what they finished, never when (docs/decisions/0036).

/**
 * The episodes of `user_shows us` watched, as `episode_watches w` (SQL): those past its
 * progress are only kept for an Undo (lib/shows.ts, updateLibraryEntry).
 */
const watchedSql = "(w.season, w.episode) <= (coalesce(us.current_season, 0), coalesce(us.current_episode, 0))";

/** The user $1's days, each row a part of one: the episodes ticked off, what was finished, the pages read. */
const daysSql = `
  SELECT w.watched_on AS day, 1 AS episodes, 0 AS movies, 0 AS shows, 0 AS books, 0 AS pages
  FROM episode_watches w JOIN user_shows us ON us.id = w.user_show_id
  WHERE us.user_id = $1 AND ${watchedSql}
  UNION ALL
  SELECT us.finished_on, 0, (s.type = 'movie')::int, (s.type = 'tv')::int, 0, 0
  FROM user_shows us JOIN shows s ON s.id = us.show_id
  WHERE us.user_id = $1 AND us.status = 'completed' AND us.finished_on IS NOT NULL
  UNION ALL
  SELECT finished_on, 0, 0, 0, 1, 0 FROM books WHERE user_id = $1 AND shelf = 'finished' AND finished_on IS NOT NULL
  UNION ALL
  SELECT d.read_on, 0, 0, 0, 0, d.pages FROM reading_days d JOIN books b ON b.id = d.book_id
  WHERE b.user_id = $1 AND (d.pages > 0 OR d.percent > 0)
  UNION ALL
  SELECT day, 0, 0, 0, 0, 0 FROM tracker_days WHERE user_id = $1`;

const everything = { from: "0001-01-01", to: "9999-12-31" };

/** The user's days that count, the first first, or only those of some time. */
export async function readDays(userId: string, { from, to } = everything): Promise<TrackedDay[]> {
  const { rows } = await query<Required<Omit<TrackedDay, "other">>>(
    `SELECT day::text AS date, sum(episodes)::int AS episodes, sum(movies)::int AS movies, sum(shows)::int AS shows,
       sum(books)::int AS books, sum(pages)::int AS pages
     FROM (${daysSql}) parts WHERE day BETWEEN $2 AND $3 GROUP BY day ORDER BY day`,
    [userId, from, to],
  );
  return rows.map(({ date, ...counts }) => {
    const there = Object.fromEntries(Object.entries(counts).filter(([, count]) => count > 0));
    return { date, ...(Object.keys(there).length ? there : { other: true }) };
  });
}

async function readGoals(userId: string): Promise<Goals> {
  const { rows } = await query<YearGoals & { year: number }>(
    `SELECT year, movies, shows, books FROM tracker_goals
     WHERE user_id = $1 AND coalesce(movies, shows, books) IS NOT NULL ORDER BY year`,
    [userId],
  );
  return Object.fromEntries(rows.map(({ year, ...goals }) => [year, goals]));
}

/** Changes a year's goals: the ones sent. This year's or the next, or, made offline, the one just over. */
export async function saveGoals(
  userId: string,
  { year, movies, shows, books }: z.output<typeof trackerGoals>,
): Promise<Goals> {
  if (Math.abs(year - Number(today().slice(0, 4))) > 1) throw new HttpError("Goals are for this year or the next.");
  await query(
    `INSERT INTO tracker_goals AS g (user_id, year, movies, shows, books) VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (user_id, year) DO UPDATE SET
       movies = CASE WHEN $6 THEN EXCLUDED.movies ELSE g.movies END,
       shows = CASE WHEN $7 THEN EXCLUDED.shows ELSE g.shows END,
       books = CASE WHEN $8 THEN EXCLUDED.books ELSE g.books END`,
    [
      userId,
      year,
      movies ?? null,
      shows ?? null,
      books ?? null,
      movies !== undefined,
      shows !== undefined,
      books !== undefined,
    ],
  );
  return readGoals(userId);
}

/**
 * How many of the user's recommendations friends went on to finish, by the day it says
 * they did. Nothing a friend hides, and no one who isn't a friend any more.
 */
async function countTips(userId: string): Promise<number> {
  const since = `(r.created_at AT TIME ZONE '${calendarZone}')::date`;
  const { rows } = await query<{ count: number }>(
    `WITH ${friendsCte}
     SELECT count(*)::int AS count FROM recommendations r
     WHERE r.from_user = $1 AND r.to_user IN (SELECT id FROM friends) AND (
       EXISTS (SELECT 1 FROM user_shows us WHERE us.user_id = r.to_user AND us.show_id = r.show_id
         AND us.status = 'completed' AND us.finished_on >= ${since} AND NOT us.hidden)
       OR EXISTS (SELECT 1 FROM books b WHERE b.user_id = r.to_user AND b.catalog_id = r.catalog_id
         AND b.shelf = 'finished' AND b.finished_on >= ${since} AND NOT b.hidden))`,
    [userId],
  );
  return rows[0].count;
}

/** What was read lately of each book being read, for its pace. */
async function readLately(userId: string): Promise<Journal["reading"]> {
  const { rows } = await query<ReadingDay & { bookId: string }>(
    `SELECT d.book_id AS "bookId", d.read_on::text AS date, d.pages, d.percent
     FROM reading_days d JOIN books b ON b.id = d.book_id
     WHERE b.user_id = $1 AND b.shelf = 'currently-reading' AND d.read_on > $2 AND (d.pages > 0 OR d.percent > 0)
     ORDER BY d.read_on`,
    [userId, datePlus(today(), -paceDays)],
  );
  const byBook: Journal["reading"] = {};
  for (const { bookId, ...day } of rows) (byBook[bookId] ??= []).push(day);
  return byBook;
}

/** Everything the goals, the badges and the pace of a book are made from. */
export async function readJournal(userId: string): Promise<Journal> {
  const [days, goals, reading, tips] = await Promise.all([
    readDays(userId),
    readGoals(userId),
    readLately(userId),
    countTips(userId),
  ]);
  return { days, goals, reading, tips };
}

/**
 * Keeps how much of a book was read as its page changes, in that change's transaction, which
 * holds the book: one at a time, and one sent twice changes nothing the second. What was gone
 * back comes off the days it was read on, the latest first. But a book started over was read
 * all the same: only what the same day says goes, as when it is an Undo; and one moved back
 * from Finished gives back only what was read since it was finished.
 */
export async function logReading(db: PoolClient, before: Book, after: Book, readOn = today()): Promise<void> {
  const { pages, percent } = readSince(before, after);
  if (!pages && !percent) return;
  // A device whose clock is ahead doesn't read anything tomorrow.
  const day = readOn > today() ? today() : readOn;
  if (pages > 0 || percent > 0) {
    await db.query(
      `INSERT INTO reading_days AS d (book_id, read_on, pages, percent) VALUES ($1, $2, $3, $4)
       ON CONFLICT (book_id, read_on) DO UPDATE SET pages = d.pages + EXCLUDED.pages,
         percent = least(100, d.percent + EXCLUDED.percent)`,
      [after.id, day, pages, percent],
    );
    return;
  }
  const startedOver = !after.pagesRead && !after.percentRead;
  const since = startedOver ? day : before.shelf === "finished" ? (before.finishedOn ?? day) : everything.from;
  const { rows } = await db.query<ReadingDay>(
    `SELECT read_on::text AS date, pages, percent FROM reading_days
     WHERE book_id = $1 AND read_on >= $2 ORDER BY read_on DESC`,
    [after.id, since],
  );
  for (const left of giveBack(rows, { pages: -pages, percent: -percent }))
    if (left.pages || left.percent)
      await db.query("UPDATE reading_days SET pages = $3, percent = $4 WHERE book_id = $1 AND read_on = $2", [
        after.id,
        left.date,
        left.pages,
        left.percent,
      ]);
    else await db.query("DELETE FROM reading_days WHERE book_id = $1 AND read_on = $2", [after.id, left.date]);
}

/** The user's year ("2026") or month ("2026-12"): what was finished and watched in it, and its days. */
export async function readRecap(userId: string, value: unknown): Promise<Recap> {
  const parsed = recapPeriod.safeParse(value);
  if (!parsed.success) throw new HttpError(parsed.error.issues[0].message);
  const period = parsed.data;
  const range = { from: period.length === 4 ? `${period}-01-01` : `${period}-01`, to: lastDayOf(period) };
  const values = [userId, range.from, range.to];
  const [days, { rows: titles }, { rows: watched }, { rows: books }] = await Promise.all([
    readDays(userId, range),
    query<RecapTitle & { runtime: number | null; genres: string[] }>(
      `SELECT s.type, s.tmdb_id AS "tmdbId", s.title, s.poster_url AS "posterPath",
         us.is_favourite OR us.thumb IS NOT DISTINCT FROM 1 AS liked, s.runtime, coalesce(s.genres, '{}') AS genres
       FROM user_shows us JOIN shows s ON s.id = us.show_id
       WHERE us.user_id = $1 AND us.status = 'completed' AND us.finished_on BETWEEN $2 AND $3
       ORDER BY us.finished_on DESC, us.updated_at DESC, us.id`,
      values,
    ),
    query<Pick<TitleLengths, "episodeRuntime" | "episodeRuntimes"> & WatchedShow>(
      `SELECT s.type, s.tmdb_id AS "tmdbId", s.title, coalesce(s.genres, '{}') AS genres,
         s.episode_runtime AS "episodeRuntime", s.episode_runtimes AS "episodeRuntimes",
         json_agg(json_build_object('season', w.season, 'episode', w.episode)) AS episodes
       FROM episode_watches w JOIN user_shows us ON us.id = w.user_show_id JOIN shows s ON s.id = us.show_id
       WHERE us.user_id = $1 AND w.watched_on BETWEEN $2 AND $3 AND ${watchedSql}
       GROUP BY s.id ORDER BY count(*) DESC, s.title`,
      values,
    ),
    query<RecapBook>(
      `SELECT id, title, author, cover_id AS "coverId", thumb IS NOT DISTINCT FROM 1 AS liked FROM books
       WHERE user_id = $1 AND shelf = 'finished' AND finished_on BETWEEN $2 AND $3
       ORDER BY finished_on DESC, updated_at DESC, id`,
      values,
    ),
  ]);
  const minutes =
    titles.reduce((sum, title) => sum + (title.type === "movie" ? (title.runtime ?? 0) : 0), 0) +
    watched.reduce((sum, show) => sum + minutesOfEpisodes(show, show.episodes), 0);
  return {
    period,
    days,
    titles: titles.map(({ type, tmdbId, title, posterPath, liked }) => ({ type, tmdbId, title, posterPath, liked })),
    books,
    minutes,
    genres: mostFrequent([...titles, ...watched]),
    mostWatched: watched[0] ? { title: watched[0].title, episodes: watched[0].episodes.length } : null,
  };
}

type WatchedShow = Pick<RecapTitle, "type" | "tmdbId" | "title"> & { genres: string[]; episodes: Episode[] };

/** The genres most of these titles have, each title once: up to three. */
function mostFrequent(titles: readonly (Pick<RecapTitle, "type" | "tmdbId"> & { genres: string[] })[]): string[] {
  const seen = new Map(titles.map((title) => [`${title.type}:${title.tmdbId}`, title.genres]));
  const counts = new Map<string, number>();
  for (const genre of [...seen.values()].flat()) counts.set(genre, (counts.get(genre) ?? 0) + 1);
  return [...counts]
    .sort(([a, many], [b, more]) => more - many || a.localeCompare(b))
    .slice(0, 3)
    .map(([genre]) => genre);
}
