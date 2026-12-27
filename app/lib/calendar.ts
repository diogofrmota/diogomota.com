import { offsetAt } from "./time-zones";

export const calendarZone = "Europe/Lisbon";
/** How an event repeats (lib/event-repeats.ts), for ever or up to a day. */
export type EventRepeat = {
  /** Every so many units: 2 is every other. */
  every: number;
  unit: "day" | "week" | "month" | "year";
  /** With week: the days of it, 0 is Sunday. */
  weekdays: number[];
  /** With month and year: the day of the month, 31 also when a shorter one has it on its last. */
  monthDay: number | null;
  /** Its last day at most, 2027-06-26; null: for ever. */
  until: string | null;
};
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
  /**
   * The calendar it came from, for one followed by its link or the holidays (lib/followed-calendars.ts):
   * it can only be read here. Null or missing for any other.
   */
  calendar?: FollowedCalendar | null;
  // Missing, as calendar is, from copies kept and changes queued before events had them (040_repeating_events.sql).
  /** Where it is, a link (http or https), and notes: "" or null for none. */
  place?: string;
  link?: string | null;
  notes?: string;
  /** The zone its hours are in, when that isn't Lisbon. */
  timeZone?: string | null;
  repeat?: EventRepeat | null;
  /** For one date of a repeating event: which event and which of its days. */
  series?: EventSeries | null;
  /** A task due that day, among the events (components/planner/calendar-tasks.ts): never the server's. */
  task?: { id: string; list: string; repeats: boolean };
};
export type EventSeries = {
  id: string;
  /** The day it is by the rule: one changed on its own may be on another now. */
  day: string;
  /** Changed on its own: it no longer follows the others. */
  changed?: boolean;
  /** Of one that wasn't: the repeating event's first date, and its days deleted or changed on their own. */
  startsAt?: string;
  endsAt?: string;
  skips?: string[];
};
/** An event as the form has it. */
export type EventFields = Omit<CalendarEvent, "id" | "sourceId" | "calendar" | "series" | "task">;
/** The zone an event's hours are in. */
export const zoneOf = (event: Pick<CalendarEvent, "allDay" | "timeZone">) =>
  (!event.allDay && event.timeZone) || calendarZone;

/** The start of a Benfica game's sourceId: "benfica:" and its id at football-data.org. */
export const benficaPrefix = "benfica:";
/** A calendar a group follows (decision 0026), as its events show it: its name and color. */
export type FollowedCalendar = { id: string; kind: "benfica" | "holidays" | "link"; name: string; color: string };
export const benficaCalendar: FollowedCalendar = {
  id: "benfica",
  kind: "benfica",
  name: "Benfica games",
  color: "#CC3311",
};
/** The followed calendar an event came from, or null for the group's own. */
export function followedCalendar(event: Pick<CalendarEvent, "sourceId" | "calendar">): FollowedCalendar | null {
  return event.calendar ?? (event.sourceId?.startsWith(benficaPrefix) ? benficaCalendar : null);
}

/** One followed by its link, or the holidays, in the group's settings. Its link stays on the server: only its site is sent. */
export type FollowedCalendarInfo = FollowedCalendar & {
  site: string | null;
  /** Who added it, while they are in the group. */
  addedBy: string | null;
  /** When its events were last brought in step. */
  syncedAt: string | null;
  /** What went wrong the last time it was checked. */
  problem: string | null;
};
/** Their colors, always with a name: other than the members' (group-types.ts), seen on light and dark. */
export const calendarColors = [
  { hex: "#7766CC", name: "Violet" },
  { hex: "#2D9C6F", name: "Jade" },
  { hex: "#C9762B", name: "Amber" },
  { hex: "#3A8FB7", name: "Sea" },
  { hex: "#C2558F", name: "Pink" },
  { hex: "#8A9A2E", name: "Olive" },
  { hex: "#A0694B", name: "Brown" },
  { hex: "#7D8794", name: "Slate" },
] as const;

/** The day and the time on the clock at an instant, in Lisbon or another zone. */
export function localParts(instant: string | Date, zone: string = calendarZone) {
  const at = new Date(instant).getTime();
  // Not Intl each time (a calendar asks thousands of times): the zone's offset, which is kept.
  const wall = new Date(at + offsetAt(zone, at)).toISOString();
  return { date: wall.slice(0, 10), time: wall.slice(11, 16) };
}

