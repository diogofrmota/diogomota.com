import { describe, expect, test } from "vitest";
import type { BookInput } from "@/lib/book-types";
import {
  addToDays,
  badgeLabel,
  badgesOf,
  bookDays,
  byImportance,
  dayText,
  finishedIn,
  giveBack,
  goalPace,
  goalProgress,
  goalYears,
  lastDayOf,
  milestonesOf,
  milestoneText,
  mondayOf,
  nextMark,
  nthOf,
  ordinal,
  paceLine,
  periodName,
  periodPlus,
  readingPace,
  readSince,
  recapTotals,
  streakDays,
  streakLine,
  streakOf,
  takenBack,
  type Milestone,
  type TrackedDay,
} from "@/lib/tracker-progress";

/** Days of December 2026, whose 7th, 14th, 21st and 28th are Mondays, with an episode each. */
const december = (...days: number[]): TrackedDay[] =>
  days.map((day) => ({ date: `2026-12-${String(day).padStart(2, "0")}`, episodes: 1 }));
const on = (day: number) => `2026-12-${String(day).padStart(2, "0")}`;
/** How each day of a day's week went. */
const states = (days: TrackedDay[], today: string) =>
  streakDays(days, streakOf(days, today), today, mondayOf(today), 7).map((day) => day.state);

const book = (fields: Partial<BookInput> = {}): BookInput => ({
  catalogId: null,
  title: "Dune",
  author: "Frank Herbert",
  coverId: null,
  totalPages: 400,
  pagesRead: 60,
  percentRead: null,
  shelf: "currently-reading",
  finishedOn: null,
  ...fields,
});

