import { calendarZone, eventFor, followedCalendar, isFor, localParts, zoneOf, type CalendarEvent } from "./calendar";
import { repeats, rrule, seriesOf, startOn, type StoredEvent } from "./event-repeats";
import { offsetAt } from "./time-zones";

// The group's events for other calendars: a file (iCalendar, RFC 5545) for one of
// them or a subscription, and Google Calendar's link to add one.

const compact = (text: string) => text.replace(/[-:]/g, "").replace(/\.\d{3}/, "");
export const utcStamp = (instant: string) => compact(new Date(instant).toISOString());
/** An all-day event's first day and the day after its last, as iCalendar and Google write dates: 20260710. */
const dateStamps = (event: Pick<CalendarEvent, "startsAt" | "endsAt">) =>
  [event.startsAt, event.endsAt].map((instant) => compact(localParts(instant).date));

/** The link that opens Google Calendar with the event filled in: a repeating one with all its dates. */
export function googleCalendarLink(shown: CalendarEvent, forWhom: string) {
  const series = seriesOf(shown);
  const event = series ?? shown;
  const dates = event.allDay ? dateStamps(event).join("/") : `${utcStamp(event.startsAt)}/${utcStamp(event.endsAt)}`;
  return `https://calendar.google.com/calendar/render?${new URLSearchParams({
    action: "TEMPLATE",
    text: event.title,
    dates,
    ...(event.place && { location: event.place }),
    details: aboutText(event, [`For: ${forWhom}`]),
    ...(series && { recur: `RRULE:${rrule(series)}` }),
    ctz: zoneOf(event),
  })}`;
}
/** An event's notes and link, then what the site says of it. */
const aboutText = (event: CalendarEvent, lines: string[]) =>
  [event.notes, event.link, lines.join("\n")].filter(Boolean).join("\n\n");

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
 * An event's alarm, `minutes` before it starts. An all-day one's is at 9:00, of the
 * day itself or as many days before (as lib/reminders.ts sends it).
 */
function alarm(event: CalendarEvent, minutes: number): string[] {
  const days = Math.floor(minutes / 1440);
  const before = !event.allDay ? `-PT${minutes}M` : days ? `-PT${days * 24 - 9}H` : "PT9H";
  return [
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    `DESCRIPTION:${escapeText(event.title)}`,
    `TRIGGER:${minutes === 0 && !event.allDay ? "PT0M" : before}`,
    "END:VALARM",
  ];
}

/**
 * An event's title in someone's own calendar app: with the names of whose it is
 * before it when it isn't theirs ("Ana: Dentist", "Ana & Rui: Cinema", "Ana +2:
 * Hike"), as Google's, Apple's and Outlook's all show a subscription in one color,
 * and cut a long title at its end. First names, where no two people share one.
 */
export function titleFor(event: CalendarEvent, names: Map<string, string>, viewerId: string): string {
  if (followedCalendar(event) || isFor(event, viewerId)) return event.title;
  const firstOf = (name: string) => name.split(/\s+/)[0];
  const firsts = [...names.values()].map(firstOf);
  const short = event.assigneeIds
    .map((id) => names.get(id))
    .filter((name): name is string => !!name)
    .map((name) => (firsts.filter((first) => first === firstOf(name)).length > 1 ? name : firstOf(name)));
  if (!short.length) return event.title;
  return `${short.length > 2 ? `${short[0]} +${short.length - 1}` : short.join(" & ")}: ${event.title}`;
}

/** An event's lines about whose it is: its description, and in a subscription its title, category and free time. */
function whoseLines(
  event: CalendarEvent,
  names: Map<string, string>,
  { group, viewerId }: { group?: string; viewerId?: string },
): string[] {
  const followed = followedCalendar(event);
  const forWhom = eventFor(event, names);
  return [
    `SUMMARY:${escapeText(viewerId ? titleFor(event, names, viewerId) : event.title)}`,
    `DESCRIPTION:${escapeText(aboutText(event, [followed ? `From: ${followed.name}` : `For: ${forWhom}`, ...(group ? [`Group: ${group}`] : [])]))}`,
    ...(event.place ? [`LOCATION:${escapeText(event.place)}`] : []),
    // An address, not a text: nothing in it is escaped.
    ...(event.link ? [`URL:${event.link}`] : []),
    ...(viewerId
      ? [
          // Outlook's, which can color by them; the others leave them out.
          `CATEGORIES:${escapeText(followed ? followed.name : forWhom)}`,
          // Someone else's doesn't make you busy.
          `TRANSP:${followed || !isFor(event, viewerId) ? "TRANSPARENT" : "OPAQUE"}`,
        ]
      : []),
  ];
}

