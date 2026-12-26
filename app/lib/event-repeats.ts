import {
  calendarZone,
  dateLabel,
  datePlus,
  eventPartNames,
  eventParts,
  localParts,
  withParts,
  zoneOf,
  type CalendarEvent,
  type EventFields,
  type EventRepeat,
} from "./calendar";
import { instantIn, offsetAt } from "./time-zones";

// Events that repeat. One is stored once, as its first date with how it repeats, and
// its dates are worked out when they are read, in the browser too (for what waits to
// be sent): each is an event of its own to every view, with an id made of the
// event's and its day ("<id>_2026-12-28"). The hour is the clock's in the event's
// zone, so a class at 19:00 stays at 19:00 when the clocks change. The 31st is the
// last day of a shorter month, and 29 February the 28th of other years.

/** An event as it is stored: a repeating one is its first date, and `skips` its days deleted or changed on their own. */
export type StoredEvent = CalendarEvent & { skips?: string[] };
export type RepeatingEvent = StoredEvent & { repeat: EventRepeat };
export const repeats = (event: StoredEvent): event is RepeatingEvent => !!event.repeat && !event.series;

/** Which of a repeating event's dates a change is for. */
export const repeatScopes = ["this", "following", "all"] as const;
export type RepeatScope = (typeof repeatScopes)[number];

export const occurrenceId = (id: string, day: string) => `${id}_${day}`;
/** The repeating event and the day of one of its dates' ids, or null for any other id. */
export function occurrenceOf(id: string): { id: string; day: string } | null {
  const match = /^([0-9a-f-]{36})_(\d{4}-\d{2}-\d{2})$/i.exec(id);
  // A day that exists: PostgreSQL refuses another.
  const real = match && Number.isFinite(Date.parse(match[2])) && datePlus(match[2], 0) === match[2];
  return real ? { id: match[1].toLowerCase(), day: match[2] } : null;
}

// --- Days ------------------------------------------------------------------------

const dayMs = 86_400_000;
const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / dayMs);
export const weekdayOf = (date: string) => new Date(`${date}T12:00:00Z`).getUTCDay();
const mondayFirst = (weekday: number) => (weekday + 6) % 7;
const mondayOf = (date: string) => datePlus(date, -mondayFirst(weekdayOf(date)));
/** Months since the year 0. */
const monthOf = (date: string) => Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7)) - 1;
/** A day of a month (monthOf), or its last where it is shorter. */
function dayIn(month: number, day: number): string {
  const [year, index] = [Math.floor(month / 12), month % 12];
  const last = new Date(Date.UTC(year, index + 1, 0)).getUTCDate();
  return `${String(year).padStart(4, "0")}-${String(index + 1).padStart(2, "0")}-${String(Math.min(day, last)).padStart(2, "0")}`;
}
const monthly = (rule: EventRepeat) => rule.unit === "month" || rule.unit === "year";
/** As far as anything is looked for, and as far back as one can start. */
const lastDay = "2999-12-31";
const firstDay = "1900-01-01";
/** The longest a repeating event is: its dates overlap, and one of years would have thousands on every day. */
const longestDays = 31;

/** The rule with its days said: those of the week, or the one of the month, that `day` (one of its dates) is on. */
export function repeatOn(rule: EventRepeat, day: string): EventRepeat {
  const date = Number(day.slice(8));
  const kept = rule.monthDay && dayIn(monthOf(day), rule.monthDay) === day ? rule.monthDay : date;
  const weekdays = [...new Set(rule.weekdays)].sort((a, b) => mondayFirst(a) - mondayFirst(b));
  return {
    every: rule.every,
    unit: rule.unit,
    weekdays: rule.unit !== "week" ? [] : weekdays.length ? weekdays : [weekdayOf(day)],
    monthDay: monthly(rule) ? kept : null,
    until: rule.until,
  };
}

/** The first day the rule can start on, from `day` on: a class on Tuesdays written on a Monday is from the next day. */
export function firstOn(rule: EventRepeat, day: string): string {
  if (rule.unit !== "week" || !rule.weekdays.length) return day;
  for (let next = day; ; next = datePlus(next, 1)) if (rule.weekdays.includes(weekdayOf(next))) return next;
}

