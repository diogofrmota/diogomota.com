"use client";
import { useMutationState, type QueryClient, type QueryKey } from "@tanstack/react-query";
import { useCallback } from "react";
import { defineChanges, setupChanges, unlessGone, useChanges } from "@/components/common/changes";
import { apiRequest } from "@/lib/api-request";
import {
  eventParts,
  followedCalendar,
  withParts,
  type CalendarEvent,
  type EventFields,
  type EventSeries,
  type FollowedCalendarInfo,
} from "@/lib/calendar";
import {
  asRepeating,
  byStart,
  changeRepeating,
  isOccurrence,
  occurrence,
  occurrenceId,
  occurrenceOf,
  occurrencesFrom,
  occurrencesIn,
  repeats as isRepeating,
  seriesOf,
  type RepeatScope,
  type StoredEvent,
} from "@/lib/event-repeats";
import type { BenficaImport } from "@/lib/football-types";
import { keepDraft, readDraft, type FormDraft } from "@/lib/form-draft";
import type { Group } from "@/lib/group-types";
import { withTaskChange, type PlannerProgress } from "@/lib/planner-progress";
import { reloadAfter } from "@/lib/refetch-after-changes";
import { isShown, shownGroup } from "./shown-group";
import { applyTaskFields, moveBefore, repeatDayOf, type Task, type TaskFields, type TaskList } from "@/lib/task-types";

// Planner's data in the browser, for Calendar, Tasks and the group's
// settings (components/common/QueryProvider, app "shared" for all three): the queries of the group, its calendar and its
// tasks, and the changes made to them.

/** Calls /api/planner{path} about the group shown. Changes send a JSON body, an empty one when there is nothing to say. */
export function plannerRequest<T>(
  path: string,
  { method = "GET", body, signal }: { method?: string; body?: object; signal?: AbortSignal } = {},
): Promise<T> {
  return apiRequest<T>(`/api/planner${path}`, {
    method,
    signal,
    group: shownGroup(),
    body: method === "GET" || method === "DELETE" ? undefined : (body ?? {}),
    fallback: "Could not reach your group. Try again.",
  });
}

// "shared", "space": what Planner and a group were called. Browsers keep data and
// changes not yet sent under these keys, so they stay.
export const plannerKeys = {
  group: ["shared", "space"] as const,
  tasks: ["shared", "tasks"] as const,
  events: ["shared", "events"] as const,
  eventRange: (from: string, to: string) => ["shared", "events", from, to] as const,
  /** The agenda's: the first `count` events that end after `from`. */
  upcoming: ["shared", "events", "upcoming"] as const,
  upcomingFrom: (from: string, count: number) => ["shared", "events", "upcoming", from, count] as const,
  /** The ids of the events the user pinned: home counts down to them. */
  pins: ["shared", "pins"] as const,
  /** One event, opened from a link. */
  event: (id: string | null) => ["shared", "event", id] as const,
  /** What was found for some words (CalendarSearch). */
  search: (words: string) => ["shared", "event-search", words] as const,
  activity: ["shared", "activity"] as const,
  feed: ["shared", "calendar-feed"] as const,
  /** What the others changed, and what the user wants to be told (/planner/notifications). */
  notifications: ["shared", "notifications"] as const,
  /** How many of the others' changes they haven't seen (the bell). */
  unseen: ["shared", "unseen"] as const,
  /** Whether the group follows Benfica's games (Import calendars). */
  imports: ["shared", "imports", "benfica"] as const,
  /** The calendars the group follows by link, and the holidays. */
  followed: ["shared", "imports", "calendars"] as const,
  /** How many tasks the user ticked off each day (progress.ts). */
  progress: ["shared", "progress"] as const,
};

export const groupQuery = {
  queryKey: plannerKeys.group,
  queryFn: ({ signal }: { signal: AbortSignal }) => plannerRequest<Group | null>("/spaces", { signal }),
  meta: { persist: true },
};

export const followedQuery = {
  queryKey: plannerKeys.followed,
  queryFn: ({ signal }: { signal: AbortSignal }) =>
    plannerRequest<FollowedCalendarInfo[]>("/import/calendars", { signal }),
  meta: { persist: true },
};

export const pinsQuery = {
  queryKey: plannerKeys.pins,
  queryFn: ({ signal }: { signal: AbortSignal }) => plannerRequest<string[]>("/pins", { signal }),
  meta: { persist: true },
};

