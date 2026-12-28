// Types and helpers of the Shows app, for both the server and the browser.

import { dateLabel, datePlus, localParts } from "./calendar";
import type { Named } from "./names";

export type MediaType = "tv" | "movie";
export const mediaTypes: readonly MediaType[] = ["tv", "movie"];

export type LibraryStatus = "watching" | "planned" | "completed" | "stopped";
/** In the order of every status picker. */
export const libraryStatuses: readonly LibraryStatus[] = ["planned", "watching", "completed", "stopped"];
export const statusNames: Record<LibraryStatus, string> = {
  watching: "Watching",
  planned: "Planned",
  completed: "Completed",
  stopped: "Stopped",
};
/** What a title can be added to the library as, from Discover, search and the guide: one is only Stopped later. */
export const addStatuses = ["planned", "watching", "completed"] as const satisfies readonly LibraryStatus[];

/** A title as shown on a card: in a Discover section or search results. */
export type TitleSummary = {
  type: MediaType;
  tmdbId: number;
  title: string;
  year: number | null;
  /** TMDB image path, e.g. "/abc.jpg" (see tmdbImageUrl), or null without a poster. */
  posterPath: string | null;
  /** TMDB's average rating, 0-10 with one decimal; null with no votes yet. */
  rating: number | null;
  /** A line under the year on its card, e.g. "From Ana" in Recommended by Friends. */
  note?: string;
  /** What they said with it: "Ana: the last hour!". */
  message?: string;
};

/** The current user's library entry for a title. */
export type LibraryEntry = {
  id: string;
  status: LibraryStatus;
  /** TV: the last episode watched (both null before the first). */
  currentSeason: number | null;
  currentEpisode: number | null;
  isFavourite: boolean;
  /**
   * A completed TV show: the episodes it had before more came out, which are the
   * ones watched. Null (or missing, in a copy kept from before it was here): all of them.
   */
  completedEpisodes?: number | null;
  /** The day (YYYY-MM-DD, in Lisbon) a completed title was finished; null (or missing) when that isn't known. */
  finishedOn?: string | null;
  /** The user's thumb, which friends see: 1 liked it, -1 not for them. Null (or missing, in a copy kept from before): not said. */
  thumb?: Thumb;
  /** Hidden from friends: their profile, the activity and the counts leave it out. */
  hidden?: boolean;
};

export type Thumb = 1 | -1 | null;

/** A library entry as a friend sees it: without its id, and when it was finished. */
export type SharedEntry = Omit<LibraryEntry, "id" | "finishedOn">;

/** What a library entry's PATCH can change. Progress is both fields or neither. */
export type LibraryChange = Partial<Omit<LibraryEntry, "id" | "completedEpisodes">> & {
  /** With a progress that is an episode just watched (not one picked from the list): the day it was. */
  watchedOn?: string;
  /** With a progress: it is an Undo, back to what it was, with the days of the episodes watched since. */
  undo?: true;
};

/** How long a title is, from the shows table (the TMDB cache). */
export type TitleLengths = {
  /** Movie: minutes. */
  runtime: number | null;
  /** TV: typical episode length in minutes. */
  episodeRuntime: number | null;
  /** TV: episode count of each regular season, season 1 first. */
  episodesPerSeason: number[] | null;
  /** TV: the episodes that hadn't aired when TMDB was last asked, in order. Missing in a copy from before it was here. */
  upcoming?: UpcomingEpisode[] | null;
  /** TV: over for good, by TMDB; false: more can come. Null (or missing) in a copy from before it was asked. */
  ended?: boolean | null;
  /** TV, for the stats, on the server only: each episode's minutes (null: TMDB doesn't say), season 1 first. */
  episodeRuntimes?: (number | null)[][] | null;
};

export type Episode = { season: number; episode: number };
/** An episode still to air, and the day it does (null: not announced). */
export type UpcomingEpisode = Episode & { airDate: string | null };

/** A service a title can be watched on, with its logo (a TMDB image path). */
export type WatchProvider = { name: string; logoPath: string | null };
/** Where a title can be watched in Portugal, from JustWatch through TMDB. */
export type WhereToWatch = {
  /** TMDB's page with the links to each service. */
  link: string | null;
  /** With a subscription. */
  stream: WatchProvider[];
  /** Free, some with ads. */
  free: WatchProvider[];
  rent: WatchProvider[];
  buy: WatchProvider[];
};

