import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, expect, it, vi } from "vitest";

// What someone watched and read each day, their goals and recaps (lib/trackers.ts), and what
// friends do for each other in Trackers: cheers, what is new, and what is told to their
// devices (lib/cheers.ts, lib/activity.ts, lib/social-alerts.ts), up to the push service (mocked).
const { sent } = vi.hoisted(() => ({ sent: [] as { endpoint: string; title: string; body: string; url: string }[] }));
vi.mock("web-push", () => ({
  default: {
    generateVAPIDKeys: () => ({ publicKey: "public", privateKey: "private" }),
    sendNotification: async ({ endpoint }: { endpoint: string }, message: string) => {
      sent.push({ endpoint, ...JSON.parse(message) });
    },
  },
}));
vi.mock("next/server", () => ({ after: () => {} }));
vi.mock("../lib/tmdb", async (original) => ({
  ...(await original<typeof import("../lib/tmdb")>()),
  fetchTitle: async (type: string, tmdbId: number) => ({
    ...{ type, tmdbId, title: `Title ${tmdbId}`, year: 2020, posterPath: null, rating: 8, overview: "" },
    ...{ genres: type === "tv" ? ["Drama", "Mystery"] : ["Drama"], runtime: 100, episodeRuntime: 40 },
    ...{ episodesPerSeason: type === "tv" ? [3, 2] : null, upcoming: [], ended: type === "tv" },
    ...{ episodeRuntimes: null, whereToWatch: null },
  }),
}));

import { socialActivity } from "../lib/activity";
import { fromFriends, homeBadges } from "../lib/badges";
import { createBook, deleteBook, saveBook, setBookForFriends } from "../lib/books";
import type { SentBook } from "../lib/book-types";
import { datePlus } from "../lib/calendar";
import { cheer, seeSocial } from "../lib/cheers";
import { getPool } from "../lib/db";
import { acceptFriendRequest, blockPerson, readFriends, sendFriendRequest } from "../lib/friends";
import { readNotificationSettings, saveNotificationSettings } from "../lib/notifications";
import { addDevice } from "../lib/push";
import { recommend } from "../lib/recommendations";
import { today } from "../lib/show-types";
import { addToLibrary, removeFromLibrary, updateLibraryEntry } from "../lib/shows";
import { readSocialProfile } from "../lib/social";
import { sendSocialAlerts, sendStreaks } from "../lib/social-alerts";
import { mondayOf, streakOf } from "../lib/tracker-progress";
import { readDays, readJournal, readRecap, saveGoals } from "../lib/trackers";
import { assertTestIsolation } from "../e2e/isolation";

assertTestIsolation();
beforeEach(() => void sent.splice(0));
afterAll(() => getPool().end());

type Someone = { id: string; username: string };
async function person(): Promise<Someone> {
  const id = randomUUID();
  const username = `test_${id.replaceAll("-", "").slice(0, 12)}`;
  await getPool().query("INSERT INTO users (id, username, email) VALUES ($1, $2, $3)", [
    id,
    username,
    `${id}@example.test`,
  ]);
  return { id, username };
}
async function friends(): Promise<[Someone, Someone]> {
  const [ana, rita] = [await person(), await person()];
  await sendFriendRequest(ana.id, { username: rita.username });
  await acceptFriendRequest(rita.id, ana.id);
  return [ana, rita];
}
async function device({ id }: Someone) {
  const session = randomUUID();
  await getPool().query(
    "INSERT INTO sessions (id, user_id, token, expires_at) VALUES ($1, $2, $3, now() + interval '1 day')",
    [session, id, session],
  );
  const endpoint = `https://fcm.googleapis.com/fcm/send/${session}`;
  await addDevice(id, session, { endpoint, keys: { p256dh: "key", auth: "auth" } });
  return endpoint;
}
/** What a look told this device. */
async function told(endpoint: string) {
  sent.splice(0);
  await sendSocialAlerts();
  return sent.filter((each) => each.endpoint === endpoint).map(({ title, body, url }) => ({ title, body, url }));
}
/** As if everything these two did were some minutes ago. */
const minutesPass = (minutes: number, ...people: Someone[]) =>
  Promise.all(
    [
      "UPDATE activity SET created_at = created_at - $2 * interval '1 minute' WHERE user_id = ANY ($1)",
      "UPDATE cheers SET created_at = created_at - $2 * interval '1 minute' WHERE from_user = ANY ($1)",
      "UPDATE recommendations SET created_at = created_at - $2 * interval '1 minute' WHERE from_user = ANY ($1)",
    ].map((sql) => getPool().query(sql, [people.map((each) => each.id), minutes])),
  );

