"use client";
import type { ReactNode } from "react";
import { InlineUndo } from "@/components/common/InlineUndo";
import { Card, Fold } from "@/components/common/parts";
import { SrOnly } from "@/components/common/ui";
import type { useUndo } from "@/components/common/Undo";
import { datePlus, dateLabel, eventDates, inAllDayRow, localParts, type CalendarEvent } from "@/lib/calendar";
import type { Group } from "@/lib/group-types";
import { dayParts, soonText } from "./calendar-days";
import { EventPeople, eventName, eventStyle, timeLine } from "./CalendarEvent";
import { dayText, EventRow, TaskRow } from "./CalendarRow";
import { NextCard, SectionHeading } from "./parts/layout";
import styles from "./CalendarDay.module.css";

// A day's events under its name, as the agenda and a phone's month show them. Today by
// the clock: what is on, or next, on a card; what is over folded away; the tasks due in one line.

/** What the rows of a day need from the calendar, whichever day it is. */
export type DayProps = {
  group: Group;
  /** Today, and the time (Calendar.tsx). */
  now: string;
  clockNow: number;
  onOpen: (event: CalendarEvent) => void;
  onTick: (taskId: string) => void;
  /** The task just ticked off, still in its place with its Undo. */
  ticked: CalendarEvent | null;
  tickUndo: ReturnType<typeof useUndo>;
  /** The id of the event just added or moved (or of its series). */
  fresh: string | null;
};

const isFresh = (event: CalendarEvent, fresh: string | null) =>
  !!fresh && (event.id === fresh || event.series?.id === fresh);

/** "Today", "Tomorrow", or "26 Dec (Sat)": what a day is called, with its date beside it when that isn't it. */
export function DayHeading({ id, day, now, end }: { id: string; day: string; now: string; end?: ReactNode }) {
  const name = day === now ? "Today" : day === datePlus(now, 1) ? "Tomorrow" : null;
  return (
    <SectionHeading id={id} level={3} count={name ? dayText(day, now) : undefined} end={end}>
      <time dateTime={day}>{name ?? dayText(day, now)}</time>
    </SectionHeading>
  );
}

/** What is on now, or next, with everything about it that matters on the way there. Two at once share it. */
function NowCard({
  events,
  isOn,
  day,
  group,
  clockNow,
  onOpen,
}: {
  events: CalendarEvent[];
  isOn: boolean;
} & Pick<DayProps, "group" | "clockNow" | "onOpen"> & { day: string }) {
  const [event, ...others] = events;
  const left = (each: CalendarEvent) => Math.max(1, Math.ceil((Date.parse(each.endsAt) - clockNow) / 60_000));
  const when = (each: CalendarEvent) => {
    const soon = isOn ? (left(each) < 60 ? `${left(each)} min left` : null) : soonText(each.startsAt, clockNow);
    return [timeLine(each, day), soon].filter(Boolean).join(" · ");
  };
  return (
    <div className={styles.now} data-row={event.id}>
      <NextCard
        level={4}
        overline={isOn ? "Now" : "Next"}
        title={
          <>
            <span aria-hidden="true">{event.title}</span>
            <SrOnly>{eventName(event, group)}</SrOnly>
          </>
        }
        facts={[when(event), event.place?.split("\n")[0]]}
        people={<EventPeople event={event} group={group} size="lg" />}
        style={eventStyle(event, group)}
        onOpen={() => onOpen(event)}
      >
        {others.length > 0 && (
          <ul className={styles.also}>
            {others.map((each) => (
              <li key={each.id}>
                <EventRow
                  event={each}
                  day={day}
                  group={group}
                  onOpen={onOpen}
                  facts={[when(each), each.place?.split("\n")[0]].filter((fact): fact is string => !!fact)}
                />
              </li>
            ))}
          </ul>
        )}
      </NextCard>
    </div>
  );
}