describe("the streak", () => {
  test("counts the days with something, one after another; today isn't over", () => {
    expect(streakOf([], on(16))).toMatchObject({ days: 0, best: 0, today: false, endsToday: false });
    expect(streakOf(december(14, 15, 16), on(16))).toMatchObject({ days: 3, best: 3, today: true, endsToday: false });
    // Nothing yet today: it is as it was yesterday.
    expect(streakOf(december(14, 15), on(16))).toMatchObject({ days: 2, today: false, endsToday: false });
    // What is dated ahead (a wrong clock, a finish date) isn't there yet.
    expect(streakOf(december(16, 17), on(16)).days).toBe(1);
    // A day that is there with nothing in it doesn't count; one with something removed since does.
    expect(streakOf([{ date: on(16) }], on(16)).days).toBe(0);
    expect(streakOf([{ date: on(16), other: true }], on(16)).days).toBe(1);
  });

  test("goes on over one day off a week, from Monday to Sunday", () => {
    // Wednesday off: the days that count are counted, not the day off.
    expect(streakOf(december(14, 15, 17, 18), on(18))).toMatchObject({ days: 4, today: true });
    // Wednesday and Friday off: only what came after Wednesday is left.
    expect(streakOf(december(14, 15, 17, 19), on(19)).days).toBe(2);
    // Sunday and Monday are in two weeks, so both can be off.
    expect(streakOf(december(18, 19, 22, 23), on(23)).days).toBe(4);
    // Three in a row never are.
    expect(streakOf(december(17, 18, 22, 23), on(23)).days).toBe(2);
    // In each of four weeks, one off.
    const four = december(1, 2, 4, 5, 6, 7, 8, 10, 11, 12, 13, 14, 15, 17, 18, 19, 20, 21, 22, 24, 25, 26, 27);
    expect(streakOf(four, on(27))).toMatchObject({ days: 23, best: 23 });
  });

  test("ends with the day only when this week's day off is taken", () => {
    // Tuesday was off; nothing on Thursday yet.
    expect(streakOf(december(13, 14, 16), on(17))).toMatchObject({ days: 3, dayOff: on(15), endsToday: true });
    expect(streakOf(december(13, 14, 16, 17), on(17))).toMatchObject({ days: 4, endsToday: false });
    // Yesterday was the day off.
    expect(streakOf(december(14, 15), on(17))).toMatchObject({ days: 2, endsToday: true });
    // Last week's day off is last week's.
    expect(streakOf(december(16, 18, 19, 20), on(21))).toMatchObject({ days: 4, dayOff: null, endsToday: false });
    // It began this week: the days before it aren't its days off.
    expect(streakOf(december(17), on(18))).toMatchObject({ days: 1, endsToday: false });
    // And with two off since, there is none left to end.
    expect(streakOf(december(14, 15), on(18))).toMatchObject({ days: 0, best: 2, endsToday: false });
  });

  test("keeps the best there was, wherever its days off were", () => {
    const days = december(1, 2, 3, 4, 5, 6, 20, 21);
    expect(streakOf(days, on(21))).toMatchObject({ days: 2, best: 6 });
    // The second day off of a week doesn't lose what came after the first.
    expect(streakOf(december(7, 9, 10, 11, 13, 14, 15), on(15))).toMatchObject({ days: 6, best: 6 });
    // In any order, and years apart.
    expect(streakOf([...december(21, 20), { date: "1999-05-01", movies: 1 }], on(21))).toMatchObject({ days: 2 });
  });

  test("this week says how each day went", () => {
    // Tuesday and Thursday off: the streak goes on only from Wednesday, with Thursday off in it.
    expect(states(december(14, 16), on(18))).toEqual(["done", "missed", "done", "off", "today", "ahead", "ahead"]);
    expect(states(december(14, 15, 17, 18), on(18))).toEqual([
      ...["done", "done", "off", "done", "done"],
      ...["ahead", "ahead"],
    ]);
    // Yesterday was off, and the streak still stands.
    expect(states(december(14, 15), on(17))).toEqual(["done", "done", "off", "today", "ahead", "ahead", "ahead"]);
    expect(states([], on(20))).toEqual([...Array(6).fill("missed"), "today"]);
    // What is dated ahead hasn't come yet.
    expect(states(december(14, 17), on(15)).slice(0, 4)).toEqual(["done", "today", "ahead", "ahead"]);
  });

  test("what was done on a day, and the next mark, in words and numbers", () => {
    expect(dayText({ date: on(14), episodes: 2, movies: 1, pages: 34 })).toBe("2 episodes, 1 movie and 34 pages");
    expect(dayText({ date: on(14), episodes: 1, shows: 1 })).toBe("1 episode and 1 TV show finished");
    expect(dayText({ date: on(14), other: true })).toBe("Something watched or read");
    expect(nextMark(0)).toEqual({ mark: 3, left: 3 });
    expect(nextMark(14)).toEqual({ mark: 30, left: 16 });
    expect(nextMark(1000)).toBeNull();
  });

  test("in words", () => {
    const line = (days: TrackedDay[], today: string) => streakLine(streakOf(days, today));
    expect(line([], on(16))).toMatch(/^Watch an episode or read a few pages/);
    expect(line(december(1, 2, 3), on(16))).toBe("Watch or read something and a new one starts. Your best is 3 days.");
    expect(line(december(16), on(16))).toBe("Today counts.");
    expect(line(december(14, 15, 16), on(16))).toBe("Today counts. It’s your best one yet.");
    expect(line(december(14, 15), on(16))).toBe("Nothing yet today. One day off a week doesn’t end it.");
    expect(line(december(14, 15), on(17))).toBe("Watch or read something today to keep it.");
  });
});

test("a change's days are put in, and an Undo takes them out", () => {
  const days: TrackedDay[] = [{ date: on(14), episodes: 1 }];
  const tick: TrackedDay[] = [{ date: on(15), episodes: 1, shows: 1 }];
  const ticked = addToDays(days, tick);
  expect(ticked).toEqual([
    { date: on(14), episodes: 1 },
    { date: on(15), episodes: 1, shows: 1 },
  ]);
  expect(addToDays(ticked, takenBack(tick))).toEqual(days);
  // Never less than nothing, and one removed since still counts.
  expect(addToDays(days, [{ date: on(14), episodes: -5 }])).toEqual([]);
  expect(addToDays([{ date: on(14), other: true }], [{ date: on(14), pages: 12 }])).toEqual([
    { date: on(14), other: true, pages: 12 },
  ]);
  // An earlier day goes where it belongs.
  expect(addToDays(days, [{ date: on(3), books: 1 }]).map((day) => day.date)).toEqual([on(3), on(14)]);
});

