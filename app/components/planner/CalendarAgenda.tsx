"use client";
import { memo, useEffect, useEffectEvent, useMemo, useRef, useState, type PointerEvent } from "react";
import { CalendarIcon } from "@/components/common/icons";
import { stagger } from "@/components/common/motion";
import { EmptyNote, EmptyState } from "@/components/common/States";
import { Button } from "@/components/common/ui";
import ui from "@/components/common/ui.module.css";
import { dateLabel, datePlus, eventDates, listedDates, type CalendarEvent } from "@/lib/calendar";
import type { Group } from "@/lib/group-types";
import { DayEvents, DayHeading, type DayProps } from "./CalendarDay";
import { HiddenNote, layersByDay } from "./CalendarSide";
import styles from "./CalendarAgenda.module.css";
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
    const [start, listed] = listedDates(event);
    // One from the night before is under the first day, on which it ends.
    const end = listed < first && eventDates(event).end.date >= first ? first : listed;
    const last = until && end > until ? until : end;
    let day = start < first ? first : start;
    for (let i = 0; day <= last && i < agendaSpan; i++, day = datePlus(day, 1)) {
      const list = days.get(day);
      if (list) list.push(event);
      else days.set(day, [event]);
    }
  }
  return [...days].sort(([a], [b]) => a.localeCompare(b));
}

/** Its days' sections, for useDayInView. */
const dayId = (day: string) => `agenda-${day}`;

/** Every event from its first day (today, at first) on, by day; Show more adds the next ones under them. */
export function Agenda({
  agenda,
  date,
  known,
  settled,
  slide,
  moreEvents,
  loadingMore,
  hiddenCount,
  onShowHidden,
  onShowMore,
  ...props
}: DayProps & {
  /** Its days and their events (agendaByDay), from `date` on. */
  agenda: [string, CalendarEvent[]][];
  date: string;
  /** Its events are here: a day without any is a free one. */
  known: boolean;
  /** Its rows have come in once (useSettled). */
  settled: boolean;
  slide: string;
  moreEvents: boolean;
  loadingMore: boolean;
  /** How many of its events are in calendars hidden on this device. */
  hiddenCount: number;
  onShowHidden: () => void;
  onShowMore: () => void;
}) {
  const { now } = props;
  if (!agenda.length)
    return (
      <div key={`agenda:${date}`} className={styles.agenda} data-slide={slide}>
        <EmptyState
          icon={<CalendarIcon />}
          text={`${hiddenCount ? "Nothing showing" : "Nothing planned"} from ${
            date === now ? "today" : dateLabel(date, { day: "numeric", month: "long", year: "numeric" })
          } on.`}
          hint={hiddenCount ? undefined : "Add something with +, as you would say it: “Dinner fri 8pm”."}
        />
        <HiddenNote count={hiddenCount} onShow={onShowHidden} />
      </div>
    );
  // Its first day is always there: it is the one asked for, whether it has anything or not.
  const days: [string, CalendarEvent[]][] = agenda[0][0] === date ? agenda : [[date, []], ...agenda];
  return (
    <div key={`agenda:${date}`} className={styles.agenda} data-slide={slide}>
      {days.map(([day, onDay], i) => (
        <section
          key={day}
          id={dayId(day)}
          data-agenda-day={day}
          className={styles.day}
          aria-labelledby={`${dayId(day)}-name`}
          style={stagger(i, settled)}
        >
          <DayHeading id={`${dayId(day)}-name`} day={day} now={now} />
          <DayEvents
            {...props}
            day={day}
            events={onDay}
            tomorrow={day === now ? days.find(([next]) => next === datePlus(now, 1))?.[1] : undefined}
            hidden={hiddenCount > 0 || !known}
            empty={
              <EmptyNote icon={<CalendarIcon />}>
                {hiddenCount || !known ? "Nothing showing." : "Nothing planned."}
              </EmptyNote>
            }
          />
        </section>
      ))}
      <HiddenNote count={hiddenCount} onShow={onShowHidden} />
      {moreEvents && (
        <Button variant="soft" className={styles.showMore} busy={loadingMore} onClick={onShowMore}>
          Show more
        </Button>
      )}
    </div>
  );
}

/**
 * The agenda's day at the top of the screen, under the strip, as the page scrolls; null
 * at its top, where the first day is. `active`: only while the agenda is what shows.
 */
export function useDayInView(active: boolean, first: string): string | null {
  const [seen, setSeen] = useState<{ first: string; day: string } | null>(null);
  const look = useEffectEvent(() => {
    const top = (document.querySelector("[data-agenda-strip]")?.getBoundingClientRect().bottom ?? 0) + 24;
    let day = first;
    if (window.scrollY > 0)
      for (const section of document.querySelectorAll<HTMLElement>("[data-agenda-day]")) {
        if (section.getBoundingClientRect().top > top) break;
        day = section.dataset.agendaDay!;
      }
    setSeen((was) => (was?.day === day && was.first === first ? was : { first, day }));
  });
  useEffect(() => {
    if (!active) return;
    let frame = 0;
    const scrolled = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(look);
    };
    window.addEventListener("scroll", scrolled, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", scrolled);
    };
  }, [active]);
  return active && seen?.first === first && seen.day !== first ? seen.day : null;
}

/**
 * A phone's agenda: a week's days over it, the one at the top of the agenda marked, each with a dot
 * of each calendar with events that day; a tap starts the agenda on that day, a swipe goes a week on or back.
 */
export const WeekStrip = memo(function WeekStrip({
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
  /** The day marked. */
  date: string;
  now: string;
  group: Group;
  onPick: (day: string) => void;
  /** Swiped: a week on (1) or back (-1). */
  onWeek: (direction: number) => void;
}) {
  const stripLayers = useMemo(
    () => layersByDay(events, shown, group, weekDays[0], weekDays[6]),
    [events, shown, group, weekDays],
  );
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
      data-agenda-strip=""
      onPointerDown={(e) => (swipe.current = { x: e.clientX, y: e.clientY })}
      onPointerUp={swipeEnd}
      onPointerCancel={() => (swipe.current = null)}
    >
      {weekDays.map((day) => {
        const { colors, count } = stripLayers.get(day) ?? { colors: [], count: 0 };
        return (
          <button
            key={day}
            type="button"
            className={styles.stripDay}
            aria-pressed={day === date}
            aria-current={day === now ? "date" : undefined}
            onClick={() => onPick(day)}
          >
            <span className={styles.stripName}>{dateLabel(day, { weekday: "short" })}</span>{" "}
            <span className={styles.stripNumber}>{Number(day.slice(-2))}</span>
            <span className={ui.srOnly}>
              {` ${dateLabel(day, { month: "long" })}${count ? `, ${count} ${count === 1 ? "event" : "events"}` : ""}`}
            </span>
            <span className={`${side.dots} ${styles.stripDots}`} aria-hidden="true">
              {colors.slice(0, 3).map((color) => (
                <i key={color} style={{ background: color }} />
              ))}
            </span>
          </button>
        );
      })}
    </div>
  );
});
