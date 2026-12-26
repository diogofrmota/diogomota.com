"use client";
import { memo, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { EmptyNote, Loading, Skeleton, SkeletonRows } from "@/components/common/States";
import { CalendarIcon } from "@/components/common/icons";
import ui from "@/components/common/ui.module.css";
import { dateLabel, datePlus, layoutWeek, listedDates, localParts, type CalendarEvent } from "@/lib/calendar";
import type { Group } from "@/lib/group-types";
import { useCalendarDrag } from "./calendar-drag";
import { canMove, type Shift } from "./calendar-move";
import { DayEvents, DayHeading, longDay, type DayProps } from "./CalendarDay";
import { EventButton, eventStyle } from "./CalendarEvent";
import { HiddenNote } from "./CalendarSide";
import eventStyles from "./CalendarEvent.module.css";
import { useDayGrid } from "./useDayGrid";
import styles from "./CalendarMonth.module.css";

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
/** The month's weeks, of the six loaded: as many as it has. */
export const weeksOf = (days: readonly string[], month: string) =>
  Array.from({ length: 6 }, (_, w) => days.slice(w * 7, w * 7 + 7)).filter((week) =>
    week.some((day) => day.startsWith(month)),
  );

type MonthProps = {
  /** Its six weeks' days, from the Monday of its first. */
  days: string[];
  /** The month shown, by one of its days. */
  date: string;
  /** Those shown of its six weeks. */
  events: CalendarEvent[];
  now: string;
  slide: string;
  group: Group;
  /** Its events are here: until then, an empty day isn't a free one. */
  known: boolean;
  /** They are on their way: grey shapes in their place. */
  loading: boolean;
};

/** How many lanes of events a day has room for, and whether their times fit: measured, as it depends on the window and the size of the text. */
function useLanes(first: string, weeks: number) {
  const grid = useRef<HTMLDivElement>(null);
  const [lanes, setLanes] = useState(3);
  const [times, setTimes] = useState(true);
  useLayoutEffect(() => {
    const at = grid.current!;
    const measure = () => {
      const cell = at.querySelector<HTMLElement>("[data-cell]");
      const number = cell?.querySelector<HTMLElement>("[data-day]");
      if (!cell || !number) return;
      const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
      const room = cell.clientHeight - (number.offsetTop - cell.offsetTop) - number.offsetHeight - 2;
      setLanes(Math.max(1, Math.floor(room / (1.375 * rem + 2))));
      setTimes(cell.clientWidth >= 6 * rem);
    };
    measure();
    const sizes = new ResizeObserver(measure);
    sizes.observe(at);
    return () => sizes.disconnect();
    // Another month is another element.
  }, [first, weeks]);
  return { grid, lanes, times };
}

const count = (n: number, name: string) => (n ? `, ${n} ${name}${n === 1 ? "" : "s"}` : "");
const countOf = (events: readonly CalendarEvent[]) => {
  const due = events.filter((event) => event.task).length;
  return count(events.length - due, "event") + count(due, "task");
};
const noEvents: CalendarEvent[] = [];
/** How many grey shapes a day has while its events load: 0 to 2, not the same each day. */
const shapesOn = (week: number, col: number) => [1, 0, 2, 1, 0, 1, 1][(week * 3 + col) % 7];

/**
 * A wide month, week by week: each event in its lane (layoutWeek), one of several days a bar across them,
 * as many as a day has room for. One stop for Tab: the arrow keys go from day to day, Enter goes into a
 * day's events (the arrows go from one to the next, Escape comes back) or adds one to an empty day.
 * data-compact-targets: a day's events and "+N more" are smaller than a finger (e2e/checks.ts).
 */
export const MonthGrid = memo(function MonthGrid({
  days,
  date,
  events,
  byDay,
  now,
  slide,
  group,
  known,
  loading,
  fresh,
  onOpen,
  onAdd,
  onMore,
  onMove,
}: MonthProps & {
  /** Each day's events (calendar-days.ts). */
  byDay: ReadonlyMap<string, CalendarEvent[]>;
  fresh: string | null;
  onOpen: (event: CalendarEvent) => void;
  onAdd: (day: string) => void;
  /** All of a day's events ("+1 more"). */
  onMore: (day: string) => void;
  onMove: (event: CalendarEvent, shift: Shift) => void;
}) {
  const month = date.slice(0, 7);
  const weeks = useMemo(() => weeksOf(days, month), [days, month]);
  const shownDays = useMemo(() => weeks.flat(), [weeks]);
  const keys = useDayGrid(shownDays, date);
  const placed = useMemo(() => weeks.map((week) => layoutWeek(week, events)), [weeks, events]);
  const { grid, lanes, times } = useLanes(days[0], weeks.length);
  const { drag, start } = useCalendarDrag(onMove);

  const dayAt = ({ x, y }: { x: number; y: number }) =>
    document
      .elementsFromPoint(x, y)
      .map((element) => element.closest<HTMLElement>("[data-cell]")?.dataset.cell)
      .find(Boolean);
  const readShift = (at: { x: number; y: number }, from: { x: number; y: number }): Shift | null => {
    const [to, was] = [dayAt(at), dayAt(from)];
    return to && was ? { days: Math.round((Date.parse(to) - Date.parse(was)) / 86_400_000) } : null;
  };
  // The days it would be on, and what the pointer carries.
  const target = drag && listedDates(drag.event).map((day) => datePlus(day, drag.shift.days));

  function onKeyDown(e: KeyboardEvent<HTMLElement>) {
    const at = e.target as HTMLElement;
    const day = at.dataset.day;
    if (day) {
      const first = byDay.get(day)?.length ? eventsIn(day)[0] : null;
      // The browser's click for Enter would add one: it does on a day with nothing.
      if (e.key === "Enter" && first) {
        e.preventDefault();
        first.focus();
        return;
      }
      return keys.grid.onKeyDown(e);
    }
    const own = at.closest<HTMLElement>("[data-cell]")?.dataset.cell;
    if (!own || !["ArrowDown", "ArrowUp", "Escape"].includes(e.key)) return;
    e.preventDefault();
    const all = eventsIn(own);
    const next = e.key === "Escape" ? null : all[all.indexOf(at) + (e.key === "ArrowDown" ? 1 : -1)];
    if (next) next.focus();
    else if (e.key !== "ArrowDown") grid.current?.querySelector<HTMLElement>(`button[data-day="${own}"]`)?.focus();
  }
  /** A day's events that start in its cell, and its "+N more". */
  const eventsIn = (day: string) => [
    ...(grid.current?.querySelectorAll<HTMLElement>(`[data-cell="${day}"] > button:not([data-day])`) ?? []),
  ];

  return (
    <div
      key={`month:${days[0]}`}
      ref={grid}
      role={keys.grid.role}
      onKeyDown={onKeyDown}
      aria-label={monthLabel(date)}
      className={`${styles.month} ${eventStyles.inMonth}`}
      style={{ "--weeks": weeks.length } as CSSProperties}
      data-slide={slide}
      data-compact-targets
      data-rows=""
      data-dragging={drag ? "" : undefined}
    >
      <Weekdays days={days} weekday="short" />
      {/* A click anywhere on a day, but on an event, adds an event that day; its number is the button for the
        keyboard and screen readers. */}
      {weeks.map((week, w) => {
        // Where a day of the week has more than there is room for, the last lane says how many.
        const over = placed[w].some((item) => item.lane >= lanes);
        const room = over ? lanes - 1 : lanes;
        return (
          <div key={week[0]} role="row" className={styles.row}>
            {week.map((day, col) => {
              const covering = placed[w].filter((item) => item.col <= col && col < item.col + item.span);
              const more = covering.filter((item) => item.lane >= room).length;
              const used = Math.min(room, Math.max(0, ...covering.map((item) => item.lane + 1)));
              const onDay = byDay.get(day) ?? noEvents;
              return (
                <div
                  key={day}
                  data-cell={day}
                  className={`${styles.cell} ${day.startsWith(month) ? "" : styles.outside}`}
                  data-target={(target && day >= target[0] && day <= target[1]) || undefined}
                  role="gridcell"
                  onClick={() => onAdd(day)}
                >
                  <button
                    {...keys.day(day)}
                    type="button"
                    className={`${styles.dayNumber} ${day === now ? styles.today : ""}`}
                    aria-current={day === now ? "date" : undefined}
                    aria-label={`${longDay(day)}${onDay.length ? countOf(onDay) : known ? ", add event" : ""}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onAdd(day);
                    }}
                  >
                    {Number(day.slice(-2))}
                  </button>
                  {Array.from({ length: used }, (_, lane) => {
                    const item = covering.find((each) => each.lane === lane);
                    // An event's bar starts on its first day in the week; the days after it keep its lane free.
                    if (item?.col !== col)
                      return <span key={`lane-${lane}`} className={styles.lane} aria-hidden="true" />;
                    const { event } = item;
                    return (
                      <EventButton
                        key={event.id}
                        event={event}
                        group={group}
                        onOpen={onOpen}
                        onDrag={canMove(event) ? (press) => start(press, event, readShift) : undefined}
                        tabIndex={-1}
                        span={item.span}
                        time={times && localParts(event.startsAt).date === day}
                        dimmed={drag?.event.id === event.id}
                        fresh={!!fresh && (event.id === fresh || event.series?.id === fresh)}
                      />
                    );
                  })}
                  {loading &&
                    !covering.length &&
                    Array.from({ length: shapesOn(w, col) }, (_, i) => (
                      <Skeleton key={i} className={styles.shape} width={`${i ? 58 : 86}%`} height="1.125rem" />
                    ))}
                  {more > 0 && (
                    <button
                      type="button"
                      className={styles.more}
                      tabIndex={-1}
                      onClick={(e) => {
                        e.stopPropagation();
                        onMore(day);
                      }}
                    >
                      +{more} more<span className={ui.srOnly}> on {longDay(day)}</span>
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        );
      })}
      {drag && (
        <span className={styles.carried} style={{ ...eventStyle(drag.event, group), left: drag.x, top: drag.y }}>
          {drag.event.title}
        </span>
      )}
    </div>
  );
});

/** The most bars a phone's day shows: its events are listed under the month. */
const phoneBars = 4;

/**
 * A phone's month: each day its number and a bar in its people's color for each event, one of several
 * days across them. A tap on a day picks it: its events are listed under the month (DayList).
 */
export const PhoneMonth = memo(function PhoneMonth({
  days,
  date,
  events,
  byDay,
  now,
  slide,
  group,
  known,
  loading,
  hiddenByDay,
  pickedDay,
  onPick,
}: MonthProps & {
  byDay: ReadonlyMap<string, CalendarEvent[]>;
  /** Those in calendars hidden on this device: a day with only them isn't a free one either. */
  hiddenByDay: ReadonlyMap<string, CalendarEvent[]>;
  pickedDay: string;
  onPick: (day: string) => void;
}) {
  const month = date.slice(0, 7);
  const weeks = useMemo(() => weeksOf(days, month), [days, month]);
  const shownDays = useMemo(() => weeks.flat(), [weeks]);
  const keys = useDayGrid(shownDays, pickedDay);
  // A day's tasks are one bar between them: how many is under the month.
  const placed = useMemo(() => {
    const days = new Set<string>();
    const bars = events.filter(({ task, startsAt }) => !task || (!days.has(startsAt) && days.add(startsAt)));
    return weeks.map((week) => layoutWeek(week, bars));
  }, [weeks, events]);
  return (
    <div
      key={`month:${days[0]}`}
      {...keys.grid}
      aria-label={monthLabel(date)}
      className={`${styles.month} ${styles.phoneMonth}`}
      style={{ "--weeks": weeks.length } as CSSProperties}
      data-slide={slide}
    >
      <Weekdays days={days} weekday="narrow" />
      {weeks.map((week, w) => (
        <div key={week[0]} role="row" className={styles.row}>
          {week.map((day, col) => {
            const onDay = byDay.get(day) ?? noEvents;
            const hidden = hiddenByDay.get(day)?.length ?? 0;
            const said = onDay.length
              ? countOf(onDay)
              : !known
                ? ""
                : hidden
                  ? `, ${hidden} in hidden calendars`
                  : ", nothing planned";
            return (
              <div
                key={day}
                className={`${styles.cell} ${day.startsWith(month) ? "" : styles.outside}`}
                role="gridcell"
              >
                <button
                  {...keys.day(day)}
                  type="button"
                  className={styles.phoneDay}
                  aria-current={day === now ? "date" : undefined}
                  aria-label={`${longDay(day)}${said}`}
                  aria-pressed={day === pickedDay}
                  onClick={() => onPick(day)}
                >
                  <span className={styles.phoneNumber}>{Number(day.slice(-2))}</span>
                </button>
                {loading &&
                  !onDay.length &&
                  Array.from({ length: shapesOn(w, col) }, (_, lane) => (
                    <Skeleton
                      key={lane}
                      className={`${styles.bar} ${styles.shape}`}
                      width=""
                      height=""
                      style={{ "--span": 1, "--lane": lane } as CSSProperties}
                    />
                  ))}
                {placed[w]
                  .filter((item) => item.col === col && item.lane < phoneBars)
                  .map(({ event, span, lane }) => {
                    const style = eventStyle(event, group);
                    return (
                      <span
                        key={event.id}
                        className={styles.bar}
                        data-two={"--member-2" in style ? "" : undefined}
                        data-task={event.task ? "" : undefined}
                        style={{ ...style, "--span": span, "--lane": lane } as CSSProperties}
                        aria-hidden="true"
                      />
                    );
                  })}
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
});

/** The day picked in a phone's month (today, or the month's first): its events, as in the agenda. */
export function DayList({
  day,
  byDay,
  loading,
  known,
  hiddenCount,
  onShowHidden,
  ...props
}: DayProps & {
  day: string;
  byDay: ReadonlyMap<string, CalendarEvent[]>;
  loading: boolean;
  /** Its events are here: without any, it is a free day. */
  known: boolean;
  /** Those in calendars hidden on this device. */
  hiddenCount: number;
  onShowHidden: () => void;
}) {
  return (
    <section className={styles.dayList} aria-labelledby="picked-day">
      <DayHeading id="picked-day" day={day} now={props.now} />
      {loading ? (
        <Loading label="Loading that day…" className={styles.dayShape}>
          <SkeletonRows rows={3} lead={false} />
        </Loading>
      ) : (
        <DayEvents
          key={day}
          {...props}
          day={day}
          events={byDay.get(day) ?? noEvents}
          tomorrow={byDay.get(datePlus(day, 1))}
          hidden={hiddenCount > 0 || !known}
          empty={
            <EmptyNote icon={<CalendarIcon />}>
              {hiddenCount || !known ? "Nothing showing." : "Nothing planned."}
            </EmptyNote>
          }
        />
      )}
      <HiddenNote count={hiddenCount} onShow={onShowHidden} />
    </section>
  );
}