const [now, yesterday] = [today(), datePlus(today(), -1)];
const reading: SentBook = {
  ...{ catalogId: null, title: "Dune", author: "Frank Herbert", coverId: null, totalPages: 400, pagesRead: 0 },
  ...{ percentRead: null, shelf: "currently-reading", finishedOn: null },
};

it("what is read each day is kept, comes off when it is gone back on, and is there once when sent twice", async () => {
  const ana = await person();
  const { id } = await createBook(ana.id, reading);
  const at = (pagesRead: number, more: Partial<SentBook> = {}) =>
    saveBook(ana.id, { ...reading, pagesRead, ...more }, id);
  await at(30, { readOn: yesterday });
  await at(50);
  await at(50);
  expect(await readDays(ana.id)).toEqual([
    { date: yesterday, pages: 30 },
    { date: now, pages: 20 },
  ]);
  // A slip: 45, then 20, which is before what yesterday came to.
  await at(45);
  expect(await readDays(ana.id)).toEqual([
    { date: yesterday, pages: 30 },
    { date: now, pages: 15 },
  ]);
  await at(20);
  expect(await readDays(ana.id)).toEqual([{ date: yesterday, pages: 20 }]);
  // Tomorrow, says a device whose clock is ahead.
  await at(40, { readOn: datePlus(now, 1) });
  expect((await readJournal(ana.id)).reading).toEqual({
    [id]: [
      { date: yesterday, pages: 20, percent: 0 },
      { date: now, pages: 20, percent: 0 },
    ],
  });
  // Finished: the rest of it was read today. Its Undo takes only that back.
  await at(400, { shelf: "finished", finishedOn: now });
  expect(await readDays(ana.id)).toEqual([
    { date: yesterday, pages: 20 },
    { date: now, books: 1, pages: 380 },
  ]);
  await at(40);
  expect(await readDays(ana.id)).toEqual([
    { date: yesterday, pages: 20 },
    { date: now, pages: 20 },
  ]);
  // Started over: what was read was read, but for today's.
  await at(0);
  expect(await readDays(ana.id)).toEqual([{ date: yesterday, pages: 20 }]);
  // Said to be somewhere else on another shelf isn't reading.
  await at(200, { shelf: "want-to-read" });
  expect(await readDays(ana.id)).toEqual([{ date: yesterday, pages: 20 }]);
});

it("a book followed by percentage counts the day, with its pages when their number is known", async () => {
  const ana = await person();
  const byPercent = { ...reading, totalPages: null, percentRead: 0 };
  const { id } = await createBook(ana.id, byPercent);
  await saveBook(ana.id, { ...byPercent, percentRead: 12 }, id);
  expect(await readDays(ana.id)).toEqual([{ date: now, other: true }]);
  expect((await readJournal(ana.id)).reading[id]).toEqual([{ date: now, pages: 0, percent: 12 }]);
  await saveBook(ana.id, { ...byPercent, percentRead: 0 }, id);
  expect(await readDays(ana.id)).toEqual([]);
  // Its page count isn't something read.
  await saveBook(ana.id, { ...byPercent, totalPages: 300 }, id);
  expect(await readDays(ana.id)).toEqual([]);
  await saveBook(ana.id, { ...byPercent, totalPages: 300, percentRead: 10 }, id);
  expect(await readDays(ana.id)).toEqual([{ date: now, pages: 30 }]);
});