// --- Tasks -------------------------------------------------------------------

// A change to the tasks, as plain data: it can wait in this browser for the
// connection (QueryProvider), and be sent after a reload. applyTaskChange shows
// it at once; sendTaskChange sends it, about the group it was made in (`group`).
export type TaskChange = { group?: string } & (
  | { kind: "createList"; id: string; name: string }
  // was: the name it had where it was changed (not from an older release), so one given meanwhile isn't lost.
  | { kind: "renameList"; id: string; name: string; was?: { name: string } }
  | { kind: "deleteList"; id: string }
  // Its Undo: `list` as it was, before the list that followed it.
  | { kind: "restoreList"; id: string; list: TaskList; beforeId: string | null }
  | { kind: "moveList"; id: string; beforeId: string | null }
  // top: before the others (not from an older release, or a board column's field: at the end).
  | { kind: "addTask"; task: Task; top?: boolean }
  // was: what those fields were where they were changed, as above. draft: what was typed in its page and by whom,
  // back there if this is refused, days later too.
  | {
      kind: "updateTask";
      id: string;
      fields: TaskFields;
      today: string;
      was?: TaskFields;
      draft?: { userId: string; fields: object; base: object };
    }
  | { kind: "moveTask"; listId: string; id: string; beforeId: string | null }
  // beforeId: where in the list (none from an older release: at its end).
  | { kind: "moveTaskTo"; id: string; listId: string; beforeId?: string | null }
  | { kind: "deleteTask"; id: string }
  // Clear done: these, as they were shown (at most clearAtOnce).
  | { kind: "clearTasks"; ids: string[] }
);
/** The most tasks a clearTasks takes: the API's limit, and small enough to be sent as the page is left (keepalive). */
export const clearAtOnce = 500;

const withoutTask = (lists: TaskList[], id: string) =>
  lists.map((list) => ({ ...list, tasks: list.tasks.filter((t) => t.id !== id) }));

function updateTasks(tasks: Task[], id: string, fields: TaskFields, today: string) {
  const task = tasks.find((t) => t.id === id);
  if (!task) return tasks;
  const next = applyTaskFields(task, fields, today);
  // Ticked off again: to the end of the list, as the API does.
  return task.isComplete && !next.isComplete
    ? [...tasks.filter((t) => t !== task), next]
    : tasks.map((t) => (t === task ? next : t));
}

/**
 * The lists with a change made. Does nothing when what it changes is gone, and
 * is safe to repeat: it is applied on top of what the server last sent until the
 * server has it, and once more when it confirms it.
 */
export function applyTaskChange(lists: TaskList[], change: TaskChange): TaskList[] {
  switch (change.kind) {
    case "createList":
      return lists.some((l) => l.id === change.id)
        ? lists
        : [...lists, { id: change.id, name: change.name, tasks: [] }];
    case "renameList":
      return lists.map((l) => (l.id === change.id ? { ...l, name: change.name } : l));
    case "deleteList":
      return lists.filter((l) => l.id !== change.id);
    case "restoreList": {
      if (lists.some((l) => l.id === change.id)) return lists;
      const all = [...lists, change.list];
      // Before a list that has gone meanwhile: at the end, as the API does.
      return (change.beforeId && moveBefore(all, change.id, change.beforeId)) || all;
    }
    case "moveList":
      return moveBefore(lists, change.id, change.beforeId) ?? lists;
    case "addTask": {
      // One queued by an older release has no assigneeIds: it was for nobody.
      const task = {
        ...change.task,
        assigneeIds: change.task.assigneeIds ?? [],
        repeatDay: repeatDayOf(change.task.repeat ?? null, change.task.dueDate),
      };
      return lists.map((l) =>
        l.id === task.listId && !l.tasks.some((t) => t.id === task.id)
          ? { ...l, tasks: change.top ? [task, ...l.tasks] : [...l.tasks, task] }
          : l,
      );
    }
    case "updateTask":
      return lists.map((l) => ({ ...l, tasks: updateTasks(l.tasks, change.id, change.fields, change.today) }));
    case "moveTask":
      return lists.map((l) =>
        l.id === change.listId ? { ...l, tasks: moveBefore(l.tasks, change.id, change.beforeId) ?? l.tasks } : l,
      );
    case "moveTaskTo": {
      const task = lists.flatMap((l) => l.tasks).find((t) => t.id === change.id);
      if (!task || task.listId === change.listId || !lists.some((l) => l.id === change.listId)) return lists;
      return withoutTask(lists, change.id).map((l) => {
        if (l.id !== change.listId) return l;
        const tasks = [...l.tasks, { ...task, listId: change.listId }];
        // Before a task that has gone meanwhile: at the end, as the API does.
        return { ...l, tasks: (change.beforeId && moveBefore(tasks, change.id, change.beforeId)) || tasks };
      });
    }
    case "deleteTask":
      return withoutTask(lists, change.id);
    case "clearTasks": {
      const ids = new Set(change.ids);
      // Not one unticked meanwhile, as the API does.
      return lists.map((l) => ({ ...l, tasks: l.tasks.filter((t) => !(t.isComplete && ids.has(t.id))) }));
    }
  }
}

