"use client";
import { Fragment, useMemo, useRef, type PointerEvent } from "react";
import { stagger } from "@/components/common/motion";
import { Button } from "@/components/common/ui";
import ui from "@/components/common/ui.module.css";
import { dateLabel, datePlus, dayOfEvent, eventDates, localParts, type CalendarEvent } from "@/lib/calendar";
import type { Group } from "@/lib/group-types";
import { agendaDay } from "./calendar-view";
import { EventButton, timeThere } from "./CalendarEvent";
import { HiddenNote, layersByDay } from "./CalendarSide";
import styles from "./CalendarAgenda.module.css";
import eventStyles from "./CalendarEvent.module.css";
import side from "./CalendarSide.module.css";

/** The most days the agenda lists an event of several days under (a long one's first year). */
const agendaSpan = 366;

/**
 * The agenda's days, from `first` on, each with its events: an event of
 * several days under each of them. While there are more events to load, it
 * stops at `until`, the day the last one loaded starts, so a long event or a
 * task isn't listed on days past events that aren't loaded yet.
 */
export function agendaByDay(events: CalendarEvent[], first: string, until: string | null) {
  const days = new Map<string, CalendarEvent[]>();
  for (const event of events) {
    const { start, end } = eventDates(event);
    const last = until && end.date > until ? until : end.date;
    let day = start.date < first ? first : start.date;
    for (let i = 0; day <= last && i < agendaSpan; i++, day = datePlus(day, 1)) {
      const list = days.get(day);
      if (list) list.push(event);
      else days.set(day, [event]);
    }
  }
  return [...days].sort(([a], [b]) => a.localeCompare(b));
}

/** Every event from its first day (today, at first) on, by day; Show more adds the next ones under them. */
export function Agenda({
  agenda,
  date,
  loaded,
  now,
  clockNow,
  settled,
  slide,
  moreEvents,
  loadingMore,
  hiddenCount,
  onShowHidden,
  onShowMore,
  group,
  onOpen,
}: {
  /** Its days and their events (agendaByDay), from `date` on. */
  agenda: [string, CalendarEvent[]][];
  date: string;
  loaded: boolean;
  /** Today, and the time (Calendar.tsx). */
  now: string;
  clockNow: number;
  /** Its rows have come in once (useSettled). */
  settled: boolean;
  slide: string;
  moreEvents: boolean;
  loadingMore: boolean;
  /** How many of its events are in calendars hidden on this device. */
  hiddenCount: number;
  onShowHidden: () => void;
  onShowMore: () => void;
  group: Group;
  onOpen: (event: CalendarEvent) => void;
}) {
  const today = localParts(new Date(clockNow)).date;
  const nowInstant = new Date(clockNow).toISOString();
  let row = 0;
  return (
    <div key={`agenda:${date}`} className={`${styles.agenda} ${eventStyles.inAgenda}`} data-slide={slide}>
      {agenda.map(([day, onDay]) => (
        <section key={day} className={styles.agendaDay} aria-labelledby={`agenda-${day}`}>
          <h3 id={`agenda-${day}`} className={day === now ? styles.today : undefined}>
            <time dateTime={day}>{agendaDay(day, now)}</time>
          </h3>
          <ul>
            {onDay.map((event, i) => {
              const { start, end } = eventDates(event);
              const time = event.task
                ? "Task"
                : event.allDay
                  ? "All day"
                  : `${start.date === day ? localParts(event.startsAt).time : "…"} – ${end.date === day ? localParts(event.endsAt).time : "…"}`;
              // Today: a line where now is, between what has started and what hasn't; on what is on now,
              // "Now", and on the next to start within 12 hours, how soon ("in 2h", "in 15 min").
              const isToday = day === today;
              const next = isToday ? onDay.findIndex((each) => !each.allDay && each.startsAt > nowInstant) : -1;
              const timed = isToday && onDay.some((each) => !each.allDay);
              const lineHere = timed && (next === -1 ? i === onDay.length - 1 : i === next);
              const lineAfter = next === -1;
              const soon = (Date.parse(event.startsAt) - clockNow) / 60_000;
              const badge =
                !isToday || event.allDay
                  ? null
                  : event.startsAt <= nowInstant && event.endsAt > nowInstant
                    ? "Now"
                    : i === next && soon < 12 * 60
                      ? soon >= 60
                        ? `in ${Math.round(soon / 60)}h`
                        : `in ${Math.max(1, Math.round(soon))} min`
                      : null;
              const line = <li key="now" className={styles.nowRow} aria-hidden="true" />;
              return (
                <Fragment key={event.id}>
                  {lineHere && !lineAfter && line}
                  <li style={stagger(row++, settled)}>
                    <span className={eventStyles.agendaTime}>
                      {time}
                      {timeThere(event) && <span className={eventStyles.there}>{timeThere(event)}</span>}
                      {badge && (
                        <span className={styles.soon} data-now={badge === "Now" || undefined}>
                          {badge}
                        </span>
                      )}
                    </span>
                    <EventButton event={event} group={group} onOpen={onOpen} note={dayOfEvent(event, day)} />
                  </li>
                  {lineHere && lineAfter && line}
                </Fragment>
              );
            })}
          </ul>
        </section>
      ))}
      {loaded && !agenda.length && (
        <p className={ui.muted}>
          {hiddenCount ? "Nothing showing" : "Nothing planned"} from{" "}
          {date === now ? "today" : dateLabel(date, { day: "numeric", month: "long", year: "numeric" })} on.
        </p>
      )}
      <HiddenNote count={hiddenCount} onShow={onShowHidden} />
      {moreEvents && (
        <Button className={styles.showMore} busy={loadingMore} onClick={onShowMore}>
          Show more
        </Button>
      )}
    </div>
  );
}