it("the days count what was watched and finished, and what is removed still counted before today", async () => {
  const ana = await person();
  const [show, movie] = [{ type: "tv", tmdbId: 990_001 } as const, { type: "movie", tmdbId: 990_002 } as const];
  await addToLibrary(ana.id, { ...show, status: "watching" });
  await updateLibraryEntry(ana.id, "tv", show.tmdbId, { currentSeason: 1, currentEpisode: 1, watchedOn: yesterday });
  await updateLibraryEntry(ana.id, "tv", show.tmdbId, { currentSeason: 1, currentEpisode: 2, watchedOn: now });
  await addToLibrary(ana.id, { ...movie, status: "completed" });
  await updateLibraryEntry(ana.id, "movie", movie.tmdbId, { finishedOn: now });
  const book = await createBook(ana.id, reading);
  await saveBook(ana.id, { ...reading, pagesRead: 10, readOn: datePlus(now, -2) }, book.id);
  expect(await readDays(ana.id)).toEqual([
    { date: datePlus(now, -2), pages: 10 },
    { date: yesterday, episodes: 1 },
    { date: now, episodes: 1, movies: 1 },
  ]);
  expect(streakOf(await readDays(ana.id), now)).toMatchObject({ days: 3, today: true });
  // An episode unticked is no longer one of the day's.
  await updateLibraryEntry(ana.id, "tv", show.tmdbId, { currentSeason: 1, currentEpisode: 1 });
  expect((await readDays(ana.id)).at(-1)).toEqual({ date: now, movies: 1 });

  await removeFromLibrary(ana.id, "tv", show.tmdbId);
  await removeFromLibrary(ana.id, "movie", movie.tmdbId);
  await deleteBook(ana.id, book.id);
  expect(await readDays(ana.id)).toEqual([
    { date: datePlus(now, -2), other: true },
    { date: yesterday, other: true },
  ]);
});

it("goals are a year's own, changed one at a time, for this year and the ones beside it", async () => {
  const [ana, rita] = [await person(), await person()];
  const year = Number(now.slice(0, 4));
  await saveGoals(ana.id, { year, movies: 24, books: 12 });
  expect(await saveGoals(ana.id, { year, shows: 6, books: null })).toEqual({
    [year]: { movies: 24, shows: 6, books: null },
  });
  expect(await saveGoals(ana.id, { year: year + 1, books: 20 })).toEqual({
    [year]: { movies: 24, shows: 6, books: null },
    [year + 1]: { movies: null, shows: null, books: 20 },
  });
  await expect(saveGoals(ana.id, { year: year + 2, books: 1 })).rejects.toMatchObject({ status: 400 });
  // None any more: the year isn't there.
  expect(await saveGoals(ana.id, { year: year + 1, books: null })).not.toHaveProperty(String(year + 1));
  expect((await readJournal(ana.id)).goals).toEqual({ [year]: { movies: 24, shows: 6, books: null } });
  expect((await readJournal(rita.id)).goals).toEqual({});
});

it("a recap has what was finished and watched in its month or year, and nothing else", async () => {
  const ana = await person();
  const [march, april] = ["2025-03-10", "2025-04-02"];
  await addToLibrary(ana.id, { type: "tv", tmdbId: 990_011, status: "watching" });
  for (const [currentSeason, currentEpisode, watchedOn] of [
    [1, 1, march],
    [1, 2, march],
    [1, 3, april],
  ] as const)
    await updateLibraryEntry(ana.id, "tv", 990_011, { currentSeason, currentEpisode, watchedOn });
  await addToLibrary(ana.id, { type: "movie", tmdbId: 990_012, status: "completed" });
  await updateLibraryEntry(ana.id, "movie", 990_012, { finishedOn: "2025-03-31", thumb: 1 });
  await createBook(ana.id, { ...reading, pagesRead: 400, shelf: "finished", finishedOn: "2025-12-31" });

  expect(await readRecap(ana.id, "2025-03")).toEqual({
    period: "2025-03",
    days: [
      { date: march, episodes: 2 },
      { date: "2025-03-31", movies: 1 },
    ],
    titles: [{ type: "movie", tmdbId: 990_012, title: "Title 990012", posterPath: null, liked: true }],
    books: [],
    minutes: 180,
    genres: ["Drama", "Mystery"],
    mostWatched: { title: "Title 990011", episodes: 2 },
  });
  const year = await readRecap(ana.id, "2025");
  expect(year).toMatchObject({ minutes: 220, books: [{ title: "Dune", liked: false }] });
  expect(year.days).toHaveLength(4);
  expect(await readRecap(ana.id, "2024-02")).toMatchObject({ days: [], titles: [], books: [], minutes: 0 });
  for (const period of ["2025-13", "last", null])
    await expect(readRecap(ana.id, period)).rejects.toMatchObject({ status: 400 });
});