/**
 * What puts tasks just ticked off back as they were in `before` (Undo), given the
 * lists `now`: each to do again and in its place, a repeating one due when it was.
 * One that has gone, or was put back already, is left alone; so is a repeating one's
 * date, once it isn't the one the tick gave it. `today`: the day they were ticked.
 */
export function untickChanges(
  before: readonly TaskList[],
  tasks: readonly Task[],
  now: readonly TaskList[],
  today: string,
): TaskChange[] {
  const ids = new Set(tasks.map((task) => task.id));
  return before.flatMap((list) => {
    const here = new Map(now.find((l) => l.id === list.id)?.tasks.map((task) => [task.id, task]));
    // From the last up: ticked off again, a task goes to the end, then before the
    // first task still here of those that came after it, which is in its place by then.
    return list.tasks.flatMap((_, i, all): TaskChange[] => {
      const index = all.length - 1 - i;
      const task = all[index];
      const current = here.get(task.id);
      if (!ids.has(task.id) || !current) return [];
      if (task.repeat) {
        const { dueDate } = applyTaskFields(task, { isComplete: true }, today);
        if (current.dueDate !== dueDate) return [];
        const done = (task.checklist ?? []).filter((item) => item.done).map(({ id }) => ({ id, done: true }));
        return [
          {
            kind: "updateTask",
            id: task.id,
            fields: {
              dueDate: task.dueDate,
              repeatDay: task.repeatDay ?? null,
              movedFrom: task.movedFrom ?? null,
              // Its steps were to do again too.
              ...(done.length > 0 && { checklistChange: done }),
            },
            was: { dueDate },
            today,
          },
        ];
      }
      if (!current.isComplete) return [];
      const next = all.slice(index + 1).find((t) => here.has(t.id));
      return [
        { kind: "updateTask", id: task.id, fields: { isComplete: false }, today },
        ...(next ? [{ kind: "moveTask" as const, listId: list.id, id: task.id, beforeId: next.id }] : []),
      ];
    });
  });
}

function sendTaskChange(change: TaskChange): Promise<unknown> {
  const send = (path: string, method: string, body?: object) =>
    apiRequest(`/api/planner/tasks${path}`, {
      method,
      body,
      queued: true,
      group: change.group,
      fallback: "Could not reach your tasks. Try again.",
    });
  switch (change.kind) {
    case "createList":
      return send("/lists", "POST", { id: change.id, name: change.name });
    case "renameList":
      return send(`/lists/${change.id}`, "PATCH", { name: change.name, was: change.was });
    case "deleteList":
      return send(`/lists/${change.id}`, "DELETE").catch(unlessGone);
    case "restoreList":
      return send(`/lists/${change.id}/restore`, "POST", { beforeId: change.beforeId });
    case "moveList":
      return send(`/lists/${change.id}/move`, "POST", { beforeId: change.beforeId });
    case "addTask":
      // With what quick add read (one queued by an older release has only a title).
      return send(`/lists/${change.task.listId}/tasks`, "POST", {
        id: change.task.id,
        title: change.task.title,
        dueDate: change.task.dueDate ?? null,
        repeat: change.task.repeat ?? null,
        repeatRule: change.task.repeatRule ?? null,
        assigneeIds: change.task.assigneeIds,
        ...(change.task.notes && { notes: change.task.notes }),
        // Only one put back from its page has some.
        ...(change.task.checklist?.length && { checklist: change.task.checklist }),
        top: change.top ?? false,
      });
    case "updateTask":
      return send(`/${change.id}`, "PATCH", {
        ...change.fields,
        // A tick counts for the day it was made, however late it goes. One queued by an older release has only that day.
        ...(change.fields.isComplete && { tickedAt: change.fields.tickedAt ?? `${change.today}T12:00:00.000Z` }),
        was: change.was,
      });
    case "moveTask":
      return send(`/${change.id}/move`, "POST", { beforeId: change.beforeId });
    case "moveTaskTo":
      return send(`/${change.id}/move`, "POST", { beforeId: change.beforeId ?? null, listId: change.listId });
    case "deleteTask":
      return send(`/${change.id}`, "DELETE").catch(unlessGone);
    case "clearTasks":
      return send("/clear", "POST", { ids: change.ids });
  }
}

