import "server-only";
import { calendarZone, localParts } from "./calendar";
import { query } from "./db";
import { morning } from "./notification-types";
import { sendPush } from "./push";
import { airedEpisodes, episodeAt, episodesWatched, formatEpisode, titleKey, type LibraryItem } from "./show-types";
import { instantIn } from "./time-zones";

// New episodes of the TV shows people are watching, or have completed, told to their
// devices the morning they are out (lib/reminders.ts looks every minute). What is new
// is counted: user_shows.episodes_told is how many had aired when its person was last
// told. The copies of the shows are kept fresh for it by refreshAlerted (lib/shows.ts).

type Followed = Pick<LibraryItem, "type" | "tmdbId" | "title" | "episodesPerSeason" | "upcoming" | "library"> & {
  /** The library entry's own id. */
  id: string;
  userId: string;
  /** Null: added, or notifications turned on, since the last look: what is out already isn't news. */
  told: number | null;
};

/** The shows followed by who wants to be told and can be; only those not looked at yet, or all. */
async function followedShows(all: boolean): Promise<Followed[]> {
  const { rows } = await query<Followed>(
    `SELECT us.id, us.user_id AS "userId", us.episodes_told AS told, s.type, s.tmdb_id AS "tmdbId", s.title,
       s.episodes_per_season AS "episodesPerSeason", s.upcoming_episodes AS upcoming,
       json_build_object('status', us.status, 'currentSeason', us.current_season,
         'currentEpisode', us.current_episode, 'completedEpisodes', us.completed_episodes) AS library
     FROM user_shows us JOIN shows s ON s.id = us.show_id JOIN users u ON u.id = us.user_id
     WHERE s.type = 'tv' AND s.episodes_per_season IS NOT NULL AND us.status IN ('watching', 'completed')
       AND u.notify_episodes AND ($1 OR us.episodes_told IS NULL)
       AND EXISTS (SELECT 1 FROM push_subscriptions p WHERE p.user_id = u.id)
     ORDER BY s.title, us.id`,
    [all],
  );
  return rows;
}

/** Keeps how many have aired. Whether it was as it was read: each is told once, whoever looks. */
async function tell({ id, told }: Followed, aired: number): Promise<boolean> {
  const { rowCount } = await query(
    "UPDATE user_shows SET episodes_told = $2 WHERE id = $1 AND episodes_told IS NOT DISTINCT FROM $3",
    [id, aired, told],
  );
  return !!rowCount;
}

/** "New episode: S2 E5", "3 new episodes, from S2 E5", "Season 3 is out" (or, with only its first, has started). */
export function episodeNews(episodesPerSeason: readonly number[], told: number, aired: number): string {
  const count = aired - told;
  const first = episodeAt(episodesPerSeason, told + 1)!;
  if (first.season > 1 && first.episode === 1)
    return count === 1 ? `Season ${first.season} has started` : `Season ${first.season} is out`;
  return count === 1 ? `New episode: ${formatEpisode(first)}` : `${count} new episodes, from ${formatEpisode(first)}`;
}

/** Tells of the episodes out since the last time, when the morning is after `from` and by `now`. */
export async function sendEpisodes(from: Date, now: Date): Promise<void> {
  const day = localParts(now).date;
  const at = instantIn(calendarZone, Date.parse(`${day}T${morning}:00Z`));
  const isMorning = at > from.getTime() && at <= now.getTime();
  for (const show of await followedShows(isMorning)) {
    const { told, episodesPerSeason } = show;
    const aired = airedEpisodes(show, day);
    // Fewer than before: TMDB took some back, and they are news when they do air.
    if (aired === told || !(await tell(show, aired)) || told === null || aired < told) continue;
    // Watched before they were told of.
    if (episodesWatched(show) >= aired) continue;
    await sendPush(
      show.userId,
      {
        title: show.title,
        body: episodeNews(episodesPerSeason!, told, aired),
        url: `/shows?${new URLSearchParams({ p: `title:${titleKey(show)}` })}`,
        tag: `episodes:${titleKey(show)}`,
      },
      { ttl: 12 * 3600 },
    );
  }
}