it("a cheer is for what a friend finished, there once, seen by them alone and gone with a block", async () => {
  const [ana, rita] = await friends();
  const stranger = await person();
  await addToLibrary(rita.id, { type: "movie", tmdbId: 990_021, status: "completed" });
  await addToLibrary(rita.id, { type: "movie", tmdbId: 990_022, status: "planned" });
  const catalogId = `OL${Date.now()}1W`;
  const book = await createBook(rita.id, { ...reading, catalogId, pagesRead: 400, shelf: "finished", finishedOn: now });

  const lines = await socialActivity(ana.id);
  expect(lines.map(({ kind, cheered, isNew }) => ({ kind, cheered, isNew }))).toEqual([
    { kind: "book-finished", cheered: false, isNew: true },
    { kind: "planned", cheered: null, isNew: true },
    { kind: "completed", cheered: false, isNew: true },
  ]);
  const [finishedBook, planned, movie] = lines.map(({ id }) => id);
  await cheer(ana.id, { ids: [movie, finishedBook], on: true });
  await cheer(ana.id, { ids: [movie, finishedBook], on: true });
  expect((await socialActivity(ana.id)).map(({ cheered }) => cheered)).toEqual([true, null, true]);
  await expect(cheer(ana.id, { ids: [planned], on: true })).rejects.toMatchObject({ status: 404 });
  await expect(cheer(stranger.id, { ids: [movie], on: true })).rejects.toMatchObject({ status: 404 });
  await expect(cheer(rita.id, { ids: [movie], on: true })).rejects.toMatchObject({ status: 404 });

  // Rita sees who, for what, and is counted one, as they came together.
  const hers = await socialActivity(rita.id);
  expect(hers.map(({ kind, person }) => [kind, person.id]).sort()).toEqual([
    ["book-cheered", ana.id],
    ["cheered", ana.id],
  ]);
  expect(hers.find((line) => line.kind === "book-cheered")?.data).toEqual({ title: "Dune", catalogId });
  expect(await fromFriends(rita.id)).toEqual({ requests: 0, cheers: 1 });
  expect((await homeBadges(rita.id)).social).toBe(1);
  expect((await readFriends(rita.id)).cheers).toBe(1);
  expect(await fromFriends(ana.id)).toEqual({ requests: 0, cheers: 0 });
  await seeSocial(rita.id, hers[0].createdAt);
  expect(await fromFriends(rita.id)).toEqual({ requests: 0, cheers: 0 });
  expect((await socialActivity(rita.id)).map(({ isNew }) => isNew)).toEqual([false, false]);

  // Taken back; and what Rita hides isn't there to cheer.
  await cheer(ana.id, { ids: [movie], on: false });
  expect((await socialActivity(rita.id)).map(({ kind }) => kind)).toEqual(["book-cheered"]);
  await setBookForFriends(rita.id, book.id, { hidden: true });
  await expect(cheer(ana.id, { ids: [finishedBook], on: true })).rejects.toMatchObject({ status: 404 });

  await blockPerson(rita.id, { username: ana.username });
  const { rows } = await getPool().query("SELECT 1 FROM cheers WHERE from_user = $1", [ana.id]);
  expect(rows).toEqual([]);
});