// Derive the possible offsets on either side of a transition, then round-trip
// each candidate. Never silently shift a nonexistent spring-forward time.
export function localInstants(date: string, time: string, zone: string = calendarZone): string[] {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) return [];
  const wall = Date.parse(`${date}T${time}:00Z`);
  if (!Number.isFinite(wall) || new Date(wall).toISOString().slice(0, 16) !== `${date}T${time}`) return [];
  const offsets = new Set(
    [-86400000, 0, 86400000].map((delta) => {
      const probe = new Date(wall + delta);
      const local = localParts(probe, zone);
      return Date.parse(`${local.date}T${local.time}:00Z`) - probe.getTime();
    }),
  );
  return [...offsets]
    .map((offset) => new Date(wall - offset).toISOString())
    .filter((instant) => {
      const local = localParts(instant, zone);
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
/** A zone as people call it, by its city: "New York". */
export const zoneCity = (zone: string) => zone.split("/").at(-1)!.replaceAll("_", " ");
/** When an event with a zone of its own is there, when its clock says something other than Lisbon's; else null. */
export function timesThere(event: Pick<CalendarEvent, "startsAt" | "endsAt" | "allDay" | "timeZone">) {
  const zone = zoneOf(event);
  if (zone === calendarZone) return null;
  const [start, end] = [localParts(event.startsAt, zone), localParts(event.endsAt, zone)];
  const here = localParts(event.startsAt);
  if (start.date === here.date && start.time === here.time) return null;
  return { city: zoneCity(zone), start, end };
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
/** The formatter of each set of options: making one takes far longer than using it, and a list writes a date per row. */
const dateFormatters = new Map<string, Intl.DateTimeFormat>();
export function dateLabel(date: string, options: Intl.DateTimeFormatOptions) {
  const key = JSON.stringify(options);
  let formatter = dateFormatters.get(key);
  if (!formatter)
    dateFormatters.set(key, (formatter = new Intl.DateTimeFormat("en-GB", { ...options, timeZone: "UTC" })));
  return formatter.format(new Date(`${date}T12:00:00Z`));
}
const nameList = new Intl.ListFormat("en-GB", { type: "conjunction" });
/** Who an event is for, in words: "Whole group", or the names of its members ("Ana and João"). */
export function eventFor(event: Pick<CalendarEvent, "isGroup" | "assigneeIds">, names: Map<string, string>): string {
  if (event.isGroup) return "Whole group";
  const known = event.assigneeIds.map((id) => names.get(id)).filter((name): name is string => !!name);
  return known.length ? nameList.format(known) : "Former member";
}

// --- An event changed by two people -------------------------------------------

/** What of an event is changed as one, as it is called when two people did. */
export const eventPartNames = ["title", "time", "time zone", "repeat", "people", "place", "link", "notes"] as const;
type EventPart = (typeof eventPartNames)[number];

/** An event's parts, each to compare with another's; the whole group is every one of its `members`. */
export function eventParts(event: EventFields, members: readonly string[]): Record<EventPart, string> {
  return {
    title: event.title.trim(),
    time: [Date.parse(event.startsAt), Date.parse(event.endsAt), event.allDay].join(),
    people: [...new Set(event.isGroup ? members : event.assigneeIds)].sort().join(),
    "time zone": (!event.allDay && event.timeZone) || "",
    repeat: event.repeat
      ? [
          event.repeat.every,
          event.repeat.unit,
          [...event.repeat.weekdays].sort().join("+"),
          event.repeat.monthDay,
          event.repeat.until,
        ].join()
      : "",
    place: event.place?.trim() ?? "",
    link: event.link ?? "",
    notes: event.notes?.trim() ?? "",
  };
}

/** `event` with the parts of `other` that `take` says. */
export function withParts(event: EventFields, other: EventFields, take: (part: EventPart) => boolean): EventFields {
  const from = (part: EventPart) => (take(part) ? other : event);
  const [title, time, people] = [from("title"), from("time"), from("people")];
  return {
    title: title.title,
    startsAt: time.startsAt,
    endsAt: time.endsAt,
    allDay: time.allDay,
    isGroup: people.isGroup,
    assigneeIds: people.assigneeIds,
    // Not said by a page from an older release: as they are.
    place: from("place").place ?? event.place,
    link: from("link").link === undefined ? event.link : from("link").link,
    notes: from("notes").notes ?? event.notes,
    timeZone: from("time zone").timeZone === undefined ? event.timeZone : from("time zone").timeZone,
    repeat: from("repeat").repeat === undefined ? event.repeat : from("repeat").repeat,
  };
}

/** Whether an event is for someone: theirs, the whole group's, or nobody's in particular. */
export const isFor = (event: Pick<CalendarEvent, "isGroup" | "assigneeIds">, userId: string) =>
  event.isGroup || !event.assigneeIds.length || event.assigneeIds.includes(userId);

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

/**
 * The days an event is listed on: each of its days, but for one that only goes past
 * midnight ("23:15 – 02:45"), which is a thing of the evening it starts.
 */
export function listedDates(event: Pick<CalendarEvent, "allDay" | "startsAt" | "endsAt">): [string, string] {
  const { start, end } = eventDates(event);
  return [start.date, inAllDayRow(event) ? end.date : start.date];
}

/** An event in a week of the month: the day it starts in the week (its column), how many of the week's days it covers, and its lane. */
type WeekEvent = { event: CalendarEvent; col: number; span: number; lane: number };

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
    .map((event) => ({ event, days: listedDates(event) }))
    .filter(({ days: [start, end] }) => start <= last && end >= first)
    .map(({ event, days: [start, end] }) => {
      const col = week.indexOf(start < first ? first : start);
      const to = week.indexOf(end > last ? last : end);
      return { event, col, span: to - col + 1, long: start !== end };
    })
    .sort(
      (a, b) =>
        Number(b.long) - Number(a.long) ||
        a.col - b.col ||
        b.span - a.span ||
        // A day's tasks after its events, which have the room first.
        Number(!!a.event.task) - Number(!!b.event.task) ||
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
const shortestMinutes = 20;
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
