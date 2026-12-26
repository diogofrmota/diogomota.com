"use client";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { useShown } from "@/components/common/changes";
import { ApiError } from "@/lib/api-request";
import type { CalendarEvent } from "@/lib/calendar";
import { nearestDate, occurrenceOf, seriesOf } from "@/lib/event-repeats";
import { applyEventChange, eventChanges, loadEvents, plannerKeys, type EventChange } from "./planner-data";

const notThere = (error: unknown) => error instanceof ApiError && error.status === 404;

/** Why an event that is asked for isn't here: still loading, gone, or its series is on other days now. */
export type Absent =
  | { why: "loading" | "offline" | "gone" }
  | { why: "failed"; message: string; retry: () => void }
  | { why: "moved"; next: CalendarEvent };

/** Of a series that has moved, its date nearest the day one was on. */
export function nearestOf(event: CalendarEvent, day: string): CalendarEvent {
  const series = seriesOf(event);
  return (series && nearestDate(series, day)) ?? event;
}
/**
 * Where a date that isn't there has gone: the nearest of its series (`event`, as it loads by its own id), or
 * null when it was deleted.
 */
export function movedTo(event: CalendarEvent, day: string): CalendarEvent | null {
  const { repeat, series } = event;
  if (series?.skips?.includes(day) || (repeat?.until && repeat.until < day)) return null;
  return nearestOf(event, day);
}

/**
 * The event of the panel that is open (`id`): the one on the days showing, or, opened from
 * a link or search, loaded on its own. It stays as it last was while someone else moves it
 * out of those days, or deletes it: what was being typed over it isn't lost.
 */
export function useOpenEvent(
  id: string | null,
  /** Those of the days showing, and whether they are all here. */
  loaded: CalendarEvent[],
  ready: boolean,
  moving: EventChange | null,
) {
  const here = id ? loaded.find((event) => event.id === id) : undefined;
  const single = useQuery({
    queryKey: plannerKeys.event(id),
    queryFn: ({ signal }) => loadEvents<CalendarEvent>(`/${id}`, signal),
    enabled: !!id && !here && ready,
  });
  // One array for each answer: a new one each render would never settle.
  const list = useMemo(() => single.data && [single.data], [single.data]);
  const key = plannerKeys.event(id);
  const { shown } = useShown(eventChanges, list, key);
  // Its answer from before stays when a new one says it is gone.
  const refused = !here && notThere(single.error);
  const alone = useMemo(() => {
    const now = shown && moving ? applyEventChange(shown, moving, ["shared", "event", id]) : shown;
    return now?.find((event) => event.id === id);
  }, [shown, moving, id]);
  const found = here ?? (refused ? undefined : alone);

  // A repeating event's date is called by its day, so the whole series moved to other days leaves it
  // without one: it isn't deleted unless that day of it was, or all of it.
  const date = refused && id ? occurrenceOf(id) : null;
  const series = useQuery({
    queryKey: plannerKeys.event(date?.id ?? null),
    queryFn: ({ signal }) => loadEvents<CalendarEvent>(`/${date!.id}`, signal),
    enabled: !!date,
  });
  const now = date && !notThere(series.error) ? series.data : undefined;
  const day = date?.day;
  const next = useMemo(() => (now && day && movedTo(now, day)) || undefined, [now, day]);
  const deciding = !!date && series.isPending && series.fetchStatus !== "paused";

  const [last, setLast] = useState<CalendarEvent | null>(null);
  if (found && found !== last) setLast(found);
  const event = found ?? (id && last?.id === id ? last : undefined);

  let absent: Absent | null = null;
  if (id && !event) {
    if (next) absent = { why: "moved", next };
    else if (refused && !deciding) absent = { why: "gone" };
    else if (single.fetchStatus === "paused") absent = { why: "offline" };
    else if (single.isError && !refused)
      absent = { why: "failed", message: single.error.message, retry: () => void single.refetch() };
    else absent = { why: "loading" };
  }
  return {
    event,
    /** Deleted while it was open here. */
    gone: !!event && refused && !deciding && !next,
    /** Its series was moved while it was open here: its nearest date. */
    next: event && next,
    absent,
  };
}
