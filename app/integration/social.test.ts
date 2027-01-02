import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, expect, it, vi } from "vitest";
import { assertTestIsolation } from "../e2e/isolation";

// Friends in Trackers: who can find and see whom, blocks, thumbs, hidden titles,
// recommendations and the import (lib/friends.ts, social.ts, recommendations.ts, title-import.ts).
vi.mock("next/server", () => ({ after: () => {} }));
vi.mock("../lib/tmdb", async (original) => {
  const summary = (type: string, tmdbId: number, title: string) => ({
    type,
    tmdbId,
    title,
    year: 2020,
    posterPath: null,
    rating: 8,
  });
  return {
    ...(await original<typeof import("../lib/tmdb")>()),
    matchTitle: async (type: string, name: string) =>
      name === "Nothing like it" ? null : { title: summary(type, 880_001, name), sure: true },
    fetchTitle: async (type: string, tmdbId: number) => ({
      ...summary(type, tmdbId, `Title ${tmdbId}`),
      overview: "",
      genres: [],
      runtime: 100,
      episodeRuntime: 40,
      episodesPerSeason: type === "tv" ? [10, 8] : null,
      upcoming: [],
      episodeRuntimes: null,
      whereToWatch: null,
    }),
  };
});

import { socialActivity } from "../lib/activity";
import { homeBadges } from "../lib/badges";
import { createBook, listBooks, saveBook, setBookForFriends } from "../lib/books";
import { getPool } from "../lib/db";
import {
  acceptFriendRequest,
  blockPerson,
  declineFriendRequest,
  personAt,
  readFriends,
  sendFriendRequest,
  unblockPerson,
} from "../lib/friends";
import { recommend, recommendationsSeen, recommendedBooks, recommendedTitles } from "../lib/recommendations";
import { addToLibrary, readLibrary, readTitle, updateLibraryEntry } from "../lib/shows";
import { friendsWithBook, readSocialProfile } from "../lib/social";
import { lookUpTitles, saveImported } from "../lib/title-import";

assertTestIsolation();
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
async function befriend(a: Someone, b: Someone) {
  await sendFriendRequest(a.id, { username: b.username });
  await acceptFriendRequest(b.id, a.id);
}

let ana: Someone, rita: Someone;
beforeEach(async () => {
  [ana, rita] = [await person(), await person()];
});

it("people are found by their whole username only", async () => {
  expect(await personAt(ana.id, rita.username.toUpperCase())).toMatchObject({ id: rita.id, relation: "none" });
  expect(await personAt(ana.id, rita.username.slice(0, -1))).toBeNull();
  await sendFriendRequest(ana.id, { username: `https://diogomota.com/friends/${rita.username}` });
  expect((await readFriends(ana.id)).outgoing).toMatchObject([{ id: rita.id }]);
});

it("a declined request can't be sent again for a month, but whoever declined can ask", async () => {
  await sendFriendRequest(ana.id, { username: rita.username });
  await declineFriendRequest(rita.id, ana.id);
  await expect(sendFriendRequest(ana.id, { username: rita.username })).rejects.toMatchObject({ status: 409 });
  await sendFriendRequest(rita.id, { username: ana.username });
  expect((await sendFriendRequest(ana.id, { username: rita.username })).friends).toMatchObject([{ id: rita.id }]);

  const bruno = await person();
  await sendFriendRequest(bruno.id, { username: rita.username });
  await declineFriendRequest(rita.id, bruno.id);
  await getPool().query("UPDATE declined_requests SET declined_at = now() - interval '31 days' WHERE user_id = $1", [
    bruno.id,
  ]);
  expect((await sendFriendRequest(bruno.id, { username: rita.username })).outgoing).toHaveLength(1);
});

it("a block ends the friendship and hides each from the other, who gets the answer nobody's username gets", async () => {
  await befriend(ana, rita);
  await addToLibrary(rita.id, { type: "movie", tmdbId: 880_010, status: "completed" });
  await recommend(rita.id, { type: "movie", tmdbId: 880_011, friendIds: [ana.id], note: null });
  expect(await socialActivity(ana.id)).not.toHaveLength(0);
  expect((await blockPerson(rita.id, { username: ana.username })).blocked).toMatchObject([{ id: ana.id }]);

  expect(await readFriends(ana.id)).toEqual({ friends: [], incoming: [], outgoing: [], blocked: [], cheers: 0 });
  expect(await personAt(ana.id, rita.username)).toBeNull();
  expect(await socialActivity(ana.id)).toEqual([]);
  expect(await recommendedTitles(ana.id, "movie")).toEqual([]);
  await expect(readSocialProfile(ana.id, rita.id)).rejects.toMatchObject({ status: 404 });
  await expect(readSocialProfile(rita.id, ana.id)).rejects.toMatchObject({ status: 404 });
  const missing = `x${ana.username.slice(1)}`;
  const answer = (username: string) =>
    sendFriendRequest(ana.id, { username }).catch((error: Error & { status: number }) => [
      error.status,
      error.message.replace(username, "X"),
    ]);
  expect(await answer(rita.username)).toEqual(await answer(missing));
  await expect(sendFriendRequest(rita.id, { username: ana.username })).rejects.toMatchObject({ status: 409 });

  await unblockPerson(rita.id, ana.id);
  expect((await sendFriendRequest(ana.id, { username: rita.username })).outgoing).toHaveLength(1);
});