it("what friends did is new until it was seen, and a friend finishing a recommendation is said, and counts", async () => {
  const [ana, rita] = await friends();
  await recommend(ana.id, { type: "movie", tmdbId: 990_031, friendIds: [rita.id], note: null });
  await addToLibrary(rita.id, { type: "movie", tmdbId: 990_030, status: "planned" });
  const [first] = await socialActivity(ana.id);
  await seeSocial(ana.id, first.createdAt);
  expect((await readJournal(ana.id)).tips).toBe(0);
  await addToLibrary(rita.id, { type: "movie", tmdbId: 990_031, status: "completed" });
  await updateLibraryEntry(rita.id, "movie", 990_031, { finishedOn: now });
  expect((await socialActivity(ana.id)).map(({ title, isNew, yours }) => [title?.tmdbId, isNew, yours])).toEqual([
    [990_031, true, true],
    [990_030, false, false],
  ]);
  expect((await readJournal(ana.id)).tips).toBe(1);
  // One seen up to a later day is seen up to now; an earlier one takes nothing back.
  await seeSocial(ana.id, "2999-01-01T00:00:00.000Z");
  await seeSocial(ana.id, first.createdAt);
  expect((await socialActivity(ana.id)).map(({ isNew }) => isNew)).toEqual([false, false]);
  await updateLibraryEntry(rita.id, "movie", 990_031, { hidden: true });
  expect((await readJournal(ana.id)).tips).toBe(0);
});

it("a friend's profile has what they loved: what you don't have, and what you love too", async () => {
  const [ana, rita] = await friends();
  for (const [tmdbId, thumb] of [
    [990_041, 1],
    [990_042, 1],
    [990_043, -1],
    [990_044, 1],
    [990_045, 1],
  ] as const) {
    await addToLibrary(rita.id, { type: "movie", tmdbId, status: "completed" });
    await updateLibraryEntry(rita.id, "movie", tmdbId, { thumb });
  }
  await updateLibraryEntry(rita.id, "movie", 990_044, { hidden: true });
  await addToLibrary(ana.id, { type: "movie", tmdbId: 990_042, status: "completed" });
  await updateLibraryEntry(ana.id, "movie", 990_042, { isFavourite: true });
  // Hers, and not one she says she loved.
  await addToLibrary(ana.id, { type: "movie", tmdbId: 990_045, status: "planned" });
  const [both, theirs] = [`OL${Date.now()}2W`, `OL${Date.now()}3W`];
  for (const catalogId of [both, theirs]) {
    const { id } = await createBook(rita.id, { ...reading, catalogId, title: catalogId });
    await setBookForFriends(rita.id, id, { thumb: 1 });
  }
  const { id } = await createBook(ana.id, { ...reading, catalogId: both, title: both });
  await setBookForFriends(ana.id, id, { thumb: 1 });

  const { theyLoved, bothLoved } = await readSocialProfile(ana.id, rita.id);
  expect(theyLoved?.titles.map(({ tmdbId }) => tmdbId)).toEqual([990_041]);
  expect(theyLoved?.books.map(({ title }) => title)).toEqual([theirs]);
  expect(bothLoved?.titles.map(({ tmdbId }) => tmdbId)).toEqual([990_042]);
  expect(bothLoved?.books.map(({ title }) => title)).toEqual([both]);
  expect(await readSocialProfile(ana.id)).not.toHaveProperty("theyLoved");
});