// Tasks' and Calendar's changes go one at a time in the order made, whichever they are of (lib/offline-retry.ts).
const scope = "shared-tasks";

/** The group's task lists and how they are changed (components/common/changes.ts). */
export const taskChanges = defineChanges<TaskList[], TaskChange>({
  queryKey: plannerKeys.tasks,
  changeKey: ["shared", "task-change"],
  scope,
  apply: applyTaskChange,
  send: sendTaskChange,
  keep: (lists, change, answer) => {
    if (change.kind !== "updateTask") return applyTaskChange(lists, change);
    const saved = answer as Task;
    return lists.map((list) => ({
      ...list,
      tasks: list.tasks.map((task) => (task.id === saved.id ? saved : task)),
    }));
  },
  // Another group's, made offline before this one was opened: nothing of it shows here.
  isShown,
  reloadAfter: [403, 404, 409],
  onSaved: (client, change) => {
    if (change.kind !== "updateTask") return;
    // One loading may be from before this change: it would take the tick back on screen.
    void client.cancelQueries({ queryKey: plannerKeys.progress });
    client.setQueryData<PlannerProgress>(plannerKeys.progress, (now) => now && withTaskChange(now, change));
    reloadAfter(client, plannerKeys.progress, taskChanges.changeKey);
  },
  onRefused: (_client, change) => {
    if (change.kind !== "updateTask" || !change.draft) return;
    const { userId, fields, base } = change.draft;
    const kept = readDraft(userId, "task", change.id, isObject);
    const draft = kept ? laterDraft(kept, { fields, base }) : { fields, base };
    keepDraft(userId, "task", change.id, draft.fields, draft.base);
  },
  undone(change) {
    if (change.kind === "renameList") return `It wasn’t called “${change.name}”.`;
    if (change.kind !== "updateTask") return "Your change was undone.";
    if (change.draft) return "What you typed is kept in the task.";
    return change.was ? "It stays as it is now." : "Your change was undone.";
  },
});
const isObject = (value: unknown): value is object => typeof value === "object" && value !== null;

/**
 * Two saves of the same page refused, one after the other: the draft the first left, with
 * what the second changed over it. A part typed in since is left as it is.
 */
export function laterDraft(kept: FormDraft<object>, later: FormDraft<object>): FormDraft<object> {
  const [fields, base, next, from] = [kept.fields, kept.base, later.fields, later.base].map(
    (each) => ({ ...each }) as Record<string, unknown>,
  );
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  for (const part of Object.keys(next)) {
    if (same(next[part], from[part])) continue;
    // Not changed by the first: what the second was typed over is what was there.
    if (same(fields[part], base[part])) base[part] = from[part];
    else if (!same(fields[part], from[part])) continue;
    fields[part] = next[part];
  }
  return { fields, base };
}

// --- Calendar ----------------------------------------------------------------

/**
 * A form's fields as they were sent, and what it is kept as (lib/form-draft.ts). One queued by an older
 * release can be of its "quick-event" form, which is gone: it is sent, and not kept if it is refused.
 */
type TypedEvent = { userId: string; form: "event"; id: string; fields: object; base: object };

// A change to the calendar, as TaskChange is to the tasks.
export type EventChange = { group?: string } &
  // `draft`: what was typed in its form and by whom, kept for it again if this is refused (devices keep changes
  // made before it, without).
  (
    | { kind: "addEvent"; id: string; event: EventFields; draft?: TypedEvent }
    // `was`: the fields the form opened with, so only what differs from them is changed. `sourceId`: as the event has it.
    // Of a repeating event (`series`, as the form opened on one of its dates), `scope`'s dates, only that one without
    // it; `newId` is the event that date and the ones after it become, changed apart from those before.
    | {
        kind: "updateEvent";
        id: string;
        event: EventFields;
        was: EventFields;
        sourceId?: string | null;
        scope?: RepeatScope;
        series?: EventSeries | null;
        newId?: string;
        draft?: TypedEvent;
      }
    | { kind: "deleteEvent"; id: string; scope?: RepeatScope }
    // No longer following a calendar (Import calendars): "benfica", whose games after `at` go, or another's id, with all its events.
    | { kind: "unfollow"; calendar: string; at: string }
  );