it("a hidden title or book is nowhere friends look, and thumbs are", async () => {
  await befriend(ana, rita);
  const shown = { type: "movie", tmdbId: 880_020 } as const;
  const hidden = { type: "movie", tmdbId: 880_021 } as const;
  for (const title of [shown, hidden]) await addToLibrary(rita.id, { ...title, status: "completed" });
  await updateLibraryEntry(rita.id, "movie", shown.tmdbId, { thumb: 1 });
  await updateLibraryEntry(rita.id, "movie", hidden.tmdbId, { hidden: true });
  const catalogId = `OL${Date.now()}W`;
  const book = await createBook(rita.id, {
    catalogId,
    title: "Dune",
    author: "",
    coverId: null,
    totalPages: null,
    pagesRead: 0,
    percentRead: null,
    shelf: "currently-reading",
    finishedOn: null,
  });
  await setBookForFriends(rita.id, book.id, { thumb: -1 });
  expect(await friendsWithBook(ana.id, catalogId)).toMatchObject([{ id: rita.id, thumb: -1 }]);
  await setBookForFriends(rita.id, book.id, { hidden: true });

  const profile = await readSocialProfile(ana.id, rita.id);
  expect(profile.shows.items).toMatchObject([{ tmdbId: shown.tmdbId, library: { thumb: 1 } }]);
  expect(profile.shows.stats.moviesCompleted).toBe(1);
  expect(profile.books.items).toEqual([]);
  expect(await friendsWithBook(ana.id, catalogId)).toEqual([]);
  expect((await socialActivity(ana.id)).map((item) => item.title?.tmdbId)).toEqual([shown.tmdbId]);
  expect((await readTitle(ana.id, "movie", shown.tmdbId)).friends).toMatchObject([{ id: rita.id, thumb: 1 }]);
  expect((await readTitle(ana.id, "movie", hidden.tmdbId)).friends).toEqual([]);
  // Their own profile has both, the hidden one marked.
  const own = await readSocialProfile(rita.id);
  expect(own.shows.items.find((item) => item.tmdbId === hidden.tmdbId)?.library.hidden).toBe(true);
  expect(own.books.items).toMatchObject([{ hidden: true }]);
});

it("what someone is on now is by the last episode or pages, titles and books together, without what they hide", async () => {
  await befriend(ana, rita);
  const [first, second] = [880_060, 880_061];
  for (const tmdbId of [first, second]) await addToLibrary(rita.id, { type: "tv", tmdbId, status: "watching" });
  const book = {
    catalogId: null,
    title: "Walden",
    author: "",
    coverId: null,
    totalPages: 200,
    pagesRead: 10,
    percentRead: null,
    shelf: "currently-reading",
    finishedOn: null,
  } as const;
  const { id } = await createBook(rita.id, book);
  await addToLibrary(rita.id, { type: "tv", tmdbId: 880_062, status: "planned" });
  const inProgress = async (viewer = ana) => (await readSocialProfile(viewer.id, rita.id)).inProgress;
  expect(await inProgress()).toEqual([id, `tv:${second}`, `tv:${first}`]);

  await updateLibraryEntry(rita.id, "tv", first, { currentSeason: 1, currentEpisode: 1 });
  expect(await inProgress()).toEqual([`tv:${first}`, id, `tv:${second}`]);
  expect((await readLibrary(rita.id)).map(({ tmdbId }) => tmdbId)).toEqual([first, 880_062, second]);
  await saveBook(rita.id, { ...book, pagesRead: 20 }, id);
  expect(await inProgress()).toEqual([id, `tv:${first}`, `tv:${second}`]);

  // What they think of it, or its number of pages put right, isn't progress.
  await updateLibraryEntry(rita.id, "tv", second, { isFavourite: true });
  await updateLibraryEntry(rita.id, "tv", second, { thumb: 1 });
  await updateLibraryEntry(rita.id, "tv", first, { currentSeason: 1, currentEpisode: 2 });
  await saveBook(rita.id, { ...book, pagesRead: 20, totalPages: 300 }, id);
  await setBookForFriends(rita.id, id, { thumb: 1 });
  expect((await listBooks(rita.id))[0].totalPages).toBe(300);
  expect(await inProgress()).toEqual([`tv:${first}`, id, `tv:${second}`]);

  // Hidden: in their own order only, where it was.
  await updateLibraryEntry(rita.id, "tv", second, { hidden: true });
  await setBookForFriends(rita.id, id, { hidden: true });
  expect(await inProgress()).toEqual([`tv:${first}`]);
  expect(await inProgress(rita)).toEqual([`tv:${first}`, id, `tv:${second}`]);
});