/** A title in the user's library, as on a Watchlist card, with its lengths for the stats. */
export type LibraryItem = TitleSummary & TitleLengths & { library: LibraryEntry };

/** A title in a friend's library, as on a card in their profile, with its seasons for the progress line. */
export type FriendItem = TitleSummary & Pick<TitleLengths, "episodesPerSeason"> & { library: SharedEntry };

/** A title as shown in the detail panel, from the shows table (the TMDB cache). */
export type TitleDetail = TitleSummary &
  TitleLengths & {
    overview: string;
    /** TMDB's genre names, e.g. ["Drama", "Comedy"]; empty until the title is fetched again. */
    genres: string[];
    library: LibraryEntry | null;
    /** Null (or missing) until the title is fetched again. */
    whereToWatch?: WhereToWatch | null;
    /** The user's friends who have it in their library (planned only if a favourite or with their thumb), most recent first. */
    friends: FriendWithTitle[];
  };

/** A friend who has a title, and how far they are (TitleDetail.friends). */
export type FriendWithTitle = Named & { id: string; avatarUrl: string | null; status: LibraryStatus; thumb: Thumb };

export type DiscoverSection =
  | "recommended"
  | "for-you"
  | "trending"
  | "popular"
  | "upcoming"
  | "top-rated"
  | "action"
  | "comedy"
  | "crime"
  | "sci-fi"
  | "friends";

/**
 * Discover's sections for TV shows and for movies, in their order after Trending
 * This Week, which Discover opens on (components/shows/Discover.tsx): the
 * friends' (Recommended by Friends, Added by Friends: what makes Shows
 * different), then TMDB's lists; the ones after Top Rated are genres. For You
 * is only there with titles of that type in the library: it is made from them.
 */
export const discoverSections: Record<MediaType, readonly { id: DiscoverSection; heading: string }[]> = {
  tv: [
    { id: "recommended", heading: "Recommended by Friends" },
    { id: "friends", heading: "Added by Friends" },
    { id: "for-you", heading: "For You" },
    { id: "trending", heading: "Trending This Week" },
    { id: "popular", heading: "Popular" },
    { id: "top-rated", heading: "Top Rated" },
    { id: "comedy", heading: "Comedy" },
    { id: "crime", heading: "Crime" },
    { id: "sci-fi", heading: "Sci-Fi & Fantasy" },
  ],
  movie: [
    { id: "recommended", heading: "Recommended by Friends" },
    { id: "friends", heading: "Added by Friends" },
    { id: "for-you", heading: "For You" },
    { id: "trending", heading: "Trending This Week" },
    { id: "popular", heading: "Popular" },
    { id: "upcoming", heading: "Coming Soon" },
    { id: "top-rated", heading: "Top Rated" },
    { id: "action", heading: "Action" },
    { id: "comedy", heading: "Comedy" },
    { id: "sci-fi", heading: "Science Fiction" },
  ],
};

/** Key of a title in panel ids and lists, e.g. "tv:1399". */
export const titleKey = (title: Pick<TitleSummary, "type" | "tmdbId">) => `${title.type}:${title.tmdbId}`;

export function parseTitleKey(key: string): Pick<TitleSummary, "type" | "tmdbId"> | null {
  const match = /^(tv|movie):([1-9]\d{0,9})$/.exec(key);
  return match ? { type: match[1] as MediaType, tmdbId: Number(match[2]) } : null;
}

// TMDB serves its images in fixed widths: https://developer.themoviedb.org/docs/image-basics
const imageHost = "https://image.tmdb.org/t/p";
const posterWidths = [92, 154, 185, 342, 500, 780] as const;

/**
 * The URL of a TMDB poster in the size closest to `width` pixels (the smaller on
 * a tie), at most 780 wide: the originals can be several megabytes.
 */
export function tmdbImageUrl(path: string, width: number): string {
  const size = posterWidths.reduce((best, w) => (Math.abs(w - width) < Math.abs(best - width) ? w : best));
  return `${imageHost}/w${size}${path}`;
}