it("what friends do for someone is told to their devices once, unless they don't want it", async () => {
  const [ana, rita] = [await person(), await person()];
  const [anas, ritas] = [await device(ana), await device(rita)];
  await sendFriendRequest(ana.id, { username: rita.username });
  expect(await told(ritas)).toEqual([
    {
      title: `${ana.username} wants to be your friend`,
      body: "Accept in Trackers to see what the other watches and reads.",
      url: "/shows/profile",
    },
  ]);
  expect(await told(ritas)).toEqual([]);
  await acceptFriendRequest(rita.id, ana.id);
  expect(await told(anas)).toMatchObject([
    { title: `${rita.username} is now your friend`, url: `/shows/profile/${rita.id}` },
  ]);

  await recommend(ana.id, { type: "tv", tmdbId: 990_051, friendIds: [rita.id], note: "The ending!" });
  expect(await told(ritas)).toEqual([
    {
      title: `${ana.username} recommends Title 990051`,
      body: "“The ending!”",
      url: "/shows?p=title%3Atv%3A990051",
    },
  ]);
  // Finished: told once an Undo of it is gone, to who recommended it, who then cheers it.
  await addToLibrary(rita.id, { type: "tv", tmdbId: 990_051, status: "completed" });
  await updateLibraryEntry(rita.id, "tv", 990_051, { finishedOn: now });
  expect(await told(anas)).toEqual([]);
  await minutesPass(5, ana, rita);
  expect(await told(anas)).toMatchObject([
    { title: `${rita.username} finished Title 990051`, body: "You recommended it. Ask them how it was." },
  ]);
  expect(await told(anas)).toEqual([]);
  await cheer(ana.id, { ids: (await socialActivity(ana.id)).map(({ id }) => id), on: true });
  expect(await told(ritas)).toEqual([]);
  await minutesPass(5, ana);
  expect(await told(ritas)).toEqual([
    { title: `${ana.username} cheered you`, body: "For finishing Title 990051.", url: "/shows/profile" },
  ]);

  // Turned off: not told, nor later, once they are on again.
  const settings = await readNotificationSettings(rita.id);
  expect(settings).toMatchObject({ friends: true, streak: false });
  await saveNotificationSettings(rita.id, { ...settings, friends: false });
  await recommend(ana.id, { type: "movie", tmdbId: 990_052, friendIds: [rita.id], note: null });
  expect(await told(ritas)).toEqual([]);
  await saveNotificationSettings(rita.id, { ...settings, friends: true });
  expect(await told(ritas)).toEqual([]);
  // A page from before these were there changes neither.
  const older = Object.fromEntries(
    Object.entries(settings).filter(([name]) => name !== "friends" && name !== "streak"),
  );
  await saveNotificationSettings(rita.id, { ...(older as typeof settings), tasks: false });
  expect(await readNotificationSettings(rita.id)).toMatchObject({ tasks: false, friends: true, streak: false });
});

it("a streak that would end with the day is told that evening, to who asked for it", async () => {
  const ana = await person();
  const endpoint = await device(ana);
  const { id } = await createBook(ana.id, reading);
  // A week in winter, when Lisbon is at UTC: read on Monday to Wednesday, Thursday off, and it is Friday.
  const monday = mondayOf("2026-01-15");
  for (const [i, pagesRead] of [10, 20, 30].entries())
    await saveBook(ana.id, { ...reading, pagesRead, readOn: datePlus(monday, i) }, id);
  const evening = async (day: number, time = "20:00:30") => {
    sent.splice(0);
    const at = new Date(`${datePlus(monday, day)}T${time}Z`);
    await sendStreaks(new Date(at.getTime() - 60_000), at);
    return sent.filter((each) => each.endpoint === endpoint).map(({ title, body, url }) => ({ title, body, url }));
  };
  expect(await evening(4)).toEqual([]);
  await saveNotificationSettings(ana.id, { ...(await readNotificationSettings(ana.id)), streak: true });
  // Thursday can be the week's day off; on Friday that is taken.
  expect(await evening(3)).toEqual([]);
  expect(await evening(4, "19:59:30")).toEqual([]);
  expect(await evening(4)).toEqual([
    { title: "Your streak is at 3 days", body: "A few pages tonight keep it going.", url: "/books" },
  ]);
  expect(await evening(5)).toEqual([]);
  await saveBook(ana.id, { ...reading, pagesRead: 40, readOn: datePlus(monday, 4) }, id);
  expect(await evening(4)).toEqual([]);
});