export function DayEvents({
  day,
  events,
  tomorrow,
  empty,
  hidden = false,
  ...props
}: DayProps & {
  day: string;
  /** In order (calendar-days.ts), the tasks due last. */
  events: readonly CalendarEvent[];
  /** Under today: tomorrow's events, whose first is said once today has nothing else. */
  tomorrow?: readonly CalendarEvent[];
  /** What is said of a day with nothing. */
  empty?: ReactNode;
  /** It may have some in calendars hidden on this device: with none to show, it isn't a free day. */
  hidden?: boolean;
}) {
  const { group, now, clockNow, onOpen, onTick, ticked, tickUndo, fresh } = props;
  const isToday = day === now;
  const instant = new Date(clockNow).toISOString();
  const parts = isToday ? dayParts(events, instant) : null;
  const rows = parts ? parts.rest : events.filter((event) => !event.task);
  // The one just ticked stays where it was while it can be undone.
  const inPlace = ticked && tickUndo.pending?.id === ticked.id && localParts(ticked.startsAt).date === day;
  const due = events.filter((event) => event.task);
  const tasks = inPlace ? [ticked, ...due.filter(({ id }) => id !== ticked.id)] : due;
  const next = parts?.main.length ? parts.rest.find((event) => event.startsAt > instant && !inAllDayRow(event)) : null;
  // Not what is on today as well, going into tomorrow.
  const fromTomorrow = tomorrow?.filter((event) => !event.task && eventDates(event).start.date > day) ?? [];
  const first = fromTomorrow.find((event) => !inAllDayRow(event)) ?? fromTomorrow[0];
  const list = (each: readonly CalendarEvent[]) => (
    <Card className={styles.rows}>
      <ul>
        {each.map((event) => (
          <li key={event.id}>
            <EventRow
              event={event}
              day={day}
              group={group}
              onOpen={onOpen}
              badge={parts?.isOn && event === next ? soonText(event.startsAt, clockNow) : null}
              fresh={isFresh(event, fresh)}
            />
          </li>
        ))}
      </ul>
    </Card>
  );
  return (
    <div className={styles.day} data-rows="">
      {parts &&
        (parts.main.length > 0 ? (
          <NowCard events={parts.main} isOn={parts.isOn} day={day} group={group} clockNow={clockNow} onOpen={onOpen} />
        ) : (
          <Card className={styles.quiet}>
            <p>
              {events.some((event) => !event.task)
                ? "Nothing else today"
                : hidden
                  ? "Nothing showing today"
                  : "Nothing planned today"}
            </p>
            {first && (
              <p>
                Tomorrow{first.allDay ? "" : `, ${localParts(first.startsAt).time}`}: {first.title}
              </p>
            )}
          </Card>
        ))}
      {parts && parts.earlier.length > 0 && (
        <Fold label={`${parts.earlier.length} earlier today`} className={styles.fold}>
          <div className={styles.over}>{list(parts.earlier)}</div>
        </Fold>
      )}
      {rows.length > 0 && list(rows)}
      {!isToday && !rows.length && !tasks.length && empty}
      {tasks.length > 0 && (
        <Fold
          // Hidden, a task just ticked would take its Undo with it: open while it shows.
          label={`${tasks.length} ${tasks.length === 1 ? "task" : "tasks"} due`}
          className={styles.fold}
        >
          <Card className={styles.rows}>
            <ul>
              {tasks.map((event) => {
                const done = !!inPlace && event.id === ticked.id;
                return (
                  <li key={event.id}>
                    <TaskRow event={event} group={group} onOpen={onOpen} onTick={onTick} done={done}>
                      {done && (
                        <InlineUndo undo={tickUndo} id={event.id}>
                          Ticked off.
                        </InlineUndo>
                      )}
                    </TaskRow>
                  </li>
                );
              })}
            </ul>
          </Card>
        </Fold>
      )}
    </div>
  );
}

/** "Friday 25 December", for a day's name in full. */
export const longDay = (day: string) => dateLabel(day, { weekday: "long", day: "numeric", month: "long" });
