"use client";
import { useMemo } from "react";
import ui from "@/components/common/ui.module.css";
import { dateLabel, dayOfEvent, eventDates, layoutWeek, localParts, type CalendarEvent } from "@/lib/calendar";
import type { Group } from "@/lib/group-types";
import { agendaDay } from "./calendar-view";
import { EventButton, eventColors, membersOf, timeThere } from "./CalendarEvent";
import { HiddenNote } from "./CalendarSide";
import eventStyles from "./CalendarEvent.module.css";
import { useDayGrid } from "./useDayGrid";
import styles from "./CalendarMonth.module.css";

/** The events a day of the month shows; past them, "+1 more" (and so on). */
const monthEvents = 2;
/** The events a phone's day of the month shows, each its title; past them, "+1" (and so on). */
const phoneEvents = 2;

/** The names of the days, the first row of the month's grid. */
function Weekdays({ days, weekday }: { days: readonly string[]; weekday: "short" | "narrow" }) {
  return (
    <div role="row" className={styles.row}>
      {days.slice(0, 7).map((day) => (
        <div key={day} role="columnheader" aria-label={dateLabel(day, { weekday: "long" })} className={styles.weekday}>
          {dateLabel(day, { weekday })}
        </div>
      ))}
    </div>
  );
}
const monthLabel = (date: string) => dateLabel(date, { month: "long", year: "numeric" });
const weeksOf = (days: readonly string[]) => Array.from({ length: 6 }, (_, w) => days.slice(w * 7, w * 7 + 7));

/** The events of a day: those of whole days first, then by when they start, then the tasks due. */
const eventsOn = (day: string, events: CalendarEvent[]) =>
  events
    .filter((event) => {
      const { start, end } = eventDates(event);
      return start.date <= day && end.date >= day;
    })
    .sort(
      (a, b) =>
        Number(!!a.task) - Number(!!b.task) ||
        Number(b.allDay) - Number(a.allDay) ||
        a.startsAt.localeCompare(b.startsAt),
    );

type MonthProps = {
  /** Its six weeks' days, from the Monday of its first. */
  days: string[];
  /** The month shown, by one of its days. */
  date: string;
  events: CalendarEvent[];
  now: string;
  slide: string;
  group: Group;
};

/**
 * A wide month, week by week: each event in its lane (layoutWeek), one of several days a bar across them.
 * data-compact-targets: a day's number, events and "+N more" are smaller than a finger (e2e/checks.ts).
 */