/**
 * A phone's agenda: the week's days over it, the day it starts on picked, each with a dot of each
 * calendar with events that day; a tap starts the agenda on that day, a swipe goes a week on or back.
 */
export function WeekStrip({
  weekDays,
  events,
  shown,
  date,
  now,
  group,
  onPick,
  onWeek,
}: {
  weekDays: string[];
  /** The week's, and whether each shows (the calendars hidden on this device). */
  events: CalendarEvent[];
  shown: (event: CalendarEvent) => boolean;
  date: string;
  now: string;
  group: Group;
  onPick: (day: string) => void;
  /** Swiped: a week on (1) or back (-1). */
  onWeek: (direction: number) => void;
}) {
  const stripLayers = useMemo(() => layersByDay(events, shown, group), [events, shown, group]);
  const swipe = useRef<{ x: number; y: number } | null>(null);
  function swipeEnd(e: PointerEvent<HTMLDivElement>) {
    const start = swipe.current;
    swipe.current = null;
    if (!start) return;
    const dx = e.clientX - start.x,
      dy = e.clientY - start.y;
    if (Math.abs(dx) < 50 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    onWeek(dx < 0 ? 1 : -1);
  }

  return (
    <div
      className={styles.strip}
      role="group"
      aria-label="Days of the week"
      onPointerDown={(e) => (swipe.current = { x: e.clientX, y: e.clientY })}
      onPointerUp={swipeEnd}
      onPointerCancel={() => (swipe.current = null)}
    >
      {weekDays.map((day) => {
        const layers = [...(stripLayers.get(day) ?? [])];
        return (
          <button
            key={day}
            type="button"
            className={styles.stripDay}
            aria-pressed={day === date}
            data-today={day === now || undefined}
            aria-label={`${dateLabel(day, { weekday: "long", day: "numeric", month: "long" })}${layers.length ? ", has events" : ""}`}
            onClick={() => onPick(day)}
          >
            <span aria-hidden="true">{dateLabel(day, { weekday: "narrow" })}</span>
            <span className={styles.stripNumber} aria-hidden="true">
              {Number(day.slice(-2))}
            </span>
            <span className={`${side.miniDots} ${styles.stripDots}`} aria-hidden="true">
              {layers.slice(0, 3).map(([layer, color]) => (
                <i key={layer} style={{ background: color }} />
              ))}
            </span>
          </button>
        );
      })}
    </div>
  );
}
