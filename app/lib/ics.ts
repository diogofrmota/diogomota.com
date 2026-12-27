import { createHash } from "node:crypto";
import { allDayInstants, calendarZone, datePlus } from "./calendar";
import { instantIn, isZone, wallIn, windowsZones, zoneWithOffsets } from "./time-zones";

// Reading a calendar file (iCalendar, RFC 5545) as Google, Apple, Outlook, schools
// and clubs publish them: each time something happens between two instants, as one
// event with a start and an end. What isn't needed to show it (places, notes,
// guests, alarms) is left out. The file is someone else's, so a wrong event is
// skipped, and there are limits to what one can ask for (IcsError).

/** Why a file can't be used; its message can be shown as it is. */
export class IcsError extends Error {}

export type IcsEvent = {
  /** The same each time the file is read, also when the event moves. */
  key: string;
  title: string;
  startsAt: string;
  endsAt: string;
  allDay: boolean;
};

const day = 86_400_000;
/** An event with no length still takes room in the calendar. */
const shortest = 30 * 60_000;
/**
 * How much work a file may ask for: one for each day, week, month or year looked at to
 * repeat its events (more for a rule with long lists, or many days in each), and a few
 * for each time whose zone is worked out. The app answers nobody meanwhile, so it has to end soon.
 */
const maxWork = 300_000;
const zoneWork = 25;
/** The names of zones looked up in a file; any more are taken for the calendar's own. */
const maxZones = 100;

// --- Lines -----------------------------------------------------------------------

type Property = { name: string; params: Record<string, string>; value: string };

/** NAME;PARAM="a:b";PARAM=c:value */
function parseLine(line: string): Property | null {
  const parts: string[] = [];
  let quoted = false;
  let from = 0;
  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (char === '"') quoted = !quoted;
    else if (!quoted && (char === ";" || char === ":")) {
      parts.push(line.slice(from, i));
      from = i + 1;
      if (char === ":") {
        const params: Record<string, string> = {};
        for (const part of parts.slice(1)) {
          const equals = part.indexOf("=");
          if (equals > 0) params[part.slice(0, equals).toUpperCase()] = part.slice(equals + 1).replace(/"/g, "");
        }
        return { name: parts[0].trim().toUpperCase(), params, value: line.slice(from) };
      }
    }
  }
  return null;
}

/** A text as one line, without what can't be shown or kept, at most `max` characters. */
function plainText(value: string, max: number): string {
  const text = value
    .replace(/\\([\\;,nN])/g, (_, char: string) => (char === "n" || char === "N" ? " " : char))
    .replace(/[\p{Cc}\p{Cs}\s]+/gu, " ")
    .trim();
  return Array.from(text).slice(0, max).join("").trim();
}

// --- Times -----------------------------------------------------------------------

/** A day, or a time on a clock (time-zones.ts) in a zone. */
type Time = { wall: number; zone: string | null };
const isDay = (time: Time) => time.zone === null;
const dateOf = (wall: number) => new Date(wall).toISOString().slice(0, 10);
const instantOf = (time: Time) => (time.zone ? instantIn(time.zone, time.wall) : time.wall);

function parseTime(value: string, zone: string): Time | null {
  const match = /^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)(\d\d)?(Z)?)?$/i.exec(value.trim());
  if (!match) return null;
  const [, year, month, date, hour, minute, second = "0", utc] = match;
  const midnight = Date.UTC(+year, +month - 1, +date);
  // Not 30 February, nor before anything a calendar is for.
  if (+year < 1600 || new Date(midnight).getUTCDate() !== +date || +month < 1 || +month > 12) return null;
  if (hour === undefined) return { wall: midnight, zone: null };
  if (+hour > 23 || +minute > 59) return null;
  return {
    wall: midnight + ((+hour * 60 + +minute) * 60 + Math.min(+second, 59)) * 1000,
    zone: utc ? "UTC" : zone,
  };
}

/** P1W, P1D, PT1H30M */
function parseDuration(value: string): number | null {
  const match = /^\+?P(?:(\d{1,4})W)?(?:(\d{1,5})D)?(?:T(?:(\d{1,6})H)?(?:(\d{1,7})M)?(?:(\d{1,9})S)?)?$/i.exec(
    value.trim(),
  );
  if (!match) return null;
  const [weeks, days, hours, minutes, seconds] = match.slice(1).map((part) => Number(part ?? 0));
  return weeks * 7 * day + days * day + ((hours * 60 + minutes) * 60 + seconds) * 1000;
}

