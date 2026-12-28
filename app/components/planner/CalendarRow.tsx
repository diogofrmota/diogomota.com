"use client";
import { memo, type ReactNode } from "react";
import { sparkle } from "@/components/common/confetti";
import { CheckIcon } from "@/components/common/icons";
import { SrOnly } from "@/components/common/ui";
import { dateLabel, dayOfEvent, followedCalendar, inAllDayRow, type CalendarEvent } from "@/lib/calendar";
import type { Group } from "@/lib/group-types";
import { EventPeople, eventName, eventStyle, timeLine, timeThere } from "./CalendarEvent";
import { Row } from "./parts/layout";
import { peopleOf } from "./parts/member-color";
import { People } from "./parts/MemberCircle";
import styles from "./CalendarRow.module.css";

// An event, or a task due, as a row of a list: the agenda's, a phone's picked day's, and search's.

/** What is said under its title: when, which of its days it is, when it is there, and where. */
function eventFacts(event: CalendarEvent, day: string): string[] {
  const long = inAllDayRow(event) && dayOfEvent(event, day);
  return [timeLine(event, day), long || null, timeThere(event), event.place?.split("\n")[0]].filter(
    (fact): fact is string => !!fact,
  );
}

function isForOne(event: CalendarEvent, group: Group) {
  const { members, together } = peopleOf(event.assigneeIds, group, event.isGroup);
  return !followedCalendar(event) && !together && members.length === 1;
}

export const EventRow = memo(function EventRow({
  event,
  day,
  group,
  onOpen,
  badge,
  facts,
  fresh = false,
  children,
}: {
  event: CalendarEvent;
  /** The day it is listed under. */
  day: string;
  group: Group;
  onOpen: (event: CalendarEvent) => void;
  /** How soon it is: "in 22 min". */
  badge?: string | null;
  /** In place of eventFacts. */
  facts?: readonly string[];
  /** Just added or moved: it says so once. */
  fresh?: boolean;
  children?: ReactNode;
}) {
  const [when, ...rest] = facts ?? eventFacts(event, day);
  const note = inAllDayRow(event) ? dayOfEvent(event, day) : null;
  return (
    <Row
      id={event.id}
      className={`${styles.event} ${fresh ? styles.fresh : ""} ${followedCalendar(event) ? styles.followed : ""}`}
      style={eventStyle(event, group)}
      title={event.title}
      name={eventName(event, group, null, note)}
      line={
        <>
          <span className={styles.when}>{when}</span>
          {badge && <span className={styles.badge}> · {badge}</span>}
          {rest.map((fact) => ` · ${fact}`)}
          {event.repeat && <SrOnly>, repeats</SrOnly>}
        </>
      }
      people={
        // On a phone the bar at its side says it for one person: the place has the room.
        <span className={isForOne(event, group) ? styles.one : undefined}>
          <EventPeople event={event} group={group} />
        </span>
      }
      onOpen={() => onOpen(event)}
    >
      {children}
    </Row>
  );
});

/** A task due that day: ticked off here, or opened. */
export const TaskRow = memo(function TaskRow({
  event,
  group,
  onOpen,
  onTick,
  done = false,
  children,
}: {
  event: CalendarEvent;
  group: Group;
  onOpen: (event: CalendarEvent) => void;
  onTick: (taskId: string) => void;
  /** Just ticked, its Undo (`children`) under it. */
  done?: boolean;
  children?: ReactNode;
}) {
  const task = event.task!;
  return (
    <Row
      id={event.id}
      lead={
        <button
          type="button"
          className={styles.tick}
          aria-label={`Tick off ${event.title}`}
          disabled={done}
          data-done={done || undefined}
          onClick={(e) => {
            sparkle(e.currentTarget);
            onTick(task.id);
          }}
        >
          <CheckIcon />
        </button>
      }
      title={event.title}
      name={eventName(event, group)}
      line={task.repeats ? `${task.list} · repeats` : task.list}
      people={<People who={peopleOf(event.assigneeIds, group)} />}
      onOpen={() => onOpen(event)}
      done={done}
    >
      {children}
    </Row>
  );
});

/** "24 Dec (Thu)", with the year when it isn't `now`'s. */
export const dayText = (day: string, now: string) =>
  `${dateLabel(day, { day: "numeric", month: "short", ...(day.slice(0, 4) !== now.slice(0, 4) && { year: "numeric" }) })} (${dateLabel(day, { weekday: "short" })})`;
