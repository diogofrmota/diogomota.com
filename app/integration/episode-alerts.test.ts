import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, expect, it, vi } from "vitest";
import type { UpcomingEpisode } from "../lib/show-types";

// New episodes told to the devices of who follows the show (lib/episode-alerts.ts),
// from TMDB's copies (mocked) up to the browser's push service (mocked too).
const { sent, tmdb } = vi.hoisted(() => ({
  sent: [] as { endpoint: string; title: string; body: string; url: string }[],
  tmdb: { seasons: [10, 8], upcoming: [] as UpcomingEpisode[], ended: false, asked: [] as number[] },
}));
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
  fetchTitle: async (type: "tv", tmdbId: number) => {
    tmdb.asked.push(tmdbId);
    return {
      ...{ type, tmdbId, title: "Weekly Show", year: 2025, posterPath: null, rating: 8, overview: "", genres: [] },
      ...{ runtime: null, episodeRuntime: 40, episodesPerSeason: tmdb.seasons, upcoming: tmdb.upcoming },
      ...{ ended: tmdb.ended, episodeRuntimes: null, whereToWatch: null },
    };
  },
}));

import { datePlus, localParts } from "../lib/calendar";
import { getPool } from "../lib/db";
import { sendEpisodes } from "../lib/episode-alerts";
import { readNotificationSettings, saveNotificationSettings } from "../lib/notifications";
import { addDevice, removeDevice } from "../lib/push";
import { completedKind } from "../lib/show-types";
import { addToLibrary, readLibrary, refreshAlerted, updateLibraryEntry } from "../lib/shows";
import { assertTestIsolation } from "../e2e/isolation";

assertTestIsolation();
beforeEach(() => {
  sent.splice(0);
  Object.assign(tmdb, { seasons: [10, 8], upcoming: [], ended: false });
});
afterAll(() => getPool().end());

async function person() {
  const id = randomUUID();
  await getPool().query("INSERT INTO users (id, username, email) VALUES ($1, $2, $3)", [
    id,
    `test_${id.replaceAll("-", "").slice(0, 12)}`,
    `${id}@example.test`,
  ]);
  return id;
}
async function device(userId: string) {
  const session = randomUUID();
  await getPool().query(
    "INSERT INTO sessions (id, user_id, token, expires_at) VALUES ($1, $2, $3, now() + interval '1 day')",
    [session, userId, session],
  );
  const endpoint = `https://fcm.googleapis.com/fcm/send/${session}`;
  await addDevice(userId, session, { endpoint, keys: { p256dh: "key", auth: "auth" } });
  return endpoint;
}
/** A look a minute long, at this time (UTC) of a day; Lisbon's in winter. What it told this device. */
async function look(endpoint: string, day: string, time: string) {
  sent.splice(0);
  const now = new Date(`${day}T${time}Z`);
  await sendEpisodes(new Date(now.getTime() - 60_000), now);
  return sent.filter((each) => each.endpoint === endpoint).map(({ title, body }) => `${title}: ${body}`);
}
const [first, second, third] = ["2030-01-10", "2030-01-17", "2030-01-24"];

it("a new episode is told once, the morning it is out, to who watches the show and hasn't seen it", async () => {
  const [ana, rui] = [await person(), await person()];
  const [hers, his] = [await device(ana), await device(rui)];
  const tmdbId = 778_001;
  tmdb.upcoming = [6, 7, 8].map((episode, i) => ({ season: 2, episode, airDate: [first, second, third][i] }));
  await addToLibrary(ana, { type: "tv", tmdbId, status: "watching" });
  await addToLibrary(rui, { type: "tv", tmdbId, status: "planned" });
  // What was out as she started following it isn't news.
  expect(await look(hers, "2030-01-09", "09:00:30")).toEqual([]);
  expect(await look(hers, first, "08:59:30")).toEqual([]);
  expect(await look(hers, first, "09:00:30")).toEqual(["Weekly Show: New episode: S2 E6"]);
  expect(sent[0].url).toBe(`/shows?p=${encodeURIComponent(`title:tv:${tmdbId}`)}`);
  expect(await look(hers, first, "09:00:30")).toEqual([]);
  expect(await look(his, second, "09:00:30")).toEqual([]);
  // He starts watching it: from the next one on.
  await updateLibraryEntry(rui, "tv", tmdbId, { status: "watching" });
  expect(await look(his, second, "12:00:00")).toEqual([]);
  // She has seen the last one already.
  await updateLibraryEntry(ana, "tv", tmdbId, { currentSeason: 2, currentEpisode: 8 });
  expect(await look(his, third, "09:00:30")).toEqual(["Weekly Show: New episode: S2 E8"]);
  expect(sent.filter(({ endpoint }) => endpoint === hers)).toEqual([]);
  await Promise.all([removeDevice(ana, hers), removeDevice(rui, his)]);
});

