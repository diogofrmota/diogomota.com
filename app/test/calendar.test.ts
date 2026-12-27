import { describe, expect, test } from "vitest";
import {
  allDayInstants,
  dateTimeLabel,
  eventDates,
  eventFor,
  followedCalendar,
  inAllDayRow,
  layoutDay,
  localInstants,
  localParts,
  type CalendarEvent,
} from "@/lib/calendar";
import { calendarIcs, titleFor } from "@/lib/calendar-file";

const event = (fields: Partial<CalendarEvent>): CalendarEvent => ({
  id: "id",
  title: "Dinner",
  startsAt: "2026-07-10T18:00:00.000Z",
  endsAt: "2026-07-10T19:00:00.000Z",
  allDay: false,
  isGroup: true,
  assigneeIds: [],
  ...fields,
});

describe("Lisbon time", () => {
  test("a wall-clock time is one instant, none in the spring gap, two in the autumn repeat", () => {
    expect(localInstants("2026-01-10", "09:30")).toEqual(["2026-01-10T09:30:00.000Z"]);
    expect(localInstants("2026-07-10", "09:30")).toEqual(["2026-07-10T08:30:00.000Z"]);
    expect(localInstants("2026-03-29", "01:30")).toEqual([]);
    expect(localInstants("2026-10-25", "01:30")).toEqual(["2026-10-25T00:30:00.000Z", "2026-10-25T01:30:00.000Z"]);
  });

  test("the clock says what Intl says, through every change of the clocks", () => {
    for (const zone of ["Europe/Lisbon", "America/New_York", "Asia/Kathmandu", "Australia/Lord_Howe"]) {
      const clock = new Intl.DateTimeFormat("sv-SE", { timeZone: zone, dateStyle: "short", timeStyle: "short" });
      // Every 7 h 13 min, so at every hour of the day sooner or later, and never only on a quarter.
      for (let at = Date.UTC(2024, 0, 1); at < Date.UTC(2028, 0, 1); at += (7 * 60 + 13) * 60_000) {
        const { date, time } = localParts(new Date(at), zone);
        expect(`${date} ${time}`).toBe(clock.format(at));
      }
    }
    // Before 1970, and when there is no such instant.
    expect(localParts("1969-12-31T23:59:30.500Z")).toEqual({ date: "1970-01-01", time: "00:59" });
    expect(() => localParts("nonsense")).toThrow(RangeError);
  });

  test("dates and times that don't exist give nothing", () => {
    expect(localInstants("2026-02-30", "10:00")).toEqual([]);
    expect(localInstants("2026-02-10", "24:00")).toEqual([]);
    expect(localInstants("10/02/2026", "10:00")).toEqual([]);
  });

  test("an all-day event runs from its first day's midnight to the one after its last", () => {
    expect(allDayInstants("2026-07-10", "2026-07-12")).toEqual({
      startsAt: "2026-07-09T23:00:00.000Z",
      endsAt: "2026-07-12T23:00:00.000Z",
    });
    // An end at midnight belongs to the day before.
    expect(eventDates(event({ startsAt: "2026-07-09T23:00:00.000Z", endsAt: "2026-07-12T23:00:00.000Z" }))).toEqual({
      start: { date: "2026-07-10", time: "00:00" },
      end: { date: "2026-07-12", time: "23:59" },
    });
  });

  test("an instant is written the European way, on the 24-hour clock in Lisbon", () => {
    expect(dateTimeLabel("2026-11-14T15:30:00Z")).toBe("14 Nov 2026, 15:30");
    expect(dateTimeLabel("2026-07-01T22:05:00Z")).toBe("1 Jul 2026, 23:05");
  });
});