/** The progress of a library entry, or null before the first episode. */
export const progressOf = (entry: Pick<LibraryEntry, "currentSeason" | "currentEpisode">): Episode | null =>
  entry.currentSeason && entry.currentEpisode ? { season: entry.currentSeason, episode: entry.currentEpisode } : null;

/** "S2 E5" */
export const formatEpisode = ({ season, episode }: Episode) => `S${season} E${episode}`;

/**
 * The episode after `current` (null: the first one), or null after the show's
 * last episode. Seasons without episodes are skipped.
 */
export function nextEpisode(episodesPerSeason: readonly number[], current: Episode | null): Episode | null {
  let season = current?.season ?? 1;
  let episode = (current?.episode ?? 0) + 1;
  for (; season <= episodesPerSeason.length; season++, episode = 1) {
    if (episode <= episodesPerSeason[season - 1]) return { season, episode };
  }
  return null;
}

/** Whether `episode` is in the show (TMDB's episode count of each season). */
export const hasEpisode = (episodesPerSeason: readonly number[], { season, episode }: Episode) =>
  Number.isInteger(season) &&
  Number.isInteger(episode) &&
  season >= 1 &&
  season <= episodesPerSeason.length &&
  episode >= 1 &&
  episode <= episodesPerSeason[season - 1];

export const isBefore = (a: Episode, b: Episode) =>
  a.season < b.season || (a.season === b.season && a.episode < b.episode);

/** Today in Lisbon, as air dates and finish dates are kept. */
export const today = () => localParts(new Date()).date;

/** The first episode that hasn't aired by `day`: null when all have. The days since the copy was made count. */
function firstUnaired(upcoming: readonly UpcomingEpisode[] | null | undefined, day: string): UpcomingEpisode | null {
  const aired = (upcoming ?? []).findLastIndex((episode) => episode.airDate !== null && episode.airDate <= day);
  return upcoming?.[aired + 1] ?? null;
}

type Airing = Pick<TitleLengths, "episodesPerSeason" | "upcoming">;

/** How many of a show's episodes have aired. */
export function airedEpisodes({ episodesPerSeason, upcoming }: Airing, day = today()): number {
  const seasons = episodesPerSeason ?? [];
  const first = firstUnaired(upcoming, day);
  if (!first || first.season > seasons.length) return sum(seasons);
  return Math.min(sum(seasons), sum(seasons.slice(0, first.season - 1)) + first.episode - 1);
}

/** The episode to watch next: ready (it has aired), or still to air, with the day it does (null: not announced). */
export type UpNext = { episode: Episode; ready: boolean; airDate: string | null };

/** What comes after `current` (null: the start), or null when nothing does as far as TMDB knows. */
export function upNext(show: Airing, current: Episode | null, day = today()): UpNext | null {
  const next = nextEpisode(show.episodesPerSeason ?? [], current);
  const first = firstUnaired(show.upcoming, day);
  if (next && (!first || isBefore(next, first))) return { episode: next, ready: true, airDate: null };
  // A new season's first episode isn't in its seasons until the season is out.
  const waiting = show.upcoming?.find((episode) =>
    next ? !isBefore(episode, next) : !current || isBefore(current, episode),
  );
  if (!waiting) return null;
  return { episode: { season: waiting.season, episode: waiting.episode }, ready: false, airDate: waiting.airDate };
}

/** The next episode to air, whatever has been watched. */
export function nextToAir(show: Airing, day = today()): UpNext | null {
  const first = firstUnaired(show.upcoming, day);
  return first && { episode: { season: first.season, episode: first.episode }, ready: false, airDate: first.airDate };
}

/** When something airs, in a sentence: "today", "tomorrow", "on Friday 8 January" (with the year when it is another). */
export function airsWhen(airDate: string, day = today()): string {
  if (airDate <= day) return "today";
  if (airDate === datePlus(day, 1)) return "tomorrow";
  const year = airDate.slice(0, 4) === day.slice(0, 4) ? undefined : "numeric";
  return `on ${dateLabel(airDate, { weekday: "long", day: "numeric", month: "long", year }).replace(",", "")}`;
}

/** The same for a card: "8 Jan". */
export const airsShort = (airDate: string) => dateLabel(airDate, { day: "numeric", month: "short" });

