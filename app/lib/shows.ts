import "server-only";
import { after } from "next/server";
import { DatabaseError } from "pg";
import type { z } from "zod";
import { forgetActivity, recordActivity } from "./activity";
import { query } from "./db";
import { apiRoute, HttpError, type ApiContext } from "./http";
import { showsRequestLimit } from "./rate-limit";
import type { libraryAdd, libraryPatch } from "./schemas";
import { calendarZone } from "./calendar";
import { movesTitle } from "./library-tools";
import { recommendedTitles } from "./recommendations";
import { avatarUrlSql } from "./users";
import {
  completedNow,
  discoverSections,
  mergeRecommendations,
  hasEpisode,
  libraryStats,
  mediaTypes,
  titleKey,
  today,
  type DiscoverSection,
  type FriendItem,
  type FriendWithTitle,
  type LibraryEntry,
  type LibraryItem,
  type LibraryStats,
  type LibraryStatus,
  type MediaType,
  type TitleDetail,
  type TitleLengths,
  type TitleSummary,
} from "./show-types";
import {
  bestMatches,
  collectTitles,
  fetchTitle,
  listKeepMs,
  listTtlMs,
  minVotes,
  recommendedFor,
  searchTitles,
  TmdbError,
  topRatedVotes,
  type TmdbSource,
  type TmdbTitle,
} from "./tmdb";
import { remember } from "./server-cache";

// The shows table is the local copy of TMDB's details of every title that was
// opened or added to a library. A copy older than this is fetched again when it
// is next opened or added: a week, or a day while a show has episodes to come,
// whose dates move; and on the day one airs, as a new season is only counted once it
// is out. One from before 044 or 050 doesn't have them, or whether it ended, so at once.
const lisbonDay = (instant: string) => `(${instant} AT TIME ZONE '${calendarZone}')::date`;
const staleSql = `(upcoming_episodes IS NULL OR (type = 'tv' AND ended IS NULL)
  OR last_updated < now() - CASE WHEN upcoming_episodes = '[]' THEN interval '7 days' ELSE interval '1 day' END
  OR (${lisbonDay("last_updated")} < ${lisbonDay("now()")} AND EXISTS (
    SELECT 1 FROM jsonb_array_elements(upcoming_episodes) episode
    WHERE (episode->>'airDate')::date <= ${lisbonDay("now()")})))`;

const showColumns = `id, type, tmdb_id AS "tmdbId", title, year, poster_url AS "posterPath",
  vote_average::float8 AS rating, coalesce(overview, '') AS overview, coalesce(genres, '{}') AS genres, runtime,
  episode_runtime AS "episodeRuntime", episodes_per_season AS "episodesPerSeason",
  upcoming_episodes AS upcoming, ended, watch_providers AS "whereToWatch", ${staleSql} AS stale`;
// Only a completed title's: one left there by the previous release, after a rollback, says nothing.
const finishedOnSql = "CASE WHEN us.status = 'completed' THEN us.finished_on::text END";
// An entry, of user_shows as "us".
const usEntryColumns = `us.id, us.status, us.current_season AS "currentSeason",
  us.current_episode AS "currentEpisode", us.is_favourite AS "isFavourite", us.completed_episodes AS "completedEpisodes",
  ${finishedOnSql} AS "finishedOn", us.thumb, us.hidden`;

// Without the episodes' minutes, which only the stats need (libraryItems).
type ShowRow = Omit<TmdbTitle, "episodeRuntimes"> & { id: string; stale: boolean };

export function mediaType(value: unknown): MediaType {
  if (!mediaTypes.includes(value as MediaType)) throw new HttpError("Choose TV shows or movies.", 404);
  return value as MediaType;
}

export function tmdbId(value: unknown): number {
  const id = typeof value === "string" && /^[1-9]\d{0,9}$/.test(value) ? Number(value) : value;
  if (typeof id !== "number" || !Number.isInteger(id) || id <= 0 || id >= 2 ** 31)
    throw new HttpError("Title not found.", 404);
  return id;
}

