import { onlineManager, QueryClient, QueryObserver } from "@tanstack/react-query";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { journalNow, logOf } from "@/components/trackers/journal";
import { setupBooks } from "@/components/books/books-data";
import { setupShows } from "@/components/shows/library";
import type { LibraryItem } from "@/lib/show-types";
import { emptyJournal, takenBack, titleDays, type Journal } from "@/lib/tracker-progress";

const show: LibraryItem = {
  type: "tv",
  tmdbId: 1,
  title: "Harbor Lights",
  year: 2020,
  posterPath: null,
  rating: null,
  runtime: null,
  episodeRuntime: 45,
  episodesPerSeason: [2, 2],
  upcoming: null,
  ended: false,
  library: {
    status: "watching",
    currentSeason: 1,
    currentEpisode: 1,
    isFavourite: false,
    finishedOn: null,
    thumb: null,
    hidden: false,
  } as unknown as LibraryItem["library"],
};

test("a title's change says what it does to the days: the episode on its day, and the finish on its own", () => {
  const forward = { currentSeason: 1, currentEpisode: 2, watchedOn: "2026-12-28" };
  expect(titleDays(show, forward)).toEqual([{ date: "2026-12-28", episodes: 1 }]);
  // Without a day it isn't one of today's, and going back is nothing watched.
  expect(titleDays(show, { currentSeason: 2, currentEpisode: 1 })).toEqual([]);
  expect(titleDays({ ...show, library: { ...show.library, currentSeason: 2 } }, forward)).toEqual([]);
  // The last episode finishes the show too.
  const last = { status: "completed", finishedOn: "2026-12-28", watchedOn: "2026-12-28" } as const;
  const days = titleDays(show, { ...last, currentSeason: 2, currentEpisode: 2 });
  expect(days).toEqual([
    { date: "2026-12-28", episodes: 1 },
    { date: "2026-12-28", shows: 1 },
  ]);
  expect(takenBack(days)).toEqual([
    { date: "2026-12-28", episodes: -1 },
    { date: "2026-12-28", shows: -1 },
  ]);
  // Another day of finishing moves it; another status takes it away.
  const movie: LibraryItem = { ...show, type: "movie", episodesPerSeason: null };
  const seen = { ...movie, library: { ...movie.library, status: "completed", finishedOn: "2026-12-20" } as const };
  expect(titleDays(seen, { finishedOn: "2026-12-21" })).toEqual([
    { date: "2026-12-20", movies: -1 },
    { date: "2026-12-21", movies: 1 },
  ]);
  expect(titleDays(seen, { status: "watching" })).toEqual([{ date: "2026-12-20", movies: -1 }]);
  expect(titleDays(seen, { isFavourite: true })).toEqual([]);
});

const journalKey = ["trackers", "journal"];
const onDay = (episodes: number): Journal => ({ ...emptyJournal, days: [{ date: "2026-12-28", episodes }] });
const tick = {
  kind: "change",
  title: { type: "tv", tmdbId: 1 },
  fields: { currentSeason: 1, currentEpisode: 2, watchedOn: "2026-12-28" },
};
let client: QueryClient;
const change = (variables: object, mutationKey = ["shows", "library-change"]) =>
  client.getMutationCache().build(client, { mutationKey }).execute(variables);
const answers = (journal: () => Journal) => {
  const fetched = vi.fn(async (url: string, options?: RequestInit) => {
    void options;
    return Response.json({ data: url.startsWith("/api/trackers") ? journal() : {} });
  });
  vi.stubGlobal("fetch", fetched);
  return fetched;
};

beforeEach(() => {
  client = new QueryClient();
  setupShows(client);
  setupBooks(client);
});
afterEach(() => {
  client.clear();
  onlineManager.setOnline(true);
  vi.unstubAllGlobals();
});

test("a tick is in the days at once, offline too, and once the server has it only once", async () => {
  let server = onDay(1);
  const fetched = answers(() => server);
  client.setQueryData(journalKey, onDay(1));
  expect(journalNow(client)?.days).toEqual([{ date: "2026-12-28", episodes: 1 }]);

  onlineManager.setOnline(false);
  const made = change({ ...tick, log: logOf([{ date: "2026-12-28", episodes: 1 }]) });
  expect(journalNow(client)?.days).toEqual([{ date: "2026-12-28", episodes: 2 }]);
  expect(fetched).not.toHaveBeenCalled();

  // What it does to the days is this browser's own: it isn't sent.
  server = onDay(2);
  onlineManager.setOnline(true);
  await client.resumePausedMutations();
  await made;
  expect(JSON.parse(fetched.mock.calls[0][1]!.body as string)).toEqual(tick.fields);
  expect(journalNow(client)?.days).toEqual([{ date: "2026-12-28", episodes: 2 }]);
});

test("the days load again once the last of the changes is done, and one refused is out of them", async () => {
  const load = vi.fn(async () => onDay(5));
  let refuse = false;
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => (refuse ? Response.json({ error: "No." }, { status: 400 }) : Response.json({ data: {} }))),
  );
  client.setQueryData(journalKey, onDay(1));
  const stop = new QueryObserver(client, { queryKey: journalKey, queryFn: load, staleTime: 60_000 }).subscribe(
    () => {},
  );
  const log = () => logOf([{ date: "2026-12-28", episodes: 1 }]);
  await Promise.all([change({ ...tick, log: log() }), change({ ...tick, log: log() })]);
  await vi.waitFor(() => expect(load).toHaveBeenCalledOnce());
  await vi.waitFor(() => expect(journalNow(client)?.days).toEqual([{ date: "2026-12-28", episodes: 5 }]));

  refuse = true;
  const refused = change({ ...tick, log: log() });
  expect(journalNow(client)?.days).toEqual([{ date: "2026-12-28", episodes: 6 }]);
  await expect(refused).rejects.toThrow("No.");
  expect(journalNow(client)?.days).toEqual([{ date: "2026-12-28", episodes: 5 }]);
  stop();
});

test("a goal set is there at once, the year's others as they were", () => {
  answers(() => emptyJournal);
  onlineManager.setOnline(false);
  const goals = { "2026": { movies: 20, shows: null, books: 6 } };
  client.setQueryData(journalKey, { ...emptyJournal, goals });
  void change({ year: "2026", fields: { books: 12 } }, ["trackers", "goals"]);
  void change({ year: "2027", fields: { movies: 30 } }, ["trackers", "goals"]);
  expect(journalNow(client)?.goals).toEqual({
    "2026": { movies: 20, shows: null, books: 12 },
    "2027": { movies: 30, shows: null, books: null },
  });
});
