import { afterEach, beforeEach, expect, test, vi } from "vitest";

// The TMDB client (lib/tmdb.ts) and the library's refresh from it (lib/shows.ts), with TMDB and the database faked.
const query = vi.hoisted(() => vi.fn());
const later = vi.hoisted(() => [] as (() => unknown)[]);
vi.mock("next/server", () => ({ after: (work: () => unknown) => later.push(work) }));
vi.mock("@/lib/db", () => ({ query }));
vi.mock("@/lib/activity", () => ({}));
vi.mock("@/lib/http", () => ({ HttpError: class extends Error {}, apiRoute: () => {} }));
vi.mock("@/lib/rate-limit", () => ({}));
vi.mock("@/lib/users", () => ({ avatarUrlSql: () => "" }));

import { readLibrary, search } from "@/lib/shows";
import {
  bestMatches,
  collectTitles,
  matchTitle,
  searchScore,
  seasonEpisodes,
  upcomingEpisodes,
  whereToWatch,
} from "@/lib/tmdb";
import { startWarmUp } from "@/lib/warm-up";

const asked: URL[] = [];
let answer: (url: URL) => object | null;
beforeEach(() => {
  asked.length = later.length = 0;
  query.mockReset();
  vi.stubEnv("TMDB_READ_TOKEN", "token");
  vi.stubGlobal("fetch", async (url: URL) => {
    asked.push(url);
    const body = answer(url);
    return body ? Response.json(body) : new Response("", { status: 404 });
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

test("a season counts once it is out, not when it is announced", () => {
  const season = (season_number: number, episode_count: number, air_date?: string | null) => ({
    season_number,
    episode_count,
    air_date,
  });
  const seasons = [season(0, 3), season(1, 10, "2024-01-01"), season(2, 8, null), season(3, 6, "2027-01-10")];
  expect(seasonEpisodes(seasons, "2026-12-23")).toEqual([10, 8]);
  expect(seasonEpisodes(seasons, "2027-01-10")).toEqual([10, 8, 6]);
});

test("a search is of one type, kept by type, and a year at its end is the year", async () => {
  answer = (url) => ({
    results:
      url.pathname === "/3/search/movie" && url.searchParams.get("primary_release_year") === "2021"
        ? [{ id: 1, title: "Dune", release_date: "2021-09-15" }]
        : url.pathname === "/3/search/tv" && url.searchParams.get("query") === "friends"
          ? [{ id: 2, name: "Friends", first_air_date: "1994-09-22" }]
          : [],
  });
  expect(await search("movie", "Dune (2021)")).toMatchObject([{ type: "movie", tmdbId: 1, title: "Dune" }]);
  expect(asked.map((url) => url.searchParams.get("query"))).toEqual(["Dune (2021)", "Dune"]);
  expect(await search("tv", "friends")).toMatchObject([{ type: "tv", tmdbId: 2 }]);
  // Not the TV answer: movies are asked for apart.
  expect(await search("movie", "friends")).toEqual([]);
  // A page from before searches had a type gets both.
  expect(await search(null, "friends")).toHaveLength(1);
  expect(asked).toHaveLength(4);
});

test("the best match comes first, movies and TV shows together: The Matrix before a film hardly anyone has seen", () => {
  const listed = (tmdbId: number, title: string, votes: number) => {
    const entry = {
      title: { type: "movie" as const, tmdbId, title, year: 1999, posterPath: "/p.jpg", rating: 8 },
      votes,
    };
    return { title: entry.title, score: searchScore("matrix", entry) };
  };
  const movies = [listed(1, "Matrix", 3), listed(2, "The Matrix Reloaded", 11_000), listed(3, "The Matrix", 26_000)];
  const shows = [listed(4, "Matrix", 150), listed(5, "The Dream Factory", 40)];
  expect(bestMatches([movies, shows]).map((title) => title.tmdbId)).toEqual([3, 2, 4, 1, 5]);
});

test("what is still to air: after the last episode that has, with the days TMDB gives", () => {
  const days = (...airDates: (string | null)[]) => airDates.map((airDate) => ({ airDate, minutes: 45 }));
  const seasons = new Map([
    [1, days("2026-01-01", null, "2026-01-15")],
    [2, days("2026-12-16", "2026-12-23", "2026-12-30", null)],
  ]);
  // The day it airs, it's there. One without a day before others that aired did too.
  expect(upcomingEpisodes([3, 4], seasons, {}, "2026-12-23")).toEqual([
    { season: 2, episode: 3, airDate: "2026-12-30" },
    { season: 2, episode: 4, airDate: null },
  ]);
  // Over: what never got a day isn't coming.
  expect(upcomingEpisodes([3, 4], seasons, { status: "Ended" }, "2026-12-23")).toHaveLength(1);
  // A season announced, not out: its first episode is the next.
  const next = { season_number: 3, episode_number: 1, air_date: "2027-02-01" };
  expect(upcomingEpisodes([3], seasons, { next_episode_to_air: next }, "2026-12-23")).toEqual([
    { season: 3, episode: 1, airDate: "2027-02-01" },
  ]);
  // Without the episodes, nothing says any of it hasn't aired.
  expect(upcomingEpisodes([3, 4], new Map(), {}, "2026-12-23")).toEqual([]);
});

test("where to watch is Portugal's, each service once, linked only to TMDB", () => {
  const netflix = { provider_name: "Netflix", logo_path: "/n.jpg" };
  expect(
    whereToWatch({
      results: {
        US: { flatrate: [{ provider_name: "Hulu" }] },
        PT: { link: "https://example.com/", flatrate: [netflix, netflix], ads: [{ provider_name: "RTP Play" }] },
      },
    }),
  ).toEqual({
    link: null,
    stream: [{ name: "Netflix", logoPath: "/n.jpg" }],
    free: [{ name: "RTP Play", logoPath: null }],
    rent: [],
    buy: [],
  });
  // Asked, and nowhere; not asked is not known.
  expect(whereToWatch({ results: {} })).toMatchObject({ stream: [], buy: [] });
  expect(whereToWatch(undefined)).toBeNull();
});

test("Coming Soon starts tomorrow, in Lisbon", async () => {
  // Already the 2nd of July in Lisbon, still the 1st in UTC.
  vi.useFakeTimers({ now: new Date("2026-07-01T23:30:00Z"), toFake: ["Date"] });
  answer = () => ({ results: [], total_pages: 1 });
  await collectTitles("movie", { list: "upcoming" }, { count: 20, votes: 0 });
  expect(asked[0].pathname).toBe("/3/discover/movie");
  expect(asked[0].searchParams.get("primary_release_date.gte")).toBe("2026-07-03");
});

test("a title TMDB no longer has doesn't stop the others in a library from being refreshed", async () => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  const stale = (tmdbId: number) => ({ type: "movie", tmdbId, title: "T", stale: true, library: {} });
  query.mockImplementation(async (sql: string) => ({
    rows: sql.includes("FROM user_shows us JOIN shows") ? [stale(404), stale(5)] : [{}],
  }));
  answer = (url) => (url.pathname === "/3/movie/5" ? { id: 5, title: "Still there" } : null);
  await readLibrary("user");
  for (const work of later) await work();
  expect(asked.map((url) => url.pathname)).toEqual(["/3/movie/404", "/3/movie/5"]);
  // The one that is gone waits its week, as if refreshed; the other is saved.
  const writes = query.mock.calls.slice(1);
  expect(writes[0][0]).toMatch(/^UPDATE shows SET last_updated = now\(\)/);
  expect(writes[0][1]).toEqual(["movie", 404]);
  expect(writes[1][0]).toContain("INSERT INTO shows");
});

test("a title of an imported file: surely the one with its name and year, else the closest to check, else none", async () => {
  const films = [
    { id: 1, title: "Dune", release_date: "2021-09-15", vote_count: 9000, poster_path: "/a.jpg" },
    { id: 2, title: "Dune", release_date: "1984-12-14", vote_count: 900, poster_path: "/b.jpg" },
    { id: 3, title: "Dune Drifter", release_date: "2020-12-01", vote_count: 20 },
  ];
  answer = (url) => {
    const year = url.searchParams.get("primary_release_year");
    return {
      results: url.searchParams.get("query")!.toLowerCase().includes("dune")
        ? films.filter((film) => !year || film.release_date.startsWith(year))
        : [],
    };
  };
  expect(await matchTitle("movie", "dune", 1984)).toMatchObject({ sure: true, title: { tmdbId: 2 } });
  // Out a year later in another country.
  expect(await matchTitle("movie", "Dune", 1985)).toMatchObject({ sure: true, title: { tmdbId: 2 } });
  // Without a year, the one people know.
  expect(await matchTitle("movie", "Dune", null)).toMatchObject({ sure: true, title: { tmdbId: 1 } });
  expect(await matchTitle("movie", "Dune: The Drifter", 2020)).toMatchObject({ sure: false, title: { tmdbId: 3 } });
  expect(await matchTitle("movie", "Dune", 1950)).toMatchObject({ sure: false });
  expect(await matchTitle("movie", "Nothing", 2020)).toBeNull();
});

test("after a start on the site itself, Discover's lists load ahead, one request at a time", async () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.useFakeTimers();
  let running = 0;
  let most = 0;
  vi.stubGlobal("fetch", async (input: URL | string) => {
    const url = new URL(input);
    asked.push(url);
    most = Math.max(most, ++running);
    await Promise.resolve();
    running--;
    if (url.hostname === "openlibrary.org") return new Response("", { status: 429 });
    return Response.json({ results: [], total_pages: 1 });
  });
  startWarmUp();
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("E2E_TEST_HOOKS", "1");
  startWarmUp();
  await vi.advanceTimersByTimeAsync(60_000);
  expect(asked).toEqual([]);

  vi.stubEnv("E2E_TEST_HOOKS", "");
  startWarmUp();
  await vi.advanceTimersByTimeAsync(10_000);
  expect(asked).toEqual([]);
  await vi.advanceTimersByTimeAsync(10_000);
  vi.useRealTimers();
  await vi.waitFor(() => expect(asked.at(-1)?.hostname).toBe("openlibrary.org"));
  // TV's 6 lists and movies' 7; Open Library's first failed, so its others wait to be asked for, said in a line.
  await vi.waitFor(() => expect(warn).toHaveBeenCalledTimes(1));
  expect(String(warn.mock.calls[0])).toMatch(
    /^Loading Discover's lists from Open Library ahead failed: .*answered 429/,
  );
  expect(asked.filter((url) => url.hostname === "api.themoviedb.org")).toHaveLength(13);
  expect(asked.filter((url) => url.hostname === "openlibrary.org")).toHaveLength(1);
  expect(most).toBe(1);
});
