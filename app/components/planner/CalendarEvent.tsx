"use client";
import type { CSSProperties } from "react";
import { Avatar } from "@/components/common/Avatar";
import { BallIcon, CalendarIcon, TasksIcon, UserIcon, UsersIcon } from "@/components/common/icons";
import ui from "@/components/common/ui.module.css";
import { eventFor, followedCalendar, localParts, timesThere, type CalendarEvent, type DayEvent } from "@/lib/calendar";
import type { Group } from "@/lib/group-types";
import { memberName } from "@/lib/names";
import styles from "./CalendarEvent.module.css";

/** The people an event is for, who are still members (the group's events: none). */
export const membersOf = (event: CalendarEvent, group: Group) =>
  event.isGroup
    ? []
    : event.assigneeIds
        .map((id) => group.members.find((m) => m.id === id))
        .filter((m): m is Group["members"][number] => !!m);

/** "14:00 in New York": when an event with a time zone of its own starts there. The calendar itself is on Lisbon's clock. */
export function timeThere(event: CalendarEvent): string | null {
  const there = timesThere(event);
  return there && `${there.start.time} in ${there.city}`;
}

/** An event's color, and a second one for an event of two people or more: its bar is half of each. */
export function eventColors(event: CalendarEvent, group: Group): CSSProperties {
  const followed = followedCalendar(event);
  if (followed) return { "--event-color": followed.color } as CSSProperties;
  const [first, second] = membersOf(event, group);
  return {
    "--event-color": first?.color ?? "var(--muted)",
    ...(second && { "--event-color-2": second.color }),
  } as CSSProperties;
}

/**
 * An event, as a button that opens it: who it's for (their pictures, or the
 * group's icon) and its title. In a wide month, `span` days wide (a bar
 * across an event's days) and its start time before the title (`time`); `note` is
 * which of its days this is ("day 1 of 2", the agenda); `timed` is where it is
 * among the hours of a week's day. What it is in says how it looks
 * (CalendarEvent.module.css, .events and .inMonth, .inAgenda and so on).
 */
export function EventButton({
  event,
  group,
  onOpen,
  span,
  time,
  note,
  timed,
}: {
  event: CalendarEvent;
  group: Group;
  onOpen: (event: CalendarEvent) => void;
  span?: number;
  time?: boolean;
  note?: string | null;
  timed?: DayEvent;
}) {
  const members = membersOf(event, group);
  const followed = followedCalendar(event);
  const { task } = event;
  const who = task
    ? [`task in ${task.list}`, ...members.map(memberName)].join(", ")
    : followed
      ? followed.name
      : event.isGroup
        ? "Group"
        : eventFor(event, new Map(group.members.map((m) => [m.id, memberName(m)])));
  const there = timeThere(event);
  const when = task ? "Due" : event.allDay ? "All day" : localParts(event.startsAt).time;
  // Among the week's hours: as tall as it is long, its times under its title; a short one, its time before it.
  const short = !!timed && timed.end - timed.start < 45;
  const times = timed && `${timed.start ? when : "…"} – ${timed.end < 1440 ? localParts(event.endsAt).time : "…"}`;
  const startsHere = !event.allDay && (time || (short && timed.start > 0));
  return (
    <button
      className={`${styles.event} ${timed ? styles.timed : ""}`}
      data-split={members.length > 1 || undefined}
      data-span={span && span > 1 ? span : undefined}
      data-followed={followed ? followed.id : undefined}
      data-short={short || undefined}
      data-task={task ? "" : undefined}
      style={{
        ...eventColors(event, group),
        ...(span && ({ "--span": span } as CSSProperties)),
        ...(timed &&
          ({
            "--start": timed.start,
            "--length": timed.end - timed.start,
            "--column": timed.column,
            "--columns": timed.columns,
          } as CSSProperties)),
      }}
      onClick={(e) => {
        e.stopPropagation();
        onOpen(event);
      }}
    >
      {task || followed || event.isGroup || !members.length ? (
        <span className={styles.eventAvatar} aria-hidden="true">
          {task ? (
            <TasksIcon />
          ) : followed?.kind === "benfica" ? (
            <BallIcon />
          ) : followed ? (
            <CalendarIcon />
          ) : event.isGroup ? (
            <UsersIcon />
          ) : (
            <UserIcon />
          )}
        </span>
      ) : (
        <span className={styles.eventAvatars} aria-hidden="true">
          {members.slice(0, 2).map((member) => (
            <Avatar
              key={member.id}
              username={member.username}
              name={member.name}
              url={member.avatarUrl}
              className={styles.eventAvatar}
            />
          ))}
        </span>
      )}
      <span className={styles.eventTitle} aria-hidden="true">
        {startsHere && <span className={styles.eventTime}>{when}</span>}
        {event.title}
      </span>
      {note && (
        <span className={styles.eventNote} aria-hidden="true">
          {note}
        </span>
      )}
      {times && !short && (
        <span className={styles.eventTimes} aria-hidden="true">
          {times}
        </span>
      )}
      <span
        className={ui.srOnly}
      >{`${event.title}, ${times ?? when}${there ? `, ${there}` : ""}, ${who}${note ? `, ${note}` : ""}`}</span>
    </button>
  );
}