it("turned off, nothing is told; turned on again, only what comes out from then on", async () => {
  const ana = await person();
  const phone = await device(ana);
  tmdb.upcoming = [7, 8].map((episode, i) => ({ season: 2, episode, airDate: [first, second][i] }));
  await addToLibrary(ana, { type: "tv", tmdbId: 778_002, status: "watching" });
  await look(phone, "2030-01-09", "09:00:30");
  const settings = await readNotificationSettings(ana);
  expect(settings.episodes).toBe(true);
  await saveNotificationSettings(ana, { ...settings, episodes: false });
  expect(await look(phone, first, "09:00:30")).toEqual([]);
  // A page from before the setting was there doesn't send it: it stays off.
  const { reminderMinutes, tasks, changes } = settings;
  expect(await saveNotificationSettings(ana, { reminderMinutes, tasks, changes })).toMatchObject({ episodes: false });
  await saveNotificationSettings(ana, settings);
  expect(await look(phone, first, "10:00:00")).toEqual([]);
  expect(await look(phone, second, "09:00:30")).toEqual(["Weekly Show: New episode: S2 E8"]);
  // The first device after having none: the same.
  await removeDevice(ana, phone);
  const other = await device(ana);
  expect(await look(other, third, "09:00:30")).toEqual([]);
  await removeDevice(ana, other);
});

it("a completed show's new season is looked for at TMDB, and told", async () => {
  const [ana, rui] = [await person(), await person()];
  const phone = await device(ana);
  const tmdbId = 778_003;
  const today = localParts(new Date()).date;
  await addToLibrary(ana, { type: "tv", tmdbId, status: "watching" });
  await addToLibrary(rui, { type: "tv", tmdbId: 778_004, status: "watching" });
  // The last episode completes it, with more to come.
  await updateLibraryEntry(ana, "tv", tmdbId, { status: "completed", currentSeason: 2, currentEpisode: 8 });
  expect(completedKind((await readLibrary(ana))[0])).toBe("more");
  expect(await look(phone, today, "09:00:30")).toEqual([]);

  await getPool().query(
    `UPDATE shows SET upcoming_episodes = $2, last_updated = now() - interval '23 hours 59 minutes' WHERE tmdb_id = $1`,
    [tmdbId, JSON.stringify([{ season: 3, episode: 1, airDate: today }])],
  );
  // Fetched yesterday, though less than a day ago, and it airs today: asked for again. Not what nobody is told of.
  await getPool().query("UPDATE shows SET last_updated = now() - interval '9 days' WHERE tmdb_id = 778004");
  tmdb.asked.splice(0);
  tmdb.seasons = [10, 8, 1];
  await refreshAlerted();
  expect(tmdb.asked).toContain(tmdbId);
  expect(tmdb.asked).not.toContain(778_004);
  expect(await look(phone, datePlus(today, 1), "09:00:30")).toEqual(["Weekly Show: Season 3 has started"]);
  await removeDevice(ana, phone);
});

it("what the server knows of since the last episode was watched is new, not watched", async () => {
  const ana = await person();
  tmdb.seasons = [10, 8, 2];
  await addToLibrary(ana, { type: "tv", tmdbId: 778_005, status: "watching" });
  // From a page with an older copy, where season 2 was the last.
  const entry = await updateLibraryEntry(ana, "tv", 778_005, {
    status: "completed",
    currentSeason: 2,
    currentEpisode: 8,
  });
  expect(entry).toMatchObject({ status: "completed", completedEpisodes: 18 });
  // Its Undo.
  const undo = { status: "watching", currentSeason: 2, currentEpisode: 7, undo: true } as const;
  expect(await updateLibraryEntry(ana, "tv", 778_005, undo)).toMatchObject({
    status: "watching",
    currentEpisode: 7,
    finishedOn: null,
  });
});