/** The rule's days from `from` on, one after the other: `first` is the event's first. */
export function* repeatDays(rule: EventRepeat, first: string, from: string): Generator<string> {
  const until = rule.until ?? lastDay;
  const start = from > first ? from : first;
  if (rule.unit === "day") {
    let day = datePlus(first, Math.ceil(daysBetween(first, start) / rule.every) * rule.every);
    for (; day <= until; day = datePlus(day, rule.every)) yield day;
  } else if (rule.unit === "week") {
    const step = rule.every * 7;
    const week = mondayOf(first);
    let monday = datePlus(week, Math.floor(daysBetween(week, start) / step) * step);
    const columns = rule.weekdays.map(mondayFirst).sort((a, b) => a - b);
    for (; monday <= until; monday = datePlus(monday, step))
      for (const column of columns) {
        const day = datePlus(monday, column);
        if (day >= start && day <= until) yield day;
      }
  } else {
    const step = rule.every * (rule.unit === "year" ? 12 : 1);
    let month = monthOf(first) + Math.floor((monthOf(start) - monthOf(first)) / step) * step;
    for (; ; month += step) {
      const day = dayIn(month, rule.monthDay ?? Number(first.slice(8)));
      if (day > until) return;
      if (day >= start) yield day;
    }
  }
}

// --- An event's dates --------------------------------------------------------------

/** The day an event starts on, in its own zone. */
export const startDay = (event: Pick<CalendarEvent, "startsAt" | "allDay" | "timeZone">) =>
  localParts(event.startsAt, zoneOf(event)).date;

/** What is wrong with when a repeating event is, or null. */
export function repeatProblem(event: Pick<CalendarEvent, "startsAt" | "endsAt">) {
  // An hour more: an all-day one has it when the clocks go back.
  if (Date.parse(event.endsAt) - Date.parse(event.startsAt) > longestDays * dayMs + 3_600_000)
    return `An event that repeats can last up to ${longestDays} days.`;
  const day = event.startsAt.slice(0, 10);
  return day >= firstDay && day <= lastDay ? null : "An event that repeats starts between 1900 and 2999.";
}

/** The day and the time on a zone's clock, as localParts says them, without asking Intl each time. */
function clockAt(instant: string, zone: string) {
  const at = Date.parse(instant);
  const wall = new Date(at + offsetAt(zone, at)).toISOString();
  return { date: wall.slice(0, 10), time: wall.slice(11, 16) };
}

/**
 * An event's times moved to another day, starting and ending at the same hours of its zone's
 * clock: a night from 23:00 to 07:00 ends at 07:00 when the clocks change in it too.
 */
function timesOn(event: Pick<CalendarEvent, "startsAt" | "endsAt" | "allDay" | "timeZone">, day: string) {
  const { startsAt, endsAt } = event;
  const start = clockAt(startsAt, zoneOf(event));
  if (start.date === day) return { startsAt, endsAt };
  if (event.allDay) {
    const days = daysBetween(start.date, clockAt(endsAt, calendarZone).date);
    const midnight = (date: string) => new Date(instantIn(calendarZone, Date.parse(date))).toISOString();
    return { startsAt: midnight(day), endsAt: midnight(datePlus(day, days)) };
  }
  const zone = zoneOf(event);
  const at = instantIn(zone, Date.parse(`${day}T${start.time}:00Z`));
  const [first, last] = [Date.parse(startsAt), Date.parse(endsAt)];
  const changes = (from: number, to: number) => offsetAt(zone, from) !== offsetAt(zone, to);
  let until = at + last - first;
  // Asked of the same hour whole days later: the zone's offsets are kept, and the next dates ask for that one.
  if (changes(first, last) || changes(at, at + Math.ceil((last - first) / dayMs) * dayMs)) {
    const end = clockAt(endsAt, zone);
    const ends = instantIn(zone, Date.parse(`${datePlus(day, daysBetween(start.date, end.date))}T${end.time}:00Z`));
    // An hour the clocks skip has no end to go by: as long as it always is.
    if (ends > at && clockAt(new Date(at).toISOString(), zone).time === start.time) until = ends;
  }
  return { startsAt: new Date(at).toISOString(), endsAt: new Date(until).toISOString() };
}