export function MonthGrid({
  days,
  date,
  events,
  now,
  slide,
  group,
  onOpen,
  onAdd,
  onMore,
}: MonthProps & {
  onOpen: (event: CalendarEvent) => void;
  onAdd: (day: string) => void;
  /** All of a day's events ("+1 more"). */
  onMore: (day: string) => void;
}) {
  const weeks = useMemo(() => weeksOf(days), [days]);
  const keys = useDayGrid(days, date);
  const weekEvents = useMemo(() => weeks.map((week) => layoutWeek(week, events)), [weeks, events]);
  return (
    <div
      key={`month:${days[0]}`}
      {...keys.grid}
      aria-label={monthLabel(date)}
      className={`${styles.month} ${eventStyles.inMonth}`}
      data-slide={slide}
      data-compact-targets
    >
      <Weekdays days={days} weekday="short" />
      {/* A tap anywhere on a day, but on an event, adds an event that day; its number is the button for keyboards and screen readers.
        Its first two lanes, then "+1 more" (and so on), which opens the day in the agenda with all of them. */}
      {weeks.map((week, w) => (
        <div key={week[0]} role="row" className={styles.row}>
          {week.map((day, col) => {
            const covering = weekEvents[w].filter((item) => item.col <= col && col < item.col + item.span);
            const hidden = covering.filter((item) => item.lane >= monthEvents).length;
            const lanes = Math.min(monthEvents, Math.max(0, ...covering.map((item) => item.lane + 1)));
            const label = dateLabel(day, { weekday: "long", day: "numeric", month: "long" });
            return (
              <div
                key={day}
                className={`${styles.cell} ${day.slice(0, 7) !== date.slice(0, 7) ? styles.outside : ""}`}
                role="gridcell"
                onClick={() => onAdd(day)}
              >
                <button
                  {...keys.day(day)}
                  className={`${styles.dayNumber} ${day === now ? styles.today : ""}`}
                  aria-label={`${label}, add event`}
                  onClick={(e) => {
                    e.stopPropagation();
                    onAdd(day);
                  }}
                >
                  {Number(day.slice(-2))}
                </button>
                {Array.from({ length: lanes }, (_, lane) => {
                  const item = covering.find((each) => each.lane === lane);
                  // An event's bar starts on its first day in the week; the days after it keep its lane free.
                  if (item?.col === col) {
                    const startDay = eventDates(item.event).start.date;
                    return (
                      <EventButton
                        key={item.event.id}
                        event={item.event}
                        group={group}
                        onOpen={onOpen}
                        span={item.span}
                        time={startDay === day}
                      />
                    );
                  }
                  return <span key={`lane-${lane}`} className={styles.lane} aria-hidden="true" />;
                })}
                {hidden > 0 && (
                  <button
                    className={styles.more}
                    onClick={(e) => {
                      e.stopPropagation();
                      onMore(day);
                    }}
                  >
                    +{hidden} more<span className={ui.srOnly}> on {label}</span>
                  </button>
                )}
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}

/**
 * A phone's month: each day its number and its first two events, each a short bar of its color with
 * its title in it (fading out where a seventh of a phone is too narrow for it), then "+1" (and so
 * on). A tap on a day picks it: its events are listed under the month, in full (DayList).
 */
export function PhoneMonth({
  days,
  date,
  events,
  now,
  slide,
  group,
  loading,
  hiddenEvents,
  pickedDay,
  onPick,
}: MonthProps & {
  /** Its events aren't here yet: an empty day isn't a free one. */
  loading: boolean;
  /** Those in calendars hidden on this device: a day with only them isn't a free one either. */
  hiddenEvents: CalendarEvent[];
  pickedDay: string;
  onPick: (day: string) => void;
}) {
  const keys = useDayGrid(days, pickedDay);
  return (
    <div
      key={`month:${days[0]}`}
      {...keys.grid}
      aria-label={monthLabel(date)}
      className={`${styles.month} ${styles.phoneMonth}`}
      data-slide={slide}
      data-compact-targets
    >
      <Weekdays days={days} weekday="narrow" />
      {weeksOf(days).map((week) => (
        <div key={week[0]} role="row" className={styles.row}>
          {week.map((day) => {
            const onDay = eventsOn(day, events);
            const label = dateLabel(day, { weekday: "long", day: "numeric", month: "long" });
            const isPicked = day === pickedDay;
            const hidden = eventsOn(day, hiddenEvents).length;
            const due = onDay.filter((event) => event.task).length;
            const count = onDay.length
              ? [
                  [onDay.length - due, "event"],
                  [due, "task"],
                ]
                  .map(([n, name]) => (n ? `, ${n} ${name}${n === 1 ? "" : "s"}` : ""))
                  .join("")
              : loading
                ? ""
                : hidden
                  ? `, ${hidden} in hidden calendars`
                  : ", nothing planned";
            return (
              <div
                key={day}
                className={`${styles.cell} ${day.slice(0, 7) !== date.slice(0, 7) ? styles.outside : ""}`}
                data-picked={isPicked || undefined}
                role="gridcell"
                onClick={() => onPick(day)}
              >
                <button
                  {...keys.day(day)}
                  className={`${styles.dayNumber} ${day === now ? styles.today : ""}`}
                  aria-label={`${label}${count}`}
                  aria-pressed={isPicked}
                  onClick={(e) => {
                    e.stopPropagation();
                    onPick(day);
                  }}
                >
                  {Number(day.slice(-2))}
                </button>
                <span className={styles.bars} aria-hidden="true">
                  {onDay.slice(0, phoneEvents).map((event) => (
                    <span
                      key={event.id}
                      className={styles.bar}
                      data-split={membersOf(event, group).length > 1 || undefined}
                      style={eventColors(event, group)}
                    >
                      <span className={styles.barTitle}>{event.title}</span>
                    </span>
                  ))}
                  {onDay.length > phoneEvents && <span className={styles.barsMore}>+{onDay.length - phoneEvents}</span>}
                </span>
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}

/** The day picked in a phone's month (today, or the month's first): its events. */
export function DayList({
  day,
  events,
  now,
  loading,
  hiddenEvents,
  onShowHidden,
  group,
  onOpen,
}: {
  day: string;
  events: CalendarEvent[];
  now: string;
  loading: boolean;
  /** Those in calendars hidden on this device. */
  hiddenEvents: CalendarEvent[];
  onShowHidden: () => void;
  group: Group;
  onOpen: (event: CalendarEvent) => void;
}) {
  const onDay = eventsOn(day, events);
  const hidden = eventsOn(day, hiddenEvents).length;
  return (
    <section className={`${styles.dayList} ${eventStyles.events} ${eventStyles.inDay}`} aria-labelledby="picked-day">
      <h3 id="picked-day">
        <time dateTime={day}>{agendaDay(day, now)}</time>
      </h3>
      {onDay.length ? (
        <ul>
          {onDay.map((event) => {
            const { start, end } = eventDates(event);
            const from = start.date === day ? localParts(event.startsAt).time : "…";
            const until = end.date === day ? localParts(event.endsAt).time : "…";
            return (
              <li key={event.id}>
                <span className={eventStyles.agendaTime}>
                  {event.task ? "Task" : event.allDay ? "All day" : `${from} – ${until}`}
                  {timeThere(event) && <span className={eventStyles.there}>{timeThere(event)}</span>}
                </span>
                <EventButton event={event} group={group} onOpen={onOpen} note={dayOfEvent(event, day)} />
              </li>
            );
          })}
        </ul>
      ) : (
        !loading && <p className={ui.muted}>{hidden ? "Nothing showing." : "Nothing planned."}</p>
      )}
      <HiddenNote count={hidden} onShow={onShowHidden} />
    </section>
  );
}
