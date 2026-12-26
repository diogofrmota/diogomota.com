// What happened in a group, in words: in one sentence for the notifications sent to
// the others' devices (lib/reminders.ts), and in two lines for its feeds
// (components/planner/ChangeRow).

import type { ActivityItem } from "./activity-types";
import { calendarZone, dateLabel, datePlus, localParts } from "./calendar";

const dayFormat = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: calendarZone });
const list = new Intl.ListFormat("en-GB", { type: "conjunction" });

type When = { startsAt: string; allDay: boolean };

/** When an event is, for one that was moved: "Sat 13 Dec, 20:00", or only the day when it has no time. */
function moment({ startsAt, allDay }: When): string {
  const { date, time } = localParts(startsAt);
  const day = dateLabel(date, { weekday: "short", day: "numeric", month: "short" });
  return allDay ? day : `${day}, ${time}`;
}
/** Where an event went: only the time when it stays on its day. */
function movedTo(now: When, was: When): string {
  const [to, from] = [localParts(now.startsAt), localParts(was.startsAt)];
  if (to.date === from.date && !now.allDay && !was.allDay) return `from ${from.time} to ${to.time}`;
  return `from ${moment(was)} to ${moment(now)}`;
}

const whichDates = { all: ", every time it repeats", following: ", and every time after it" };

/** What someone did, after their name: "moved Dinner from Fri 12 Dec, 20:00 to Sat 13 Dec, 20:00". "" for what isn't a group's. */
export function groupSentence(item: ActivityItem): string {
  switch (item.kind) {
    case "joined":
      return "joined the group";
    case "left":
      return "left the group";
    case "event-added":
      return `added ${item.data.title} ${item.data.dates ? "repeating from" : "on"} ${dayFormat.format(new Date(item.data.startsAt))}`;
    case "event-changed":
      return `${
        item.data.was ? `moved ${item.data.title} ${movedTo(item.data, item.data.was)}` : `changed ${item.data.title}`
      }${item.data.dates ? whichDates[item.data.dates] : ""}`;
    case "event-deleted":
      if (item.data.dates === "all") return `deleted ${item.data.title}, every time it repeats`;
      if (item.data.dates && item.data.startsAt)
        return `deleted ${item.data.title} from ${dayFormat.format(new Date(item.data.startsAt))} on`;
      return `deleted ${item.data.title}${
        item.data.startsAt ? `, which was on ${dayFormat.format(new Date(item.data.startsAt))}` : ""
      }`;
    case "list-added":
      return `made the list ${item.data.name}`;
    case "list-renamed":
      return `renamed the list ${item.data.was} to ${item.data.name}`;
    case "list-deleted":
      return `deleted the list ${item.data.name}${
        item.data.tasks ? `, with ${item.data.tasks} ${item.data.tasks === 1 ? "task" : "tasks"}` : ""
      }`;
    case "task-added":
      return `added ${item.data.title} to ${item.data.list}`;
    case "task-changed":
      if (item.data.due === undefined) return `changed ${item.data.title}`;
      return item.data.due
        ? `moved ${item.data.title} to ${dateLabel(item.data.due, { weekday: "short", day: "numeric", month: "short" })}`
        : `took the due date off ${item.data.title}`;
    case "task-moved":
      return `moved ${item.data.title} to ${item.data.list}`;
    case "task-done":
      return `ticked off ${item.data.title}`;
    case "task-deleted":
      return `deleted ${item.data.title} from ${item.data.list}`;
    case "tasks-cleared":
      return `cleared ${item.data.count} done ${item.data.count === 1 ? "task" : "tasks"}`;
    case "recipe-added":
      return `added the recipe ${item.data.title}`;
    case "recipe-changed":
      return `changed the recipe ${item.data.title}`;
    case "recipe-deleted":
      return `deleted the recipe ${item.data.title}`;
    case "recipe-restored":
      return `took the recipe ${item.data.title} out of the bin`;
    default:
      return "";
  }
}

/** A run of one kind by one person (groupActivity), as one line: "added 9 tasks to Home and Groceries". */
export function runSentence(run: readonly ActivityItem[]): string {
  const n = run.length;
  const names = (values: string[]) => list.format([...new Set(values)]);
  switch (run[0].kind) {
    case "event-added":
      return `added ${n} events`;
    case "event-changed":
      return `changed ${n} events`;
    case "event-deleted":
      return `deleted ${n} events: ${names(run.map((item) => (item.kind === "event-deleted" ? item.data.title : "")))}`;
    case "list-added":
      return `made the lists ${names(run.map((item) => (item.kind === "list-added" ? item.data.name : "")))}`;
    case "task-added":
      return `added ${n} tasks to ${names(run.map((item) => (item.kind === "task-added" ? item.data.list : "")))}`;
    case "task-changed":
      return `changed ${n} tasks`;
    case "task-moved":
      return `moved ${n} tasks to ${names(run.map((item) => (item.kind === "task-moved" ? item.data.list : "")))}`;
    case "task-done":
      return `ticked off ${n} tasks`;
    case "task-deleted":
      return `deleted ${n} tasks: ${names(run.map((item) => (item.kind === "task-deleted" ? item.data.title : "")))}`;
    case "recipe-added":
      return `added ${n} recipes`;
    case "recipe-changed":
      return `changed ${n} recipes`;
    case "recipe-deleted":
      return `deleted ${n} recipes: ${names(run.map((item) => (item.kind === "recipe-deleted" ? item.data.title : "")))}`;
    case "recipe-restored":
      return `took ${n} recipes out of the bin`;
    default:
      return "";
  }
}

