import { expect, it } from "vitest";
import { dayAfterKey } from "../components/planner/useDayGrid";
import { episodesToWatch, whenOn } from "../lib/home-today";

const day = "2026-12-23";
const timed = (startsAt: string, endsAt: string) => ({ startsAt, endsAt, allDay: false });

it("says when an event is on, as seen from the day home is of", () => {
  expect(whenOn(timed("2026-12-23T19:00:00Z", "2026-12-23T21:00:00Z"), day)).toBe("19:00");
  // Begun before, over today; over at midnight, or after today: all of the day.
  expect(whenOn(timed("2026-12-22T19:00:00Z", "2026-12-23T12:00:00Z"), day)).toBe("Until 12:00");
  expect(whenOn(timed("2026-12-22T19:00:00Z", "2026-12-24T12:00:00Z"), day)).toBe("All day");
  expect(whenOn(timed("2026-12-22T19:00:00Z", "2026-12-23T00:00:00Z"), day)).toBe("All day");
  expect(whenOn({ ...timed("2026-12-23T00:00:00Z", "2026-12-24T00:00:00Z"), allDay: true }, day)).toBe("All day");
});

const show = (tmdbId: number, watched: number, fields: object = {}) =>
  ({
    type: "tv",
    tmdbId,
    title: `Show ${tmdbId}`,
    episodesPerSeason: [3],
    upcoming: [],
    library: { status: "watching", currentSeason: 1, currentEpisode: watched, completedEpisodes: null },
    ...fields,
  }) as unknown as Parameters<typeof episodesToWatch>[0][number];

it("has the next episodes that are out, three at most, and nothing to wait for then", () => {
  const { items, waiting } = episodesToWatch([show(1, 1), show(2, 3), show(3, 2), show(4, 1), show(5, 1)], day);
  expect(items.map((item) => [item.title, item.episode])).toEqual([
    ["Show 1", { season: 1, episode: 2 }],
    ["Show 3", { season: 1, episode: 3 }],
    ["Show 4", { season: 1, episode: 2 }],
  ]);
  expect(waiting).toBeNull();
  // Ticking one saves where the user is then; its Undo, where they were.
  expect(items[0].tick).toEqual({
    fields: { currentSeason: 1, currentEpisode: 2 },
    back: { currentSeason: 1, currentEpisode: 1, undo: true },
  });
});

it("with nothing out, says the first to air", () => {
  const airing = (id: number, airDate: string) => show(id, 2, { upcoming: [{ season: 1, episode: 3, airDate }] });
  const { items, waiting } = episodesToWatch([airing(1, "2026-12-30"), airing(2, "2026-12-26")], day);
  expect(items).toEqual([]);
  expect(waiting).toMatchObject({ title: "Show 2", airDate: "2026-12-26", episode: { season: 1, episode: 3 } });
  expect(episodesToWatch([show(1, 3)], day)).toEqual({ items: [], waiting: null });
});

it("the arrow keys go about a month's days, and stay at its edges", () => {
  const go = (key: string, at: number) => dayAfterKey(key, at, 42);
  expect([go("ArrowLeft", 8), go("ArrowRight", 8), go("ArrowUp", 8), go("ArrowDown", 8)]).toEqual([7, 9, 1, 15]);
  expect([go("Home", 10), go("End", 10)]).toEqual([7, 13]);
  expect([go("ArrowUp", 3), go("ArrowLeft", 0), go("ArrowRight", 41), go("ArrowDown", 40)]).toEqual([3, 0, 41, 40]);
  expect(go("a", 3)).toBeNull();
});