async function saveTitle(title: TmdbTitle): Promise<ShowRow> {
  // poster_url holds TMDB's image path (e.g. "/abc.jpg"); tmdbImageUrl builds the URLs.
  // Whoever completed a show watched the episodes its copy had until now (a
  // statement sees the rows as they were before it): any more are new to them.
  // With fewer now (one that isn't out yet was counted), those are the ones.
  const { rows } = await query<ShowRow>(
    `WITH watched AS (
       UPDATE user_shows us SET completed_episodes = least(
         coalesce(us.completed_episodes, (SELECT sum(count) FROM unnest(s.episodes_per_season) count)),
         (SELECT sum(count) FROM unnest($9::int[]) count))
       FROM shows s WHERE s.id = us.show_id AND s.tmdb_id = $1 AND s.type = $2
         AND us.status = 'completed' AND s.episodes_per_season <> $9::int[])
     INSERT INTO shows (tmdb_id, type, title, poster_url, year, overview, runtime, episode_runtime,
       episodes_per_season, vote_average, genres, upcoming_episodes, episode_runtimes, watch_providers, ended, last_updated)
     VALUES ($1, $2, $3, $4, $5, nullif($6, ''), $7, $8, $9, $10, $11, $12::jsonb, $13::jsonb, $14::jsonb, $15, now())
     ON CONFLICT (tmdb_id, type) DO UPDATE SET title = EXCLUDED.title, poster_url = EXCLUDED.poster_url,
       year = EXCLUDED.year, overview = EXCLUDED.overview, runtime = EXCLUDED.runtime,
       episode_runtime = EXCLUDED.episode_runtime, episodes_per_season = EXCLUDED.episodes_per_season,
       vote_average = EXCLUDED.vote_average, genres = EXCLUDED.genres,
       upcoming_episodes = EXCLUDED.upcoming_episodes,
       -- Kept when TMDB didn't answer for the seasons this time.
       episode_runtimes = coalesce(EXCLUDED.episode_runtimes, shows.episode_runtimes),
       watch_providers = EXCLUDED.watch_providers, ended = EXCLUDED.ended, last_updated = now()
     RETURNING ${showColumns}`,
    [
      title.tmdbId,
      title.type,
      title.title,
      title.posterPath,
      title.year,
      title.overview,
      title.runtime,
      title.episodeRuntime,
      title.episodesPerSeason,
      title.rating,
      title.genres,
      JSON.stringify(title.upcoming ?? []),
      title.episodeRuntimes ? JSON.stringify(title.episodeRuntimes) : null,
      title.whereToWatch ? JSON.stringify(title.whereToWatch) : null,
      title.type === "tv" ? !!title.ended : null,
    ],
  );
  return rows[0];
}

// The cached copy of a title, fetched from TMDB first if there is none yet or
// it is stale (staleSql). If TMDB can't be reached, an old copy is
// better than none.
export async function cachedTitle(type: MediaType, id: number): Promise<ShowRow> {
  const { rows } = await query<ShowRow>(`SELECT ${showColumns} FROM shows WHERE type = $1 AND tmdb_id = $2`, [
    type,
    id,
  ]);
  return rows[0] && !rows[0].stale ? rows[0] : refreshedTitle(type, id, rows[0]);
}

// `cached` (missing or stale) fetched from TMDB again and saved.
async function refreshedTitle(type: MediaType, id: number, cached: ShowRow | undefined): Promise<ShowRow> {
  try {
    return await saveTitle(await fetchTitle(type, id));
  } catch (error) {
    if (!cached) throw error;
    console.warn(`Kept the old copy of ${type} ${id}: refreshing it from TMDB failed`, error);
    return cached;
  }
}

function detail(show: ShowRow, library: LibraryEntry | null, friends: FriendWithTitle[] = []): TitleDetail {
  return {
    type: show.type,
    tmdbId: show.tmdbId,
    title: show.title,
    year: show.year,
    posterPath: show.posterPath,
    rating: show.rating,
    overview: show.overview,
    genres: show.genres,
    runtime: show.runtime,
    episodeRuntime: show.episodeRuntime,
    episodesPerSeason: show.episodesPerSeason,
    upcoming: show.upcoming,
    ended: show.ended,
    whereToWatch: show.whereToWatch,
    library,
    friends,
  };
}

/** The accepted friends of $1, from each side of the pair, each half on its own index. */
export const friendsCte = `friends AS (
  SELECT friend_id AS id FROM friendships WHERE user_id = $1 AND status = 'accepted'
  UNION ALL
  SELECT user_id FROM friendships WHERE friend_id = $1 AND status = 'accepted'
)`;

/**
 * The user's friends who have a title and don't hide it, as their profile shows
 * it (sharedLibrary): a planned one too, but not one given up on, unless it is a
 * favourite or has their thumb. The latest change first.
 */
async function friendsWithTitle(userId: string, showId: string): Promise<FriendWithTitle[]> {
  const { rows } = await query<FriendWithTitle>(
    `WITH ${friendsCte}
     SELECT u.id, u.username, u.name, ${avatarUrlSql("u")} AS "avatarUrl", us.status, us.thumb
     FROM friends f JOIN users u ON u.id = f.id JOIN user_shows us ON us.user_id = u.id AND us.show_id = $2
     WHERE NOT us.hidden AND (us.status <> 'stopped' OR us.is_favourite OR us.thumb IS NOT NULL)
     ORDER BY us.updated_at DESC, u.id`,
    [userId, showId],
  );
  return rows;
}

