// What happened in a group, in words: for its activity feed
// (components/common/ActivityFeed) and for the notifications sent to the
// others' devices (lib/reminders.ts).

import type { ActivityItem } from "./activity-types";
import { calendarZone, dateLabel, localParts } from "./calendar";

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
