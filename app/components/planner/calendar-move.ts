import { newId } from "@/components/common/changes";
import {
  allDayInstants,
  calendarZone,
  datePlus,
  eventDates,
  followedCalendar,
  localInstants,
  localParts,
  withParts,
  zoneOf,
  type CalendarEvent,
  type EventRepeat,
} from "@/lib/calendar";
import { changeRepeating, seriesOf, type RepeatScope } from "@/lib/event-repeats";
import { clockMinutes, clockTime } from "./calendar-view";
import { movedRepeat } from "./event-form";
import type { SavedEvent } from "./planner-data";

// Moving an event without its form: dragged in the month or the week, or with Move
// on its page. What is sent is what the form would send, so a change someone else
// made meanwhile isn't written over (`was`, lib/events.ts).

/** Whether it can be moved: not a task, nor a followed calendar's, whose next check would put it back. */
export const canMove = (event: CalendarEvent) => !event.task && !followedCalendar(event);

export type Shift = {
  /** Days later, or earlier (negative). */
  days: number;
  /** Minutes later on the clock, or earlier. */
  minutes?: number;
  /** Only its end: made longer or shorter. */
  endOnly?: boolean;
  /** Whose clock the days and minutes are on: Lisbon's, the calendar's, unless it says. */
  zone?: string;
};
export type Times = { startsAt: string; endsAt: string };

/** The shortest an event is made, in minutes. */
export const shortestDrag = 15;

/** A day and time on the clock, so many days and minutes on. */
function on(at: { date: string; time: string }, days: number, minutes: number) {
  const total = clockMinutes(at.time) + minutes;
  const over = Math.floor(total / 1440);
  return { date: datePlus(at.date, days + over), time: clockTime(total - over * 1440) };
}

/**
 * When it is once moved, start and end each by the clock, so 23:00 to 07:00 stays so
 * over a night the clocks change; null where that time doesn't exist, or it would
 * end before it starts. An event of whole days moves by days alone.
 */
export function shifted(
  event: Pick<CalendarEvent, "startsAt" | "endsAt" | "allDay">,
  { days, minutes = 0, endOnly = false, zone = calendarZone }: Shift,
): Times | null {
  if (event.allDay) {
    const { start, end } = eventDates(event);
    const last = datePlus(end.date, days);
    const first = endOnly ? start.date : datePlus(start.date, days);
    return last < first ? null : allDayInstants(first, last);
  }
  const start = on(localParts(event.startsAt, zone), endOnly ? 0 : days, endOnly ? 0 : minutes);
  const end = on(localParts(event.endsAt, zone), days, minutes);
  // The night the clocks go back has some times twice: the one nearest so many days and minutes on.
  const nearest = (from: string, instants: string[]): string | undefined => {
    const to = Date.parse(from) + (days * 1440 + minutes) * 60_000;
    return [...instants].sort((a, b) => Math.abs(Date.parse(a) - to) - Math.abs(Date.parse(b) - to))[0];
  };
  const startsAt = endOnly ? event.startsAt : nearest(event.startsAt, localInstants(start.date, start.time, zone));
  if (!startsAt) return null;
  const endsAt = nearest(
    event.endsAt,
    localInstants(end.date, end.time, zone).filter((instant) => instant > startsAt),
  );
  return endsAt ? { startsAt, endsAt } : null;
}

/** How many minutes longer or shorter dragging its end makes it: still the shortest, and still that day. */
export function resizedBy(event: Pick<CalendarEvent, "startsAt" | "endsAt">, by: number): number {
  const length = (Date.parse(event.endsAt) - Date.parse(event.startsAt)) / 60_000;
  const left = 1440 - clockMinutes(localParts(event.endsAt).time);
  return Math.min(Math.max(by, Math.min(0, shortestDrag - length)), left);
}

/**
 * How many of a repeating event's dates changed or deleted on their own are in `scope`: they
 * start over when its days change.
 */
export function ownDates(event: CalendarEvent, scope: RepeatScope): number {
  const { series } = event;
  if (!series || series.changed || scope === "this") return 0;
  return new Set((series.skips ?? []).filter((day) => scope === "all" || day >= series.day)).size;
}
/** Those a move to `times` makes start over: none when they stay on their days. */
export function startOver(event: CalendarEvent, times: Times, scope: RepeatScope): number {
  const own = ownDates(event, scope);
  const old = own && seriesOf(event);
  if (!old || scope === "this") return 0;
  const change = moveChange(event, times, scope);
  const { event: to, was } = change as Extract<SavedEvent, { kind: "updateEvent" }>;
  const { newDays } = changeRepeating(old, { scope, day: event.series!.day, event: to, was, newId: "new" });
  return newDays ? own : 0;
}
/** "2 changed or deleted on their own start over". */
export const startOverText = (own: number) =>
  own === 1
    ? "the one changed or deleted on its own starts over"
    : `the ${own} changed or deleted on their own start over`;

/** The change that moves it to `times`: this date alone, or the others too, whose days move as this one's does. */
export function moveChange(event: CalendarEvent, times: Times, scope: RepeatScope = "this"): SavedEvent {
  const was = withParts(event, event, () => false);
  const series = event.series && !event.series.changed ? event.series : null;
  const alone = !series || scope === "this";
  const day = (instant: string) => localParts(instant, zoneOf(event)).date;
  const repeat: EventRepeat | null | undefined =
    event.series && alone ? event.repeat : movedRepeat(event.repeat ?? null, day(event.startsAt), day(times.startsAt));
  return {
    kind: "updateEvent",
    id: event.id,
    event: { ...was, ...times, repeat },
    was,
    sourceId: event.sourceId,
    ...(event.series && { series: event.series }),
    ...(!alone && { scope }),
    ...(!alone && scope === "following" && { newId: newId() }),
  };
}
