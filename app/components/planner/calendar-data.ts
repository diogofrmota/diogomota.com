"use client";
import { useIsMutating, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { useChanges, useShown } from "@/components/common/changes";
import type { Undoable } from "@/components/common/Undo";
import { datePlus, eventDates, localInstants, type CalendarEvent } from "@/lib/calendar";
import type { Group } from "@/lib/group-types";
import { eventsByDay } from "./calendar-days";
import { taskEvents } from "./calendar-tasks";
import type { Mode } from "./calendar-view";
import { agendaByDay } from "./CalendarAgenda";
import { monday, monthRange, rangeQuery, shownIn, useHiddenLayers } from "./CalendarSide";
import {
  applyEventChange,
  eventChanges,
  isHidden,
  loadEvents,
  plannerKeys,
  taskChanges,
  useEventChanges,
  type EventChange,
} from "./planner-data";
import { usePlannerVersion } from "./usePlannerVersion";
import { tasksQuery } from "./useTasks";

// What the calendar has on the days it shows (Calendar.tsx): the events, with what was
// changed here and isn't sent yet, and the tasks due, each day's in one place.

const noEvents: CalendarEvent[] = [];
/** While it is on screen, it asks this often whether the others changed something, and only then for the events. */
const liveMs = 20_000;

/** The time, for what counts down to it ("in 22 min", the line of now in the week). */
export function useClock() {
  const [clock, setClock] = useState(() => Date.now());
  useEffect(() => {
    const tick = () => setClock(Date.now());
    const timer = setInterval(tick, 30_000);
    // Back from another app: at once.
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, []);
  return clock;
}

/** A week's days, from the Monday of the one `day` is in, with the instants it is loaded by. */
function useWeek(day: string) {
  const start = monday(day);
  return useMemo(
    () => ({
      start,
      days: Array.from({ length: 7 }, (_, i) => datePlus(start, i)),
      from: localInstants(start, "00:00")[0],
      to: localInstants(datePlus(start, 7), "00:00")[0],
    }),
    [start],
  );
}

export function useCalendarData({
  group,
  view,
  date,
  stripDay,
  agendaCount,
}: {
  group: Group;
  view: Mode;
  /** The day the calendar is shown by. */
  date: string;
  /** A phone's agenda: the day its strip of a week marks. */
  stripDay: string | null;
  /** How many of its events the agenda shows. */
  agendaCount: number;
}) {
  // The month: its six weeks, from the Monday of its first.
  const month = useMemo(() => monthRange(date.slice(0, 7)), [date]);
  const week = useWeek(stripDay ?? date);
  // Only the events of the days shown are loaded (and kept while the next ones
  // load); each period's stay in memory, and in this browser for offline use.
  const monthQuery = useQuery(rangeQuery(month.from, month.to, view === "month"));
  const weekQuery = useQuery(rangeQuery(week.from, week.to, view === "week" || !!stripDay));
  // The agenda: every event from the start of its first day on, agendaCount at
  // a time, and one more, which says whether there are more to show.
  const agendaFrom = localInstants(date, "00:00")[0];
  const agendaKey = plannerKeys.upcomingFrom(agendaFrom, agendaCount);
  const agendaQuery = useQuery({
    queryKey: agendaKey,
    queryFn: ({ signal }) =>
      loadEvents<CalendarEvent[]>(
        `?${new URLSearchParams({ from: agendaFrom, limit: String(agendaCount + 1) })}`,
        signal,
      ),
    // Showing more: the ones shown stay while the next ones load. Not for another first day.
    placeholderData: (previous, previousQuery) => (previousQuery?.queryKey[3] === agendaFrom ? previous : undefined),
    enabled: view === "agenda",
    meta: { persist: true },
  });
  const query = view === "month" ? monthQuery : view === "week" ? weekQuery : agendaQuery;
  // The days showing are here: until then what is on screen is the period before's (rangeQuery), so an empty
  // day isn't a free one. Offline, they won't come until the connection is back.
  const loaded = query.data !== undefined && (view === "agenda" || !query.isPlaceholderData);
  const missing = !loaded && query.fetchStatus === "paused";
  const shownKey =
    view === "month"
      ? plannerKeys.eventRange(month.from, month.to)
      : view === "week"
        ? plannerKeys.eventRange(week.from, week.to)
        : agendaKey;
  // With the changes not sent yet; days that aren't on this device show only what was added to them here.
  const changes = useEventChanges(query.data ?? (missing ? noEvents : undefined), shownKey);
  const { undo, hidden: deleted } = changes;
  const stripKey = plannerKeys.eventRange(week.from, week.to);
  const strip = useShown(eventChanges, stripDay ? weekQuery.data : undefined, stripKey).shown;

  // An event moved without its form is sent once its Undo goes, as a delete is; it shows where it goes meanwhile.
  const [move, setMove] = useState<{ undoable: Undoable; change: EventChange } | null>(null);
  const moving = move && undo.pending === move.undoable ? move.change : null;

  // The calendars hidden on this device (CalendarSide): their events don't show, in any view.
  const [hidden, toggleLayer, showLayers] = useHiddenLayers(group.id);
  const shown = useMemo(() => shownIn(hidden, group), [hidden, group]);
  // The tasks due, a calendar of their own.
  const taskQuery = useQuery(tasksQuery);
  const taskLists = useChanges(taskChanges, taskQuery.data);
  const tasks = useMemo(() => taskEvents(taskLists.shown ?? []), [taskLists.shown]);

  const keyText = JSON.stringify(shownKey);
  const loadedEvents = useMemo(() => {
    const now = changes.shown ?? noEvents;
    const moved = moving ? applyEventChange(now, moving, JSON.parse(keyText)) : now;
    return moved.filter((event) => !isHidden(event, deleted));
  }, [changes.shown, moving, keyText, deleted]);
  const everything = useMemo(() => [...loadedEvents, ...tasks], [loadedEvents, tasks]);
  const events = useMemo(() => everything.filter(shown), [everything, shown]);
  const [first, last] = [month.days[0], month.days[41]];
  const byDay = useMemo(
    () => (view === "month" ? eventsByDay(events, first, last) : new Map<string, CalendarEvent[]>()),
    [view, events, first, last],
  );
  const hiddenByDay = useMemo(
    () =>
      view === "month"
        ? eventsByDay(
            everything.filter((event) => !shown(event)),
            first,
            last,
          )
        : new Map<string, CalendarEvent[]>(),
    [view, everything, shown, first, last],
  );
  const stripText = JSON.stringify(stripKey);
  const stripEvents = useMemo(() => {
    const now = strip ?? noEvents;
    const moved = moving ? applyEventChange(now, moving, JSON.parse(stripText)) : now;
    return [...moved.filter((event) => !isHidden(event, deleted)), ...tasks];
  }, [strip, moving, stripText, deleted, tasks]);

  const loadingMore = view === "agenda" && agendaQuery.isPlaceholderData;
  // The agenda loads agendaCount at a time, hidden ones too: whether there are more counts them all.
  const more = view === "agenda" && (loadingMore || loadedEvents.length > agendaCount);
  const agenda = useMemo(() => {
    if (view !== "agenda") return { days: [], hiddenCount: 0 };
    const page = loadedEvents.slice(0, agendaCount);
    const until = more && page.length ? eventDates(page[page.length - 1]).start.date : null;
    const all = [...page, ...tasks].sort((a, b) => a.startsAt.localeCompare(b.startsAt));
    const unseen = agendaByDay(
      all.filter((event) => !shown(event)),
      date,
      until,
    );
    return {
      days: agendaByDay(all.filter(shown), date, until),
      hiddenCount: new Set(unseen.flatMap(([, onDay]) => onDay.map(({ id }) => id))).size,
    };
  }, [view, loadedEvents, agendaCount, date, more, shown, tasks]);

  // What the others change shows here too, within a moment. Not while changes made here are going out: an
  // answer from before them would show them undone for a moment.
  const client = useQueryClient();
  const saving = useIsMutating({ mutationKey: eventChanges.changeKey }) > 0;
  const savingTasks = useIsMutating({ mutationKey: taskChanges.changeKey }) > 0;
  usePlannerVersion("events", {
    everyMs: liveMs,
    paused: saving,
    onChange: () => {
      void client.invalidateQueries({ queryKey: plannerKeys.events });
      void client.invalidateQueries({ queryKey: ["shared", "event"] });
    },
  });
  usePlannerVersion("tasks", { everyMs: liveMs, paused: savingTasks, onChange: taskLists.reload });

  return {
    /** The month's six weeks of days, and the week's seven (the strip's, on a phone). */
    days: month.days,
    weekStart: week.start,
    weekDays: week.days,
    query,
    loaded,
    /** Not on this device, with no connection to load them. */
    missing,
    changes,
    /** The move waiting for its Undo, and to say which it is. */
    moving,
    setMove,
    /** The events and tasks of the days showing that aren't in a hidden calendar. */
    events,
    byDay,
    hiddenByDay,
    stripEvents,
    agenda,
    more,
    loadingMore,
    taskLists,
    tasks,
    /** All of the events loaded, hidden calendars' too: for the one opened. */
    loadedEvents,
    hidden,
    shown,
    toggleLayer,
    showLayers,
  };
}
