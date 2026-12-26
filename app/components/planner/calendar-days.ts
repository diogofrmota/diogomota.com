import { datePlus, inAllDayRow, listedDates, type CalendarEvent } from "@/lib/calendar";

// Which events a day has, and how a day's are told: worked out once for every view, not again for each day.

/** Whole days first, then by when they start, then the tasks due. */
const inOrder = (a: CalendarEvent, b: CalendarEvent) =>
  Number(!!a.task) - Number(!!b.task) ||
  Number(inAllDayRow(b)) - Number(inAllDayRow(a)) ||
  a.startsAt.localeCompare(b.startsAt);

/** Each day from `from` to `to` that has any, with its events in order: one of several days on each of them. */
export function eventsByDay(events: readonly CalendarEvent[], from: string, to: string) {
  const days = new Map<string, CalendarEvent[]>();
  for (const event of [...events].sort(inOrder)) {
    const [first, last] = listedDates(event);
    for (let day = first < from ? from : first; day <= last && day <= to; day = datePlus(day, 1)) {
      const list = days.get(day);
      if (list) list.push(event);
      else days.set(day, [event]);
    }
  }
  return days;
}

export type DayParts = {
  /** What is on now, or else the next to start (all of them, when several start together). */
  main: CalendarEvent[];
  /** Whether `main` is on now. */
  isOn: boolean;
  /** Over by now. */
  earlier: CalendarEvent[];
  /** The rest: whole days, then what comes later. */
  rest: CalendarEvent[];
  tasks: CalendarEvent[];
};

/** Today's events by where they are from `now` (an instant): what matters first, what is over folded away. */
export function dayParts(events: readonly CalendarEvent[], now: string): DayParts {
  const tasks = events.filter((event) => event.task);
  const plans = events.filter((event) => !event.task);
  const timed = plans.filter((event) => !inAllDayRow(event));
  const on = timed.filter((event) => event.startsAt <= now && event.endsAt > now);
  const later = timed.filter((event) => event.startsAt > now).sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  const main = on.length ? on : later.filter((event) => event.startsAt === later[0].startsAt);
  const earlier = timed.filter((event) => event.endsAt <= now);
  return {
    main,
    isOn: on.length > 0,
    earlier,
    rest: plans.filter((event) => !main.includes(event) && !earlier.includes(event)),
    tasks,
  };
}

/** How soon something is: "in 22 min", "in 1 h 20 min", "in 5 h" (from there on, about). */
export function soonText(startsAt: string, now: number): string {
  const minutes = Math.max(1, Math.ceil((Date.parse(startsAt) - now) / 60_000));
  if (minutes < 60) return `in ${minutes} min`;
  if (minutes >= 240) return `in ${Math.round(minutes / 60)} h`;
  return `in ${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${minutes % 60} min` : ""}`;
}