/** What a form saves: an event, new or changed. */
export type SavedEvent = Extract<EventChange, { event: EventFields }>;

/** Loads /api/planner/events{path}. */
export const loadEvents = <T>(path: string, signal?: AbortSignal): Promise<T> =>
  apiRequest<T>(`/api/planner/events${path}`, {
    signal,
    group: shownGroup(),
    fallback: "Could not reach your calendar. Try again.",
  });

/**
 * Whether an event belongs in a loaded list, from the list's key: a range of the
 * month (from..to), or the agenda's events from an instant on
 * (plannerKeys.upcomingFrom). The agenda's ask for one more than they show, so one
 * after the last shown goes past the end, out of sight. An event on its own has no range.
 */
function belongs({ startsAt, endsAt }: EventFields, key: QueryKey) {
  if (key[1] !== "events") return true;
  if (key[2] === "upcoming") return endsAt > String(key[3]);
  return endsAt > String(key[2]) && startsAt < String(key[3]);
}

/** The events with this one in its place among them, or without it when it isn't in their range. */
function putEvent(events: CalendarEvent[], event: CalendarEvent, key: QueryKey) {
  const rest = events.filter(({ id }) => id !== event.id);
  return belongs(event, key) ? [...rest, event].sort(byStart) : rest;
}

/** The events with this one as it is stored: a repeating one's dates in their range (`day`: the one opened on its own). */
function putStored(events: CalendarEvent[], event: StoredEvent, key: QueryKey, day?: string) {
  if (!isRepeating(event)) return putEvent(events, event, key);
  const rest = events.filter(({ id, series }) => id !== event.id && (series?.id !== event.id || series.changed));
  const dates =
    key[1] !== "events"
      ? day && isOccurrence(event, day)
        ? [occurrence(event, day)]
        : []
      : key[2] === "upcoming"
        ? occurrencesFrom(event, String(key[3]), Number(key[4]) + 1)
        : occurrencesIn(event, String(key[2]), String(key[3]));
  return [...rest, ...dates].sort(byStart);
}

/** All of a repeating event's dates changed, or one and the ones after it, as the server will (lib/events.ts, changeDates). */
function changeDates(
  events: CalendarEvent[],
  { event, was, series, scope, newId }: Extract<EventChange, { kind: "updateEvent" }>,
  key: QueryKey,
) {
  // From the event as the form opened on it, so it is the same however often it is applied.
  const old = series && seriesOf({ ...was, id: series.id, series });
  if (!old || !scope || scope === "this") return events;
  const { day } = series;
  const { before, after, newDays } = changeRepeating(old, { scope, day, event, was, newId: newId ?? series.id });
  const kept = events.flatMap((each): CalendarEvent[] => {
    const own = each.series;
    if (own?.id !== series.id || (before && own.day < day)) return [each];
    // Changed on its own: it stays as it is, while its day is still one of them.
    if (!own.changed || newDays || !after.repeat) return [];
    return [{ ...each, id: occurrenceId(after.id, own.day), series: { ...own, id: after.id } }];
  });
  return putStored(kept, after, key, day);
}

/**
 * One date of a repeating event, changed or deleted on its own: the others know at once, as moving
 * them all starts it over and says so first (startOver, calendar-move.ts).
 */
function withOwnDate(events: CalendarEvent[], id: string, day: string): CalendarEvent[] {
  return events.map((event) => {
    const { series } = event;
    if (series?.id !== id || series.changed || series.day === day || series.skips?.includes(day)) return event;
    return { ...event, series: { ...series, skips: [...(series.skips ?? []), day].sort() } };
  });
}