describe("goals", () => {
  test("what one comes to over the year", () => {
    expect([104, 52, 24, 12, 6, 4, 1].map(goalPace)).toEqual([
      "About 2 a week",
      "About 1 a week",
      "About 2 a month",
      "About 1 a month",
      "About one every 2 months",
      "About one every 3 months",
      "One in the year",
    ]);
  });

  test("count what was finished in the year", () => {
    const days: TrackedDay[] = [
      { date: "2025-12-31", movies: 4 },
      { date: "2026-01-01", movies: 1, episodes: 3 },
      { date: on(5), movies: 2, books: 1 },
      { date: on(6), shows: 1 },
    ];
    expect(finishedIn(days, "2026")).toEqual({ movies: 3, shows: 1, books: 1 });
    expect(finishedIn(days, "2026-12")).toEqual({ movies: 2, shows: 1, books: 1 });
  });

  test("say how far along they are, and never that one is behind", () => {
    const line = (target: number, done: number, today: string) => goalProgress(target, done, "2026", today).line;
    // Halfway through the year.
    expect(goalProgress(24, 15, "2026", "2026-07-02")).toMatchObject({ left: 9, share: 15 / 24, ahead: 2 });
    expect(line(24, 15, "2026-07-02")).toBe("9 to go, 2 ahead");
    expect(line(24, 12, "2026-07-02")).toBe("12 to go: one every 2 weeks");
    expect(line(50, 3, "2026-07-02")).toBe("47 to go: one every 3 days");
    expect(line(300, 3, "2026-12-01")).toBe("297 to go");
    expect(line(12, 11, "2026-10-15")).toBe("1 to go, 1 ahead");
    expect(line(12, 11, "2026-12-20")).toBe("1 to go");
    expect(line(12, 12, "2026-11-02")).toBe("Reached");
    expect(line(12, 15, "2026-11-02")).toBe("Reached, and 3 more");
    expect(line(12, 0, "2025-12-27")).toBe("From 1 January");
    expect(line(12, 7, "2027-01-02")).toBe("7 of 12");
  });

  test("next year's can be set from the middle of December", () => {
    expect(goalYears("2026-12-14")).toEqual(["2026"]);
    expect(goalYears("2026-12-15")).toEqual(["2026", "2027"]);
    expect(goalYears("2027-01-01")).toEqual(["2027"]);
  });
});

test("badges say the level reached and how far the next one is", () => {
  const badges = badgesOf({ movies: 31, episodes: 10_500, hours: 23.9 });
  expect(badges.find((badge) => badge.family === "movies")).toEqual({
    family: "movies",
    value: 31,
    level: 25,
    rank: 2,
    next: { level: 50, left: 19, share: 0.62 },
  });
  expect(badges.find((badge) => badge.family === "episodes")).toMatchObject({ level: 10_000, next: null });
  expect(badges.find((badge) => badge.family === "hours")).toMatchObject({ level: null, rank: 0, next: { left: 1 } });
  expect(badgeLabel("movies", 1000)).toBe("1,000 movies");
  expect(badgeLabel("tips", 1)).toBe("1 recommendation that landed");
});