/** Whether `episode` is the show's last one. */
export const isLastEpisode = (episodesPerSeason: readonly number[], episode: Episode) =>
  hasEpisode(episodesPerSeason, episode) && !nextEpisode(episodesPerSeason, episode);

export function formatRuntime(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  return hours ? `${hours}h${minutes % 60 ? ` ${minutes % 60}m` : ""}` : `${minutes}m`;
}

const sum = (counts: readonly number[]) => counts.reduce((total, count) => total + count, 0);
/** How many episodes there are up to this one, with it. */
const episodesUpTo = (episodesPerSeason: readonly number[], { season, episode }: Episode) =>
  sum(episodesPerSeason.slice(0, season - 1)) + episode;

/** What the stats need of a title in a library. */
type StatsItem = Pick<TitleSummary, "type"> &
  TitleLengths & {
    library: Pick<LibraryEntry, "status" | "currentSeason" | "currentEpisode" | "completedEpisodes">;
  };

/** The `count`th episode of a show (the last one, when it has fewer), or null for none. */
export function episodeAt(episodesPerSeason: readonly number[], count: number): Episode | null {
  let found: Episode | null = null;
  let left = count;
  for (let i = 0; i < episodesPerSeason.length && left > 0; left -= episodesPerSeason[i], i++)
    if (episodesPerSeason[i]) found = { season: i + 1, episode: Math.min(left, episodesPerSeason[i]) };
  return found;
}

/** New episodes of a completed TV show: how many, the first of them, the last one watched, and it in words. */
type NewEpisodes = { count: number; next: Episode; watched: Episode | null; label: string };

/** What a title is said to be, with how far the user is in it. */
type WatchedItem = Pick<StatsItem, "type" | "episodesPerSeason" | "upcoming" | "library">;

/** What aired of a TV show since it was marked completed, or null. */
export function newEpisodes(item: WatchedItem): NewEpisodes | null {
  const { status, completedEpisodes } = item.library;
  const seasons = item.episodesPerSeason ?? [];
  if (item.type !== "tv" || status !== "completed" || completedEpisodes == null) return null;
  const count = airedEpisodes(item) - completedEpisodes;
  if (count <= 0) return null;
  // The last one watched: that many episodes in.
  const watched = episodeAt(seasons, completedEpisodes);
  const next = nextEpisode(seasons, watched)!;
  return {
    count,
    next,
    watched,
    label: next.episode === 1 ? `Season ${next.season} is out` : `${count} new episode${count === 1 ? "" : "s"}`,
  };
}

/**
 * What choosing a status changes. A completed show with new episodes goes back
 * to Watching at the last one watched, so the next is the first new one.
 */
export function statusChange(item: WatchedItem, status: LibraryStatus): LibraryChange {
  const watched = status === "watching" ? newEpisodes(item)?.watched : null;
  return watched ? { status, currentSeason: watched.season, currentEpisode: watched.episode } : { status };
}

/**
 * completed_episodes of a TV show marked completed now: how many have aired, when
 * more are still to come; null when that is all of them. Completed by its last
 * episode (`last`): the ones up to that one, as more can be out by the time it is saved.
 */
export function completedNow(show: Airing, last?: Episode | null): number | null {
  const seasons = show.episodesPerSeason ?? [];
  const watched = last ? episodesUpTo(seasons, last) : airedEpisodes(show);
  return watched < sum(seasons) ? watched : null;
}

/**
 * Whether watching `episode` finishes a show, as far as it has gone: nothing comes
 * after it, or only a season that isn't out yet. Not while its own season goes on.
 */
export function finishesShow(show: Airing, episode: Episode, day = today()): boolean {
  if (!hasEpisode(show.episodesPerSeason ?? [], episode)) return false;
  const next = upNext(show, episode, day);
  return !next || (!next.ready && next.episode.season > episode.season);
}

/**
 * What watching up to `episode` changes (null: not started after all): the progress; a planned
 * show starts being watched; and the last episode completes it.
 */
export function progressChange(
  item: Pick<WatchedItem, "episodesPerSeason" | "upcoming" | "library">,
  episode: Episode | null,
): LibraryChange {
  const { status } = item.library;
  const next: LibraryStatus =
    episode && finishesShow(item, episode) ? "completed" : episode && status === "planned" ? "watching" : status;
  return {
    ...(next !== status && { status: next }),
    currentSeason: episode?.season ?? null,
    currentEpisode: episode?.episode ?? null,
  };
}

