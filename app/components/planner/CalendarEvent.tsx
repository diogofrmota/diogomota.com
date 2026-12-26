"use client";
import type { CSSProperties, PointerEvent } from "react";
import { BallIcon, CalendarIcon, TasksIcon } from "@/components/common/icons";
import {
  eventDates,
  eventFor,
  followedCalendar,
  inAllDayRow,
  localParts,
  timesThere,
  type CalendarEvent,
  type DayEvent,
} from "@/lib/calendar";
import type { Group } from "@/lib/group-types";
import { memberName } from "@/lib/names";
import { memberStyle, peopleOf, peopleStyle } from "./parts/member-color";
import member from "./parts/member.module.css";
import { People } from "./parts/MemberCircle";
import styles from "./CalendarEvent.module.css";

/** "14:00 in New York": when an event with a time zone of its own starts there. The calendar itself is on Lisbon's clock. */
export function timeThere(event: CalendarEvent): string | null {
  const there = timesThere(event);
  return there && `${there.start.time} in ${there.city}`;
}

/** An event's color: its followed calendar's, or its people's (one look for all of them: Together's). */
export function eventStyle(event: CalendarEvent, group: Group): CSSProperties {
  const followed = followedCalendar(event);
  return followed ? memberStyle(followed.color) : peopleStyle(peopleOf(event.assigneeIds, group, event.isGroup));
}
/** Whether that is the colors of two people, half each (member.module.css, data-two). */
const isTwo = (style: CSSProperties) => ("--member-2" in style ? "" : undefined);

/** Who an event is for, as pictures; a followed calendar's by its icon. Decorative: its row's name says it. */
export function EventPeople({ event, group, size }: { event: CalendarEvent; group: Group; size?: "md" | "lg" }) {
  const followed = followedCalendar(event);
  if (!followed) return <People who={peopleOf(event.assigneeIds, group, event.isGroup)} size={size} />;
  return (
    <span className={styles.followed} data-size={size} style={memberStyle(followed.color)} title={followed.name}>
      {followed.kind === "benfica" ? <BallIcon /> : <CalendarIcon />}
    </span>
  );
}

/** Who it is for, in words. */
export function whoOf(event: CalendarEvent, group: Group): string {
  const followed = followedCalendar(event);
  if (followed) return followed.name;
  if (event.isGroup) return "Group";
  return eventFor(event, new Map(group.members.map((m) => [m.id, memberName(m)])));
}

/** What an event's button is called: "Dentist, 11:00, Ana", with `when` in place of its start and `note` ("day 1 of 2") after. With `timeFirst`, "11:00 Dentist, Ana". */
export function eventName(
  event: CalendarEvent,
  group: Group,
  when?: string | null,
  note?: string | null,
  timeFirst = false,
): string {
  const { task } = event;
  if (task) {
    const names = group.members.filter(({ id }) => event.assigneeIds.includes(id)).map(memberName);
    return [event.title, "Due", `task in ${task.list}`, ...names].join(", ");
  }
  const starts = event.allDay ? "All day" : localParts(event.startsAt).time;
  const what = timeFirst ? [`${starts} ${event.title}`] : [event.title, when ?? starts];
  return [...what, timeThere(event), whoOf(event, group), note].filter(Boolean).join(", ");
}

/**
 * When it is on `day`, as its row says: "11:00 – 11:45", "All day", or, past midnight,
 * "23:15 – 02:45 +1". One of a day or longer says only the end that is that day.
 */
export function timeLine(event: CalendarEvent, day: string): string {
  if (event.allDay) return "All day";
  const [start, end] = [localParts(event.startsAt), localParts(event.endsAt)];
  if (inAllDayRow(event)) {
    if (start.date === day) return `from ${start.time}`;
    return end.date === day ? `until ${end.time}` : "All day";
  }
  // Listed on the day it ends: it is still going from the night before.
  if (start.date < day) return `until ${end.time}`;
  return `${start.time} – ${end.time}${eventDates(event).end.date > start.date ? " +1" : ""}`;
}

/**
 * An event in the month's or the week's grid, as a button that opens it: its people's
 * color in its fill and down its side, and its title. In the month, `span` days wide,
 * its start before its title (`time`); among the week's hours (`timed`), as tall as it
 * is long. Its place says how it looks (CalendarEvent.module.css: .inMonth, .inAllDay).
 */
export function EventButton({
  event,
  group,
  onOpen,
  onDrag,
  tabIndex,
  span,
  time,
  timed,
  dimmed = false,
  fresh = false,
}: {
  event: CalendarEvent;
  group: Group;
  onOpen: (event: CalendarEvent) => void;
  /** Pressed with a mouse, for one that can be dragged. `resize`: on its lower edge. */
  onDrag?: (press: PointerEvent, resize: boolean) => void;
  tabIndex?: number;
  span?: number;
  time?: boolean;
  timed?: DayEvent;
  /** Being dragged: what shows where it would go is over it. */
  dimmed?: boolean;
  /** Just added or moved: it says so once. */
  fresh?: boolean;
}) {
  const followed = followedCalendar(event);
  const { task } = event;
  const starts = localParts(event.startsAt).time;
  // Among the week's hours: a short one is one line, without its times.
  const short = !!timed && timed.end - timed.start < 45;
  const times = timed && `${timed.start ? starts : "…"} – ${timed.end < 1440 ? localParts(event.endsAt).time : "…"}`;
  // In the order it is read on it, for who says it to press it.
  const startFirst = !!time && !event.allDay && !task;
  const name = eventName(event, group, times, null, startFirst);
  const color = eventStyle(event, group);
  return (
    <button
      type="button"
      className={`${styles.event} ${member.fill} ${member.bar} ${timed ? styles.timed : ""}`}
      data-two={isTwo(color)}
      data-row={event.id}
      data-span={span && span > 1 ? span : undefined}
      data-followed={followed ? followed.id : undefined}
      data-short={short || undefined}
      data-task={task ? "" : undefined}
      data-movable={onDrag ? "" : undefined}
      data-dimmed={dimmed || undefined}
      data-fresh={fresh || undefined}
      tabIndex={tabIndex}
      draggable={false}
      aria-label={name}
      title={name}
      style={{
        ...color,
        ...(span && ({ "--span": span } as CSSProperties)),
        ...(timed && placeOf(timed)),
      }}
      onPointerDown={onDrag && ((press) => onDrag(press, false))}
      onClick={(e) => {
        e.stopPropagation();
        onOpen(event);
      }}
    >
      {task && <TasksIcon />}
      <span className={styles.title}>
        {startFirst && <span className={styles.time}>{starts} </span>}
        {event.title}
      </span>
      {/* The space inside, as the month's: between the two, axe reads "Dinner09:00", which isn't its name. */}
      {times && !short && <span className={styles.times}> {times}</span>}
      {timed && onDrag && timed.end < 1440 && (
        <span
          className={styles.edge}
          onPointerDown={(press) => {
            press.stopPropagation();
            onDrag(press, true);
          }}
        />
      )}
    </button>
  );
}

/** Where an event is among a day's hours, for CalendarEvent.module.css's .timed. */
export const placeOf = ({ start, end, column, columns }: Omit<DayEvent, "event">) =>
  ({
    "--start": start,
    "--length": end - start,
    "--column": column,
    "--columns": columns,
  }) as CSSProperties;