/**
 * A title's details (from the cache) with the user's library entry for it and
 * the friends who have it: one query for the title when the cached copy is
 * fresh, which it mostly is.
 */
export async function readTitle(userId: string, type: MediaType, id: number): Promise<TitleDetail> {
  const {
    rows: [cached],
  } = await query<ShowRow & { library: LibraryEntry | null }>(
    `SELECT ${showColumns}, (SELECT row_to_json(entry) FROM (SELECT ${usEntryColumns} FROM user_shows us
       WHERE us.user_id = $3 AND us.show_id = shows.id) entry) AS library
     FROM shows WHERE type = $1 AND tmdb_id = $2`,
    [type, id, userId],
  );
  if (cached && !cached.stale) return detail(cached, cached.library, await friendsWithTitle(userId, cached.id));
  const show = await refreshedTitle(type, id, cached);
  const { rows } = await query<LibraryEntry>(
    `SELECT ${usEntryColumns} FROM user_shows us WHERE us.user_id = $1 AND us.show_id = $2`,
    [userId, show.id],
  );
  return detail(show, rows[0] ?? null, await friendsWithTitle(userId, show.id));
}

/** Records a change of status (or a new favourite) in the user's friends' activity feed. */
async function statusActivity(userId: string, showId: string, kind: Exclude<LibraryStatus, "stopped"> | "favourite") {
  await recordActivity(null, {
    userId,
    showId,
    kind,
    key: `show:${showId}:${kind === "favourite" ? "favourite" : "status"}`,
  });
}

/** Adds a title to the user's library as watching, planned or completed. */
export async function addToLibrary(userId: string, input: z.output<typeof libraryAdd>): Promise<TitleDetail> {
  // Fetched from TMDB outside any transaction, so no lock waits on the network.
  const show = await cachedTitle(input.type, input.tmdbId);
  try {
    const { rows } = await query<LibraryEntry>(
      // One added as completed was finished some other day, not known (finished_on stays empty).
      `INSERT INTO user_shows AS us (user_id, show_id, status, completed_episodes) VALUES ($1, $2, $3, $4)
       ON CONFLICT (user_id, show_id) DO NOTHING RETURNING ${usEntryColumns}`,
      [userId, show.id, input.status, input.status === "completed" ? completedNow(show) : null],
    );
    if (!rows[0]) throw new HttpError("This title is already in your library.", 409);
    await statusActivity(userId, show.id, input.status);
    return detail(show, rows[0]);
  } catch (error) {
    // The account was deleted after the session was checked.
    if (error instanceof DatabaseError && error.code === "23503") throw new HttpError("Please log in again.", 401);
    throw error;
  }
}

// Library titles whose copy is being fetched from TMDB again, so two loads at
// once don't fetch the same title twice.
const refreshing = new Set<string>();

// Fetches stale library titles from TMDB again, one at a time, after the
// library was answered with the old copies. TMDB allows keeping its data for
// at most 6 months, and titles in a library may never be opened again. Stops at
// the first failure (the next load tries again), but not at a title TMDB no
// longer has: that one keeps its copy, and is asked for again in a week.
async function refreshTitles(titles: Pick<TitleSummary, "type" | "tmdbId">[]) {
  for (const title of titles) {
    const key = titleKey(title);
    if (refreshing.has(key)) continue;
    refreshing.add(key);
    try {
      await saveTitle(await fetchTitle(title.type, title.tmdbId));
    } catch (error) {
      if (error instanceof TmdbError && error.status === 404) {
        console.warn(`Kept the old copy of ${key}: TMDB no longer has it`);
        await query(
          `UPDATE shows SET last_updated = now(), upcoming_episodes = coalesce(upcoming_episodes, '[]'),
             ended = CASE WHEN type = 'tv' THEN coalesce(ended, true) END
           WHERE type = $1 AND tmdb_id = $2`,
          [title.type, title.tmdbId],
        );
        continue;
      }
      console.warn(`Kept the old copy of ${key}: refreshing it from TMDB failed`, error);
      return;
    } finally {
      refreshing.delete(key);
    }
  }
}

