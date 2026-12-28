// What Trackers makes of what was watched and read each day (docs/decisions/0046): the
// streak, the goals for the year, the badges, how fast a book is going, and what to
// celebrate. Only worked out here, for the server (lib/trackers.ts) and the browser
// (components/trackers/journal.tsx); a friend never sees any of it.

import { isByPercent, type BookInput } from "./book-types";
import { dateLabel, datePlus } from "./calendar";
import { changeEntry, isBefore, progressOf, type LibraryChange, type LibraryItem, type MediaType } from "./show-types";

/** The things finished that a goal can be for. */
export const goalKinds = ["movies", "shows", "books"] as const;
export type GoalKind = (typeof goalKinds)[number];
export const goalNames: Record<GoalKind, string> = { movies: "Movies", shows: "TV shows", books: "Books" };
/** One and more of each, in a sentence: "1 movie", "12 TV shows". */
export const nounOf: Record<GoalKind, readonly [string, string]> = {
  movies: ["movie", "movies"],
  shows: ["TV show", "TV shows"],
  books: ["book", "books"],
};

/** Which of them a title is. */
export const goalKindOf = (type: MediaType): GoalKind => (type === "movie" ? "movies" : "shows");

/** What a day has counts of. */
const counted = ["episodes", ...goalKinds, "pages"] as const;
type Counted = (typeof counted)[number];

/**
 * What someone watched and read on a day (YYYY-MM-DD, in Lisbon), with only what there
 * was: the episodes ticked off, what was finished, and the pages read. `other`: it counts
 * all the same, with a book without pages to count or something removed since. In a
 * change (addToDays): what it adds, or takes away.
 */
export type TrackedDay = { date: string; other?: true } & Partial<Record<Counted, number>>;

export const dayCounts = (day: TrackedDay) => !!day.other || counted.some((what) => (day[what] ?? 0) > 0);

/** The days with a change's put in, which can be fewer: a day left with nothing is gone. */
export function addToDays(days: readonly TrackedDay[], changes: readonly TrackedDay[]): TrackedDay[] {
  if (!changes.length) return days as TrackedDay[];
  const byDate = new Map(days.map((day) => [day.date, day]));
  for (const change of changes) {
    const day: TrackedDay = { ...byDate.get(change.date), date: change.date };
    if (change.other) day.other = true;
    for (const what of counted) {
      const count = Math.max(0, (day[what] ?? 0) + (change[what] ?? 0));
      if (count) day[what] = count;
      else delete day[what];
    }
    if (dayCounts(day)) byDate.set(day.date, day);
    else byDate.delete(day.date);
  }
  return [...byDate.values()].sort((a, b) => (a.date < b.date ? -1 : 1));
}

/** The same taken away: an Undo's. */
export const takenBack = (changes: readonly TrackedDay[]): TrackedDay[] =>
  changes.map(({ date, ...counts }) => ({
    date,
    ...Object.fromEntries(counted.filter((what) => counts[what]).map((what) => [what, -counts[what]!])),
  }));

/** Something finished on another day than it was: off the one, on the other (null: none). */
const finishMoved = (kind: GoalKind, was: string | null, is: string | null): TrackedDay[] =>
  was === is ? [] : [...(was ? [{ date: was, [kind]: -1 }] : []), ...(is ? [{ date: is, [kind]: 1 }] : [])];

/**
 * What a change to a title of the library does to the days: the episode watched, on the
 * day it says, and its finish. Shown at once with it (components/shows/library.tsx). The
 * days of episodes gone back on are only known to the server, and come with its answer.
 */
export function titleDays(item: LibraryItem, change: LibraryChange): TrackedDay[] {
  const after = changeEntry(item, change);
  const [was, is] = [progressOf(item.library), progressOf(after)];
  const finished = (entry: typeof after) => (entry.status === "completed" ? (entry.finishedOn ?? null) : null);
  return [
    ...(change.watchedOn && is && (!was || isBefore(was, is)) ? [{ date: change.watchedOn, episodes: 1 }] : []),
    ...finishMoved(goalKindOf(item.type), finished(item.library), finished(after)),
  ];
}

