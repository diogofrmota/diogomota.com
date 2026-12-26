"use client";
import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import { dateLabel, eventDates, localParts, type CalendarEvent } from "@/lib/calendar";
import styles from "./EventDialog.module.css";

// What an event's page, its form and quick add share.

/** "12 Nov (Wed)": the date first, its weekday after it; with the year when it isn't this one ("12 Nov 2027 (Fri)"). */
export function shortDate(date: string) {
  const thisYear = date.slice(0, 4) === localParts(new Date()).date.slice(0, 4);
  return `${dateLabel(date, { day: "numeric", month: "short", ...(thisYear ? {} : { year: "numeric" }) })} (${dateLabel(date, { weekday: "short" })})`;
}

/** The day an event starts on, in Lisbon. */
export const dayOf = (event: Pick<CalendarEvent, "startsAt" | "endsAt" | "allDay">) =>
  event.allDay ? eventDates(event).start.date : localParts(event.startsAt).date;

/** One line of an event's page, or a task's: its icon, and what it says. */
export function Line({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <div className={styles.line}>
      <span className={styles.icon} aria-hidden="true">
        {icon}
      </span>
      <div className={styles.what}>{children}</div>
    </div>
  );
}

/** What goes in the sheet's foot, always in sight: `foot` is its place there, once it is on the page. */
export const inFoot = (foot: HTMLElement | null, children: ReactNode) => foot && createPortal(children, foot);