describe("iCalendar", () => {
  test("UTC times, escaped text, lines folded at 75 bytes without splitting a character, CRLF", () => {
    const title = "Café 🌍, meeting; ".repeat(15);
    const ics = calendarIcs(
      [event({ title, startsAt: "2026-07-10T08:30:00Z", endsAt: "2026-07-10T09:30:00Z" })],
      new Map(),
    );
    expect(ics).toContain("DTSTART:20260710T083000Z\r\n");
    for (const line of ics.split("\r\n")) expect(Buffer.byteLength(line)).toBeLessThanOrEqual(75);
    expect(ics.replace(/\r\n /g, "")).toContain(`SUMMARY:${title.replace(/[,;]/g, "\\$&")}`);
    expect(ics).toContain("DESCRIPTION:For: Whole group\r\n");
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
  });

  test("all-day events are whole dates; a subscription names itself and says how often to check", () => {
    const ics = calendarIcs(
      [event({ allDay: true, startsAt: "2026-07-09T23:00:00.000Z", endsAt: "2026-07-11T23:00:00.000Z" })],
      new Map(),
      { feed: { name: "Shared calendar", refreshHours: 3 } },
    );
    expect(ics).toContain("DTSTART;VALUE=DATE:20260710\r\n");
    expect(ics).toContain("DTEND;VALUE=DATE:20260712\r\n");
    expect(ics).toContain("X-WR-CALNAME:Shared calendar\r\n");
    expect(ics).toContain("REFRESH-INTERVAL;VALUE=DURATION:PT3H\r\n");
  });

  test("in someone's own calendar app, other people's events start with whose they are", () => {
    const names = new Map([
      ["me", "Diogo Mota"],
      ["a", "Ana Silva"],
      ["b", "Rui"],
      ["c", "Rui Costa"],
      ["d", "Eva"],
    ]);
    const title = (fields: Partial<CalendarEvent>) => titleFor(event(fields), names, "me");
    const of = (...assigneeIds: string[]) => title({ isGroup: false, assigneeIds });
    expect(title({})).toBe("Dinner");
    expect(of("me", "a")).toBe("Dinner");
    expect(of("a")).toBe("Ana: Dinner");
    // Two with the same first name: all of it.
    expect(of("a", "c")).toBe("Ana & Rui Costa: Dinner");
    expect(of("a", "b", "d")).toBe("Ana +2: Dinner");
    expect(of("gone")).toBe("Dinner");
    expect(title({ sourceId: "benfica:1" })).toBe("Dinner");

    const ics = (viewerId?: string) =>
      calendarIcs([event({ isGroup: false, assigneeIds: ["a", "d"] })], names, { viewerId });
    expect(ics("me")).toContain(
      "SUMMARY:Ana & Eva: Dinner\r\nDESCRIPTION:For: Ana Silva and Eva\r\nCATEGORIES:Ana Silva and Eva\r\nTRANSP:TRANSPARENT\r\n",
    );
    expect(ics("a")).toContain("SUMMARY:Dinner\r\n");
    expect(ics("a")).toContain("TRANSP:OPAQUE\r\n");
    // One event's own file is for anyone.
    expect(ics()).toContain("SUMMARY:Dinner\r\nDESCRIPTION:For: Ana Silva and Eva\r\nEND:VEVENT");
  });

  test("who an event is for, by name", () => {
    const names = new Map([
      ["a", "Ana"],
      ["b", "Diogo"],
    ]);
    expect(eventFor({ isGroup: true, assigneeIds: [] }, names)).toBe("Whole group");
    expect(eventFor({ isGroup: false, assigneeIds: ["a"] }, names)).toBe("Ana");
    expect(eventFor({ isGroup: false, assigneeIds: ["a", "b"] }, names)).toBe("Ana and Diogo");
    expect(eventFor({ isGroup: false, assigneeIds: ["gone"] }, names)).toBe("Former member");
  });
});