/** The Monday of a day's week. */
export const mondayOf = (date: string) => datePlus(date, -((new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7));

/** "12 days", "1 day", "1,240 pages". */
export const count = (number: number, one: string, many = `${one}s`) =>
  `${number.toLocaleString("en-GB")} ${number === 1 ? one : many}`;

// --- The streak ------------------------------------------------------------------

/**
 * How a day went for the streak: `done`, it counts; `off`, a day without anything that the
 * streak goes on over; `missed`, one it doesn't; `today`, not over and nothing yet; `ahead`.
 */
export type StreakDay = { date: string; state: "done" | "off" | "missed" | "today" | "ahead" };

export type Streak = {
  /** The days that count, one after another but for a day off in each week. */
  days: number;
  /** The first of them. */
  since: string | null;
  /** The most there have been, the ones now included. */
  best: number;
  /** Today counts already. */
  today: boolean;
  /** The day off of this week, once it is taken. */
  dayOff: string | null;
  /** Without anything today, it ends with the day: this week's day off is taken. */
  endsToday: boolean;
};

/**
 * The streak on a day: the days with something watched or read, one after another, where
 * each week (Monday to Sunday) can have one without. Only the days that count are counted.
 * Today is never one without: it isn't over.
 */
export function streakOf(days: readonly TrackedDay[], today: string): Streak {
  const dates = days
    .filter((day) => dayCounts(day) && day.date <= today)
    .map((day) => day.date)
    .sort();
  // The days of the streak so far, and the last day off in it.
  let run: string[] = [];
  let off = "";
  let best = 0;
  /** The days without anything from the run's last to `until`. The second in a week: it goes on only from the first. */
  const without = (until: string) => {
    const last = run.at(-1);
    if (!last) return;
    // Three in a row always have two in one week.
    if (datePlus(last, 3) < until) {
      run = [];
      off = "";
      return;
    }
    for (let day = datePlus(last, 1); day < until; day = datePlus(day, 1)) {
      if (off && mondayOf(off) === mondayOf(day)) run = run.filter((date) => date > off);
      off = day;
    }
  };
  for (const date of dates) {
    without(date);
    run.push(date);
    best = Math.max(best, run.length);
  }
  without(today);

  const countsToday = run.at(-1) === today;
  const dayOff = run.length && off > run[0] && off >= mondayOf(today) ? off : null;
  return {
    days: run.length,
    since: run[0] ?? null,
    best,
    today: countsToday,
    dayOff,
    endsToday: !!dayOff && !countsToday,
  };
}

/** Some days from one on, each with how it went for the streak as it is on `today`. */
export function streakDays(
  days: readonly TrackedDay[],
  { since }: Streak,
  today: string,
  from: string,
  length: number,
): StreakDay[] {
  const done = new Set(days.filter(dayCounts).map((day) => day.date));
  return Array.from({ length }, (_, i) => {
    const date = datePlus(from, i);
    if (done.has(date) && date <= today) return { date, state: "done" };
    if (date >= today) return { date, state: date === today ? "today" : "ahead" };
    return { date, state: since && date > since ? "off" : "missed" };
  });
}

/** What was watched and read on a day, in words: "2 episodes, 1 movie and 34 pages". */
export function dayText(day: TrackedDay): string {
  const { episodes = 0, movies = 0, shows = 0, books = 0, pages = 0 } = day;
  const parts = [
    episodes && count(episodes, "episode"),
    movies && count(movies, "movie"),
    shows && `${count(shows, "TV show")} finished`,
    pages && count(pages, "page"),
    books && `${count(books, "book")} finished`,
  ].filter((part) => part !== 0);
  return parts.length ? new Intl.ListFormat("en-GB").format(parts) : "Something watched or read";
}

/** The streak in a sentence: how it stands today, and what keeps it going. */
export function streakLine({ days, best, today, endsToday }: Streak): string {
  if (!days) {
    if (!best) return "Watch an episode or read a few pages, and your streak starts.";
    return `Watch or read something and a new one starts. Your best is ${count(best, "day")}.`;
  }
  if (today) return days === best && days > 2 ? "Today counts. It’s your best one yet." : "Today counts.";
  if (endsToday) return "Watch or read something today to keep it.";
  return "Nothing yet today. One day off a week doesn’t end it.";
}

/** The lengths of a streak worth celebrating. */
export const streakMarks = [3, 7, 14, 30, 60, 100, 200, 365, 500, 730, 1000] as const;
/** The next one, and how many more days it takes; null past the last. */
export function nextMark(days: number): { mark: number; left: number } | null {
  const mark = streakMarks.find((mark) => mark > days);
  return mark ? { mark, left: mark - days } : null;
}

// --- Goals for the year -----------------------------------------------------------

/** How many of each to finish in a year; null: no goal for those. */
export type YearGoals = Record<GoalKind, number | null>;
/** Each year's, by its number: { "2027": … }. */
export type Goals = Record<string, YearGoals>;
export const noGoals: YearGoals = { movies: null, shows: null, books: null };
/** The most a goal can be. */
export const goalMax = 999;

/** What was finished in a year ("2026") or a month ("2026-12"). */
export function finishedIn(days: readonly TrackedDay[], period: string): Record<GoalKind, number> {
  const totals = { movies: 0, shows: 0, books: 0 };
  for (const day of days)
    if (day.date.startsWith(`${period}-`)) for (const kind of goalKinds) totals[kind] += day[kind] ?? 0;
  return totals;
}

const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

export type GoalProgress = {
  done: number;
  target: number;
  left: number;
  /** 0 to 1. */
  share: number;
  /** How many more are done than an even pace would have by today; never less than none. */
  ahead: number;
  /** In words, without a word of blame. */
  line: string;
};

/** How far along a year's goal is on a day. */
export function goalProgress(target: number, done: number, year: string, today: string): GoalProgress {
  const [first, last] = [`${year}-01-01`, `${year}-12-31`];
  const left = Math.max(0, target - done);
  const whole = daysBetween(first, last) + 1;
  const gone = Math.min(whole, Math.max(0, daysBetween(first, today) + 1));
  const ahead = Math.max(0, Math.floor(done - (target * gone) / whole));
  const progress = { done, target, left, share: Math.min(1, done / target), ahead };
  const says = (line: string) => ({ ...progress, line });
  if (!left) return says(done > target ? `Reached, and ${count(done - target, "more", "more")}` : "Reached");
  if (today < first) return says("From 1 January");
  // The year is over: what was done is what counts.
  if (today > last) return says(`${done} of ${target}`);
  if (ahead) return says(`${left} to go, ${ahead} ahead`);
  const every = Math.floor((whole - gone + 1) / left);
  if (every < 2) return says(`${left} to go`);
  const often = every < 14 ? `${every} days` : every < 60 ? `${Math.floor(every / 7)} weeks` : null;
  return says(often && left > 1 ? `${left} to go: one every ${often}` : `${left} to go`);
}

/** What a goal for a whole year comes to: "About 2 a month". */
export function goalPace(target: number): string {
  if (target >= 52) return `About ${Math.round(target / 52)} a week`;
  if (target >= 12) return `About ${Math.round(target / 12)} a month`;
  const months = Math.round(12 / target);
  return months > 11 ? "One in the year" : `About one every ${count(months, "month")}`;
}

/**
 * The years whose goals can be set on a day: this one, and from the middle of December the
 * next, which is the time to think of it. The one to show first is the next once it is there
 * and this year has no goals.
 */
export function goalYears(today: string): string[] {
  const year = today.slice(0, 4);
  return today >= `${year}-12-15` ? [year, String(Number(year) + 1)] : [year];
}

// --- Badges ------------------------------------------------------------------------

const badgeFamilies = {
  movies: { levels: [10, 25, 50, 100, 250, 500, 1000], one: "movie", many: "movies" },
  shows: { levels: [5, 10, 25, 50, 100, 250], one: "TV show", many: "TV shows" },
  episodes: { levels: [50, 100, 250, 500, 1000, 2500, 5000, 10_000], one: "episode", many: "episodes" },
  hours: { levels: [24, 100, 250, 500, 1000, 2500, 5000], one: "hour watched", many: "hours watched" },
  books: { levels: [5, 10, 25, 50, 100, 250], one: "book", many: "books" },
  pages: { levels: [1000, 2500, 5000, 10_000, 25_000, 50_000, 100_000], one: "page", many: "pages" },
  streak: { levels: [7, 14, 30, 60, 100, 200, 365], one: "day in a row", many: "days in a row" },
  /** Of titles and books, to friends who went on to finish them. */
  tips: {
    levels: [1, 3, 5, 10, 25, 50],
    one: "recommendation that landed",
    many: "recommendations that landed",
  },
} as const;
export type BadgeFamily = keyof typeof badgeFamilies;
export const badgeNames = Object.keys(badgeFamilies) as BadgeFamily[];
/** What each has so far. */
export type BadgeCounts = Record<BadgeFamily, number>;

export type Badge = {
  family: BadgeFamily;
  /** What there is so far. */
  value: number;
  /** The highest level reached, and which one it is (from 1); null and 0 before the first. */
  level: number | null;
  rank: number;
  /** The next one, how many more it takes, and how far along that is, 0 to 1; null once all are reached. */
  next: { level: number; left: number; share: number } | null;
};

/** "25 movies", "7 days in a row". */
export const badgeLabel = (family: BadgeFamily, level: number) =>
  count(level, badgeFamilies[family].one, badgeFamilies[family].many);

/** Every badge as it stands: the level reached, and the next. */
export function badgesOf(counts: Partial<BadgeCounts>): Badge[] {
  return badgeNames.map((family) => {
    const { levels } = badgeFamilies[family];
    const value = Math.floor(counts[family] ?? 0);
    const rank = levels.filter((level) => level <= value).length;
    const next = levels[rank];
    return {
      family,
      value,
      level: levels[rank - 1] ?? null,
      rank,
      next: next === undefined ? null : { level: next, left: next - value, share: value / next },
    };
  });
}

// --- Reading -----------------------------------------------------------------------

/** How much of a book was read on a day. `percent`, of one followed by percentage without a page count. */
export type ReadingDay = { date: string; pages: number; percent: number };

type BookAt = Pick<BookInput, "totalPages" | "pagesRead" | "shelf"> & Partial<Pick<BookInput, "percentRead">>;

/**
 * What was read between a book as it was and as it is now: less than nothing when it went
 * back. Only of one that was being read: another shelf, or its first page set, says where it
 * is, not that it was read today. One followed by percentage is read when that changes, as
 * another page count doesn't read it.
 */
export function readSince(before: BookAt, after: BookAt): Pick<ReadingDay, "pages" | "percent"> {
  const none = { pages: 0, percent: 0 };
  // Finished and moved back (its Undo): what finishing it read goes again.
  if (before.shelf !== "currently-reading" && before.shelf !== "finished") return none;
  if (before.shelf === "finished" && after.shelf === "finished") return none;
  if (isByPercent(before) && isByPercent(after)) {
    const percent = after.percentRead! - before.percentRead!;
    const total = after.totalPages;
    if (total === null) return { pages: 0, percent };
    return {
      pages: Math.floor((total * after.percentRead!) / 100) - Math.floor((total * before.percentRead!) / 100),
      percent: 0,
    };
  }
  return { pages: after.pagesRead - before.pagesRead, percent: 0 };
}

/** The days (the latest first) that give back what was gone back, each with what it is left with. */
export function giveBack(days: readonly ReadingDay[], back: { pages: number; percent: number }): ReadingDay[] {
  let { pages, percent } = back;
  const changed: ReadingDay[] = [];
  for (const day of days) {
    if (pages <= 0 && percent <= 0) break;
    const [fewer, less] = [Math.min(day.pages, Math.max(0, pages)), Math.min(day.percent, Math.max(0, percent))];
    if (!fewer && !less) continue;
    changed.push({ date: day.date, pages: day.pages - fewer, percent: day.percent - less });
    pages -= fewer;
    percent -= less;
  }
  return changed;
}

/** How far back the pace looks. */
export const paceDays = 14;

/** How fast a book is going, and the day it is finished if it goes on so; null without enough to go by. */
export function readingPace(
  book: BookAt,
  days: readonly ReadingDay[],
  today: string,
): { perDay: number; finishOn: string } | null {
  if (book.shelf !== "currently-reading") return null;
  const byPages = book.totalPages !== null;
  if (!byPages && !isByPercent(book)) return null;
  const read = (day: ReadingDay) => (byPages ? day.pages : day.percent);
  const lately = days.filter((day) => day.date > datePlus(today, -paceDays) && day.date <= today && read(day) > 0);
  // One evening isn't a pace yet.
  if (lately.length < 2) return null;
  const first = lately.map((day) => day.date).sort()[0];
  const perDay = lately.reduce((sum, day) => sum + read(day), 0) / (daysBetween(first, today) + 1);
  const left = byPages ? book.totalPages! - book.pagesRead : 100 - book.percentRead!;
  const daysLeft = Math.ceil(left / perDay);
  // Further than that nobody is asking.
  if (left <= 0 || daysLeft > 365) return null;
  return { perDay, finishOn: datePlus(today, daysLeft) };
}

/** "About 24 pages a day: you’ll finish around 12 January." */
export function paceLine(book: BookAt, pace: { perDay: number; finishOn: string }, today: string): string {
  const perDay = Math.max(1, Math.round(pace.perDay));
  const what = book.totalPages !== null ? count(perDay, "page") : `${perDay}%`;
  const on =
    pace.finishOn <= datePlus(today, 1)
      ? "tomorrow"
      : `around ${dateLabel(pace.finishOn, { day: "numeric", month: "long" })}`;
  return `About ${what} a day: you’ll finish ${on}.`;
}

/**
 * What a change to a book does to the days: its pages, on `day`; and its finish, on the
 * day that says. Shown at once with it (components/books/books-data.tsx); the server's
 * own (lib/trackers.ts, logReading) takes what was gone back from the days it was read on.
 */
export function bookDays(before: BookInput, after: BookInput, day: string): TrackedDay[] {
  const { pages, percent } = readSince(before, after);
  const changes: TrackedDay[] = [];
  if (pages) changes.push({ date: day, pages });
  else if (percent > 0) changes.push({ date: day, other: true });
  const [was, is] = [before, after].map((book) => (book.shelf === "finished" ? book.finishedOn : null));
  return [...changes, ...finishMoved("books", was, is)];
}

// --- What someone has in all, and what to celebrate ---------------------------------

/** GET /api/trackers: what the user watched and read each day, and what they aim for. */
export type Journal = {
  /** Every day that counts, the first first. */
  days: TrackedDay[];
  goals: Goals;
  /** Of each book being read, what was read of it lately (paceDays), by its id. */
  reading: Record<string, ReadingDay[]>;
  /** How many recommendations friends went on to finish. */
  tips: number;
};
export const emptyJournal: Journal = { days: [], goals: {}, reading: {}, tips: 0 };

/** Something worth a moment. The kinds are in the order of what is said first. */
export type Milestone =
  | { kind: "goal"; of: GoalKind; target: number; year: string }
  | { kind: "streak"; days: number }
  | { kind: "badge"; family: BadgeFamily; level: number }
  /** A TV show or a book finished; `forGood`: a show that has ended. */
  | { kind: "finished"; what: "show" | "book"; title: string; forGood?: boolean }
  | { kind: "season"; season: number; title: string };

const order: readonly Milestone["kind"][] = ["goal", "streak", "badge", "finished", "season"];

type Standing = { days: readonly TrackedDay[]; goals: Goals; counts: Partial<BadgeCounts> };

/** What a change reached: goals, streak marks and badges, from how things stood before it and after. */
export function milestonesOf(before: Standing, after: Standing, today: string): Milestone[] {
  const reached: Milestone[] = [];
  const year = today.slice(0, 4);
  const [had, has] = [finishedIn(before.days, year), finishedIn(after.days, year)];
  for (const kind of goalKinds) {
    const target = after.goals[year]?.[kind];
    if (target && had[kind] < target && has[kind] >= target) reached.push({ kind: "goal", of: kind, target, year });
  }
  const [was, is] = [streakOf(before.days, today), streakOf(after.days, today)];
  const mark = streakMarks.findLast((days) => was.days < days && is.days >= days);
  if (mark) reached.push({ kind: "streak", days: mark });
  for (const family of badgeNames) {
    // The streak's own is said as a streak.
    if (family === "streak") continue;
    const [from, to] = [before.counts[family] ?? 0, after.counts[family] ?? 0];
    const level = badgeFamilies[family].levels.findLast((level) => from < level && to >= level);
    if (level) reached.push({ kind: "badge", family, level });
  }
  return reached;
}

/** In the order they are said, the biggest first. */
export const byImportance = (milestones: readonly Milestone[]) =>
  [...milestones].sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind));

