import "server-only";
import { datePlus, localParts } from "./calendar";
import { remember } from "./server-cache";
import {
  type Episode,
  type MediaType,
  type TitleSummary,
  type UpcomingEpisode,
  type WatchProvider,
  type WhereToWatch,
} from "./show-types";
import { testHooksEnabled } from "./test-hooks";

// Client for the TMDB API (https://developer.themoviedb.org), on the server only:
// it sends TMDB_READ_TOKEN, which must never reach the browser. The browser asks
// the app's /api/shows routes, which call this.
//
// List endpoints (Discover's lists, search, recommendations) are kept in
// memory (lib/server-cache.ts): Discover's for half a day, and then shown
// while they load again behind them, so nobody waits on TMDB for them;
// details are cached in the shows table instead (lib/shows.ts).

const apiBase = "https://api.themoviedb.org/3";
const timeoutMs = 8_000;
const hour = 60 * 60_000;
/**
 * How long a Discover list (lib/shows.ts) is kept as it is: TMDB's trending
 * and popular change by the day. After that, for up to `listKeepMs`, it is
 * still shown while it loads again.
 */
export const listTtlMs = 12 * hour;
export const listKeepMs = 7 * 24 * hour;
// A page of TMDB's lists that Discover's are made from: a little shorter than
// the lists, so a list made again reads new pages.
const pageTtlMs = 11 * hour;
const searchTtlMs = hour;
const recommendationsTtlMs = 24 * hour;

export class TmdbError extends Error {
  constructor(
    message: string,
    public status: number,
    options?: ErrorOptions,
  ) {
    super(message, options);
  }
}

// The parts of TMDB's responses that are used. Fields may be missing or null in
// practice, so the normalizers below check every value they read.
type TmdbPage<T> = { page: number; results: T[]; total_pages: number; total_results: number };
type TmdbTvItem = {
  id: number;
  name?: string;
  first_air_date?: string;
  poster_path?: string | null;
  vote_average?: number;
  vote_count?: number;
  popularity?: number;
};
type TmdbMovieItem = Omit<TmdbTvItem, "name" | "first_air_date"> & { title?: string; release_date?: string };
type TmdbEpisode = {
  season_number?: number;
  episode_number?: number;
  air_date?: string | null;
  runtime?: number | null;
};
type TmdbProvider = { provider_name?: unknown; logo_path?: unknown };
type TmdbProviders = {
  results?: Record<
    string,
    { link?: unknown; flatrate?: unknown; free?: unknown; ads?: unknown; rent?: unknown; buy?: unknown } | undefined
  >;
};
type WithProviders = { "watch/providers"?: TmdbProviders };
type TmdbGenres = { genres?: { name?: unknown }[] };
type TmdbTvDetails = TmdbTvItem &
  TmdbGenres &
  WithProviders & {
    overview?: string;
    status?: string;
    episode_run_time?: number[];
    seasons?: { season_number?: number; episode_count?: number; air_date?: string | null }[];
    last_episode_to_air?: TmdbEpisode | null;
    next_episode_to_air?: TmdbEpisode | null;
  };
type TmdbMovieDetails = TmdbMovieItem & TmdbGenres & WithProviders & { overview?: string; runtime?: number | null };

/** A title's details, as stored in the shows table. */
export type TmdbTitle = TitleSummary & {
  overview: string;
  /** TMDB's genre names, e.g. ["Drama", "Comedy"]. */
  genres: string[];
  runtime: number | null;
  episodeRuntime: number | null;
  episodesPerSeason: number[] | null;
  /** TV: the episodes still to air, in order. */
  upcoming: UpcomingEpisode[];
  /** TV: over for good (TMDB's Ended or Canceled); null for a movie. */
  ended: boolean | null;
  /** TV: each episode's minutes, season 1 first; null when TMDB has none (or didn't answer). */
  episodeRuntimes: (number | null)[][] | null;
  whereToWatch: WhereToWatch | null;
};

// With test hooks on (the e2e tests), requests go to a fake TMDB in this process
// (lib/tmdb-mock.ts) and never leave the machine.
async function send(url: URL, init: RequestInit): Promise<Response> {
  if (testHooksEnabled()) return (await import("./tmdb-mock")).mockTmdb(url, init);
  return fetch(url, init);
}

