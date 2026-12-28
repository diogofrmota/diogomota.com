import "server-only";
import { dueTasksFrom } from "./badges";
import { calendarZone, datePlus, isFor, localInstants, localParts, timesThere, type CalendarEvent } from "./calendar";
import { query, transaction } from "./db";
import { byStart } from "./event-repeats";
import { listEvents, listPinned } from "./events";
import { readFitnessToday, type FitnessToday } from "./fitness-home";
import { groupLabel } from "./group-types";
import { readGroupsInTransaction } from "./groups";
import {
  newEpisodes,
  progressChange,
  progressOf,
  titleKey,
  upNext,
  type Episode,
  type LibraryChange,
  type LibraryItem,
  type TitleSummary,
} from "./show-types";
import { doneDays, plannerStreak, plannerStreakLine } from "./planner-progress";
import { readProgress } from "./task-ticks";
import { streakLine, streakOf } from "./tracker-progress";
import { readDays } from "./trackers";

// Today, on home (components/site/HomeToday): what is on, what is due, what to
// watch next and the days in a row in Planner, Trackers and Fitness, a few of each, with
// links to them; and the events they pinned, to count down to. Of every group the user is
// in, as the counts on the apps are (lib/badges.ts), and only what is for them: theirs, the
// whole group's, or nobody's in particular. A part they don't use is null, and doesn't show.

/** One of a group's things: where it is, and which group, for someone in several. */
type InGroup = {
  id: string;
  title: string;
  href: string;
  /** The group's label; null for someone in one group. */
  group: string | null;
  /** It is in a group they don't have open: the link opens it. */
  otherGroup: boolean;
};
export type TodayEvent = InGroup & {
  /** "19:00", "19:00 (14:00 in New York)", "Until 12:00" (it began on another day) or "All day". */
  when: string;
};
export type TodayTask = InGroup & { dueDate: string; list: string };
export type TodayEpisode = Pick<TitleSummary, "title"> & {
  key: string;
  episode: Episode;
  /** Of a show being watched: what ticking the episode off there changes, and what its Undo puts back. */
  tick?: { fields: LibraryChange; back: LibraryChange };
};

/** The days in a row with a task ticked off, or something watched or read, and whether today is one. Null without any. */
export type HomeStreak = { days: number; today: boolean; line: string };

/** An event the user pinned: home counts the days until it (components/site/Countdowns.tsx). */
export type Countdown = InGroup & Pick<CalendarEvent, "startsAt" | "endsAt" | "allDay">;

export type HomeToday = {
  /** The day this is of, in Lisbon: a page kept to open offline may be from before. */
  day: string;
  events: { items: TodayEvent[]; more: number } | null;
  tasks: { items: TodayTask[]; more: number; streak: HomeStreak | null } | null;
  shows: {
    items: TodayEpisode[];
    /** With nothing ready to watch: the first one to air, and the day it does. */
    waiting: (TodayEpisode & { airDate: string }) | null;
    streak: HomeStreak | null;
  } | null;
  fitness: FitnessToday | null;
  /** The pinned events that aren't over, the soonest first. */
  countdowns: Countdown[];
};

const eventsShown = 4;
const tasksShown = 5;
const showsShown = 3;

/** When an event is, seen from `day`, one of its days. */
export function whenOn(event: Pick<CalendarEvent, "startsAt" | "endsAt" | "allDay" | "timeZone">, day: string): string {
  if (event.allDay) return "All day";
  const [start, end] = [localParts(event.startsAt), localParts(event.endsAt)];
  if (start.date === day) {
    const there = timesThere(event);
    return there ? `${start.time} (${there.start.time} in ${there.city})` : start.time;
  }
  return end.date === day && end.time !== "00:00" ? `Until ${end.time}` : "All day";
}

/** A link into Planner: with its group when that isn't the one open (app/calendar/page.tsx opens it). */
const plannerHref = (path: string, panel: string, group: string | null) =>
  `${path}?${new URLSearchParams({ ...(group && { group }), p: panel })}`;