/** A repeating event as it is stored: its rule says its days whole, and its first date is one of them. */
export function asRepeating<Event extends EventFields>(event: Event): Event {
  if (!event.repeat) return event;
  const repeat = repeatOn(event.repeat, startDay(event));
  const day = firstOn(repeat, startDay(event));
  return { ...event, repeat, ...timesOn(event, day) };
}

/** One of its dates, as an event. */
export function occurrence({ skips = [], ...event }: RepeatingEvent, day: string): CalendarEvent {
  const { startsAt, endsAt } = event;
  return {
    ...event,
    ...timesOn(event, day),
    id: occurrenceId(event.id, day),
    series: { id: event.id, day, startsAt, endsAt, skips },
  };
}
/** The repeating event one of its dates is of, as it is stored; null for one changed on its own, which doesn't say. */
export function seriesOf({ series, ...event }: CalendarEvent): RepeatingEvent | null {
  if (!series?.startsAt || !series.endsAt || !event.repeat) return null;
  const { id, startsAt, endsAt, skips } = series;
  return { ...event, repeat: event.repeat, id, startsAt, endsAt, skips };
}

/** Its dates that end after `from`, one after the other, those deleted or changed on their own left out. */
function* occurrencesAfter(event: RepeatingEvent, from: string): Generator<CalendarEvent> {
  const skips = new Set(event.skips);
  const days = Math.ceil((Date.parse(event.endsAt) - Date.parse(event.startsAt)) / dayMs) + 1;
  for (const day of repeatDays(event.repeat, startDay(event), datePlus(from.slice(0, 10), -days))) {
    if (skips.has(day)) continue;
    const date = occurrence(event, day);
    if (date.endsAt > from) yield date;
  }
}
/** Its dates that overlap from..to (UTC instants). */
export function occurrencesIn(event: RepeatingEvent, from: string, to: string): CalendarEvent[] {
  const found: CalendarEvent[] = [];
  for (const date of occurrencesAfter(event, from)) {
    if (date.startsAt >= to) break;
    found.push(date);
  }
  return found;
}
/** Its first `count` dates that end after `from`, and start by `upTo` when it is given. */
export function occurrencesFrom(event: RepeatingEvent, from: string, count: number, upTo?: string): CalendarEvent[] {
  const found: CalendarEvent[] = [];
  if (count > 0)
    for (const date of occurrencesAfter(event, from)) {
      if (upTo && date.startsAt > upTo) break;
      found.push(date);
      if (found.length >= count) break;
    }
  return found;
}
/** Whether a day is one of its dates (and not deleted or changed on its own). */
export function isOccurrence(event: RepeatingEvent, day: string): boolean {
  if (event.skips?.includes(day)) return false;
  return repeatDays(event.repeat, startDay(event), day).next().value === day;
}
/** Its next date, or, once it is over, its last; null when every one was deleted. */
export function nextOrLast(event: RepeatingEvent, now: string): CalendarEvent | null {
  const [next] = occurrencesFrom(event, now, 1);
  if (next) return next;
  // Backwards from its end, further each time none is left there: not each of its dates, which can be of centuries.
  const first = startDay(event);
  const { until } = event.repeat;
  const skips = new Set(event.skips);
  for (let span = 400; until; span *= 2) {
    const from = datePlus(until, -span);
    let last: string | null = null;
    for (const day of repeatDays(event.repeat, first, from)) if (!skips.has(day)) last = day;
    if (last) return occurrence(event, last);
    if (from <= first) break;
  }
  return null;
}