// A user's library titles, the latest added or changed first. Stale titles are
// fetched from TMDB again after the response. `minutes`: with each episode's, for the stats.
async function libraryItems(userId: string, { minutes = false } = {}): Promise<LibraryItem[]> {
  const { rows } = await query<LibraryItem & { stale: boolean }>(
    `SELECT s.type, s.tmdb_id AS "tmdbId", s.title, s.year, s.poster_url AS "posterPath",
       s.vote_average::float8 AS rating, s.runtime, s.episode_runtime AS "episodeRuntime",
       s.episodes_per_season AS "episodesPerSeason", s.upcoming_episodes AS upcoming, s.ended,
       ${minutes ? 's.episode_runtimes AS "episodeRuntimes",' : ""}
       json_build_object('id', us.id, 'status', us.status, 'currentSeason', us.current_season,
         'currentEpisode', us.current_episode, 'isFavourite', us.is_favourite,
         'completedEpisodes', us.completed_episodes, 'finishedOn', ${finishedOnSql}, 'thumb', us.thumb, 'hidden', us.hidden) AS library,
       ${staleSql} AS stale
     FROM user_shows us JOIN shows s ON s.id = us.show_id
     WHERE us.user_id = $1 ORDER BY us.updated_at DESC, us.id`,
    [userId],
  );
  const stale = rows.filter((row) => row.stale);
  if (stale.length) after(() => refreshTitles(stale));
  return rows.map((row) => ({
    type: row.type,
    tmdbId: row.tmdbId,
    title: row.title,
    year: row.year,
    posterPath: row.posterPath,
    rating: row.rating,
    runtime: row.runtime,
    episodeRuntime: row.episodeRuntime,
    episodesPerSeason: row.episodesPerSeason,
    upcoming: row.upcoming,
    ended: row.ended,
    ...(minutes && { episodeRuntimes: row.episodeRuntimes }),
    library: row.library,
  }));
}

/**
 * Fetches from TMDB again what is stale of the shows people are told the new episodes of
 * (lib/episode-alerts.ts): nobody may open them, and a new season would go untold.
 */
export async function refreshAlerted(): Promise<void> {
  const { rows } = await query<Pick<TitleSummary, "type" | "tmdbId">>(
    `SELECT s.type, s.tmdb_id AS "tmdbId" FROM shows s
     WHERE s.type = 'tv' AND ${staleSql} AND EXISTS (
       SELECT 1 FROM user_shows us JOIN users u ON u.id = us.user_id
       WHERE us.show_id = s.id AND us.status IN ('watching', 'completed') AND u.notify_episodes
         AND EXISTS (SELECT 1 FROM push_subscriptions p WHERE p.user_id = u.id))
     ORDER BY s.last_updated`,
  );
  await refreshTitles(rows);
}

/** The user's library, the latest added or changed first. */
export function readLibrary(userId: string): Promise<LibraryItem[]> {
  return libraryItems(userId);
}

/**
 * What a friend sees of a user's library (lib/social.ts, their profile): every
 * title but the hidden ones, and the stats of those. The user's own profile
 * (`own`) has the hidden ones too, marked.
 */
export async function sharedLibrary(
  userId: string,
  own = false,
): Promise<{ stats: LibraryStats; items: FriendItem[] }> {
  const items = (await libraryItems(userId, { minutes: true })).filter((item) => own || !item.library.hidden);
  return {
    stats: libraryStats(items),
    // Not what was given up on, which is nobody else's business, unless it's said to be liked or not.
    // And only these fields: the entry's id, and when it was finished, stay private.
    items: items
      .filter(({ library }) => own || library.status !== "stopped" || library.isFavourite || library.thumb)
      .map((item) => {
        const { status, currentSeason, currentEpisode, isFavourite, completedEpisodes, thumb, hidden } = item.library;
        return {
          type: item.type,
          tmdbId: item.tmdbId,
          title: item.title,
          year: item.year,
          posterPath: item.posterPath,
          rating: item.rating,
          episodesPerSeason: item.episodesPerSeason,
          upcoming: item.upcoming,
          library: {
            status,
            currentSeason,
            currentEpisode,
            isFavourite,
            completedEpisodes,
            thumb,
            ...(hidden && { hidden }),
          },
        };
      }),
  };
}

// The user's entry for a title, with what is needed to check a change of it.
async function libraryRow(userId: string, type: MediaType, id: number) {
  const { rows } = await query<Pick<TitleLengths, "episodesPerSeason" | "upcoming">>(
    `SELECT s.episodes_per_season AS "episodesPerSeason", s.upcoming_episodes AS upcoming
     FROM user_shows us JOIN shows s ON s.id = us.show_id
     WHERE us.user_id = $1 AND s.type = $2 AND s.tmdb_id = $3`,
    [userId, type, id],
  );
  if (!rows[0]) throw new HttpError("This title isn't in your library.", 404);
  return rows[0];
}

/**
 * Changes the user's entry for a title: any of status, isFavourite, thumb, hidden, and the progress of a TV show (currentSeason and currentEpisode
 * together: an episode it has, or both null), with the days they were finished and watched. One statement, after
 * reading the show's episodes when they matter (its progress, or completing it). updated_at, which the library is in
 * the order of, is only set by what moves it there (lib/library-tools.ts, movesTitle).
 */
