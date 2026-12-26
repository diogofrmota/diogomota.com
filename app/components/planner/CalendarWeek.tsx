"use client";
import { memo, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent } from "react";
import { Skeleton } from "@/components/common/States";
import ui from "@/components/common/ui.module.css";
import {
  dateLabel,
  datePlus,
  inAllDayRow,
  layoutDay,
  layoutWeek,
  listedDates,
  localParts,
  type CalendarEvent,
} from "@/lib/calendar";
import type { Group } from "@/lib/group-types";
import { useCalendarDrag } from "./calendar-drag";
import { canMove, resizedBy, shifted, shortestDrag, type Shift } from "./calendar-move";
import { clockMinutes, clockTime } from "./calendar-view";
import { longDay } from "./CalendarDay";
import { EventButton, eventStyle, placeOf } from "./CalendarEvent";
import eventStyles from "./CalendarEvent.module.css";
import member from "./parts/member.module.css";
import styles from "./CalendarWeek.module.css";

/** Where a day's grey shapes are while its events load, in minutes: not the same each day. */
const shapesOn = (col: number): [number, number][] =>
  [
    [540 + ((col * 90) % 240), 600 + ((col * 90) % 240)] as [number, number],
    [900 + ((col * 150) % 270), 990 + ((col * 150) % 270)] as [number, number],
  ].filter((_, i) => (col + i) % 3 < 2);

type Point = { x: number; y: number };
/** The rows of whole days' events there are, before "+2 more" folds the rest away. */
const allDayRows = 2;

/**
 * The week: its seven days side by side under their names, its events of a day or more in a row over
 * them, the others among the day's hours, as tall as they are long (layoutDay), with now's line on today.
 * A day's name adds an event on it; a click among its hours, at that time. An event is dragged to
 * another day or time, and longer or shorter by its lower edge.
 */