describe("reading", () => {
  test("is what changed between two pages of a book being read", () => {
    expect(readSince(book(), book({ pagesRead: 84 }))).toEqual({ pages: 24, percent: 0 });
    expect(readSince(book(), book({ pagesRead: 40 }))).toEqual({ pages: -20, percent: 0 });
    // Finished: the rest of it.
    expect(readSince(book(), book({ shelf: "finished", pagesRead: 400 })).pages).toBe(340);
    // And its Undo.
    expect(readSince(book({ shelf: "finished", pagesRead: 400 }), book()).pages).toBe(-340);
    // Not one picked up at a page, nor another count of a finished one's pages.
    expect(readSince(book({ shelf: "want-to-read", pagesRead: 0 }), book()).pages).toBe(0);
    expect(readSince(book({ shelf: "stopped" }), book({ pagesRead: 90 })).pages).toBe(0);
    const finished = book({ shelf: "finished", pagesRead: 400 });
    expect(readSince(finished, { ...finished, totalPages: 420, pagesRead: 420 }).pages).toBe(0);
  });

  test("by percentage is of its pages, or of the percentage without them", () => {
    const at = (percentRead: number, totalPages: number | null = 400) =>
      book({ percentRead, totalPages, pagesRead: totalPages ? Math.floor((totalPages * percentRead) / 100) : 0 });
    expect(readSince(at(15), at(20))).toEqual({ pages: 20, percent: 0 });
    // Another edition's page count reads nothing.
    expect(readSince(at(15), at(15, 800))).toEqual({ pages: 0, percent: 0 });
    expect(readSince(at(15, null), at(22, null))).toEqual({ pages: 0, percent: 7 });
  });

  test("gone back is taken from the days it was read on, the latest first", () => {
    const days = [
      { date: on(16), pages: 30, percent: 0 },
      { date: on(15), pages: 20, percent: 0 },
      { date: on(14), pages: 10, percent: 0 },
    ];
    expect(giveBack(days, { pages: 45, percent: 0 })).toEqual([
      { date: on(16), pages: 0, percent: 0 },
      { date: on(15), pages: 5, percent: 0 },
    ]);
    expect(giveBack(days, { pages: 0, percent: 0 })).toEqual([]);
    expect(giveBack(days, { pages: 500, percent: 3 })).toHaveLength(3);
  });

  test("has a pace after two days of it, and the day it ends", () => {
    const read = (...days: [number, number][]) => days.map(([day, pages]) => ({ date: on(day), pages, percent: 0 }));
    const at = book({ totalPages: 400, pagesRead: 160 });
    expect(readingPace(at, read([20, 40]), on(20))).toBeNull();
    // 80 pages in 4 days: 240 left are 12 more.
    const pace = readingPace(at, read([17, 40], [20, 40]), on(20))!;
    expect(pace).toEqual({ perDay: 20, finishOn: "2027-01-01" });
    expect(paceLine(at, pace, on(20))).toBe("About 20 pages a day: you’ll finish around 1 January.");
    expect(paceLine(at, { perDay: 300, finishOn: on(21) }, on(20))).toBe(
      "About 300 pages a day: you’ll finish tomorrow.",
    );
    // What was read a month ago says nothing of now.
    expect(readingPace(at, read([1, 40], [2, 40], [20, 40]), on(20))).toBeNull();
    // Years away, on another shelf, or without an end to go to: nothing.
    expect(readingPace(at, read([10, 1], [12, 1]), on(20))).toBeNull();
    expect(readingPace(book({ shelf: "stopped" }), read([19, 40], [20, 40]), on(20))).toBeNull();
    expect(readingPace(book({ totalPages: null }), read([19, 40], [20, 40]), on(20))).toBeNull();
    const byPercent = book({ totalPages: null, percentRead: 50, pagesRead: 0 });
    const percents = [19, 20].map((day) => ({ date: on(day), pages: 0, percent: 5 }));
    expect(paceLine(byPercent, readingPace(byPercent, percents, on(20))!, on(20))).toBe(
      "About 5% a day: you’ll finish around 30 December.",
    );
  });

  test("puts its pages and its finish in the days", () => {
    expect(bookDays(book(), book({ pagesRead: 84 }), on(16))).toEqual([{ date: on(16), pages: 24 }]);
    expect(bookDays(book(), book({ shelf: "finished", pagesRead: 400, finishedOn: on(15) }), on(16))).toEqual([
      { date: on(16), pages: 340 },
      { date: on(15), books: 1 },
    ]);
    const finished = book({ shelf: "finished", pagesRead: 400, finishedOn: on(15) });
    expect(bookDays(finished, { ...finished, finishedOn: on(12) }, on(16))).toEqual([
      { date: on(15), books: -1 },
      { date: on(12), books: 1 },
    ]);
    expect(bookDays(book(), book({ title: "Dune Messiah" }), on(16))).toEqual([]);
    const byPercent = book({ totalPages: null, percentRead: 10, pagesRead: 0 });
    expect(bookDays(byPercent, { ...byPercent, percentRead: 14 }, on(16))).toEqual([{ date: on(16), other: true }]);
  });
});

