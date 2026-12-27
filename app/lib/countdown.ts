import { localParts, type CalendarEvent } from "./calendar";

// Counting down to an event, in days: on home (components/site/Countdowns.tsx) and on its own page.

type When = Pick<CalendarEvent, "startsAt" | "endsAt">;

const dayMs = 86_400_000;
/** The last day an event is on, in Lisbon: it can end as that day does. */
const lastDay = ({ startsAt, endsAt }: When) =>
  localParts(new Date(Math.max(Date.parse(startsAt), Date.parse(endsAt) - 1))).date;

/** The days from `today` until an event: 0 on the day it starts, less while it goes on, null once it is over. */
export function daysUntil(event: When, today: string): number | null {
  if (lastDay(event) < today) return null;
  return Math.round((Date.parse(localParts(event.startsAt).date) - Date.parse(today)) / dayMs);
}

/** "In 12 days", "Tomorrow", "Today" or "On now". */
export function daysText(days: number): string {
  return days > 1 ? `In ${days} days` : days === 1 ? "Tomorrow" : days === 0 ? "Today" : "On now";
}