/** A milestone in words: what it is, and a line to go with it. */
export function milestoneText(milestone: Milestone): { title: string; line: string } {
  switch (milestone.kind) {
    case "goal":
      return {
        title: "Goal reached",
        line: `${count(milestone.target, nounOf[milestone.of][0], nounOf[milestone.of][1])} in ${milestone.year}`,
      };
    case "streak":
      return { title: `${milestone.days}-day streak`, line: "Something watched or read, day after day" };
    case "badge":
      return { title: "New badge", line: badgeLabel(milestone.family, milestone.level) };
    case "finished":
      return {
        title: milestone.what === "book" ? "Book finished" : milestone.forGood ? "Finished for good" : "Show finished",
        line: milestone.title,
      };
    case "season":
      return { title: `Season ${milestone.season} finished`, line: milestone.title };
  }
}

// --- Recaps ------------------------------------------------------------------------

export type RecapTitle = {
  type: "movie" | "tv";
  tmdbId: number;
  title: string;
  posterPath: string | null;
  /** The user's own: a favourite, or a thumb up. */
  liked: boolean;
};
export type RecapBook = { id: string; title: string; author: string; coverId: number | null; liked: boolean };

/** GET /api/trackers/recap: a year or a month of watching and reading. */
export type Recap = {
  /** "2026" or "2026-12". */
  period: string;
  /** Its days that count. */
  days: TrackedDay[];
  /** What was finished in it, the last first. */
  titles: RecapTitle[];
  books: RecapBook[];
  /** The minutes of the episodes ticked off in it and the movies finished. */
  minutes: number;
  /** The genres of what was watched, the most frequent first. */
  genres: string[];
  /** The show most episodes were ticked off of. */
  mostWatched: { title: string; episodes: number } | null;
};

/** "December 2026", "2026". */
export const periodName = (period: string) =>
  period.length === 4 ? period : dateLabel(`${period}-01`, { month: "long", year: "numeric" });

/** The last day of a year or a month. */
export function lastDayOf(period: string): string {
  if (period.length === 4) return `${period}-12-31`;
  const [year, month] = period.split("-").map(Number);
  return new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
}

/** The month or the year before (-1) or after (1). */
export function periodPlus(period: string, by: number): string {
  if (period.length === 4) return String(Number(period) + by);
  const [year, month] = period.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1 + by, 1)).toISOString().slice(0, 7);
}

/** What a period comes to. */
export function recapTotals({ days, period }: Pick<Recap, "days" | "period">) {
  const totals = { episodes: 0, movies: 0, shows: 0, books: 0, pages: 0 };
  for (const day of days) for (const what of counted) totals[what] += day[what] ?? 0;
  return { ...totals, active: days.length, streak: streakOf(days, lastDayOf(period)).best };
}