test("a change that reaches a goal, a streak worth it or a badge says so, once", () => {
  const goals = { "2026": { movies: 3, shows: null, books: null } };
  const before = { days: [...december(14, 15), { date: on(3), movies: 2 }], goals, counts: { movies: 9 } };
  const after = {
    days: addToDays(before.days, [{ date: on(16), movies: 1 }]),
    goals,
    counts: { movies: 10 },
  };
  const reached = milestonesOf(before, after, on(16));
  expect(byImportance(reached)).toEqual([
    { kind: "goal", of: "movies", target: 3, year: "2026" },
    { kind: "streak", days: 3 },
    { kind: "badge", family: "movies", level: 10 },
  ]);
  expect(milestonesOf(after, after, on(16))).toEqual([]);
  // Taken back, nothing is reached.
  expect(milestonesOf(after, before, on(16))).toEqual([]);
  const season: Milestone = { kind: "season", season: 2, title: "Harbor Lights" };
  expect(byImportance([season, ...reached]).at(-1)).toBe(season);
  expect(reached.map((milestone) => Object.values(milestoneText(milestone)).join(": "))).toEqual([
    "Goal reached: 3 movies in 2026",
    "3-day streak: Something watched or read, day after day",
    "New badge: 10 movies",
  ]);
  expect(milestoneText({ kind: "finished", what: "show", title: "Dark", forGood: true })).toEqual({
    title: "Finished for good",
    line: "Dark",
  });
});

test("something finished says which one of the year it is, or how far that takes its goal", () => {
  const day = on(16);
  const days: TrackedDay[] = [
    { date: "2025-12-30", movies: 5 },
    { date: on(3), movies: 11 },
    { date: day, movies: 1 },
  ];
  const goals = { "2026": { movies: 24, shows: null, books: null } };
  const said = (after: Parameters<typeof nthOf>[2], finishedOn: string | null = day) =>
    milestoneText({ kind: "finished", what: "movie", title: "Dune", ...nthOf("movie", finishedOn, after, day) });
  expect(said({ days, goals: {} })).toEqual({
    title: "Movie finished",
    line: "Dune",
    more: "Your 12th movie this year",
  });
  expect(said({ days, goals }).more).toBe("12 of the 24 movies of your goal");
  // Reached, or past it: the goal has been said.
  expect(said({ days: addToDays(days, [{ date: day, movies: 12 }]), goals }).more).toBe("Your 24th movie this year");
  expect(said({ days: [{ date: day, movies: 1 }], goals: {} }).more).toBe("Your first movie this year");
  // Seen some other time, another year, or the days not loaded: only its title.
  expect([said({ days, goals }, null).more, said({ days, goals }, "2025-12-30").more, said(null).more]).toEqual([
    undefined,
    undefined,
    undefined,
  ]);
  expect([1, 2, 3, 4, 11, 12, 21, 22, 103].map(ordinal)).toEqual(
    ["1st", "2nd", "3rd", "4th", "11th", "12th", "21st", "22nd", "103rd"], //
  );
});

test("a recap's period: its name, its days and what it comes to", () => {
  expect(periodName("2026-12")).toBe("December 2026");
  expect(periodName("2026")).toBe("2026");
  expect([lastDayOf("2026-02"), lastDayOf("2028-02"), lastDayOf("2026")]).toEqual([
    "2026-02-28",
    "2028-02-29",
    "2026-12-31",
  ]);
  expect([periodPlus("2026-12", 1), periodPlus("2027-01", -1), periodPlus("2026", -1)]).toEqual([
    "2027-01",
    "2026-12",
    "2025",
  ]);
  const days: TrackedDay[] = [...december(1, 2, 3, 20), { date: on(21), pages: 30, books: 1 }];
  expect(recapTotals({ period: "2026-12", days })).toEqual({
    ...{ episodes: 4, movies: 0, shows: 0, books: 1, pages: 30 },
    ...{ active: 5, streak: 3 },
  });
  expect(mondayOf("2026-12-27")).toBe("2026-12-21");
  expect(mondayOf("2026-12-28")).toBe("2026-12-28");
});