describe("a week's hours", () => {
  // Lisbon is UTC+0 in winter: 2026-12-14T09:00Z is 09:00 there.
  const at = (id: string, from: string, to: string, fields: Partial<CalendarEvent> = {}) =>
    event({ id, startsAt: from, endsAt: to, ...fields });
  const laid = (day: string, events: CalendarEvent[]) =>
    layoutDay(day, events).map(({ event, start, end, column, columns }) => [event.id, start, end, column, columns]);

  test("events that overlap go side by side, as wide as each other; the next free column is reused", () => {
    const events = [
      at("a", "2026-12-14T09:00:00Z", "2026-12-14T10:00:00Z"),
      at("b", "2026-12-14T09:30:00Z", "2026-12-14T11:00:00Z"),
      at("c", "2026-12-14T10:00:00Z", "2026-12-14T10:30:00Z"),
      at("d", "2026-12-14T12:00:00Z", "2026-12-14T13:00:00Z"),
    ];
    expect(laid("2026-12-14", events)).toEqual([
      ["a", 540, 600, 0, 2],
      ["b", 570, 660, 1, 2],
      ["c", 600, 630, 0, 2],
      ["d", 720, 780, 0, 1],
    ]);
  });

  test("a short event is laid out long enough for its title", () => {
    expect(laid("2026-12-14", [at("a", "2026-12-14T09:00:00Z", "2026-12-14T09:05:00Z")])).toEqual([
      ["a", 540, 560, 0, 1],
    ]);
    // So the one 10 minutes after it goes beside it.
    expect(
      laid("2026-12-14", [
        at("a", "2026-12-14T09:00:00Z", "2026-12-14T09:05:00Z"),
        at("b", "2026-12-14T09:10:00Z", "2026-12-14T09:40:00Z"),
      ]),
    ).toEqual([
      ["a", 540, 560, 0, 2],
      ["b", 550, 580, 1, 2],
    ]);
  });

  test("an event over midnight is on both days, clipped to each", () => {
    const late = at("a", "2026-12-14T23:00:00Z", "2026-12-15T01:00:00Z");
    expect(laid("2026-12-14", [late])).toEqual([["a", 1380, 1440, 0, 1]]);
    expect(laid("2026-12-15", [late])).toEqual([["a", 0, 60, 0, 1]]);
    expect(laid("2026-12-16", [late])).toEqual([]);
  });

  test("all-day events and ones a day long or longer go in the all-day row instead", () => {
    const allDay = at("a", "2026-12-14T00:00:00Z", "2026-12-15T00:00:00Z", { allDay: true });
    const trip = at("b", "2026-12-14T08:00:00Z", "2026-12-15T09:00:00Z");
    expect(inAllDayRow(allDay)).toBe(true);
    expect(inAllDayRow(trip)).toBe(true);
    expect(laid("2026-12-14", [allDay, trip])).toEqual([]);
  });

  test("on the days the clocks change, events are where their times are on the clock", () => {
    // 29 March 2026: 01:00 is 02:00. 00:30 to 02:30 is an hour long, over the hour that isn't there.
    expect(laid("2026-03-29", [at("a", "2026-03-29T00:30:00Z", "2026-03-29T01:30:00Z")])).toEqual([
      ["a", 30, 150, 0, 1],
    ]);
    // 25 October 2026: 02:00 is 01:00 again. The first 01:30 to the second is an hour, at 01:30.
    expect(laid("2026-10-25", [at("a", "2026-10-25T00:30:00Z", "2026-10-25T01:30:00Z")])).toEqual([
      ["a", 90, 110, 0, 1],
    ]);
  });

  test("a followed calendar's events are known by their source", () => {
    expect(followedCalendar({ sourceId: "benfica:123" })?.name).toBe("Benfica games");
    expect(followedCalendar({ sourceId: null })).toBeNull();
    expect(followedCalendar({})).toBeNull();
    const calendar = { id: "1", kind: "link" as const, name: "Work", color: "#7766CC" };
    expect(followedCalendar({ sourceId: "1:x", calendar })).toBe(calendar);
  });
});
