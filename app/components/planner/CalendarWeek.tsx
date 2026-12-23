"use client";
import { useLayoutEffect, useMemo, useRef, type CSSProperties, type MouseEvent } from "react";
import ui from "@/components/common/ui.module.css";
import { dateLabel, inAllDayRow, layoutDay, layoutWeek, localParts, type CalendarEvent } from "@/lib/calendar";
import type { Group } from "@/lib/group-types";
import { clockMinutes, clockTime } from "./calendar-view";
import { EventButton } from "./CalendarEvent";
import eventStyles from "./CalendarEvent.module.css";
import styles from "./CalendarWeek.module.css";

/**
 * The week: its seven days side by side under their names, its events of a day or more in a row over
 * them, the others among the day's hours, as tall as they are long (layoutDay), with now's line on today.
 * A day's name adds an event on it; a click among its hours, at that time.
 */
export function WeekGrid({
  weekDays,
  events,
  loaded,
  now,
  clockNow,
  slide,
  group,
  onOpen,
  onAdd,
}: {
  weekDays: string[];
  events: CalendarEvent[];
  /** Whether its own events are in, not still the week before's. */
  loaded: boolean;
  /** Today, and the time (Calendar.tsx). */
  now: string;
  clockNow: number;
  slide: string;
  group: Group;
  onOpen: (event: CalendarEvent) => void;
  onAdd: (day: string, time?: string) => void;
}) {
  const grid = useRef<HTMLDivElement>(null);
  const weekStart = weekDays[0];
  // Its events of a day or more in lanes over its days (as a month's week), the others among each day's hours.
  const weekAllDay = useMemo(() => layoutWeek(weekDays, events.filter(inAllDayRow)), [weekDays, events]);
  const weekTimed = useMemo(() => weekDays.map((day) => layoutDay(day, events)), [weekDays, events]);
  const nowParts = localParts(new Date(clockNow));
  const nowMinutes = clockMinutes(nowParts.time);
  // A week opens at 07:00, or with now a third of the way down where that is later in the day: once its
  // events are in, as its row of whole days' events (over the hours) is as tall as they need.
  const scrolledWeek = useRef<string | null>(null);
  useLayoutEffect(() => {
    // The box the grid scrolls in (Calendar.tsx).
    const box = grid.current?.parentElement;
    const column = box?.querySelector<HTMLElement>(`.${styles.dayColumn}`);
    if (!loaded || !box || !column || scrolledWeek.current === weekStart) return;
    scrolledWeek.current = weekStart;
    const hour = column.offsetHeight / 24;
    const head = box.querySelector<HTMLElement>(`.${styles.weekHead}`)?.offsetHeight ?? 0;
    const visible = box.clientHeight - head;
    // 07:00's label is half above its line: a little before, so it shows whole.
    let top = 7 * hour - 10;
    const nowAt = (nowMinutes / 60) * hour;
    if (weekDays.includes(nowParts.date) && nowAt > top + visible - hour) top = nowAt - visible / 3;
    box.scrollTop = Math.max(0, top);
  }, [weekStart, weekDays, nowMinutes, nowParts.date, loaded]);

  // A click among a day's hours adds an event there, at the half hour above it.
  function addAt(e: MouseEvent<HTMLDivElement>, day: string) {
    const box = e.currentTarget.getBoundingClientRect();
    const halfHours = Math.floor(((e.clientY - box.top) / box.height) * 48);
    onAdd(day, clockTime(Math.min(Math.max(halfHours, 0), 47) * 30));
  }

  return (
    <div ref={grid} key={`week:${weekStart}`} className={styles.week} data-slide={slide} data-compact-targets>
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
            <span>{dateLabel(day, { weekday: "short" })}</span>
            <span className={styles.weekDayNumber}>{Number(day.slice(-2))}</span>
            <span className={ui.srOnly}>
              , add event on {dateLabel(day, { weekday: "long", day: "numeric", month: "long" })}
            </span>
          </button>
        ))}
        <span className={styles.allDayLabel} aria-hidden="true">
          All day
        </span>
        <div className={`${styles.allDayRow} ${eventStyles.inAllDay}`}>
          {weekAllDay.map((item) => (
            <div
              key={item.event.id}
              style={{ gridColumn: `${item.col + 1} / span ${item.span}`, gridRow: item.lane + 1 }}
            >
              <EventButton event={item.event} group={group} onOpen={onOpen} />
            </div>
          ))}
        </div>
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
          {weekTimed[i]?.map((item) => (
            <EventButton key={item.event.id} event={item.event} group={group} onOpen={onOpen} timed={item} />
          ))}
          {day === nowParts.date && (
            <span className={styles.nowLine} style={{ "--at": nowMinutes } as CSSProperties} aria-hidden="true" />
          )}
        </div>
      ))}
    </div>
  );
}