it("a title's page names the friends whose profile has it: planned too, not given up on unless they say what they think", async () => {
  await befriend(ana, rita);
  const [type, tmdbId] = ["tv", 880_050] as const;
  const named = async () => {
    const statuses = (await readTitle(ana.id, type, tmdbId)).friends.map(({ status }) => status);
    const { shows } = await readSocialProfile(ana.id, rita.id);
    expect(shows.items.map(({ library }) => library.status)).toEqual(statuses);
    return statuses;
  };
  await addToLibrary(rita.id, { type, tmdbId, status: "planned" });
  expect(await named()).toEqual(["planned"]);
  await updateLibraryEntry(rita.id, type, tmdbId, { status: "stopped" });
  expect(await named()).toEqual([]);
  await updateLibraryEntry(rita.id, type, tmdbId, { thumb: -1 });
  expect(await named()).toEqual(["stopped"]);
  await updateLibraryEntry(rita.id, type, tmdbId, { hidden: true });
  expect(await named()).toEqual([]);
});

it("a recommendation is seen by the friend it was sent to and nobody else", async () => {
  const bruno = await person();
  await befriend(ana, rita);
  await befriend(ana, bruno);
  await befriend(rita, bruno);
  await recommend(ana.id, { type: "movie", tmdbId: 880_030, friendIds: [rita.id], note: "The ending!" });
  // Sent again: still one, its note kept.
  await recommend(ana.id, { type: "movie", tmdbId: 880_030, friendIds: [rita.id], note: null });
  const book = { type: "book", catalogId: "OL123W", title: "Dune", author: "Frank Herbert", coverId: null } as const;
  await recommend(ana.id, { ...book, friendIds: [rita.id], note: null });

  expect(await recommendedTitles(rita.id, "movie")).toMatchObject([
    { tmdbId: 880_030, note: `From ${ana.username}`, message: `${ana.username}: “The ending!”` },
  ]);
  expect(await recommendedBooks(rita.id)).toMatchObject([{ catalogId: "OL123W", title: "Dune" }]);
  expect((await homeBadges(rita.id)).shows).toBe(2);
  expect((await socialActivity(rita.id)).map(({ kind }) => kind).sort()).toEqual(["book-recommended", "recommended"]);
  for (const id of [ana.id, bruno.id]) {
    expect(await recommendedTitles(id, "movie")).toEqual([]);
    expect(await recommendedBooks(id)).toEqual([]);
    expect(await socialActivity(id)).toEqual([]);
  }
  await recommendationsSeen(rita.id, { type: "book" });
  expect((await homeBadges(rita.id)).shows).toBe(1);

  const stranger = await person();
  await expect(recommend(ana.id, { ...book, friendIds: [rita.id, stranger.id], note: null })).rejects.toMatchObject({
    status: 404,
  });
});

it("an import adds what isn't there, changes nothing that is, and says nothing to friends", async () => {
  await befriend(ana, rita);
  await addToLibrary(rita.id, { type: "movie", tmdbId: 880_040, status: "planned" });
  const before = await socialActivity(ana.id);
  const base = { type: "movie" as const, finishedOn: null, addedOn: "2021-03-01", thumb: null };
  const titles = [
    { ...base, tmdbId: 880_040, status: "completed" as const },
    { ...base, tmdbId: 880_041, status: "completed" as const, finishedOn: "2021-03-04", thumb: 1 as const },
    { ...base, tmdbId: 880_042, status: "planned" as const },
  ];
  expect(await saveImported(rita.id, { titles })).toEqual({ added: 2, there: 1, gone: 0 });
  expect(await saveImported(rita.id, { titles })).toEqual({ added: 0, there: 3, gone: 0 });
  const library = new Map((await readLibrary(rita.id)).map((item) => [item.tmdbId, item.library]));
  expect(library.get(880_040)).toMatchObject({ status: "planned" });
  expect(library.get(880_041)).toMatchObject({ status: "completed", finishedOn: "2021-03-04", thumb: 1 });
  expect(library.get(880_042)).toMatchObject({ status: "planned", finishedOn: null, thumb: null });
  expect(await socialActivity(ana.id)).toEqual(before);

  await saveImported(rita.id, { titles: [{ ...titles[1], tmdbId: 880_001 }] });
  const found = await lookUpTitles(rita.id, {
    titles: [
      { type: "movie", title: "Here", year: 2020 },
      { type: "movie", title: "Nothing like it", year: null },
    ],
  });
  expect(found).toMatchObject([{ there: true, sure: true }, null]);
});
