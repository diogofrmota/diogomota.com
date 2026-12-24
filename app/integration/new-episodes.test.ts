import { randomUUID } from "node:crypto";
import { afterAll, expect, it, vi } from "vitest";

// A completed show that gets a new season from TMDB (lib/shows.ts): the ones
// who completed it before have watched the episodes there were then.
const seasons = vi.hoisted(() => ({ now: [10, 8], upcoming: [] as object[] }));
vi.mock("next/server", () => ({ after: () => {} }));
vi.mock("../lib/tmdb", async (original) => ({
  ...(await original<typeof import("../lib/tmdb")>()),
  fetchTitle: async (type: "tv", tmdbId: number) => ({
    type,
    tmdbId,
    title: "Long Show",
    year: 2020,
    posterPath: null,
    rating: 8,
    overview: "",
    genres: [],
    runtime: null,
    episodeRuntime: 40,
    episodesPerSeason: seasons.now,
    upcoming: seasons.upcoming,
    episodeRuntimes: [[30, 50]],
    whereToWatch: null,
  }),
}));

import { getPool } from "../lib/db";
import { newEpisodes, today } from "../lib/show-types";
import { addToLibrary, readLibrary, readTitle, sharedLibrary, updateLibraryEntry } from "../lib/shows";
import { assertTestIsolation } from "../e2e/isolation";

assertTestIsolation();
afterAll(() => getPool().end());

async function newPerson() {
  const id = randomUUID();
  await getPool().query("INSERT INTO users (id, username, email) VALUES ($1, $2, $3)", [
    id,
    `test_${id.replaceAll("-", "").slice(0, 12)}`,
    `${id}@example.test`,
  ]);
  return id;
}

it("the days episodes were watched and a show was finished are kept, and only those known", async () => {
  const ana = await newPerson();
  const tmdbId = 777_002;
  seasons.now = [10, 8];
  const patch = (body: Parameters<typeof updateLibraryEntry>[3]) => updateLibraryEntry(ana, "tv", tmdbId, body);
  const watched = async () =>
    (
      await getPool().query(
        `SELECT season || '/' || episode AS episode, watched_on::text AS day FROM episode_watches w
         JOIN user_shows us ON us.id = w.user_show_id WHERE us.user_id = $1 ORDER BY season, episode`,
        [ana],
      )
    ).rows.map((row) => `${row.episode} ${row.day}`);
  await addToLibrary(ana, { type: "tv", tmdbId, status: "watching" });
  const next = { currentSeason: 1, currentEpisode: 1, watchedOn: "2026-01-02" };
  await patch(next);
  // Sent again by a retry: the same.
  await patch(next);
  // Picked from the list: when it was isn't known.
  await patch({ currentSeason: 1, currentEpisode: 4 });
  await patch({ currentSeason: 1, currentEpisode: 5, watchedOn: "2999-01-01" });
  // A clock that is ahead doesn't watch anything in the future.
  expect(await watched()).toEqual(["1/1 2026-01-02", `1/5 ${today()}`]);
  // Undone.
  await patch({ currentSeason: 1, currentEpisode: 4, undo: true });
  expect(await watched()).toEqual(["1/1 2026-01-02"]);

  // Gone back by mistake (sent twice, by a retry), and undone: the days are all there.
  await patch({ currentSeason: 1, currentEpisode: 5, watchedOn: "2026-01-03" });
  await patch({ currentSeason: null, currentEpisode: null });
  await patch({ currentSeason: null, currentEpisode: null });
  await patch({ currentSeason: 1, currentEpisode: 5, undo: true });
  expect(await watched()).toEqual(["1/1 2026-01-02", "1/5 2026-01-03"]);
  // Gone back, and on from there: what was after it wasn't watched; the next one is, on its own day.
  await patch({ currentSeason: 1, currentEpisode: 3 });
  await patch({ currentSeason: 1, currentEpisode: 4, watchedOn: "2026-01-04" });
  expect(await watched()).toEqual(["1/1 2026-01-02", "1/4 2026-01-04"]);
  await patch({ currentSeason: 1, currentEpisode: 3 });
  await patch({ currentSeason: 1, currentEpisode: 4 });
  expect(await watched()).toEqual(["1/1 2026-01-02"]);

  expect(await patch({ status: "completed", finishedOn: "2026-01-09" })).toMatchObject({ finishedOn: "2026-01-09" });
  // Completed already: it keeps its day, until another is chosen or cleared.
  expect(await patch({ status: "completed" })).toMatchObject({ finishedOn: "2026-01-09" });
  expect(await patch({ finishedOn: null })).toMatchObject({ finishedOn: null });
  // Stopped: no finish date, how far it got stays, and friends don't see it.
  expect(await patch({ status: "stopped" })).toMatchObject({ status: "stopped", finishedOn: null, currentEpisode: 4 });
  expect((await sharedLibrary(ana)).items).toEqual([]);
  // From an older release's app, which sends no day: today.
  expect(await patch({ status: "completed" })).toMatchObject({ finishedOn: today() });

  // Added as completed: finished some other day.
  await addToLibrary(ana, { type: "tv", tmdbId: 777_003, status: "completed" });
  expect((await readLibrary(ana)).find((item) => item.tmdbId === 777_003)?.library.finishedOn).toBeNull();
});