export async function updateLibraryEntry(
  userId: string,
  type: MediaType,
  id: number,
  body: z.output<typeof libraryPatch>,
): Promise<LibraryEntry> {
  const values: unknown[] = [userId, type, id];
  const columns: string[] = [];
  // The statement's parts for the days episodes were watched, with a change of progress.
  let episodes = "";
  const set = (column: string, value: unknown) => {
    values.push(value);
    columns.push(`${column} = $${values.length}`);
  };

  // The schema checked status and isFavourite; progress is checked against the show here.
  // Completed (again) is all the episodes there are now: completed_episodes says when more come out.
  // The day it was finished is the one sent (made offline, it can be days ago), or today; one completed
  // already keeps what it has, known or not, until another day is chosen for it.
  // A device whose clock is ahead doesn't finish anything tomorrow.
  let known: ReturnType<typeof libraryRow> | undefined;
  const show = () => (known ??= libraryRow(userId, type, id));
  const notAhead = (day: string) => (day > today() ? today() : day);
  if (body.status !== undefined) {
    set("status", body.status);
    // Another status: what has aired by now isn't news any more (lib/episode-alerts.ts).
    columns.push(`episodes_told = CASE WHEN us.status = $${values.length} THEN us.episodes_told END`);
    const completed = body.status === "completed";
    // Completed by watching its last episode, the ones up to that one: the server may know of more by now.
    const { currentSeason: season, currentEpisode: episode } = body;
    const last = typeof season === "number" && typeof episode === "number" ? { season, episode } : null;
    set("completed_episodes", completed && type === "tv" ? completedNow(await show(), last) : null);
    if (!completed) columns.push("finished_on = NULL");
    else if (body.finishedOn === undefined) {
      values.push(today());
      columns.push(
        `finished_on = CASE WHEN us.status = 'completed' THEN us.finished_on ELSE $${values.length}::date END`,
      );
    }
  }
  if (body.finishedOn !== undefined && (body.status ?? "completed") === "completed") {
    values.push(body.finishedOn && notAhead(body.finishedOn));
    // Without a status sent, only for one that is completed.
    columns.push(
      body.status
        ? `finished_on = $${values.length}::date`
        : `finished_on = CASE WHEN us.status = 'completed' THEN $${values.length}::date END`,
    );
  }
  if (body.isFavourite !== undefined) set("is_favourite", body.isFavourite);
  if (body.thumb !== undefined) set("thumb", body.thumb);
  if (body.hidden !== undefined) set("hidden", body.hidden);
  if ("currentSeason" in body || "currentEpisode" in body) {
    const { currentSeason: season, currentEpisode: episode } = body;
    if (type === "movie") throw new HttpError("Movies have no episodes.");
    if (
      (season !== null || episode !== null) &&
      !hasEpisode((await show()).episodesPerSeason ?? [], {
        season: season as number,
        episode: episode as number,
      })
    ) {
      throw new HttpError("This show has no such episode.");
    }
    set("current_season", season);
    set("current_episode", episode);
    const [s, e] = [values.length - 1, values.length];
    const now = `(coalesce($${s}::int, 0), coalesce($${e}::int, 0))`;
    const before = "(coalesce(old.current_season, 0), coalesce(old.current_episode, 0))";
    const watchedOn = season !== null ? body.watchedOn : undefined;
    // Going back leaves the days of what was watched after it, past the progress, where nothing
    // reads them: its Undo has them again. The next change from there takes them out: they weren't
    // watched, after all. Sent twice (a retry), a change does nothing the second time.
    const gone = body.undo
      ? `(w.season, w.episode) > ${now}`
      : `(w.season, w.episode) > ${before} AND ${before} <> ${now}`;
    // The one watched now is put in below, on its day.
    const kept = watchedOn ? ` AND (w.season, w.episode) <> ${now}` : "";
    episodes = `, unwatched AS (
       DELETE FROM episode_watches w USING old WHERE w.user_show_id = old.id AND ${gone}${kept})`;
    if (watchedOn) {
      values.push(notAhead(watchedOn));
      episodes += `, watched AS (
       INSERT INTO episode_watches (user_show_id, season, episode, watched_on)
       SELECT old.id, $${s}::int, $${e}::int, $${values.length}::date FROM old
       ON CONFLICT (user_show_id, season, episode) DO UPDATE SET watched_on = EXCLUDED.watched_on)`;
    }
  }
  if (!columns.length) throw new HttpError("Nothing to change.");
  columns.push(
    movesTitle("watching", body)
      ? "updated_at = now()"
      : "updated_at = CASE WHEN old.status = 'watching' THEN us.updated_at ELSE now() END",
  );

  const { rows } = await query<LibraryEntry & { showId: string; was: LibraryStatus; wasFavourite: boolean }>(
    `WITH old AS (
       SELECT us.id, us.show_id, us.status, us.is_favourite, us.current_season, us.current_episode
       FROM user_shows us JOIN shows s ON s.id = us.show_id
       WHERE us.user_id = $1 AND s.type = $2 AND s.tmdb_id = $3 FOR UPDATE OF us)${episodes}
     UPDATE user_shows us SET ${columns.join(", ")} FROM old WHERE us.id = old.id
     RETURNING ${usEntryColumns}, old.show_id AS "showId", old.status AS was, old.is_favourite AS "wasFavourite"`,
    values,
  );
  // Not in the library, or removed meanwhile.
  if (!rows[0]) throw new HttpError("This title isn't in your library.", 404);
  const { showId, was, wasFavourite, ...entry } = rows[0];
  // Hidden from friends: nothing new for their feed, and what is there of it goes.
  if (entry.hidden) {
    if (body.hidden) await forgetActivity(userId, { showId });
    return entry;
  }
  // Giving up on something isn't told.
  if (entry.status !== was && entry.status !== "stopped") await statusActivity(userId, showId, entry.status);
  if (entry.isFavourite && !wasFavourite) await statusActivity(userId, showId, "favourite");
  return entry;
}