async function readPlanner(userId: string, now: Date) {
  const day = localParts(now).date;
  const [{ rows: use }, { rows: due }, progress, found] = await Promise.all([
    query<{ open: string | null; events: boolean; tasks: boolean }>(
      `SELECT me.space_id AS open,
         EXISTS (SELECT 1 FROM events e JOIN space_members m ON m.space_id = e.space_id WHERE m.user_id = me.id) AS events,
         EXISTS (SELECT 1 FROM tasks t JOIN task_lists l ON l.id = t.list_id
           JOIN space_members m ON m.space_id = l.space_id WHERE m.user_id = me.id) AS tasks
       FROM users me WHERE me.id = $1`,
      [userId],
    ),
    query<{ id: string; title: string; dueDate: string; list: string; groupId: string; total: number }>(
      `SELECT due.*, count(*) OVER ()::int AS total
       FROM users me CROSS JOIN LATERAL (SELECT t.id, t.title, t.due_date::text AS "dueDate", l.name AS list,
           l.space_id AS "groupId", l.position AS "listPosition", t.position
         ${dueTasksFrom("ANY (SELECT space_id FROM space_members WHERE user_id = me.id)")}) due
       WHERE me.id = $1 ORDER BY due."dueDate", due."listPosition", due.position, due.id LIMIT ${tasksShown}`,
      [userId, calendarZone],
    ),
    readProgress(userId, now),
    transaction(async (db) => {
      const groups = await readGroupsInTransaction(db, userId);
      // From now on: what is over today is no longer to come.
      const range = { from: now.toISOString(), to: localInstants(datePlus(day, 1), "00:00")[0] };
      const events: (CalendarEvent & { groupId: string })[] = [];
      const pinned: typeof events = [];
      for (const group of groups) {
        for (const event of await listEvents(db, group, range))
          if (isFor(event, userId)) events.push({ ...event, groupId: group.id });
        for (const event of await listPinned(db, group, userId, range.from))
          pinned.push({ ...event, groupId: group.id });
      }
      return { labels: new Map(groups.map((group) => [group.id, groupLabel(group, userId)])), events, pinned };
    }),
  ]);
  const streak = plannerStreak(doneDays(progress), day);
  const { open = null, ...uses } = use[0] ?? { events: false, tasks: false };
  const place = (path: string, panel: string, groupId: string) => ({
    href: plannerHref(path, panel, groupId === open ? null : groupId),
    group: found.labels.size > 1 ? (found.labels.get(groupId) ?? null) : null,
    otherGroup: groupId !== open,
  });
  const events = found.events.sort(
    (a, b) => Number(b.allDay) - Number(a.allDay) || a.startsAt.localeCompare(b.startsAt) || a.id.localeCompare(b.id),
  );
  return {
    day,
    events: uses.events
      ? {
          items: events.slice(0, eventsShown).map((event) => ({
            id: event.id,
            title: event.title,
            when: whenOn(event, day),
            ...place("/calendar", `event:${event.id}`, event.groupId),
          })),
          more: Math.max(0, events.length - eventsShown),
        }
      : null,
    tasks: uses.tasks
      ? {
          items: due.map(({ id, title, dueDate, list, groupId }) => ({
            id,
            title,
            dueDate,
            list,
            ...place("/tasks", `task:${id}`, groupId),
          })),
          more: (due[0]?.total ?? 0) - due.length,
          streak: streak.days ? { days: streak.days, today: streak.today, line: plannerStreakLine(streak) } : null,
        }
      : null,
    countdowns: found.pinned.sort(byStart).map(({ id, title, startsAt, endsAt, allDay, groupId }) => ({
      id,
      title,
      startsAt,
      endsAt,
      allDay,
      ...place("/calendar", `event:${id}`, groupId),
    })),
  };
}

type WatchedShow = Pick<LibraryItem, "type" | "tmdbId" | "title" | "episodesPerSeason" | "upcoming" | "library">;

/** Its next episode watched, as the tick on its card in the Library does (components/shows/library.tsx). */
function tickOf(show: WatchedShow, episode: Episode): TodayEpisode["tick"] {
  const fields = progressChange(show, episode);
  const { status, currentSeason, currentEpisode } = show.library;
  return { fields, back: { ...(fields.status && { status }), currentSeason, currentEpisode, undo: true } };
}

/** What to watch next of these shows, in their order: only what has aired, or, with nothing ready, the first to air. */
export function episodesToWatch(
  shows: readonly WatchedShow[],
  day: string,
): Omit<NonNullable<HomeToday["shows"]>, "streak"> {
  const items: TodayEpisode[] = [];
  let waiting: (TodayEpisode & { airDate: string }) | null = null;
  for (const show of shows) {
    const named = { key: titleKey(show), title: show.title };
    if (show.library.status === "completed") {
      // Finished, and more came out since.
      const fresh = newEpisodes(show);
      if (fresh) items.push({ ...named, episode: fresh.next });
      continue;
    }
    const next = upNext(show, progressOf(show.library), day);
    if (next?.ready) items.push({ ...named, episode: next.episode, tick: tickOf(show, next.episode) });
    else if (next?.airDate && (!waiting || next.airDate < waiting.airDate))
      waiting = { ...named, episode: next.episode, airDate: next.airDate };
  }
  return { items: items.slice(0, showsShown), waiting: items.length ? null : waiting };
}

/** The TV shows the user is watching, and the ones finished that may have more out, the last watched first. */
async function readShows(userId: string, day: string): Promise<HomeToday["shows"]> {
  const { rows } = await query<WatchedShow>(
    `SELECT s.type, s.tmdb_id AS "tmdbId", s.title, s.episodes_per_season AS "episodesPerSeason",
       s.upcoming_episodes AS upcoming,
       json_build_object('status', us.status, 'currentSeason', us.current_season,
         'currentEpisode', us.current_episode, 'completedEpisodes', us.completed_episodes) AS library
     FROM user_shows us JOIN shows s ON s.id = us.show_id
     WHERE us.user_id = $1 AND s.type = 'tv'
       AND (us.status = 'watching' OR (us.status = 'completed' AND us.completed_episodes IS NOT NULL))
     ORDER BY us.updated_at DESC, us.id LIMIT 100`,
    [userId],
  );
  if (!rows.length) return null;
  const streak = streakOf(await readDays(userId), day);
  return {
    ...episodesToWatch(rows, day),
    streak: streak.days ? { days: streak.days, today: streak.today, line: streakLine(streak) } : null,
  };
}

/** Home's Today, or null when it can't be read: home is the way to the apps, so it opens without it. */
export async function readHomeToday(userId: string, now = new Date()): Promise<HomeToday | null> {
  try {
    const day = localParts(now).date;
    const [planner, shows, fitness] = await Promise.all([
      readPlanner(userId, now),
      readShows(userId, day),
      readFitnessToday(userId, day),
    ]);
    return { ...planner, shows, fitness };
  } catch (error) {
    console.error("Reading home's Today failed", error);
    return null;
  }
}