/** "+0100" or "-033000", in minutes. */
function parseOffset(value: string): number | null {
  const match = /^([+-])(\d\d)(\d\d)(?:\d\d)?$/.exec(value.trim());
  return match && (match[1] === "-" ? -1 : 1) * (+match[2] * 60 + +match[3]);
}

type ZoneInFile = { location?: string; offsets: number[] };

/** What a file's name for a zone is: its own, Windows', one with a maker's prefix, or one it describes. */
function zoneNamed(name: string, described: ZoneInFile | undefined, fallback: string): string {
  const id = name.trim();
  if (isZone(id)) return id;
  if (Object.hasOwn(windowsZones, id)) return windowsZones[id];
  // "/freeassociation.sourceforge.net/Europe/Lisbon"
  const parts = id.split("/").slice(-4);
  for (let i = 1; i < parts.length - 1; i++) {
    const rest = parts.slice(i).join("/");
    if (isZone(rest)) return rest;
  }
  if (described?.location && isZone(described.location)) return described.location;
  if (described?.offsets.length)
    return zoneWithOffsets(Math.min(...described.offsets), Math.max(...described.offsets)) ?? fallback;
  return fallback;
}

// --- Repeating ------------------------------------------------------------------

type Rule = {
  every: "DAILY" | "WEEKLY" | "MONTHLY" | "YEARLY";
  interval: number;
  count: number | null;
  until: Time | null;
  /** Sunday is 0; nth: the second (2) or the last (-1) of the month or year, or every one (0). */
  byDay: { weekday: number; nth: number }[];
  byMonthDay: number[];
  byMonth: number[];
  bySetPos: number[];
  weekStart: number;
};
const weekdays = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];

/** A rule, or null for one not understood (every hour, the 20th week): its event is then there once. */
function parseRule(value: string): Rule | null {
  const parts: Record<string, string> = {};
  for (const part of value.toUpperCase().split(";")) {
    const [name, text] = part.split("=");
    if (text) parts[name.trim()] = text.trim();
  }
  if (!["DAILY", "WEEKLY", "MONTHLY", "YEARLY"].includes(parts.FREQ) || parts.BYWEEKNO || parts.BYYEARDAY) return null;
  // Each once: a list can be as long as the file.
  const numbers = (text: string | undefined, max: number) => [
    ...new Set(
      (text ?? "")
        .split(",")
        .map(Number)
        .filter((number) => Number.isInteger(number) && number !== 0 && Math.abs(number) <= max),
    ),
  ];
  const byDay = new Set((parts.BYDAY ?? "").split(",").map((text) => text.trim().replace(/^\+/, "")));
  return {
    every: parts.FREQ as Rule["every"],
    interval: Math.min(Math.max(1, parseInt(parts.INTERVAL ?? "1", 10) || 1), 10_000),
    count: parts.COUNT ? Math.max(1, parseInt(parts.COUNT, 10) || 1) : null,
    until: parts.UNTIL ? parseTime(parts.UNTIL, "") : null,
    byDay: [...byDay].flatMap((text) => {
      const match = /^(-?\d{1,2})?(SU|MO|TU|WE|TH|FR|SA)$/.exec(text);
      return match ? [{ weekday: weekdays.indexOf(match[2]), nth: Number(match[1] ?? 0) }] : [];
    }),
    byMonthDay: numbers(parts.BYMONTHDAY, 31),
    byMonth: numbers(parts.BYMONTH, 12),
    bySetPos: numbers(parts.BYSETPOS, 366),
    weekStart: Math.max(0, weekdays.indexOf(parts.WKST ?? "MO")),
  };
}

const weekdayOf = (midnight: number) => (((midnight / day + 4) % 7) + 7) % 7;

/** The days from `first` to `last` that a rule's weekdays are. */
function weekdaysIn(first: number, last: number, byDay: Rule["byDay"]): number[] {
  return byDay.flatMap(({ weekday, nth }) => {
    const all: number[] = [];
    for (let at = first + ((weekday - weekdayOf(first) + 7) % 7) * day; at <= last; at += 7 * day) all.push(at);
    if (!nth) return all;
    return all.at(nth > 0 ? nth - 1 : nth) ?? [];
  });
}

/** The days of a month a rule is on: what it says, or else the day it started on. */
function daysInMonth(year: number, month: number, rule: Rule, startDate: number): number[] {
  const first = Date.UTC(year, month, 1);
  const length = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const last = first + (length - 1) * day;
  if (!rule.byMonthDay.length && !rule.byDay.length) return startDate <= length ? [first + (startDate - 1) * day] : [];
  const numbered = rule.byMonthDay
    .map((number) => (number > 0 ? number : length + 1 + number))
    .filter((number) => number >= 1 && number <= length)
    .map((number) => first + (number - 1) * day);
  if (!rule.byDay.length) return numbered;
  const named = weekdaysIn(first, last, rule.byDay);
  return rule.byMonthDay.length ? named.filter((at) => numbered.includes(at)) : named;
}