/**
 * Removes a title from the user's library, with its progress. The days before today it was
 * watched on still count in the recaps (tracker_days).
 */
export async function removeFromLibrary(userId: string, type: MediaType, id: number): Promise<null> {
  const { rowCount } = await query(
    `WITH gone AS (
       SELECT us.id, us.status, us.finished_on, us.current_season, us.current_episode
       FROM user_shows us JOIN shows s ON s.id = us.show_id
       WHERE us.user_id = $1 AND s.type = $2 AND s.tmdb_id = $3 FOR UPDATE OF us),
     kept AS (
       INSERT INTO tracker_days (user_id, day)
       SELECT $1, day FROM (
         SELECT w.watched_on AS day FROM episode_watches w JOIN gone ON gone.id = w.user_show_id
         WHERE (w.season, w.episode) <= (coalesce(gone.current_season, 0), coalesce(gone.current_episode, 0))
         UNION SELECT finished_on FROM gone WHERE status = 'completed') days
       WHERE day < $4::date
       ON CONFLICT DO NOTHING)
     DELETE FROM user_shows us USING gone WHERE us.id = gone.id`,
    [userId, type, id, today()],
  );
  if (!rowCount) throw new HttpError("This title isn't in your library.", 404);
  return null;
}

// Titles of this type in the libraries of the user's accepted friends, the ones
// most of them have first. The friends are found from each side of the pair
// separately, so each half uses its index (friendships_user_id_idx,
// friendships_friend_id_idx), and their libraries user_shows' (user_id, ...) one.
async function friendsTitles(userId: string, type: MediaType): Promise<TitleSummary[]> {
  const { rows } = await query<TitleSummary>(
    `WITH ${friendsCte}
     SELECT s.type, s.tmdb_id AS "tmdbId", s.title, s.year, s.poster_url AS "posterPath",
       s.vote_average::float8 AS rating
     FROM friends f JOIN user_shows us ON us.user_id = f.id JOIN shows s ON s.id = us.show_id
     WHERE s.type = $2 AND NOT us.hidden AND us.status <> 'stopped'
     GROUP BY s.id ORDER BY count(*) DESC, s.title, s.id LIMIT 20`,
    [userId, type],
  );
  return rows;
}

// Each Discover section from TMDB has this many titles (or fewer, when TMDB runs out).
const sectionSize = 20;

// Where each section's titles come from (TMDB's genre ids: Comedy 35 and Crime
// 80 for both, Sci-Fi & Fantasy 10765 for TV, Action 28 and Science Fiction 878
// for movies).
const sources: Record<MediaType, Partial<Record<DiscoverSection, TmdbSource>>> = {
  tv: {
    trending: { list: "trending" },
    popular: { list: "popular" },
    "top-rated": { list: "top-rated" },
    comedy: { list: "genre", genre: 35 },
    crime: { list: "genre", genre: 80 },
    "sci-fi": { list: "genre", genre: 10765 },
  },
  movie: {
    trending: { list: "trending" },
    popular: { list: "popular" },
    upcoming: { list: "upcoming" },
    "top-rated": { list: "top-rated" },
    action: { list: "genre", genre: 28 },
    comedy: { list: "genre", genre: 35 },
    "sci-fi": { list: "genre", genre: 878 },
  },
};