export const WeekGrid = memo(function WeekGrid({
  weekDays,
  events,
  loaded,
  loading,
  now,
  clockNow,
  slide,
  group,
  fresh,
  onOpen,
  onAdd,
  onMove,
}: {
  weekDays: string[];
  events: CalendarEvent[];
  /** Whether its own events are in, not still the week before's. */
  loaded: boolean;
  /** They are on their way: grey shapes in their place, as an empty day looks free. */
  loading: boolean;
  /** Today, and the time (Calendar.tsx). */
  now: string;
  clockNow: number;
  slide: string;
  group: Group;
  fresh: string | null;
  onOpen: (event: CalendarEvent) => void;
  onAdd: (day: string, time?: string) => void;
  onMove: (event: CalendarEvent, shift: Shift) => void;
}) {
  const grid = useRef<HTMLDivElement>(null);
  const weekStart = weekDays[0];
  // Its events of a day or more in lanes over its days (as a month's week), the others among each day's hours.
  const weekAllDay = useMemo(() => layoutWeek(weekDays, events.filter(inAllDayRow)), [weekDays, events]);
  const weekTimed = useMemo(() => weekDays.map((day) => layoutDay(day, events)), [weekDays, events]);
  const rows = Math.max(0, ...weekAllDay.map((item) => item.lane + 1));
  const [allRows, setAllRows] = useState(false);
  const folds = rows > allDayRows + 1;
  const folded = folds && !allRows;
  const nowParts = localParts(new Date(clockNow));
  const nowMinutes = clockMinutes(nowParts.time);
  // A week opens at 07:00, or with now a third of the way down where that is later in the day: and again once
  // its events are in, as its row of whole days' events is as tall as they need, unless it was scrolled meanwhile.
  const scrolled = useRef<{ week: string; loaded: boolean; top: number } | null>(null);
  useLayoutEffect(() => {
    // The box the grid scrolls in (Calendar.tsx).
    const box = grid.current?.parentElement;
    const column = box?.querySelector<HTMLElement>(`.${styles.dayColumn}`);
    if (!box || !column) return;
    const last = scrolled.current?.week === weekStart ? scrolled.current : null;
    if (last && (last.loaded || !loaded)) return;
    if (last && Math.abs(box.scrollTop - last.top) > 1) {
      last.loaded = true;
      return;
    }
    const hour = column.offsetHeight / 24;
    const head = box.querySelector<HTMLElement>(`.${styles.weekHead}`)?.offsetHeight ?? 0;
    const visible = box.clientHeight - head;
    // 07:00's label is half above its line: a little before, so it shows whole.
    let top = 7 * hour - 10;
    const nowAt = (nowMinutes / 60) * hour;
    if (weekDays.includes(nowParts.date) && nowAt > top + visible - hour) top = nowAt - visible / 3;
    box.scrollTop = Math.max(0, top);
    // As far as it goes.
    scrolled.current = { week: weekStart, loaded, top: box.scrollTop };
  }, [weekStart, weekDays, nowMinutes, nowParts.date, loaded]);

  // A click among a day's hours adds an event there, at the half hour above it.
  function addAt(e: MouseEvent<HTMLDivElement>, day: string) {
    const box = e.currentTarget.getBoundingClientRect();
    const halfHours = Math.floor(((e.clientY - box.top) / box.height) * 48);
    onAdd(day, clockTime(Math.min(Math.max(halfHours, 0), 47) * 30));
  }

  const { drag, start } = useCalendarDrag(onMove);
  /** The place of the day under the pointer among the week's, and the minutes from its midnight. */
  function placeAt({ x, y }: Point) {
    const columns = [...grid.current!.querySelectorAll<HTMLElement>(`.${styles.dayColumn}`)].map((column) =>
      column.getBoundingClientRect(),
    );
    const col = columns.findIndex((box) => x < box.right);
    const box = columns[0];
    return { col: col < 0 ? 6 : col, minutes: ((y - box.top) / box.height) * 1440 };
  }
  const byDays = (at: Point, from: Point): Shift => ({ days: placeAt(at).col - placeAt(from).col });
  /** Among the hours, to the nearest quarter: it stays in the day. */
  function byTime(event: CalendarEvent, resize: boolean, pressed: { col: number; minutes: number }) {
    return (at: Point): Shift => {
      const to = placeAt(at);
      const by = Math.round((to.minutes - pressed.minutes) / shortestDrag) * shortestDrag;
      if (resize) return { days: 0, minutes: resizedBy(event, by), endOnly: true };
      const edge = clockMinutes(localParts(event.startsAt).time);
      return { days: to.col - pressed.col, minutes: Math.min(Math.max(by, -edge), 1440 - shortestDrag - edge) };
    };
  }
  // Where it would go: over the hours, with its times.
  const ghost = drag && !inAllDayRow(drag.event) && shifted(drag.event, drag.shift);
  const ghostDays =
    drag && inAllDayRow(drag.event) ? listedDates(drag.event).map((d) => datePlus(d, drag.shift.days)) : null;

  const dragOf = (event: CalendarEvent) =>
    canMove(event)
      ? (press: React.PointerEvent, resize: boolean) => {
          const from = { x: press.clientX, y: press.clientY };
          if (inAllDayRow(event)) return start(press, event, byDays);
          start(press, event, byTime(event, resize, placeAt(from)), resize);
        }
      : undefined;
  const isFresh = (event: CalendarEvent) => !!fresh && (event.id === fresh || event.series?.id === fresh);

  return (
    <div
      ref={grid}
      key={`week:${weekStart}`}
      className={styles.week}
      data-slide={slide}
      data-compact-targets
      data-rows=""
      data-dragging={drag ? (drag.resize ? "resize" : "") : undefined}
    >
      <div className={styles.weekHead}>
        <span aria-hidden="true" />
        {weekDays.map((day) => (
          <button
            key={day}
            type="button"
            className={styles.weekDay}
            data-today={day === now || undefined}
            onClick={() => onAdd(day)}
          >
            <span>{dateLabel(day, { weekday: "short" })}</span>{" "}
            <span className={styles.weekDayNumber}>{Number(day.slice(-2))}</span>
            <span className={ui.srOnly}>, add event on {longDay(day)}</span>
          </button>
        ))}
        {rows > 0 && (
          <span className={styles.allDayLabel} aria-hidden="true">
            All day
          </span>
        )}
        {rows > 0 && (
          <div className={`${styles.allDayRow} ${eventStyles.inAllDay}`}>
            {weekAllDay
              .filter((item) => !folded || item.lane < allDayRows)
              .map((item) => (
                <div
                  key={item.event.id}
                  style={{ gridColumn: `${item.col + 1} / span ${item.span}`, gridRow: item.lane + 1 }}
                >
                  <EventButton
                    event={item.event}
                    group={group}
                    onOpen={onOpen}
                    onDrag={dragOf(item.event)}
                    dimmed={drag?.event.id === item.event.id}
                    fresh={isFresh(item.event)}
                  />
                </div>
              ))}
            {ghostDays && ghostDays[1] >= weekStart && ghostDays[0] <= weekDays[6] && (
              <span
                className={styles.ghostDays}
                style={{
                  ...eventStyle(drag!.event, group),
                  gridColumn: `${Math.max(0, weekDays.indexOf(ghostDays[0])) + 1} / ${
                    ghostDays[1] > weekDays[6] ? 8 : weekDays.indexOf(ghostDays[1]) + 2
                  }`,
                }}
                aria-hidden="true"
              />
            )}
          </div>
        )}
        {folds && (
          <button type="button" className={styles.foldRow} aria-expanded={allRows} onClick={() => setAllRows(!allRows)}>
            {allRows ? "Show fewer" : `${weekAllDay.filter((item) => item.lane >= allDayRows).length} more all day`}
          </button>
        )}
      </div>
      <div className={styles.hours} aria-hidden="true">
        {Array.from({ length: 24 }, (_, hour) => (
          <span key={hour}>{hour ? clockTime(hour * 60) : ""}</span>
        ))}
      </div>
      {weekDays.map((day, i) => (
        <div
          key={day}
          className={styles.dayColumn}
          data-today={day === now || undefined}
          onClick={(e) => addAt(e, day)}
        >
          {loading &&
            shapesOn(i).map(([start, end]) => (
              <Skeleton
                key={start}
                className={`${eventStyles.timed} ${styles.shape}`}
                width=""
                height=""
                style={placeOf({ start, end, column: 0, columns: 1 })}
              />
            ))}
          {weekTimed[i]?.map((item) => (
            <EventButton
              key={item.event.id}
              event={item.event}
              group={group}
              onOpen={onOpen}
              onDrag={dragOf(item.event)}
              timed={item}
              dimmed={drag?.event.id === item.event.id}
              fresh={isFresh(item.event)}
            />
          ))}
          {ghost &&
            layoutDay(day, [{ ...drag.event, ...ghost }]).map((item) => (
              <span
                key="ghost"
                className={`${eventStyles.timed} ${eventStyles.ghost} ${member.fill} ${member.bar}`}
                style={{ ...eventStyle(drag.event, group), ...placeOf(item) }}
                aria-hidden="true"
              >
                <strong>
                  {localParts(ghost.startsAt).time} – {localParts(ghost.endsAt).time}
                </strong>
                <span>{drag.event.title}</span>
              </span>
            ))}
          {day === nowParts.date && (
            <span className={styles.nowLine} style={{ "--at": nowMinutes } as CSSProperties} aria-hidden="true" />
          )}
        </div>
      ))}
    </div>
  );
});
