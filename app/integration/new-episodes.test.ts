import { randomUUID } from "node:crypto";
import { afterAll, expect, it, vi } from "vitest";

// A completed show that gets a new season from TMDB (lib/shows.ts): the ones
// who completed it before have watched the episodes there were then.
const seasons = vi.hoisted(() => ({ now: [10, 8] }));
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
  }),
}));

import { getPool } from "../lib/db";
import { newEpisodes } from "../lib/show-types";
import { addToLibrary, readLibrary, readTitle, updateLibraryEntry } from "../lib/shows";
import { assertTestIsolation } from "../e2e/isolation";

assertTestIsolation();
afterAll(() => getPool().end());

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