// The sections that don't repeat each other, in this order: a title is only in
// the first it would be in, and the next pages fill the gaps. Top Rated is left
// out, and repeats what it likes: the best rated are the best rated.
const distinctSections: Record<MediaType, readonly DiscoverSection[]> = {
  tv: ["trending", "popular", "comedy", "crime", "sci-fi"],
  movie: ["trending", "popular", "upcoming", "action", "comedy", "sci-fi"],
};

// Coming Soon's titles aren't out yet, so they can't have votes.
const sectionVotes = (type: MediaType, section: DiscoverSection) =>
  section === "upcoming" ? 0 : section === "top-rated" ? topRatedVotes[type] : minVotes[type];

/**
 * A section made from TMDB's lists, the same for everyone: up to 20 titles
 * with enough votes, none of them in an earlier distinct section (a failed one
 * leaves nothing out). Kept for half a day, then shown while it is made again
 * (lib/server-cache.ts): it changes by the day, and nobody waits for it.
 */
function tmdbSection(type: MediaType, section: DiscoverSection): Promise<TitleSummary[]> {
  return remember(
    `${type}/section/${section}`,
    listTtlMs,
    async () => {
      const order = distinctSections[type];
      const earlier = order.includes(section) ? order.slice(0, order.indexOf(section)) : [];
      const shown = await Promise.all(earlier.map((other) => tmdbSection(type, other).catch(() => [])));
      return collectTitles(type, sources[type][section]!, {
        count: sectionSize,
        votes: sectionVotes(type, section),
        exclude: new Set(shown.flat().map((title) => title.tmdbId)),
      });
    },
    listKeepMs,
  );
}

/**
 * Loads the Discover sections that are the same for everyone, one after
 * another, so the server has them before anyone asks (lib/warm-up.ts). In the
 * order they leave each other's titles out, so each finds the ones before it kept.
 */
export async function warmDiscover() {
  for (const type of mediaTypes)
    for (const section of [...distinctSections[type], "top-rated"] as const) await tmdbSection(type, section);
}

// For You is made from at most this many of the user's titles.
const forYouSeeds = 5;

/**
 * For You: TMDB's recommendations for the titles of this type the user likes
 * best (favourites, then those with a thumbs up, then completed and watching
 * ones, the latest first; never one with a thumbs down), merged: a title recommended for several of them, or near the
 * top of a list, comes first. Left out: titles already in the library, with
 * too few votes, or in Trending and Popular, which are just under it. Each says
 * which of the user's titles it is there for.
 * Nothing without titles of this type in the library.
 */
async function forYou(userId: string, type: MediaType): Promise<TitleSummary[]> {
  const { rows } = await query<{
    tmdbId: number;
    title: string;
    status: LibraryStatus;
    liked: boolean;
    seed: boolean;
  }>(
    `SELECT s.tmdb_id AS "tmdbId", s.title, us.status,
       us.is_favourite OR us.thumb IS NOT DISTINCT FROM 1 AS liked, row_number() OVER (
         ORDER BY us.thumb IS NOT DISTINCT FROM -1 OR us.status = 'stopped', us.is_favourite DESC, us.thumb IS NOT DISTINCT FROM 1 DESC,
           CASE us.status WHEN 'completed' THEN 0 WHEN 'watching' THEN 1 ELSE 2 END, us.updated_at DESC, us.id
       ) <= ${forYouSeeds} AND us.thumb IS DISTINCT FROM -1 AND us.status <> 'stopped' AS seed
     FROM user_shows us JOIN shows s ON s.id = us.show_id
     WHERE us.user_id = $1 AND s.type = $2`,
    [userId, type],
  );
  const seeds = rows.filter((row) => row.seed);
  if (!seeds.length) return [];
  const [lists, ...shown] = await Promise.all([
    Promise.allSettled(seeds.map((seed) => recommendedFor(type, seed.tmdbId))),
    ...(["trending", "popular"] as const).map((section) => tmdbSection(type, section).catch(() => [])),
  ]);
  // Every list failed: say so. Some did: the others are enough.
  const failed = lists.find((list) => list.status === "rejected");
  if (failed && lists.every((list) => list.status === "rejected")) throw failed.reason;

  const leftOut = new Set([...rows.map((row) => row.tmdbId), ...shown.flat().map((title) => title.tmdbId)]);
  return mergeRecommendations(
    lists.map((list) => (list.status === "fulfilled" ? list.value : [])),
    leftOut,
    minVotes[type],
    sectionSize,
    seeds.map(({ title, status, liked }) => `${liked ? "Because you liked" : becauseOf[status]} ${title}`),
  );
}
const becauseOf: Record<LibraryStatus, string> = {
  completed: "Because you watched",
  watching: "Because you’re watching",
  planned: "Because you want to watch",
  stopped: "Because you watched",
};