/** Its date nearest a day (the later of two as near), for one that has moved off it; null when every one was deleted. */
export function nearestDate(event: RepeatingEvent, day: string): CalendarEvent | null {
  const first = startDay(event);
  const skips = new Set(event.skips);
  let after: string | null = null;
  for (const each of repeatDays(event.repeat, first, day))
    if (!skips.has(each)) {
      after = each;
      break;
    }
  let before: string | null = null;
  for (let span = 400; !before; span *= 2) {
    const from = datePlus(day, -span);
    for (const each of repeatDays(event.repeat, first, from)) {
      if (each >= day) break;
      if (!skips.has(each)) before = each;
    }
    if (from <= first) break;
  }
  const near =
    after && before ? (daysBetween(before, day) < daysBetween(day, after) ? before : after) : after || before;
  return near ? occurrence(event, near) : null;
}

/** As the server orders them (lib/events.ts): by when they start. */
export const byStart = (a: CalendarEvent, b: CalendarEvent) =>
  a.startsAt.localeCompare(b.startsAt) || a.id.localeCompare(b.id);

// --- Changing them -------------------------------------------------------------------

/**
 * Where the first date goes when they all change, from the date the form opened on
 * (`from`) to the one it says now (`to`): a class moved from Monday to Tuesday on
 * its fifth week was on Tuesdays from its first.
 */
function movedFirst(first: string, from: string, to: string, was: EventRepeat, rule: EventRepeat): string {
  const shift = daysBetween(from, to);
  if (rule.unit === "day") return datePlus(first, shift);
  const sameUnit = was.unit === rule.unit;
  if (rule.unit === "week") {
    const weeks = daysBetween(mondayOf(from), mondayOf(to));
    return firstOn(rule, sameUnit ? datePlus(first, Math.min(weeks, shift)) : first);
  }
  const day = rule.monthDay ?? Number(to.slice(8));
  if (sameUnit) return dayIn(monthOf(first) + monthOf(to) - monthOf(from), day);
  // From every week, say, to every month: the first such day since it began.
  const step = rule.unit === "year" ? 12 : 1;
  const month = monthOf(first);
  let next = rule.unit === "year" ? month - (month % 12) + (monthOf(to) % 12) : month;
  while (dayIn(next, day) < first) next += step;
  return dayIn(next, day);
}

const daysOf = (rule: EventRepeat) => [rule.every, rule.unit, rule.weekdays.join("+"), rule.monthDay].join();
const sameDays = (a: EventRepeat, b: EventRepeat) => daysOf(a) === daysOf(b);

/**
 * A repeating event with a change made to all its dates, or to one and the ones
 * after it (`scope`), as the form had it on `day`: what differs from `was` is
 * changed. `before` is what stays of the event as it was (null: none of it), and
 * `after` the changed one, under `newId` when the event is cut in two. With
 * `newDays` they are on other days, so those deleted or changed on their own no
 * longer have a place, and start over.
 */
export function changeRepeating(
  event: RepeatingEvent,
  change: { scope: Exclude<RepeatScope, "this">; day: string; event: EventFields; was?: EventFields; newId: string },
): { before: RepeatingEvent | null; after: StoredEvent; newDays: boolean } {
  const { day, was } = change;
  const first = startDay(event);
  const cut = change.scope === "following" && day > first;
  const [mine, opened] = [change.event, was].map((each) => each && eventParts(each, []));
  const changed = (part: (typeof eventPartNames)[number]) => !opened || mine![part] !== opened[part];
  const fields = withParts(event, change.event, changed);
  const asked = fields.repeat ?? null;
  const before = cut ? { ...event, repeat: { ...event.repeat, until: datePlus(day, -1) } } : null;
  const id = cut ? change.newId : event.id;
  if (!asked) {
    // No longer repeating: once, when the form says.
    const { startsAt, endsAt } = change.event;
    return { before, after: { ...event, ...fields, id, startsAt, endsAt, repeat: null, skips: [] }, newDays: true };
  }
  const moved = changed("time");
  const to = moved ? startDay(change.event) : day;
  const rule = repeatOn(asked, to);
  const start = cut ? firstOn(rule, to) : movedFirst(first, day, to, event.repeat, rule);
  const newDays = !sameDays(rule, event.repeat) || (cut ? to !== day : start !== first);
  const times = timesOn({ ...(moved ? change.event : event), allDay: fields.allDay, timeZone: fields.timeZone }, start);
  const skips = newDays ? [] : (event.skips ?? []).filter((skip) => !cut || skip >= day);
  return { before, after: { ...event, ...fields, ...times, id, repeat: rule, skips }, newDays };
}

