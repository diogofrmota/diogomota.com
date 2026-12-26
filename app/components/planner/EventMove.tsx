"use client";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { MinusIcon, PlusIcon } from "@/components/common/icons";
import { IconButton } from "@/components/common/parts";
import { Button } from "@/components/common/ui";
import {
  calendarZone,
  datePlus,
  dateLabel,
  eventDates,
  localParts,
  zoneCity,
  zoneOf,
  type CalendarEvent,
} from "@/lib/calendar";
import type { RepeatScope } from "@/lib/event-repeats";
import { shifted, shortestDrag, startOver, startOverText, type Times } from "./calendar-move";
import { clockMinutes, clockTime } from "./calendar-view";
import { DayGrid } from "./DateField";
import { inFoot } from "./EventParts";
import { Scope } from "./EventScope";
import styles from "./EventMove.module.css";

const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

/**
 * Where to move an event: another day, and a time a quarter of an hour at a time, as
 * dragging it does. There is nothing to save: it moves as this closes, with its Undo.
 * Where that starts other changes over, only its button moves it: closing it any other way doesn't.
 */
export function EventMove({
  event,
  foot,
  onMove,
  onClose,
}: {
  event: CalendarEvent;
  foot: HTMLElement | null;
  /** Null: that time doesn't exist that day. */
  onMove: (event: CalendarEvent, times: Times | null, scope: RepeatScope) => void;
  onClose: () => void;
}) {
  // As it was when this opened: that is what is moved, whatever someone else does meanwhile.
  const [opened] = useState(event);
  const zone = zoneOf(opened);
  const from = opened.allDay ? { date: eventDates(opened).start.date, time: "" } : localParts(opened.startsAt, zone);
  const [day, setDay] = useState(from.date);
  const [time, setTime] = useState(from.time);
  const [scope, setScope] = useState<RepeatScope>("this");
  const series = opened.series && !opened.series.changed ? opened.series : null;
  const shift = {
    days: daysBetween(from.date, day),
    minutes: opened.allDay ? 0 : clockMinutes(time) - clockMinutes(from.time),
    zone,
  };
  const isMoved = shift.days !== 0 || shift.minutes !== 0;
  const times = shifted(opened, shift);
  const repeat = opened.repeat;
  // Those changed or deleted on their own have no place on other days: said before it moves.
  // Counted as they are now: someone may have changed one while this is open.
  const now = event.series && !event.series.changed ? event.series.skips : undefined;
  const over =
    times && isMoved ? startOver(series ? { ...opened, series: { ...series, skips: now } } : opened, times, scope) : 0;
  // Past the last date they repeat to, the others wouldn't be on any day.
  const tooLate = scope !== "this" && !!repeat?.until && day > repeat.until;

  const agreed = useRef(false);
  const leave = useEffectEvent(() => {
    if (isMoved && !tooLate && (!over || agreed.current)) onMove(opened, times, scope);
  });
  useEffect(() => () => leave(), []);
  // Move was on the page this took the place of: its day has the focus.
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => body.current?.querySelector<HTMLElement>("[data-autofocus]")?.focus({ preventScroll: true }), []);

  const by = (minutes: number) => {
    // To the quarter: 18:40 goes to 18:45, then 19:00.
    const now = clockMinutes(time);
    const step = shortestDrag;
    const next = minutes > 0 ? Math.floor(now / step) * step + step : Math.ceil(now / step) * step - step;
    setTime(clockTime(Math.min(Math.max(next, 0), 1440 - step)));
  };
  const end = times && localParts(times.endsAt, zone);
  const last = datePlus(eventDates(opened).end.date, shift.days);
  const said = (each: string) => dateLabel(each, { weekday: "short", day: "numeric", month: "short" }).replace(",", "");
  return (
    <div ref={body} className={styles.move}>
      <div className={styles.what} role="status">
        <p className={styles.title}>{opened.title}</p>
        <p className={styles.when}>
          {!times ? (
            "That time doesn’t exist that day: the clocks move forward."
          ) : (
            <>
              {said(day)}
              {opened.allDay ? last !== day && ` – ${said(last)}` : `, ${time} – ${end!.time}`}
              {!opened.allDay && end!.date > day && ` (${said(end!.date)})`}
              {zone !== calendarZone && ` in ${zoneCity(zone)}`}
            </>
          )}
        </p>
      </div>
      {!opened.allDay && (
        <div className={styles.time} role="group" aria-label="Start time">
          <IconButton label="15 minutes earlier" raised disabled={time === "00:00"} onClick={() => by(-1)}>
            <MinusIcon />
          </IconButton>
          <span className={styles.clock}>{time}</span>
          <IconButton label="15 minutes later" raised disabled={time >= "23:45"} onClick={() => by(1)}>
            <PlusIcon />
          </IconButton>
        </div>
      )}
      <DayGrid picked={day} onPick={setDay} focus />
      {series && (
        <Scope value={scope} onChange={setScope} note={over ? `The days change, so ${startOverText(over)}.` : ""} />
      )}
      {tooLate && <p className={styles.problem}>They stop repeating before that day: change that in Edit event.</p>}
      {inFoot(
        foot,
        <Button
          variant="go"
          className={styles.done}
          disabled={tooLate}
          onClick={() => {
            agreed.current = true;
            onClose();
          }}
        >
          {isMoved ? "Move it" : "Done"}
        </Button>,
      )}
    </div>
  );
}