async function get<T>(path: string, params: Record<string, string> = {}): Promise<T> {
  const token = process.env.TMDB_READ_TOKEN || (testHooksEnabled() ? "e2e-token" : "");
  if (!token) throw new TmdbError("TMDB_READ_TOKEN is not set", 503);

  const url = new URL(`${apiBase}${path}`);
  url.search = new URLSearchParams({ language: "en-US", ...params }).toString();
  try {
    // The timeout covers reading the body too.
    const response = await send(url, {
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (response.status === 404) throw new TmdbError("Not found on TMDB.", 404);
    if (!response.ok) throw new TmdbError(`TMDB answered ${response.status} to ${path}.`, 502);
    return (await response.json()) as T;
  } catch (error) {
    if (error instanceof TmdbError) throw error;
    const timedOut = error instanceof DOMException && error.name === "TimeoutError";
    throw new TmdbError(
      timedOut ? `TMDB took too long to answer ${path}.` : `Could not reach TMDB for ${path}.`,
      timedOut ? 504 : 502,
      { cause: error },
    );
  }
}

const validId = (id: unknown): id is number => Number.isInteger(id) && (id as number) > 0 && (id as number) < 2 ** 31;
const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");
const minutes = (value: unknown) =>
  typeof value === "number" && value > 0 && value < 10_000 ? Math.round(value) : null;

function yearOf(date: unknown): number | null {
  const match = /^(\d{4})-/.exec(text(date));
  return match ? Number(match[1]) : null;
}

// Only a plain file name: it goes into image URLs (tmdbImageUrl).
function imagePath(value: unknown): string | null {
  return typeof value === "string" && /^\/[\w-]+\.(jpe?g|png|webp|svg)$/i.test(value) ? value : null;
}

function rating(average: unknown, count: unknown): number | null {
  if (typeof average !== "number" || !(average > 0) || average > 10) return null;
  if (typeof count === "number" && count <= 0) return null;
  return Math.round(average * 10) / 10;
}

function summary(type: MediaType, item: TmdbTvItem | TmdbMovieItem): TitleSummary {
  const tv = item as TmdbTvItem,
    movie = item as TmdbMovieItem;
  return {
    type,
    tmdbId: item.id,
    title: text(type === "tv" ? tv.name : movie.title) || "Untitled",
    year: yearOf(type === "tv" ? tv.first_air_date : movie.release_date),
    posterPath: imagePath(item.poster_path),
    rating: rating(item.vote_average, item.vote_count),
  };
}

const votesOf = (item: { vote_count?: unknown }) =>
  typeof item?.vote_count === "number" && item.vote_count > 0 ? Math.floor(item.vote_count) : 0;

const popularityOf = (item: { popularity?: unknown }) =>
  typeof item?.popularity === "number" && item.popularity > 0 ? item.popularity : 0;

/** A title from one of TMDB's lists, with how many people voted on it there. */
type Listed = { title: TitleSummary; votes: number; popularity?: number };

function listed(type: MediaType, page: TmdbPage<TmdbTvItem | TmdbMovieItem>): Listed[] {
  const results = Array.isArray(page?.results) ? page.results : [];
  return results
    .filter((item) => validId(item?.id))
    .map((item) => ({ title: summary(type, item), votes: votesOf(item), popularity: popularityOf(item) }));
}

/**
 * The fewest votes on TMDB a title needs to be listed in Discover or
 * recommended: without enough of them, a handful of 10s puts a title hardly
 * anyone has seen at the top. Top Rated, which sorts by rating, asks for many
 * more (topRatedVotes). Search finds titles with fewer, usually after the others.
 */
export const minVotes: Record<MediaType, number> = { tv: 50, movie: 100 };
export const topRatedVotes: Record<MediaType, number> = { tv: 500, movie: 2000 };

// Popular and the genres have no talk shows, news, reality or soaps (TMDB's
// genre ids): with an episode every day they are always TMDB's most popular TV
// shows, and few people keep track of one. Popular asks for more votes too.
const dailyTvGenres = "10767,10763,10764,10766";
const popularTvVotes = 200;

// Coming Soon goes this many days ahead.
const upcomingDays = 180;

/**
 * Where a Discover list comes from on TMDB: this week's trending, popular,
 * upcoming (movies first in cinemas from tomorrow on, Lisbon time, for half a
 * year), the best rated with at least
 * topRatedVotes votes, or the most popular of a genre (TMDB's genre ids differ
 * between TV and movies).
 */
export type TmdbSource = { list: "trending" | "popular" | "upcoming" | "top-rated" } | { list: "genre"; genre: number };

function sourceRequest(type: MediaType, source: TmdbSource): [string, Record<string, string>] {
  switch (source.list) {
    case "trending":
      return [`/trending/${type}/week`, {}];
    case "popular":
      if (type === "movie") return ["/movie/popular", {}];
      return [
        "/discover/tv",
        {
          without_genres: dailyTvGenres,
          sort_by: "popularity.desc",
          "vote_count.gte": String(popularTvVotes),
          include_adult: "false",
        },
      ];
    case "upcoming": {
      // Not TMDB's own /movie/upcoming, which has old movies back in cinemas and ones already out.
      const today = localParts(new Date()).date;
      return [
        "/discover/movie",
        {
          "primary_release_date.gte": datePlus(today, 1),
          "primary_release_date.lte": datePlus(today, upcomingDays),
          // In cinemas: a limited release or a full one.
          with_release_type: "2|3",
          sort_by: "popularity.desc",
          include_adult: "false",
        },
      ];
    }
    case "top-rated":
      return [
        `/discover/${type}`,
        {
          sort_by: "vote_average.desc",
          "vote_count.gte": String(topRatedVotes[type]),
          include_adult: "false",
        },
      ];
    case "genre":
      return [
        `/discover/${type}`,
        {
          with_genres: String(source.genre),
          ...(type === "tv" && { without_genres: dailyTvGenres }),
          sort_by: "popularity.desc",
          "vote_count.gte": String(minVotes[type]),
          include_adult: "false",
        },
      ];
  }
}

// A page of a source (20 titles), and whether it's the last.
function sourcePage(type: MediaType, source: TmdbSource, page: number): Promise<{ titles: Listed[]; last: boolean }> {
  const [path, params] = sourceRequest(type, source);
  const key = `${path}?${new URLSearchParams({ ...params, page: String(page) })}`;
  return remember(key, pageTtlMs, async () => {
    const answer = await get<TmdbPage<TmdbTvItem | TmdbMovieItem>>(path, { ...params, page: String(page) });
    const total = typeof answer?.total_pages === "number" ? answer.total_pages : page;
    return { titles: listed(type, answer), last: page >= total };
  });
}

// Pages read at most to fill a list, after the titles left out.
const maxPages = 3;

/**
 * Up to `count` titles from a source, in its order, leaving out those with
 * fewer than `votes` votes and those in `exclude` (TMDB ids, of this type):
 * reads the next page while the list isn't full, up to 3 pages.
 */
export async function collectTitles(
  type: MediaType,
  source: TmdbSource,
  { count, votes, exclude = new Set() }: { count: number; votes: number; exclude?: ReadonlySet<number> },
): Promise<TitleSummary[]> {
  const found: TitleSummary[] = [];
  const seen = new Set(exclude);
  for (let page = 1; page <= maxPages && found.length < count; page++) {
    const { titles, last } = await sourcePage(type, source, page);
    for (const { title, votes: titleVotes } of titles) {
      if (titleVotes < votes || seen.has(title.tmdbId)) continue;
      seen.add(title.tmdbId);
      found.push(title);
      if (found.length === count) break;
    }
    if (last) break;
  }
  return found;
}

/** TMDB's recommendations for people who liked a title (page 1, 20 at most), with their votes. They change slowly. */
export function recommendedFor(type: MediaType, tmdbId: number): Promise<Listed[]> {
  return remember(
    `${type}/${tmdbId}/recommendations`,
    recommendationsTtlMs,
    async () =>
      listed(
        type,
        await get<TmdbPage<TmdbTvItem | TmdbMovieItem>>(`/${type}/${tmdbId}/recommendations`, { page: "1" }),
      ),
    listKeepMs,
  );
}

// "The Office!", "the office" and "office" are the same search, and so are "Amélie" and "amelie".
const comparable = (value: string) =>
  value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .replace(/^(the|an?) (?=.)/, "");

/**
 * How good a result is for the search: how well its title matches (the same,
 * starting with it, having its words, or found by another name of it), and how
 * many people know it (its votes, and TMDB's popularity for one just out). A
 * step of the match is worth some thirty times the votes, so "matrix" is The
 * Matrix, then its sequels, before a film hardly anyone has seen called Matrix.
 */
export function searchScore(query: string, { title, votes, popularity = 0 }: Listed): number {
  const wanted = comparable(query),
    found = comparable(title.title);
  const match = found === wanted ? 3 : found.startsWith(`${wanted} `) ? 2 : ` ${found}`.includes(` ${wanted}`) ? 1 : 0;
  return match * 1.5 + Math.log10(votes + 1) + Math.log10(popularity + 1) / 2 - (title.posterPath ? 0 : 1);
}

/** What was found for a search, with how good each is (searchScore). */
type Found = { title: TitleSummary; score: number };

/** The titles of several lists found for one search, the best first; as good, in the lists' order. */
export const bestMatches = (lists: readonly (readonly Found[])[]): TitleSummary[] =>
  lists
    .flat()
    .sort((a, b) => b.score - a.score)
    .map(({ title }) => title);

// "dune 2021" or "Dune (2021)": the title and the year. TMDB finds nothing for the two together.
const titleAndYear = /^(.+?)\s+\(?((?:18|19|20)\d{2})\)?$/;

// The first page (20) of what TMDB finds of a type, first out in `year` if given, the best first.
async function searchPage(type: MediaType, query: string, year?: string): Promise<Found[]> {
  const yearParam = type === "tv" ? "first_air_date_year" : "primary_release_year";
  const found = listed(
    type,
    await get<TmdbPage<TmdbTvItem | TmdbMovieItem>>(`/search/${type}`, {
      query,
      include_adult: "false",
      page: "1",
      ...(year && { [yearParam]: year }),
    }),
  );
  return found
    .map((entry) => ({ title: entry.title, score: searchScore(query, entry) }))
    .sort((a, b) => b.score - a.score);
}

/**
 * TV shows or movies matching `query`, the best first, with how good each is (for
 * bestMatches). When there are none and it ends in a year ("dune
 * 2021"), the ones of that year matching the rest.
 */
export function searchTitles(type: MediaType, query: string): Promise<Found[]> {
  return remember(`search/${type}/${query.toLowerCase()}`, searchTtlMs, async () => {
    let found = await searchPage(type, query);
    const [, title, year] = titleAndYear.exec(query) ?? [];
    if (!found.length && title) found = await searchPage(type, title, year);
    // A page can repeat a title across pages' edges.
    return [...new Map(found.map((entry) => [entry.title.tmdbId, entry])).values()];
  });
}

// TV: the episode count of each regular season, season 1 first; season 0 holds
// the specials. Seasons not out yet (announced: no episodes, or a first one
// still to air) are left out at the end, and count 0 in a gap.
export function seasonEpisodes(
  seasons: TmdbTvDetails["seasons"],
  today = localParts(new Date().toISOString()).date,
): number[] {
  const counts: number[] = [];
  for (const season of Array.isArray(seasons) ? seasons : []) {
    const number = season?.season_number,
      count = season?.episode_count;
    if (
      typeof number === "number" &&
      Number.isInteger(number) &&
      number >= 1 &&
      number <= 1000 &&
      typeof count === "number" &&
      Number.isInteger(count) &&
      count > 0 &&
      !(typeof season.air_date === "string" && season.air_date > today)
    )
      counts[number - 1] = count;
  }
  return Array.from(counts, (count) => count ?? 0);
}

// The genre names, at most 5, each a short plain name.
function genreNames(details: TmdbGenres | undefined): string[] {
  const genres = Array.isArray(details?.genres) ? details.genres : [];
  return genres
    .map((genre) => text(genre?.name))
    .filter((name) => name && name.length <= 40)
    .slice(0, 5);
}

/** What TMDB says of one episode: the day it airs (or aired) and its minutes. */
type EpisodeFacts = { airDate: string | null; minutes: number | null };

const airDate = (value: unknown) => (/^\d{4}-\d{2}-\d{2}$/.test(text(value)) ? text(value) : null);

// TMDB adds at most this many other answers to a title's (append_to_response).
const appendedMost = 20;
// The latest seasons are looked into, at most this many: that is all of them, but for a few shows.
const seasonsMost = 100;

/**
 * Every episode of these seasons, by season, in order. Some shows number their
 * episodes on through all of their seasons, so what counts is an episode's
 * place in its season. Empty when TMDB doesn't answer: the title is worth having without.
 */
async function seasonFacts(tmdbId: number, seasons: readonly number[]): Promise<Map<number, EpisodeFacts[]>> {
  const asked = seasons.slice(-seasonsMost);
  const groups = Array.from({ length: Math.ceil(asked.length / appendedMost) }, (_, i) =>
    asked.slice(i * appendedMost, (i + 1) * appendedMost),
  );
  const facts = new Map<number, EpisodeFacts[]>();
  try {
    const answers = await Promise.all(
      groups.map((group) =>
        get<Record<string, { episodes?: TmdbEpisode[] } | undefined>>(`/tv/${tmdbId}`, {
          append_to_response: group.map((season) => `season/${season}`).join(","),
        }),
      ),
    );
    for (const [i, group] of groups.entries())
      for (const season of group) {
        const episodes = answers[i]?.[`season/${season}`]?.episodes;
        if (!Array.isArray(episodes)) continue;
        facts.set(
          season,
          [...episodes]
            .sort((a, b) => (a?.episode_number ?? 0) - (b?.episode_number ?? 0))
            .map((episode) => ({ airDate: airDate(episode?.air_date), minutes: minutes(episode?.runtime) })),
        );
      }
  } catch (error) {
    console.warn(`TMDB didn't answer for the seasons of tv ${tmdbId}`, error);
  }
  return facts;
}

function placeOf(episode: TmdbEpisode | null | undefined): Episode | null {
  const { season_number: season, episode_number: number } = episode ?? {};
  return validId(season) && validId(number) ? { season, episode: number } : null;
}
const isOver = (status: string | undefined) => status === "Ended" || status === "Canceled";
const isAfter = (a: Episode, b: Episode | null) =>
  !b || a.season > b.season || (a.season === b.season && a.episode > b.episode);

// More than this ahead is a daily show's: the rest is known in time.
const upcomingMost = 60;

/**
 * The episodes that haven't aired by `day`, in order: those listed after the last
 * one that has, and the next one TMDB announces when its season isn't out yet.
 * One without a date before others that aired did too, and so did those of a
 * show that is over.
 */
export function upcomingEpisodes(
  counts: readonly number[],
  facts: ReadonlyMap<number, readonly EpisodeFacts[]>,
  show: Pick<TmdbTvDetails, "status" | "last_episode_to_air" | "next_episode_to_air">,
  day = localParts(new Date()).date,
): UpcomingEpisode[] {
  const all = counts.flatMap((count, i) =>
    Array.from({ length: count }, (_, j): UpcomingEpisode => ({
      season: i + 1,
      episode: j + 1,
      airDate: facts.get(i + 1)?.[j]?.airDate ?? null,
    })),
  );
  const dated = all.some((episode) => episode.airDate);
  const over = isOver(show.status);
  const next = placeOf(show.next_episode_to_air);
  const nextDate = airDate(show.next_episode_to_air?.air_date);
  // The episodes' own dates say it best; without them, TMDB's last and next ones.
  const last = dated
    ? (all.findLast((episode) => episode.airDate && episode.airDate <= day) ?? null)
    : placeOf(show.last_episode_to_air);
  // Nothing says when any of it aired: all of it has, as far as anyone knows.
  if (!dated && !last && !next) return [];
  const upcoming = all
    .filter((episode) => isAfter(episode, last))
    .map((episode) =>
      !dated && next && episode.season === next.season && episode.episode === next.episode
        ? { ...episode, airDate: nextDate }
        : episode,
    )
    .filter((episode) => episode.airDate || !over);
  // A season that isn't out isn't counted yet (seasonEpisodes).
  if (next && next.season > counts.length && !over) upcoming.push({ ...next, airDate: nextDate });
  return upcoming.slice(0, upcomingMost);
}

/** Each episode's minutes, season 1 first; null when TMDB has none at all. */
function episodeRuntimes(
  counts: readonly number[],
  facts: ReadonlyMap<number, readonly EpisodeFacts[]>,
): (number | null)[][] | null {
  const runtimes = counts.map((count, i) =>
    Array.from({ length: count }, (_, j) => facts.get(i + 1)?.[j]?.minutes ?? null),
  );
  return runtimes.flat().some((known) => known !== null) ? runtimes : null;
}

const watchCountry = "PT";

/** Where a title can be watched in Portugal. The data is JustWatch's, which TMDB asks to be named (WhereToWatch.tsx). */
export function whereToWatch(providers: TmdbProviders | undefined): WhereToWatch | null {
  // TMDB said nothing of it, rather than that it is nowhere.
  if (!providers?.results) return null;
  const here = providers.results[watchCountry];
  const list = (...values: unknown[]): WatchProvider[] => {
    const found = values
      .flatMap((value) => (Array.isArray(value) ? (value as (TmdbProvider | null)[]) : []))
      .map((provider) => ({ name: text(provider?.provider_name), logoPath: imagePath(provider?.logo_path) }))
      .filter(({ name }) => name && name.length <= 80);
    return [...new Map(found.map((provider) => [provider.name, provider])).values()].slice(0, 12);
  };
  const link = text(here?.link);
  return {
    // It goes into the page as a link, so only to TMDB.
    link: link.startsWith("https://www.themoviedb.org/") ? link : null,
    stream: list(here?.flatrate),
    free: list(here?.free, here?.ads),
    rent: list(here?.rent),
    buy: list(here?.buy),
  };
}

const withProviders = { append_to_response: "watch/providers" };

/** A title's details, straight from TMDB: a TV show's with a second request, for its episodes. */
export async function fetchTitle(type: MediaType, tmdbId: number): Promise<TmdbTitle> {
  if (type === "tv") {
    const show = await get<TmdbTvDetails>(`/tv/${tmdbId}`, withProviders);
    // episode_run_time is often empty for newer shows; the latest episode's runtime stands in.
    const runtimes = Array.isArray(show?.episode_run_time) ? show.episode_run_time : [];
    const counts = seasonEpisodes(show?.seasons);
    const facts = await seasonFacts(
      tmdbId,
      counts.flatMap((count, i) => (count ? [i + 1] : [])),
    );
    return {
      ...summary("tv", { ...show, id: tmdbId }),
      overview: text(show?.overview),
      genres: genreNames(show),
      runtime: null,
      episodeRuntime:
        minutes(runtimes[0]) ??
        minutes(show?.last_episode_to_air?.runtime) ??
        minutes(show?.next_episode_to_air?.runtime),
      episodesPerSeason: counts,
      upcoming: upcomingEpisodes(counts, facts, show ?? {}),
      ended: isOver(show?.status),
      episodeRuntimes: episodeRuntimes(counts, facts),
      whereToWatch: whereToWatch(show?.["watch/providers"]),
    };
  }
  const movie = await get<TmdbMovieDetails>(`/movie/${tmdbId}`, withProviders);
  return {
    ...summary("movie", { ...movie, id: tmdbId }),
    overview: text(movie?.overview),
    genres: genreNames(movie),
    runtime: minutes(movie?.runtime),
    episodeRuntime: null,
    episodesPerSeason: null,
    upcoming: [],
    ended: null,
    episodeRuntimes: null,
    whereToWatch: whereToWatch(movie?.["watch/providers"]),
  };
}

/**
 * The title an imported file means (lib/title-import.ts): by its name and year,
 * which are often TMDB's own. `sure` when the name is the same, and the year the
 * same or next to it (when a film is out differs by country); else the closest of
 * that year, to be checked. Null when nothing comes close.
 */
export async function matchTitle(
  type: MediaType,
  name: string,
  year: number | null,
): Promise<{ title: TitleSummary; sure: boolean } | null> {
  const near = ({ title }: Found) => year === null || (title.year !== null && Math.abs(title.year - year) <= 1);
  const same = ({ title }: Found) => comparable(title.title) === comparable(name);
  // An empty search is refused by TMDB, and says nothing.
  if (!comparable(name)) return null;
  const inYear = year === null ? [] : await searchPage(type, name, String(year));
  const exact = inYear.find(same);
  if (exact) return { title: exact.title, sure: true };
  const anyYear = await searchPage(type, name);
  const close = anyYear.find((found) => same(found) && near(found));
  if (close) return { title: close.title, sure: true };
  const maybe = inYear[0] ?? anyYear.find(near) ?? anyYear.find(same);
  return maybe ? { title: maybe.title, sure: false } : null;
}
