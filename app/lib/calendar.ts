export const calendarZone = "Europe/Lisbon";
export type CalendarEvent = {
  id: string;
  title: string;
  startsAt: string;
  endsAt: string;
  /** From the start of its first day to the start of the day after its last (Lisbon), shown without times. */
  allDay: boolean;
  /** For the whole group; otherwise for the members in assigneeIds (one or more). */
  isGroup: boolean;
  /** Sorted; empty for a group event, or when everyone it was for has left. */
  assigneeIds: string[];
  /**
   * A followed calendar's event: its id there ("benfica:123", lib/calendar-imports.ts);
   * null for the group's own. Missing from copies this browser kept from before it was sent.
   */
  sourceId?: string | null;
};

/** The start of a Benfica game's sourceId: "benfica:" and its id at football-data.org. */
export const benficaPrefix = "benfica:";
/** The calendars a group can follow (decision 0026): their events' sourceId prefix, name and color. */
export const followedCalendars = [
  { id: "benfica", prefix: benficaPrefix, name: "Benfica games", color: "#CC3311" },
] as const;
export type FollowedCalendar = (typeof followedCalendars)[number];
/** The followed calendar an event came from, or null for the group's own. */
export function followedCalendar(event: Pick<CalendarEvent, "sourceId">): FollowedCalendar | null {
  return followedCalendars.find((calendar) => event.sourceId?.startsWith(calendar.prefix)) ?? null;
}

const formatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: calendarZone,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
export function localParts(instant: string | Date) {
  const parts = Object.fromEntries(formatter.formatToParts(new Date(instant)).map((p) => [p.type, p.value]));
  return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}` };
}

// Derive the possible offsets on either side of a transition, then round-trip
// each candidate. Never silently shift a nonexistent spring-forward time.
export function localInstants(date: string, time: string): string[] {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) return [];
  const wall = Date.parse(`${date}T${time}:00Z`);
  if (!Number.isFinite(wall) || new Date(wall).toISOString().slice(0, 16) !== `${date}T${time}`) return [];
  const offsets = new Set(
    [-86400000, 0, 86400000].map((delta) => {
      const probe = new Date(wall + delta);
      const local = localParts(probe);
      return Date.parse(`${local.date}T${local.time}:00Z`) - probe.getTime();
    }),
  );
  return [...offsets]
    .map((offset) => new Date(wall - offset).toISOString())
    .filter((instant) => {
      const local = localParts(instant);
      return local.date === date && local.time === time;
    })
    .sort();
}
/**
 * An all-day event's instants: the start of its first day, and the start of the
 * day after its last. Midnight always exists, once, in Lisbon (the clocks change
 * at 01:00 and 02:00).
 */
export function allDayInstants(startDate: string, endDate: string): { startsAt: string; endsAt: string } | null {
  const [startsAt] = localInstants(startDate, "00:00");
  const [endsAt] = localInstants(datePlus(endDate, 1), "00:00");
  return startsAt && endsAt ? { startsAt, endsAt } : null;
}
/** The local days an event is on: its first, and its last (an end at midnight belongs to the day before). */
export function eventDates(event: Pick<CalendarEvent, "startsAt" | "endsAt">) {
  return { start: localParts(event.startsAt), end: localParts(new Date(Date.parse(event.endsAt) - 1)) };
}
export function datePlus(date: string, days: number) {
  const value = new Date(`${date}T12:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}
export function dateLabel(date: string, options: Intl.DateTimeFormatOptions) {
  return new Intl.DateTimeFormat("en-GB", { ...options, timeZone: "UTC" }).format(new Date(`${date}T12:00:00Z`));
}
export function utcStamp(instant: string) {
  return new Date(instant)
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}/, "");
}
/** An all-day event's first day and the day after its last, as iCalendar and Google write dates: 20260710. */
function dateStamps(event: Pick<CalendarEvent, "startsAt" | "endsAt">) {
  return [event.startsAt, event.endsAt].map((instant) => localParts(instant).date.replace(/-/g, ""));
}
/** Who an event is for, in words: "Whole group", or the names of its members ("Ana and João"). */
export function eventFor(event: Pick<CalendarEvent, "isGroup" | "assigneeIds">, names: Map<string, string>): string {
  if (event.isGroup) return "Whole group";
  const known = event.assigneeIds.map((id) => names.get(id)).filter((name): name is string => !!name);
  return known.length ? new Intl.ListFormat("en-GB", { type: "conjunction" }).format(known) : "Former member";
}