it("a show marked completed while on air has new episodes only as they air", async () => {
  const ana = await newPerson();
  const tmdbId = 777_004;
  seasons.now = [10, 8];
  seasons.upcoming = [{ season: 2, episode: 8, airDate: "2999-01-01" }];
  await addToLibrary(ana, { type: "tv", tmdbId, status: "completed" });
  const entry = async () => (await readLibrary(ana)).find((item) => item.tmdbId === tmdbId)!;
  expect((await entry()).library.completedEpisodes).toBe(17);
  expect(newEpisodes(await entry())).toBeNull();
  seasons.upcoming = [];
  await getPool().query("UPDATE shows SET last_updated = now() - interval '2 days' WHERE tmdb_id = $1", [tmdbId]);
  await readTitle(ana, "tv", tmdbId);
  expect(newEpisodes(await entry())?.label).toBe("1 new episode");
});

it("a completed show's new season is new until it's watched or marked completed again", async () => {
  const [ana, bia] = [randomUUID(), randomUUID()];
  for (const id of [ana, bia])
    await getPool().query("INSERT INTO users (id, username, email) VALUES ($1, $2, $3)", [
      id,
      `test_${id.replaceAll("-", "").slice(0, 12)}`,
      `${id}@example.test`,
    ]);
  const tmdbId = 777_001;
  await addToLibrary(ana, { type: "tv", tmdbId, status: "completed" });
  await addToLibrary(bia, { type: "tv", tmdbId, status: "watching" });

  /** The show's copy, a week old, refreshed from TMDB with these seasons. */
  const refresh = async (counts: number[]) => {
    seasons.now = counts;
    await getPool().query("UPDATE shows SET last_updated = now() - interval '8 days' WHERE tmdb_id = $1", [tmdbId]);
    await readTitle(bia, "tv", tmdbId);
  };
  const entry = async (id: string) => (await readLibrary(id))[0];

  await refresh([10, 8]);
  expect(newEpisodes(await entry(ana))).toBeNull();
  await refresh([10, 8, 2]);
  expect((await entry(ana)).library.completedEpisodes).toBe(18);
  expect(newEpisodes(await entry(ana))?.label).toBe("Season 3 is out");
  // More of the season, and the ones watched stay the same.
  await refresh([10, 8, 6]);
  expect(newEpisodes(await entry(ana))?.count).toBe(6);
  expect((await entry(bia)).library.completedEpisodes).toBeNull();

  await updateLibraryEntry(ana, "tv", tmdbId, { status: "completed" });
  expect(newEpisodes(await entry(ana))).toBeNull();
  // A copy with a season that wasn't out yet, taken away and then back.
  await refresh([10, 8]);
  expect(newEpisodes(await entry(ana))).toBeNull();
  await refresh([10, 8, 6]);
  expect(newEpisodes(await entry(ana))?.count).toBe(6);
});