/** A loaded list of events (`key`: its query's) with a change made: safe to repeat, as applyTaskChange is. */
export function applyEventChange(events: CalendarEvent[], change: EventChange, key: QueryKey): CalendarEvent[] {
  switch (change.kind) {
    case "addEvent":
      return events.some(({ id, series }) => id === change.id || series?.id === change.id)
        ? events
        : putStored(events, { ...asRepeating(change.event), id: change.id, sourceId: null }, key);
    case "updateEvent": {
      if (change.series && change.scope && change.scope !== "this") return changeDates(events, change, key);
      // One date of a repeating event, from now on its own.
      const alone = change.series && { series: { ...change.series, changed: true }, repeat: null };
      if (change.series) events = withOwnDate(events, change.series.id, change.series.day);
      const now = events.find(({ id }) => id === change.id);
      // Moved here from days that aren't in this list: all of it is as the form had it.
      if (!now)
        return putStored(
          events,
          {
            ...(alone ? change.event : asRepeating(change.event)),
            id: change.id,
            sourceId: change.sourceId,
            ...alone,
          },
          key,
        );
      const [mine, was] = [change.event, change.was].map((event) => eventParts(event, []));
      const event = { ...now, ...withParts(now, change.event, (part) => mine[part] !== was[part]), ...alone };
      if (alone || !event.repeat) return putEvent(events, event, key);
      // It repeats from now on.
      return putStored(
        events.filter((each) => each !== now),
        asRepeating(event),
        key,
      );
    }
    case "deleteEvent": {
      const date = occurrenceOf(change.id);
      const kept = date && (change.scope ?? "this") === "this" ? withOwnDate(events, date.id, date.day) : events;
      return kept.filter(({ id, series }) => {
        if (!date || !change.scope || change.scope === "this") return id !== change.id;
        return series?.id !== date.id || (change.scope === "following" && series.day < date.day);
      });
    }
    case "unfollow":
      return events.filter(
        (event) =>
          followedCalendar(event)?.id !== change.calendar ||
          (change.calendar === "benfica" && Date.parse(event.startsAt) <= Date.parse(change.at)),
      );
  }
}

function sendEventChange(change: EventChange): Promise<unknown> {
  const send = (path: string, method: string, body?: object) =>
    apiRequest(`/api/planner${path}`, {
      method,
      body,
      queued: true,
      group: change.group,
      fallback: "Could not reach your calendar. Try again.",
    });
  switch (change.kind) {
    case "addEvent":
      return send("/events", "POST", { id: change.id, ...change.event });
    case "updateEvent":
      return send(`/events/${change.id}`, "PATCH", {
        ...change.event,
        was: change.was,
        ...(change.scope && { scope: change.scope, newId: change.newId, first: change.series?.startsAt }),
      });
    case "deleteEvent":
      return send(`/events/${change.id}${change.scope ? `?scope=${change.scope}` : ""}`, "DELETE").catch(unlessGone);
    case "unfollow":
      return send(`/import/${change.calendar === "benfica" ? "" : "calendars/"}${change.calendar}`, "DELETE");
  }
}

/** Whether a change is of more than one of a repeating event's dates: the answer says only one of them. */
function isOfMany(change: EventChange): boolean {
  if (change.kind === "unfollow") return false;
  if (change.kind === "addEvent") return !!change.event.repeat;
  if (change.scope && change.scope !== "this") return true;
  return change.kind === "updateEvent" && !!change.event.repeat && !change.series;
}

/** Back where its form keeps it. A new event being written since stays: one form keeps one. */
function keepTyped({ userId, form, id, fields, base }: TypedEvent) {
  const kept = readDraft(userId, form, id, isObject);
  if (kept && id === "new") return;
  const draft = kept ? laterDraft(kept, { fields, base }) : { fields, base };
  keepDraft(userId, form, id, draft.fields, draft.base);
}