// --- An event changed by two people -------------------------------------------

/** What of an event is changed as one: its title, when it is, and who it's for. */
export const eventPartNames = ["title", "time", "people"] as const;
export type EventPart = (typeof eventPartNames)[number];
type EventParts = Pick<CalendarEvent, "title" | "startsAt" | "endsAt" | "allDay" | "isGroup" | "assigneeIds">;

/** An event's parts, each to compare with another's; the whole group is every one of its `members`. */
export function eventParts(event: EventParts, members: readonly string[]): Record<EventPart, string> {
  return {
    title: event.title.trim(),
    time: [Date.parse(event.startsAt), Date.parse(event.endsAt), event.allDay].join(),
    people: [...new Set(event.isGroup ? members : event.assigneeIds)].sort().join(),
  };
}

/** `event` with the parts of `other` that `take` says. */
export function withParts(event: EventParts, other: EventParts, take: (part: EventPart) => boolean): EventParts {
  const [title, time, people] = eventPartNames.map((part) => (take(part) ? other : event));
  return {
    title: title.title,
    startsAt: time.startsAt,
    endsAt: time.endsAt,
    allDay: time.allDay,
    isGroup: people.isGroup,
    assigneeIds: people.assigneeIds,
  };
}

export function googleCalendarLink(event: CalendarEvent, forWhom: string) {
  const dates = event.allDay ? dateStamps(event).join("/") : `${utcStamp(event.startsAt)}/${utcStamp(event.endsAt)}`;
  return `https://calendar.google.com/calendar/render?${new URLSearchParams({
    action: "TEMPLATE",
    text: event.title,
    dates,
    details: `For: ${forWhom}`,
    ctz: calendarZone,
  })}`;
}
function escapeText(value: string) {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/\r\n|\r|\n/g, "\\n")
    .replace(/[,;]/g, "\\$&");
}
// RFC 5545: fold at 75 octets, without splitting a UTF-8 character.
function fold(line: string) {
  let output = "",
    bytes = 0;
  for (const char of line) {
    const size = new TextEncoder().encode(char).length;
    if (bytes + size > 75) {
      output += "\r\n ";
      bytes = 1;
    }
    output += char;
    bytes += size;
  }
  return output;
}

/**
 * An iCalendar file (RFC 5545) of these events: one event's download, or a
 * calendar app's subscription (`name` and `refresh`: app/api/calendar/[token]).
 * `names` says who each event is for (its description).
 */
export function calendarIcs(
  events: CalendarEvent[],
  names: Map<string, string>,
  feed?: { name: string; refreshHours: number },
) {
  const stamp = utcStamp(new Date().toISOString());
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//diogomota.com//Planner//EN",
    "CALSCALE:GREGORIAN",
    ...(feed
      ? [
          "METHOD:PUBLISH",
          `X-WR-CALNAME:${escapeText(feed.name)}`,
          `X-WR-TIMEZONE:${calendarZone}`,
          `REFRESH-INTERVAL;VALUE=DURATION:PT${feed.refreshHours}H`,
          `X-PUBLISHED-TTL:PT${feed.refreshHours}H`,
        ]
      : []),
    ...events.flatMap((event) => [
      "BEGIN:VEVENT",
      `UID:${event.id}@diogomota.com`,
      `DTSTAMP:${stamp}`,
      ...(event.allDay
        ? dateStamps(event).map((date, i) => `${i ? "DTEND" : "DTSTART"};VALUE=DATE:${date}`)
        : [`DTSTART:${utcStamp(event.startsAt)}`, `DTEND:${utcStamp(event.endsAt)}`]),
      `SUMMARY:${escapeText(event.title)}`,
      `DESCRIPTION:${escapeText(`For: ${eventFor(event, names)}`)}`,
      "END:VEVENT",
    ]),
    "END:VCALENDAR",
    "",
  ]
    .map(fold)
    .join("\r\n");
}

const dateTimeFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: calendarZone,
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** An instant as people in Portugal write it, on the 24-hour clock in Lisbon time: "14 Nov 2026, 15:30". */
export function dateTimeLabel(instant: string | Date): string {
  return dateTimeFormatter.format(new Date(instant));
}

/** An event in a week of the month: the day it starts in the week (its column), how many of the week's days it covers, and its lane. */
export type WeekEvent = { event: CalendarEvent; col: number; span: number; lane: number };