/**
 * Of a completed TV show: "ended", finished for good, or "more", when more seasons can
 * come. Null for anything else, and while that isn't known.
 */
export function completedKind(
  item: Pick<LibraryItem, "type" | "ended" | "upcoming"> & { library: Pick<LibraryEntry, "status"> },
  day = today(),
): "ended" | "more" | null {
  if (item.type !== "tv" || item.library.status !== "completed") return null;
  if (firstUnaired(item.upcoming, day)) return "more";
  return item.ended == null ? null : item.ended ? "ended" : "more";
}

/** A library entry with a change made to it, as the server makes it (lib/shows.ts, updateLibraryEntry). */
export function changeEntry(
  item: Pick<LibraryItem, "episodesPerSeason" | "upcoming" | "library">,
  change: LibraryChange,
) {
  // The day an episode was watched isn't the entry's, nor that it is an Undo.
  const fields = { ...change };
  delete fields.watchedOn;
  delete fields.undo;
  const entry: LibraryEntry = { ...item.library, ...fields };
  if (fields.status)
    entry.completedEpisodes =
      fields.status === "completed" ? completedNow(item, fields.currentSeason ? progressOf(entry) : null) : null;
  if (entry.status !== "completed") entry.finishedOn = null;
  return entry;
}

/**
 * The episodes of a TV show in the library that count as watched: every
 * episode of a completed show (but for those that came out since), up to the progress of one being watched or
 * stopped (the last episode watched included), none of a planned one.
 */
export function episodesWatched(item: Pick<StatsItem, "episodesPerSeason" | "library">): number {
  const seasons = item.episodesPerSeason ?? [];
  if (item.library.status === "completed") return Math.min(sum(seasons), item.library.completedEpisodes ?? Infinity);
  const progress = item.library.status === "planned" ? null : progressOf(item.library);
  return progress ? episodesUpTo(seasons, progress) : 0;
}

/**
 * What is left to watch of a show, of what has aired: the rest of the season it is in, and
 * about how long that takes (null: TMDB doesn't say). `season` is null for a show of only one.
 * Null once nothing is, or without its seasons.
 */
export function leftToWatch(
  item: Pick<LibraryItem, "type" | "episodesPerSeason" | "episodeRuntime" | "upcoming" | "library">,
  day = today(),
): { episodes: number; season: number | null; minutes: number | null } | null {
  const seasons = item.episodesPerSeason ?? [];
  const next = item.type === "tv" ? upNext(item, progressOf(item.library), day) : null;
  if (!next?.ready) return null;
  const { season, episode } = next.episode;
  const seasonEnd = episodesUpTo(seasons, { season, episode: seasons[season - 1] });
  const episodes = Math.min(airedEpisodes(item, day), seasonEnd) - episodesUpTo(seasons, { season, episode }) + 1;
  if (episodes <= 0) return null;
  return {
    episodes,
    season: seasons.filter((count) => count > 0).length > 1 ? season : null,
    minutes: item.episodeRuntime ? episodes * item.episodeRuntime : null,
  };
}

/** How many episodes it is from `from` (null: none watched) to `to`; negative when that is back. */
export const episodesBetween = (seasons: readonly number[], from: Episode | null, to: Episode) =>
  episodesUpTo(seasons, to) - (from ? episodesUpTo(seasons, from) : 0);

/** About how long, rounded as one would say it: "45m", "1h 30m", "14h". */
export function formatAbout(minutes: number): string {
  const to = minutes < 60 ? 5 : minutes < 300 ? 10 : 60;
  return formatRuntime(Math.max(to, Math.round(minutes / to) * to));
}

/**
 * How much of a title in the library has been watched, 0 to 1: all of a
 * completed one without new episodes, the share of a TV show's episodes watched while watching it or once stopped
 * (0 without its seasons), none of a movie being watched or a planned title.
 */
export function shareWatched(item: WatchedItem): number {
  if (item.library.status === "completed" && !newEpisodes(item)) return 1;
  const total = sum(item.episodesPerSeason ?? []);
  return item.type === "tv" && total ? Math.min(1, episodesWatched(item) / total) : 0;
}