/** A repeating event without one of its dates and the ones after it; null when that is all of them. */
export function endBefore(event: RepeatingEvent, day: string): RepeatingEvent | null {
  return day > startDay(event) ? { ...event, repeat: { ...event.repeat, until: datePlus(day, -1) } } : null;
}

// --- In words, and for other calendars -------------------------------------------------

const weekdayName = (weekday: number, length: "long" | "short") =>
  dateLabel(`2026-11-0${weekday + 1}`, { weekday: length });
const list = new Intl.ListFormat("en-GB", { type: "conjunction" });

/** "Every week on Monday and Thursday, until 26 June 2027". `day`: one of its dates. */
export function repeatText(rule: EventRepeat, day: string): string {
  const { every, unit, weekdays, monthDay, until } = repeatOn(rule, day);
  const each = every === 1 ? `Every ${unit}` : `Every ${every} ${unit}s`;
  const end = until ? `, until ${dateLabel(until, { day: "numeric", month: "long", year: "numeric" })}` : "";
  if (unit === "week") {
    if (every === 1 && weekdays.join() === "1,2,3,4,5") return `Every weekday${end}`;
    const names = list.format(weekdays.map((weekday) => weekdayName(weekday, weekdays.length > 3 ? "short" : "long")));
    return `${each} on ${names}${end}`;
  }
  const on = monthDay!;
  const last = unit === "month" ? on === 31 : on === 29 && day.slice(5, 7) === "02";
  if (unit === "month") return `${each} on ${last ? "the last day" : `day ${on}`}${end}`;
  if (unit === "year")
    return `${each} on ${last ? "29 February (28 in other years)" : dateLabel(day, { day: "numeric", month: "long" })}${end}`;
  return `${each}${end}`;
}

const icsDays = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];
/** The rule as other calendars read it (RFC 5545, RRULE), without its name. */
export function rrule(event: RepeatingEvent): string {
  const { every, unit, weekdays, monthDay, until } = event.repeat;
  const parts = [`FREQ=${{ day: "DAILY", week: "WEEKLY", month: "MONTHLY", year: "YEARLY" }[unit]}`];
  if (every > 1) parts.push(`INTERVAL=${every}`);
  if (unit === "week") parts.push(`BYDAY=${weekdays.map((day) => icsDays[day]).join()}`, "WKST=MO");
  const first = startDay(event);
  const february = first.slice(5, 7) === "02";
  if (unit === "year" && monthDay) parts.push(`BYMONTH=${Number(first.slice(5, 7))}`);
  if (monthly(event.repeat) && monthDay) {
    // They would leave out the months without a 31st: here it is their last day.
    if (monthDay === 31 || (unit === "year" && february && monthDay === 29)) parts.push("BYMONTHDAY=-1");
    else if (unit === "month" && monthDay > 28)
      parts.push(`BYMONTHDAY=${Array.from({ length: monthDay - 27 }, (_, i) => 28 + i).join()}`, "BYSETPOS=-1");
    else parts.push(`BYMONTHDAY=${monthDay}`);
  }
  if (until) {
    // Its last day whole: a day for an all-day event, else the instant that day ends in its zone.
    const compact = (text: string) => text.replace(/[-:]/g, "").replace(/\.\d+/, "");
    const end = instantIn(zoneOf(event), Date.parse(`${until}T23:59:59Z`));
    parts.push(`UNTIL=${event.allDay ? compact(until) : compact(new Date(end).toISOString())}`);
  }
  return parts.join(";");
}
/** The day's own start, as EXDATE and RECURRENCE-ID name it. */
export const startOn = (event: RepeatingEvent, day: string) => timesOn(event, day).startsAt;