/**
 * The events of a week of the month (its seven days), each in a lane: the row
 * it takes in every day it covers, the lowest one free in all of them. So an
 * event of several days is one bar across them, and the events of each day
 * stay lined up under it. Events of several days first, then by when they start.
 */
export function layoutWeek(week: readonly string[], events: CalendarEvent[]): WeekEvent[] {
  const first = week[0],
    last = week[week.length - 1];
  const items = events
    .map((event) => ({ event, ...eventDates(event) }))
    .filter(({ start, end }) => start.date <= last && end.date >= first)
    .map(({ event, start, end }) => {
      const col = week.indexOf(start.date < first ? first : start.date);
      const to = week.indexOf(end.date > last ? last : end.date);
      return { event, col, span: to - col + 1, long: start.date !== end.date };
    })
    .sort(
      (a, b) =>
        Number(b.long) - Number(a.long) ||
        a.col - b.col ||
        b.span - a.span ||
        Number(b.event.allDay) - Number(a.event.allDay) ||
        a.event.startsAt.localeCompare(b.event.startsAt),
    );
  const taken: boolean[][] = [];
  return items.map(({ event, col, span }) => {
    let lane = 0;
    while (taken[lane]?.slice(col, col + span).some(Boolean)) lane++;
    taken[lane] ??= Array<boolean>(week.length).fill(false);
    for (let day = col; day < col + span; day++) taken[lane][day] = true;
    return { event, col, span, lane };
  });
}

/** "day 2 of 3", for an event of several days on one of them; nothing for an event of one day. */
export function dayOfEvent(event: Pick<CalendarEvent, "startsAt" | "endsAt" | "allDay">, day: string): string | null {
  const { start, end } = eventDates(event);
  if (start.date === end.date) return null;
  const days = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
  return `day ${days(start.date, day) + 1} of ${days(start.date, end.date) + 1}`;
}

/** Whether an event goes in a week's all-day row (all-day, or a day long or longer) rather than among its hours. */
export function inAllDayRow(event: Pick<CalendarEvent, "allDay" | "startsAt" | "endsAt">): boolean {
  return event.allDay || Date.parse(event.endsAt) - Date.parse(event.startsAt) >= 86_400_000;
}

/**
 * A timed event among a day's hours (the week): from and to, in minutes from
 * the day's midnight on the clock (so 10:00 is 600 on the days the clocks
 * change too), clipped to the day and at least `shortestMinutes` long; and
 * its column of `columns`, beside the events it overlaps.
 */
export type DayEvent = { event: CalendarEvent; start: number; end: number; column: number; columns: number };
/** The shortest an event is laid out, in minutes: a shorter one still has room for its title. */
export const shortestMinutes = 20;
const clockMinutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));

/**
 * The timed events of a Lisbon day, laid out side by side where they overlap:
 * by when they start (the longer first), each in the first column free when
 * it starts; the events that overlap one another, one after the other, share
 * how many columns they take, so they are all as wide as each other.
 */
export function layoutDay(day: string, events: CalendarEvent[]): DayEvent[] {
  const items = events
    .filter((event) => !inAllDayRow(event))
    .flatMap((event) => {
      const { start, end } = eventDates(event);
      if (start.date > day || end.date < day) return [];
      const ends = localParts(event.endsAt);
      const from = Math.min(
        start.date === day ? clockMinutes(localParts(event.startsAt).time) : 0,
        1440 - shortestMinutes,
      );
      const to = ends.date === day ? clockMinutes(ends.time) : 1440;
      return [{ event, start: from, end: Math.min(1440, Math.max(to, from + shortestMinutes)) }];
    })
    .sort((a, b) => a.start - b.start || b.end - a.end || a.event.id.localeCompare(b.event.id));
  const laid: DayEvent[] = [];
  let group: DayEvent[] = [],
    columnEnds: number[] = [],
    groupEnd = -1;
  const closeGroup = () => {
    for (const item of group) item.columns = columnEnds.length;
    group = [];
    columnEnds = [];
    groupEnd = -1;
  };
  for (const { event, start, end } of items) {
    if (start >= groupEnd) closeGroup();
    let column = columnEnds.findIndex((columnEnd) => columnEnd <= start);
    if (column === -1) column = columnEnds.length;
    columnEnds[column] = end;
    groupEnd = Math.max(groupEnd, end);
    const item = { event, start, end, column, columns: 1 };
    group.push(item);
    laid.push(item);
  }
  closeGroup();
  return laid;
}