/** The start's day and the days it repeats on, up to `to`; those before `from` may be left out. */
function repeatedDays(start: number, rule: Rule, from: number, to: number, spend: (work: number) => void): number[] {
  const begin = new Date(start);
  const [year, month, date] = [begin.getUTCFullYear(), begin.getUTCMonth(), begin.getUTCDate()];
  const week = start - ((weekdayOf(start) - rule.weekStart + 7) % 7) * day;
  const { every, interval } = rule;
  /** Where the nth period begins, and its days. */
  const period = (n: number): { begins: number; days: () => number[] } => {
    const step = n * interval;
    if (every === "DAILY") {
      const at = start + step * day;
      const fits =
        (!rule.byDay.length || rule.byDay.some(({ weekday }) => weekday === weekdayOf(at))) &&
        (!rule.byMonthDay.length ||
          daysInMonth(new Date(at).getUTCFullYear(), new Date(at).getUTCMonth(), { ...rule, byDay: [] }, 1).includes(
            at,
          ));
      return { begins: at, days: () => (fits ? [at] : []) };
    }
    if (every === "WEEKLY") {
      const begins = week + step * 7 * day;
      const days = () =>
        rule.byDay.length
          ? weekdaysIn(
              begins,
              begins + 6 * day,
              rule.byDay.map(({ weekday }) => ({ weekday, nth: 0 })),
            )
          : [begins + (start - week)];
      return { begins, days };
    }
    if (every === "MONTHLY") {
      const at = new Date(Date.UTC(year, month + step, 1));
      return { begins: at.getTime(), days: () => daysInMonth(at.getUTCFullYear(), at.getUTCMonth(), rule, date) };
    }
    const at = year + step;
    const days = () => {
      if (!rule.byMonth.length && !rule.byMonthDay.length && rule.byDay.length)
        return weekdaysIn(Date.UTC(at, 0, 1), Date.UTC(at, 11, 31), rule.byDay);
      const months = rule.byMonth.length
        ? rule.byMonth.map((number) => number - 1)
        : rule.byMonthDay.length
          ? Array.from({ length: 12 }, (_, i) => i)
          : [month];
      return months.filter((m) => m >= 0 && m < 12).flatMap((m) => daysInMonth(at, m, rule, date));
    };
    return { begins: Date.UTC(at, 0, 1), days };
  };
  // Without a count to keep, straight to about when it matters.
  let n = 0;
  if (rule.count === null && from > start) {
    const length = { DAILY: day, WEEKLY: 7 * day, MONTHLY: 31 * day, YEARLY: 366 * day }[every];
    n = Math.max(0, Math.floor((from - start) / (length * interval)) - 1);
  }
  // A year has twelve months of each weekday and date asked for.
  const listed = (rule.byDay.length + rule.byMonthDay.length) * (every === "YEARLY" ? 12 : 1) + rule.bySetPos.length;
  const work = 1 + Math.floor(listed / 16);
  const found = [start];
  for (; ; n++) {
    spend(work);
    const { begins, days } = period(n);
    if (!(begins <= to)) return found;
    let on = [...new Set(days())].sort((a, b) => a - b);
    // Each day found is work too: a year can have all of its own.
    spend(Math.floor(on.length / 4));
    if (rule.byMonth.length) on = on.filter((at) => rule.byMonth.includes(new Date(at).getUTCMonth() + 1));
    if (rule.bySetPos.length) {
      const all = on;
      on = [...new Set(rule.bySetPos.flatMap((nth) => all.at(nth > 0 ? nth - 1 : nth) ?? []))].sort((a, b) => a - b);
    }
    for (const at of on) {
      if (at <= start) continue;
      // The start is the first, whether or not the rule would have it.
      if (at > to || (rule.count !== null && found.length >= rule.count)) return found;
      found.push(at);
    }
    if (rule.count !== null && found.length >= rule.count) return found;
  }
}

// --- The file ---------------------------------------------------------------------

type Raw = Property[];
type Event = {
  uid: string;
  start: Time;
  length: number;
  title: string;
  cancelled: boolean;
  sequence: number;
  rules: Rule[];
  extra: Time[];
  except: Time[];
  /** Which time of a repeating event this one is instead of. */
  instead: Time | null;
};

