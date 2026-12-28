// The activity feeds (lib/activity.ts), for the server and the browser.

import type { Named } from "./names";
import type { TitleSummary } from "./show-types";

/** What happened (019_activity.sql, activity.kind), with what `data` holds for it. */
export type ActivityData = {
  // Planner, seen by the group's members.
  joined: Record<string, never>;
  left: Record<string, never>;
  // `dates`, of a repeating event: all of them, or that one and the ones after it. Without it, only that one.
  "event-added": { title: string; startsAt: string; allDay: boolean; dates?: "all" };
  /** `was`: when it was before, for one that was moved. */
  "event-changed": {
    title: string;
    startsAt: string;
    allDay: boolean;
    was?: { startsAt: string; allDay: boolean };
    dates?: "following" | "all";
  };
  /** When it was (not on ones from before that was kept). */
  "event-deleted": { title: string; startsAt?: string; allDay?: boolean; dates?: "following" | "all" };
  "list-added": { name: string };
  "list-renamed": { name: string; was: string };
  "list-deleted": { name: string; tasks: number };
  "task-added": { title: string; list: string };
  /** `due`, when its due date changed: the new one, or null for none any more. */
  "task-changed": { title: string; list: string; due?: string | null };
  /** To another list. */
  "task-moved": { title: string; list: string };
  "task-done": { title: string; list: string };
  "task-deleted": { title: string; list: string };
  /** Done ones (Clear done). */
  "tasks-cleared": { count: number };
  "recipe-added": { title: string };
  "recipe-changed": { title: string };
  "recipe-deleted": { title: string };
  /** Out of the bin. */
  "recipe-restored": { title: string };
  // Books, seen by accepted friends in Social.
  /** `catalogId`: Open Library's, whose page can be opened (not a book added by hand). `coverId`: its cover there. */
  "book-planned": { title: string; catalogId?: string; coverId?: number };
  "book-reading": { title: string; catalogId?: string; coverId?: number };
  "book-finished": { title: string; catalogId?: string; coverId?: number };
  /** Only its recipient sees it (lib/recommendations.ts), as with a title's. */
  "book-recommended": { title: string; catalogId: string; coverId?: number; note?: string };
  // Shows, seen by the user's friends.
  watching: Record<string, never>;
  planned: Record<string, never>;
  completed: Record<string, never>;
  favourite: Record<string, never>;
  recommended: { note?: string };
  // A cheer for something finished: only whoever finished it sees it (lib/cheers.ts).
  cheered: Record<string, never>;
  "book-cheered": { title: string; catalogId?: string; coverId?: number };
};
export type ActivityKind = keyof ActivityData;

export type ActivityItem = {
  [Kind in ActivityKind]: {
    id: string;
    kind: Kind;
    data: ActivityData[Kind];
    createdAt: string;
    /** Who did it. */
    person: Named & { id: string; avatarUrl: string | null };
    /** Shows: the title it is about. */
    title: TitleSummary | null;
  };
}[ActivityKind];

/** A line of someone's own feed in Trackers: what their friends did, and did for them. */
export type SocialItem = ActivityItem & {
  /** Since they last looked. */
  isNew?: boolean;
  /** Of something a friend finished: whether they cheered it. Missing for what can't be. */
  cheered?: boolean | null;
  /** They recommended it to that friend, before. */
  yours?: boolean;
};

/**
 * What a line of a group's feed is about, while it is there to open: an event (`day`:
 * which date of a repeating one), a task or a recipe; for a line about a list, the list.
 */
export type About = { app: "calendar" | "tasks" | "recipes"; id: string; day?: string };
/** A line of a group's feed. */
export type GroupItem = ActivityItem & { about?: About };

/** The kinds that a run of is told as one line: "added 9 tasks to Home and Groceries". */
const groupable = new Set<ActivityItem["kind"]>([
  "event-added",
  "event-changed",
  "event-deleted",
  "list-added",
  "task-added",
  "task-changed",
  "task-moved",
  "task-done",
  "task-deleted",
  "recipe-added",
  "recipe-changed",
  "recipe-deleted",
  "recipe-restored",
]);

/**
 * What friends do in Trackers. Someone adding a shelf goes back and forth between
 * these, so a run of one kind goes on past their others, and past other people's.
 */
const trackerKinds = new Set<ActivityItem["kind"]>([
  "watching",
  "planned",
  "completed",
  "favourite",
  "book-planned",
  "book-reading",
  "book-finished",
  "cheered",
  "book-cheered",
]);

/** Items further apart than this aren't one run, even one after another. */
const runSpan = 60 * 60_000;
/** What they recommended to whoever it is about is a line of its own, which says so. */
const yours = (item: SocialItem) => !!item.yours;

/**
 * The feed's lines: an item, or a run of items of one kind by one person one
 * after another (within the hour), which reads as one line rather than nine. In
 * Trackers, whatever came between them.
 */
export function groupActivity<Item extends ActivityItem>(items: Item[]): Item[][] {
  const lines: Item[][] = [];
  for (const item of items) {
    const run = trackerKinds.has(item.kind)
      ? lines.findLast(
          (line) =>
            line[0].kind === item.kind && line[0].person.id === item.person.id && yours(line[0]) === yours(item),
        )
      : lines.at(-1);
    const last = run?.at(-1);
    if (
      run &&
      last &&
      (groupable.has(item.kind) || trackerKinds.has(item.kind)) &&
      item.kind === last.kind &&
      item.person.id === last.person.id &&
      Date.parse(run[0].createdAt) - Date.parse(item.createdAt) <= runSpan
    ) {
      run.push(item);
    } else {
      lines.push([item]);
    }
  }
  return lines;
}