const pad = (number: number) => String(number).padStart(2, "0");
/** "+0100" */
const offsetText = (ms: number) =>
  `${ms < 0 ? "-" : "+"}${pad(Math.floor(Math.abs(ms) / 3_600_000))}${pad(Math.floor((Math.abs(ms) / 60_000) % 60))}`;
const wallStamp = (wall: number) => compact(new Date(wall).toISOString()).slice(0, 15);

/** When a zone's clocks change between two years: the instant, and what they were and are from UTC. */
function clockChanges(zone: string, fromYear: number, toYear: number) {
  const changes: { at: number; before: number; after: number }[] = [];
  const day = 86_400_000;
  for (let at = Date.UTC(fromYear, 0, 1); at < Date.UTC(toYear + 1, 0, 1); at += day) {
    const [before, after] = [offsetAt(zone, at), offsetAt(zone, at + day)];
    if (before === after) continue;
    let [low, high] = [at, at + day];
    while (high - low > 60_000) {
      const middle = low + Math.floor((high - low) / 120_000) * 60_000;
      if (offsetAt(zone, middle) === before) low = middle;
      else high = middle;
    }
    changes.push({ at: high, before, after });
  }
  return changes;
}
const zoneLines = new Map<string, string[]>();
/**
 * What a zone is (VTIMEZONE), which a repeating event's file says for calendars that
 * don't know it by name: the day of the month its clocks change on ("the last Sunday
 * of March"), when that is a rule, or else each of its changes for some years.
 */
function timeZoneLines(zone: string): string[] {
  const known = zoneLines.get(zone);
  if (known) return known;
  const year = new Date().getUTCFullYear();
  const changes = clockChanges(zone, year, year + 4);
  const observance = (at: number, before: number, after: number, rule?: string) => {
    const kind = after > before ? "DAYLIGHT" : "STANDARD";
    return [
      `BEGIN:${kind}`,
      `DTSTART:${wallStamp(at)}`,
      `TZOFFSETFROM:${offsetText(before)}`,
      `TZOFFSETTO:${offsetText(after)}`,
      ...(rule ? [`RRULE:${rule}`] : []),
      `END:${kind}`,
    ];
  };
  // Each change on its zone's clock, as it was before it.
  const walls = changes.map(({ at, before, after }) => ({ wall: new Date(at + before), before, after }));
  const kinds = [...Map.groupBy(walls, ({ wall }) => wall.getUTCMonth()).values()];
  const rules = kinds.map((same) => {
    const [first] = same;
    const { wall } = first;
    const date = (each: { wall: Date }) => each.wall.getUTCDate();
    const length = (each: { wall: Date }) =>
      new Date(Date.UTC(each.wall.getUTCFullYear(), each.wall.getUTCMonth() + 1, 0)).getUTCDate();
    const last = same.every((each) => date(each) > length(each) - 7);
    const nth = Math.ceil(date(first) / 7);
    const regular =
      same.length === 5 &&
      same.every(
        (each) =>
          each.wall.getUTCDay() === wall.getUTCDay() &&
          each.before === first.before &&
          each.after === first.after &&
          each.wall.getTime() % 86_400_000 === wall.getTime() % 86_400_000 &&
          (last || Math.ceil(date(each) / 7) === nth),
      );
    if (!regular) return null;
    // From 1970 on: that day of that month then.
    const month = wall.getUTCMonth();
    const start = last ? Date.UTC(1970, month + 1, 0) : Date.UTC(1970, month, 1 + (nth - 1) * 7);
    const turn = (new Date(start).getUTCDay() - wall.getUTCDay() + 7) % 7;
    const at = start + (last ? -turn : (7 - turn) % 7) * 86_400_000 + (wall.getTime() % 86_400_000);
    const byDay = `${last ? -1 : nth}${["SU", "MO", "TU", "WE", "TH", "FR", "SA"][wall.getUTCDay()]}`;
    return observance(at, first.before, first.after, `FREQ=YEARLY;BYMONTH=${month + 1};BYDAY=${byDay}`);
  });
  const now = offsetAt(zone, Date.now());
  const observances = !changes.length
    ? [observance(Date.UTC(1970, 0, 1), now, now)]
    : rules.every((rule) => rule !== null)
      ? rules
      : walls.map(({ wall, before, after }) => observance(wall.getTime(), before, after));
  const lines = ["BEGIN:VTIMEZONE", `TZID:${zone}`, ...observances.flat(), "END:VTIMEZONE"];
  zoneLines.set(zone, lines);
  return lines;
}