/** A Discover section of TV shows or movies (lib/show-types.ts, discoverSections). */
export function discoverSection(userId: string, type: MediaType, section: string): Promise<TitleSummary[]> {
  if (!discoverSections[type].some((known) => known.id === section)) throw new HttpError("Section not found.", 404);
  if (section === "friends") return friendsTitles(userId, type);
  if (section === "for-you") return forYou(userId, type);
  if (section === "recommended") return recommendedTitles(userId, type);
  return tmdbSection(type, section as DiscoverSection);
}

/**
 * TV shows and movies matching the text, the best match of both first; of one
 * type with it (the guide's steps, and pages open since before search was of both).
 */
export async function search(type: string | null, value: unknown): Promise<TitleSummary[]> {
  const types = type === null ? mediaTypes : [mediaType(type)];
  const text = typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "";
  if (!text) return [];
  if (text.length > 100) throw new HttpError("Search for at most 100 characters.");
  return bestMatches(await Promise.all(types.map((each) => searchTitles(each, text))));
}

/**
 * More like this, on a title's panel: TMDB's recommendations for people who
 * liked it, with enough votes, without the title itself.
 */
export async function similarTitles(type: MediaType, id: number): Promise<TitleSummary[]> {
  const listed = await recommendedFor(type, id);
  return listed
    .filter(({ title, votes }) => title.tmdbId !== id && votes >= minVotes[type])
    .slice(0, sectionSize)
    .map(({ title }) => title);
}

/** Titles both users have planned (and not started): something to watch together. */
export async function bothPlanned(userId: string, friendId: string): Promise<TitleSummary[]> {
  const { rows } = await query<TitleSummary>(
    `SELECT s.type, s.tmdb_id AS "tmdbId", s.title, s.year, s.poster_url AS "posterPath",
       s.vote_average::float8 AS rating
     FROM user_shows mine JOIN user_shows theirs ON theirs.show_id = mine.show_id AND theirs.user_id = $2
       JOIN shows s ON s.id = mine.show_id
     WHERE mine.user_id = $1 AND mine.status = 'planned' AND theirs.status = 'planned' AND NOT theirs.hidden
     ORDER BY greatest(mine.updated_at, theirs.updated_at) DESC, s.id LIMIT 40`,
    [userId, friendId],
  );
  return rows;
}

/**
 * What a friend loved (a favourite, or a thumb up; nothing they hide), their favourites
 * first: the titles the user doesn't have, and the ones they love too.
 */
export async function lovedTitles(
  userId: string,
  friendId: string,
): Promise<{ theyLoved: TitleSummary[]; bothLoved: TitleSummary[] }> {
  const { rows } = await query<TitleSummary & { isNew: boolean }>(
    `SELECT s.type, s.tmdb_id AS "tmdbId", s.title, s.year, s.poster_url AS "posterPath",
       s.vote_average::float8 AS rating, mine.id IS NULL AS "isNew"
     FROM user_shows theirs JOIN shows s ON s.id = theirs.show_id
       LEFT JOIN user_shows mine ON mine.user_id = $1 AND mine.show_id = s.id
     WHERE theirs.user_id = $2 AND NOT theirs.hidden AND (theirs.is_favourite OR theirs.thumb = 1)
       AND (mine.id IS NULL OR mine.is_favourite OR mine.thumb = 1)
     ORDER BY theirs.is_favourite DESC, theirs.updated_at DESC, s.id LIMIT 80`,
    [userId, friendId],
  );
  const of = (isNew: boolean) =>
    rows
      .filter((row) => row.isNew === isNew)
      .map(({ type, tmdbId, title, year, posterPath, rating }): TitleSummary => ({
        type,
        tmdbId,
        title,
        year,
        posterPath,
        rating,
      }));
  return { theyLoved: of(true), bothLoved: of(false) };
}

/**
 * A /api/shows route handler (lib/http.ts, apiRoute) with Shows' rate limit,
 * each request may reach TMDB with the site's token, and TMDB's failures in words:
 * a title TMDB doesn't have is a 404, TMDB not answering a 502.
 */
export function showsRoute<Schema extends z.ZodType = z.ZodType<Record<string, never>>>(
  options: { body?: Schema; status?: number },
  handler: (context: ApiContext<z.output<Schema>>) => Promise<unknown>,
) {
  return apiRoute<Schema>(
    {
      ...options,
      label: "Shows request",
      limit: showsRequestLimit,
      mapError(error) {
        if (!(error instanceof TmdbError)) return undefined;
        if (error.status === 404) return Response.json({ error: "TMDB doesn't have this title." }, { status: 404 });
        console.error("TMDB request failed", error);
        return Response.json({ error: "TMDB isn't answering right now. Try again in a moment." }, { status: 502 });
      },
    },
    handler,
  );
}