// --- In two lines -----------------------------------------------------------------

/** "15 Jan (Fri)", as Planner writes its days; with the year when it isn't `today`'s. */
function dayText(date: string, today: string): string {
  const year = date.slice(0, 4) === today.slice(0, 4) ? {} : ({ year: "numeric" } as const);
  return `${dateLabel(date, { day: "numeric", month: "short", ...year })} (${dateLabel(date, { weekday: "short" })})`;
}
function whenText({ startsAt, allDay }: When, today: string): string {
  const { date, time } = localParts(startsAt);
  return allDay ? dayText(date, today) : `${dayText(date, today)}, ${time}`;
}

const everyDate = { all: "every time it repeats", following: "and every time after it" };
const listed = (...parts: (string | false | undefined)[]) => parts.filter(Boolean).join(", ");

/**
 * What someone did, after their name, and under it the rest: "moved Dinner", "20:00 to
 * 21:00". `name` is what it was done to, for a line that is one of a run of the same.
 */
export type ChangeWords = { did: string; detail: string; name: string };
export function changeWords(item: ActivityItem, today: string): ChangeWords {
  const words = (did: string, name = "", detail = ""): ChangeWords => ({
    did: name ? `${did} ${name}` : did,
    detail,
    name,
  });
  switch (item.kind) {
    case "event-added": {
      const when = whenText(item.data, today);
      return words("added", item.data.title, item.data.dates ? `Repeats from ${when}` : when);
    }
    case "event-changed": {
      const { title, was, dates } = item.data;
      const after = dates && everyDate[dates];
      if (!was) return words("changed", title, listed(whenText(item.data, today), after));
      const [to, from] = [localParts(item.data.startsAt), localParts(was.startsAt)];
      // On the same day, only the time says something.
      const moved =
        to.date === from.date && !item.data.allDay && !was.allDay
          ? `${dayText(to.date, today)}, ${from.time} to ${to.time}`
          : `${whenText(was, today)} to ${whenText(item.data, today)}`;
      return words("moved", title, listed(moved, after));
    }
    case "event-deleted": {
      const { title, startsAt, allDay = false, dates } = item.data;
      if (dates === "all") return words("deleted", title, "Every time it repeats");
      const when = startsAt && whenText({ startsAt, allDay }, today);
      return words("deleted", title, when && (dates ? `From ${when} on` : `Was on ${when}`));
    }
    case "list-added":
      return words("made the list", item.data.name);
    case "list-renamed":
      return words("renamed a list", item.data.name, `It was ${item.data.was}`);
    case "list-deleted": {
      const { tasks } = item.data;
      return words("deleted the list", item.data.name, tasks ? `With ${tasks} ${tasks === 1 ? "task" : "tasks"}` : "");
    }
    case "task-changed":
      if (item.data.due === undefined) return words("changed", item.data.title, item.data.list);
      return item.data.due
        ? words("moved", item.data.title, listed(`To ${dayText(item.data.due, today)}`, item.data.list))
        : words("took the date off", item.data.title, item.data.list);
    case "task-added":
      return words("added", item.data.title, item.data.list);
    case "task-moved":
      return words("moved", item.data.title, `To ${item.data.list}`);
    case "task-done":
      return words("ticked off", item.data.title, item.data.list);
    case "task-deleted":
      return words("deleted", item.data.title, item.data.list);
    case "recipe-added":
      return words("added the recipe", item.data.title);
    case "recipe-changed":
      return words("changed the recipe", item.data.title);
    case "recipe-deleted":
      return words("deleted the recipe", item.data.title);
    case "recipe-restored":
      return words("restored the recipe", item.data.title, "From the bin");
    default:
      return words(groupSentence(item));
  }
}

const runNouns: Partial<Record<ActivityItem["kind"], string>> = {
  "event-added": "added # events",
  "event-changed": "changed # events",
  "event-deleted": "deleted # events",
  "list-added": "made # lists",
  "task-added": "added # tasks",
  "task-changed": "changed # tasks",
  "task-moved": "moved # tasks",
  "task-done": "ticked off # tasks",
  "task-deleted": "deleted # tasks",
  "recipe-added": "added # recipes",
  "recipe-changed": "changed # recipes",
  "recipe-deleted": "deleted # recipes",
  "recipe-restored": "restored # recipes",
};
/** A run of one kind (groupActivity) in two lines: "added 13 events", "Dinner, Cinema and 11 more". */
export function runWords(run: readonly ActivityItem[], today: string): ChangeWords {
  if (run.length === 1) return changeWords(run[0], today);
  const words = run.map((item) => changeWords(item, today));
  const names = [...new Set(words.map(({ name }) => name))];
  // The same thing again and again (an event moved about): what it came to.
  if (names.length === 1) return { ...words[0], detail: `${run.length} times`, name: "" };
  // Of the lines, as the count is: two events of the same name are two.
  const more = run.length - 2;
  return {
    did: (runNouns[run[0].kind] ?? "changed # things").replace("#", String(run.length)),
    detail: more > 0 ? `${names[0]}, ${names[1]} and ${more} more` : list.format(names),
    name: "",
  };
}

/** The heading of the day of a line: "Today", "Yesterday", "21 Dec (Mon)". */
export function dayHeading(instant: string, today: string): string {
  const { date } = localParts(instant);
  if (date >= today) return "Today";
  return date === datePlus(today, -1) ? "Yesterday" : dayText(date, today);
}