/** When an event is: a repeating one with its rule and the days it isn't on, one changed on its own with which it is instead of. */
function whenLines(event: StoredEvent, series: StoredEvent | undefined): string[] {
  const zoned = (name: string, instant: string, of: StoredEvent) => {
    const { date, time } = localParts(instant, zoneOf(of));
    return of.allDay
      ? `${name};VALUE=DATE:${compact(date)}`
      : `${name};TZID=${zoneOf(of)}:${compact(`${date}T${time}`)}00`;
  };
  const [starts, ends] = event.allDay
    ? dateStamps(event).map((date, i) => `${i ? "DTEND" : "DTSTART"};VALUE=DATE:${date}`)
    : repeats(event)
      ? // On its zone's clock, so it keeps its hour when the clocks change.
        [zoned("DTSTART", event.startsAt, event), zoned("DTEND", event.endsAt, event)]
      : [`DTSTART:${utcStamp(event.startsAt)}`, `DTEND:${utcStamp(event.endsAt)}`];
  return [
    starts,
    ends,
    ...(repeats(event)
      ? [`RRULE:${rrule(event)}`, ...(event.skips ?? []).map((day) => zoned("EXDATE", startOn(event, day), event))]
      : []),
    ...(series && repeats(series) && event.series
      ? [zoned("RECURRENCE-ID", startOn(series, event.series.day), series)]
      : []),
  ];
}

/**
 * An iCalendar file (RFC 5545) of these events: one event's download, or a
 * calendar app's subscription (`feed`: app/api/calendar/[token]). `names` says who
 * each event is for (its description), and `groups` of which group it is. With
 * `reminder`, each event for that user has an alarm (null minutes: none). With
 * `viewerId`, whose calendar app it is for, other people's events say whose they are.
 */
export function calendarIcs(
  stored: StoredEvent[],
  names: Map<string, string>,
  {
    feed,
    groups,
    reminder,
    viewerId,
  }: {
    feed?: { name: string; refreshHours: number };
    groups?: Map<string, string>;
    reminder?: { userId: string; minutes: number | null };
    viewerId?: string;
  } = {},
) {
  const series = new Map(stored.filter(repeats).map((event) => [event.id, event]));
  // Those changed on their own have a line of their own: only the deleted ones are days without it.
  const changedDays = new Set(stored.flatMap(({ series: of }) => (of?.changed ? `${of.id}_${of.day}` : [])));
  const events = stored.map((event) => ({
    ...event,
    skips: event.skips?.filter((day) => !changedDays.has(`${event.id}_${day}`)),
  }));
  const zones = new Set([...series.values()].filter((event) => !event.allDay).map(zoneOf));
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
    ...[...zones].flatMap(timeZoneLines),
    ...events.flatMap((event) => [
      "BEGIN:VEVENT",
      `UID:${event.series && series.has(event.series.id) ? event.series.id : event.id}@diogomota.com`,
      `DTSTAMP:${stamp}`,
      ...whenLines(event, event.series ? series.get(event.series.id) : undefined),
      ...whoseLines(event, names, { group: groups?.get(event.id), viewerId }),
      // As lib/reminders.ts: not for a followed calendar's, which has its own app to remind of it.
      ...(reminder && reminder.minutes !== null && !event.calendar && isFor(event, reminder.userId)
        ? alarm(event, reminder.minutes)
        : []),
      "END:VEVENT",
    ]),
    "END:VCALENDAR",
    "",
  ]
    .map(fold)
    .join("\r\n");
}