export type LibraryStats = {
  tvCompleted: number;
  moviesCompleted: number;
  /** TV episodes watched (episodesWatched). */
  episodesWatched: number;
  /** The runtimes of the episodes watched and of the completed movies. */
  minutesWatched: number;
};

type EpisodeLengths = Pick<TitleLengths, "episodeRuntime" | "episodeRuntimes">;

/**
 * A show's usual length: the middle one of its episodes', where TMDB has them, or else
 * TMDB's typical one (which can be a double-length finale's, so it comes last).
 */
function usualMinutes(show: EpisodeLengths): number {
  const known = (show.episodeRuntimes ?? [])
    .flat()
    .filter((minutes) => minutes !== null)
    .sort((a, b) => a - b);
  return known[Math.floor((known.length - 1) / 2)] ?? show.episodeRuntime ?? 0;
}

/** The minutes of a show's first `count` episodes: each its own, where TMDB has it, or the usual. */
export function minutesOf(show: EpisodeLengths, count: number): number {
  const runtimes = (show.episodeRuntimes ?? []).flat();
  const usual = usualMinutes(show);
  let total = 0;
  for (let i = 0; i < count; i++) total += runtimes[i] ?? usual;
  return total;
}

/** The minutes of some of a show's episodes, likewise. */
export function minutesOfEpisodes(show: EpisodeLengths, episodes: readonly Episode[]): number {
  const usual = usualMinutes(show);
  return sum(episodes.map(({ season, episode }) => show.episodeRuntimes?.[season - 1]?.[episode - 1] ?? usual));
}

/** A library's stats. Titles TMDB gives no runtime count as 0 minutes. */
export function libraryStats(items: readonly StatsItem[]): LibraryStats {
  const stats: LibraryStats = { tvCompleted: 0, moviesCompleted: 0, episodesWatched: 0, minutesWatched: 0 };
  for (const item of items) {
    const completed = item.library.status === "completed";
    if (item.type === "movie") {
      if (completed) {
        stats.moviesCompleted++;
        stats.minutesWatched += item.runtime ?? 0;
      }
      continue;
    }
    if (completed) stats.tvCompleted++;
    const episodes = episodesWatched(item);
    stats.episodesWatched += episodes;
    stats.minutesWatched += minutesOf(item, episodes);
  }
  return stats;
}

/** Hours with at most one decimal, e.g. "1,234.5". */
export const formatHours = (minutes: number) =>
  (Math.round(minutes / 6) / 10).toLocaleString("en-GB", { maximumFractionDigits: 1 });

/**
 * Merges lists of recommendations (TMDB's, one per title of the user's) into one
 * (For You): a title in several lists, or near the top of one, comes first; then
 * the better rated. Left out: the titles in `leftOut` (TMDB ids: in the library,
 * or in the sections just under it) and those with fewer than `minVotes` votes.
 * `because` says why each list is there ("Because you liked Dark"): each title has
 * that of the list it was the highest in, as its note.
 */
export function mergeRecommendations(
  lists: readonly (readonly { title: TitleSummary; votes: number }[])[],
  leftOut: ReadonlySet<number>,
  minVotes: number,
  size: number,
  because: readonly string[] = [],
): TitleSummary[] {
  const scores = new Map<number, { title: TitleSummary; score: number; most: number; note?: string }>();
  lists.forEach((list, i) => {
    list.forEach(({ title, votes }, rank) => {
      if (leftOut.has(title.tmdbId) || votes < minVotes) return;
      const entry = scores.get(title.tmdbId) ?? { title, score: 0, most: 0 };
      const share = 1 - rank / (list.length + 1);
      entry.score += share;
      if (share > entry.most) Object.assign(entry, { most: share, note: because[i] });
      scores.set(title.tmdbId, entry);
    });
  });
  return [...scores.values()]
    .sort(
      (a, b) => b.score - a.score || (b.title.rating ?? 0) - (a.title.rating ?? 0) || a.title.tmdbId - b.title.tmdbId,
    )
    .slice(0, size)
    .map(({ title, note }) => (note ? { ...title, note } : title));
}