/** The calendar's own name, and what happens in it between two instants. */
export function parseIcs(
  file: string,
  { from, to, maxEvents }: { from: Date; to: Date; maxEvents: number },
): { name: string | null; events: IcsEvent[] } {
  const lines = file
    .replace(/^\uFEFF/, "")
    .replace(/\r\n?/g, "\n")
    .replace(/\n[ \t]/g, "")
    .split("\n");
  const raws: Raw[] = [];
  const zones = new Map<string, ZoneInFile>();
  const open: string[] = [];
  let calendar = false;
  let name: string | null = null;
  let ownZone = "";
  let raw: Raw = [];
  let zone: ZoneInFile = { offsets: [] };
  for (const line of lines) {
    const property = parseLine(line);
    if (!property) continue;
    const { value } = property;
    if (property.name === "BEGIN") {
      const what = value.trim().toUpperCase();
      open.push(what);
      if (what === "VCALENDAR") calendar = true;
      if (what === "VEVENT") raw = [];
      if (what === "VTIMEZONE") zone = { offsets: [] };
      continue;
    }
    if (property.name === "END") {
      // Its lines are only its own: events inside events would each be all of them again.
      if (open.pop() === "VEVENT") {
        raws.push(raw);
        raw = [];
      }
      continue;
    }
    const inside = open.at(-1);
    if (inside === "VEVENT") raw.push(property);
    else if (inside === "VTIMEZONE") {
      if (property.name === "TZID") zones.set(value.trim(), zone);
      if (property.name === "X-LIC-LOCATION") zone.location = value.trim();
    } else if (inside === "STANDARD" || inside === "DAYLIGHT") {
      const offset = property.name === "TZOFFSETTO" ? parseOffset(value) : null;
      if (offset !== null) zone.offsets.push(offset);
    } else if (inside === "VCALENDAR") {
      if (property.name === "X-WR-CALNAME" || (property.name === "NAME" && !name)) name = plainText(value, 60) || null;
      if (property.name === "X-WR-TIMEZONE") ownZone = value.trim();
    }
  }
  if (!calendar) throw new IcsError("That link isn’t a calendar. Look for one that ends in .ics, or says iCal.");

  const floating = isZone(ownZone) ? ownZone : calendarZone;
  const named = new Map<string, string>();
  const zoneOf = ({ params }: Property) => {
    if (!params.TZID) return floating;
    let known = named.get(params.TZID);
    if (known === undefined) {
      if (named.size >= maxZones) return floating;
      known = zoneNamed(params.TZID, zones.get(params.TZID.trim()), floating);
      named.set(params.TZID, known);
    }
    return known;
  };

  const [opens, closes] = [from.getTime(), to.getTime()];
  let spent = 0;
  const spend = (work: number) => {
    spent += work;
    if (spent > maxWork) throw new IcsError("That calendar repeats too much to be read.");
  };

  function read(raw: Raw): Event | null {
    const first = (name: string) => raw.find((property) => property.name === name);
    // A list of times; of a period (start/end), its start.
    const times = (name: string) =>
      raw
        .filter((property) => property.name === name)
        .flatMap((property) => property.value.split(",").map((text) => parseTime(text.split("/")[0], zoneOf(property))))
        .filter((time): time is Time => time !== null);
    const [start] = times("DTSTART");
    if (!start) return null;
    const [end] = times("DTEND");
    const lasts = parseDuration(first("DURATION")?.value ?? "");
    let length = 0;
    if (end && isDay(end) === isDay(start)) {
      length = end.wall - start.wall;
      // Across zones, or a change of the clocks, it isn't what they show. Working that out
      // takes longer, and one that was over long ago, or is far off, isn't shown.
      const shown = start.wall < closes + 2 * day && end.wall > opens - 2 * day;
      if (!isDay(start) && (shown || first("RRULE") || first("RDATE"))) {
        spend(zoneWork);
        length = instantOf(end) - instantOf(start);
      }
    } else if (!end && lasts !== null) length = lasts;
    length = isDay(start) ? Math.max(day, Math.round(length / day) * day) : length > 0 ? length : shortest;
    const title = plainText(first("SUMMARY")?.value ?? "", 200) || "Busy";
    return {
      uid: first("UID")?.value.trim() || `${start.wall} ${title}`,
      start,
      length,
      title,
      cancelled: first("STATUS")?.value.trim().toUpperCase() === "CANCELLED",
      sequence: Number(first("SEQUENCE")?.value) || 0,
      rules: raw
        .filter((property) => property.name === "RRULE")
        .slice(0, 5)
        .map((property) => parseRule(property.value))
        .filter((rule): rule is Rule => rule !== null),
      extra: times("RDATE"),
      except: times("EXDATE"),
      instead: times("RECURRENCE-ID")[0] ?? null,
    };
  }

  const events: IcsEvent[] = [];
  /** Puts it in, if any of it is in the time asked for. */
  function add(event: Event, wall: number, key: string) {
    // A day or so either way before its zone is worked out, which takes longer.
    if (wall > closes + 2 * day || wall + event.length < opens - 2 * day) return;
    let startsAt: string;
    let endsAt: string;
    if (isDay(event.start)) {
      const date = dateOf(wall);
      const whole = allDayInstants(date, datePlus(date, event.length / day - 1));
      if (!whole) return;
      ({ startsAt, endsAt } = whole);
    } else {
      const instant = instantIn(event.start.zone!, wall);
      startsAt = new Date(instant).toISOString();
      endsAt = new Date(instant + event.length).toISOString();
    }
    if (Date.parse(startsAt) >= closes || Date.parse(endsAt) <= opens) return;
    if (events.length >= maxEvents)
      throw new IcsError(`That calendar is too full: more than ${maxEvents} events in the next year.`);
    events.push({ key, title: event.title, startsAt, endsAt, allDay: isDay(event.start) });
  }

  // A time of a repeating event, as EXDATE and RECURRENCE-ID say it: the instant, or just the day.
  const dayKey = (wall: number) => dateOf(wall).replace(/-/g, "");
  const timeKeys = (start: Time, wall: number) =>
    isDay(start) ? [dayKey(wall)] : [String(instantIn(start.zone!, wall)), dayKey(wall)];
  const keyOf = (start: Time, time: Time) =>
    isDay(start) || isDay(time) ? dayKey(time.wall) : String(instantOf(time));
  const near = (time: Time, length: number) => time.wall < closes + 2 * day && time.wall + length > opens - 2 * day;

  const byUid = Map.groupBy(
    raws.map(read).filter((event): event is Event => event !== null),
    (event) => event.uid,
  );
  for (const [uid, all] of byUid) {
    const id = createHash("sha256").update(uid).digest("base64url").slice(0, 22);
    // Of the same one written twice, the latest.
    const latest = (events: Event[]) =>
      events.reduce<Event | null>((best, event) => (best && best.sequence > event.sequence ? best : event), null);
    const main = latest(all.filter((event) => !event.instead));
    const changed = Map.groupBy(
      all.filter((event) => event.instead),
      (event) => {
        spend(zoneWork);
        return keyOf(main?.start ?? event.start, event.instead!);
      },
    );
    if (main && !main.cancelled) {
      if (!main.rules.length && !main.extra.length) {
        if (!changed.size) add(main, main.start.wall, id);
      } else {
        const { start, length } = main;
        const midnight = Math.floor(start.wall / day) * day;
        const clock = start.wall - midnight;
        const [first, last] = [opens - length - 2 * day, closes + 2 * day];
        const walls = new Set([start.wall]);
        for (const rule of main.rules) {
          const { until } = rule;
          const stop = !until
            ? Infinity
            : isDay(until) || isDay(start)
              ? Math.floor(until.wall / day) * day + day - 1
              : until.zone
                ? wallIn(start.zone!, instantOf(until))
                : until.wall;
          for (const at of repeatedDays(midnight, rule, first, last, spend))
            if (at + clock <= stop) walls.add(at + clock);
        }
        for (const time of main.extra)
          if (near(time, length)) {
            spend(zoneWork);
            walls.add(
              isDay(start)
                ? Math.floor(time.wall / day) * day
                : isDay(time)
                  ? time.wall + clock
                  : wallIn(start.zone!, instantOf(time)),
            );
          }
        const except = new Set(
          main.except
            .filter((time) => near(time, length))
            .map((time) => {
              spend(zoneWork);
              return keyOf(start, time);
            }),
        );
        for (const wall of walls) {
          if (!near({ wall, zone: null }, length)) continue;
          spend(zoneWork);
          const keys = timeKeys(start, wall);
          if (keys.some((key) => except.has(key) || changed.has(key))) continue;
          add(main, wall, `${id}:${keys[0]}`);
        }
      }
    }
    if (main?.cancelled) continue;
    for (const [key, versions] of changed) {
      const event = latest(versions)!;
      if (!event.cancelled) add(event, event.start.wall, `${id}:${key}`);
    }
  }
  return { name, events: events.sort((a, b) => a.startsAt.localeCompare(b.startsAt)) };
}