/** The group's events, in every period loaded, and how they are changed (components/common/changes.ts). */
export const eventChanges = defineChanges<CalendarEvent[], EventChange>({
  queryKey: plannerKeys.events,
  changeKey: ["shared", "event-change"],
  scope,
  apply: applyEventChange,
  send: sendEventChange,
  keep: (events, change, answer, key) =>
    "event" in change && !isOfMany(change)
      ? putEvent(events, answer as CalendarEvent, key)
      : applyEventChange(events, change, key),
  isShown,
  reloadAfter: [403, 404, 409],
  onSaved: (client, change, answer) => {
    void client.invalidateQueries({ queryKey: plannerKeys.activity });
    if ("event" in change)
      // The one opened from a link, on its own (Calendar.tsx).
      client.setQueryData<CalendarEvent>(plannerKeys.event(change.id), (event) => event && (answer as CalendarEvent));
    else if (change.kind === "unfollow") {
      if (change.calendar === "benfica")
        client.setQueryData<BenficaImport>(plannerKeys.imports, { following: false, syncedAt: null });
      else
        client.setQueryData<FollowedCalendarInfo[]>(plannerKeys.followed, (all) =>
          all?.filter(({ id }) => id !== change.calendar),
        );
      void client.invalidateQueries({ queryKey: ["shared", "imports"] });
      void client.invalidateQueries({ queryKey: plannerKeys.events });
    }
    // Cut in two, the later dates are an event of their own, pinned as it was.
    if (change.kind === "updateEvent" && change.scope === "following")
      void client.invalidateQueries({ queryKey: plannerKeys.pins });
    // Every one of its dates, as the server has them.
    if (isOfMany(change)) void client.invalidateQueries({ queryKey: plannerKeys.events });
    // The agenda's next event takes its place.
    else if (change.kind === "deleteEvent") void client.invalidateQueries({ queryKey: plannerKeys.upcoming });
  },
  onRefused: (client, change) => {
    if ("event" in change && change.draft?.form === "event") keepTyped(change.draft);
    void client.invalidateQueries({
      queryKey: change.kind === "unfollow" ? ["shared", "imports"] : plannerKeys.event(change.id),
    });
  },
  undone(change) {
    if (change.kind === "addEvent") return `“${change.event.title}” wasn’t added.`;
    if (change.kind === "updateEvent" && change.draft) return `What you typed in “${change.event.title}” is kept.`;
    return "Your change was undone.";
  },
});

/** An event pinned to home, or no longer (`id`: its own, a repeating one's whole). */
export type PinChange = { group?: string; kind: "pin" | "unpin"; id: string };

/** The user's pins, and how they are changed: after the event itself, when that waits to be sent too. */
export const pinChanges = defineChanges<string[], PinChange>({
  queryKey: plannerKeys.pins,
  changeKey: ["shared", "pin-change"],
  scope,
  apply: (pins, { kind, id }) => [...pins.filter((pin) => pin !== id), ...(kind === "pin" ? [id] : [])],
  send: ({ group, kind, id }) =>
    apiRequest(`/api/planner/events/${id}/pin`, {
      method: kind === "pin" ? "PUT" : "DELETE",
      queued: true,
      group,
      fallback: "Could not reach your calendar. Try again.",
    }),
  isShown,
  reloadAfter: [403, 404, 409],
  undone: ({ kind }) => (kind === "pin" ? "It isn’t pinned." : "It is still pinned."),
});

/** What a delete waiting for its Undo hides (useChanges' `hidden`): a date, or a repeating event's from one on, or all. */
export function hiddenBy(event: CalendarEvent, scope: RepeatScope = "this"): string {
  if (!event.series || scope === "this") return event.id;
  return scope === "all" ? `all:${event.series.id}` : `from:${event.id}`;
}
export function isHidden({ id, series }: CalendarEvent, hidden: ReadonlySet<string>): boolean {
  if (!hidden.size) return false;
  if (hidden.has(id) || !series) return hidden.has(id);
  return [...hidden].some((each) => {
    const from = each.startsWith("from:") && occurrenceOf(each.slice(5));
    return each === `all:${series.id}` || (from && from.id === series.id && series.day >= from.day);
  });
}

/** useChanges for the group's events, each change with the group it was made in. */
export function useEventChanges(events: CalendarEvent[] | undefined, key?: QueryKey) {
  const { change, save, ...rest } = useChanges(eventChanges, events, key);
  // The change `error` is about, when what was typed for it is kept.
  const refused = useMutationState({
    filters: { mutationKey: eventChanges.changeKey, status: "error" },
    select: (mutation) => mutation.state.variables as EventChange,
  }).at(-1);
  return {
    ...rest,
    refused: rest.error && refused && "event" in refused && refused.draft ? refused : null,
    change: useCallback((next: EventChange) => change({ ...next, group: shownGroup() }), [change]),
    save: useCallback((next: EventChange) => save({ ...next, group: shownGroup() }), [save]),
  };
}

/** Registers how Planner's changes are sent (QueryProvider's setup), so the ones kept from before a reload go out too. */
export function setupPlanner(client: QueryClient) {
  setupChanges(client, taskChanges);
  setupChanges(client, eventChanges);
  setupChanges(client, pinChanges);
}
