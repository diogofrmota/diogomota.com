import { describe, expect, test } from "vitest";
import { easter, portugueseHolidays } from "@/lib/holidays";
import { IcsError, parseIcs } from "@/lib/ics";

const window = { from: new Date("2026-01-01T00:00:00Z"), to: new Date("2027-01-01T00:00:00Z"), maxEvents: 1000 };
const file = (...lines: string[]) => ["BEGIN:VCALENDAR", "VERSION:2.0", ...lines, "END:VCALENDAR", ""].join("\r\n");
const vevent = (...lines: string[]) => ["BEGIN:VEVENT", ...lines, "END:VEVENT"].join("\r\n");
const read = (...lines: string[]) => parseIcs(file(...lines), window).events;
const starts = (...lines: string[]) => read(vevent("UID:1", "SUMMARY:A", ...lines)).map((event) => event.startsAt);
const days = (...lines: string[]) => starts(...lines).map((at) => at.slice(0, 10));

describe("a calendar file's events", () => {
  test("folded lines, escapes, quoted parameters, alarms left out, the calendar's name", () => {
    const { name, events } = parseIcs(
      file(
        "X-WR-CALNAME:Work\\, mine",
        vevent(
          "UID:a",
          'DTSTART;X-NOTE="a:b;c":20260710T083000Z',
          "DTEND:20260710T093000Z",
          "SUMMARY:Caf\r\n é\\, meeting\\; line\\ntwo \\\\ end",
          "BEGIN:VALARM\r\nSUMMARY:Alarm\r\nTRIGGER:-PT5M\r\nEND:VALARM",
        ),
      ),
      window,
    );
    expect(name).toBe("Work, mine");
    expect(events).toEqual([
      {
        key: expect.any(String),
        title: "Café, meeting; line two \\ end",
        startsAt: "2026-07-10T08:30:00.000Z",
        endsAt: "2026-07-10T09:30:00.000Z",
        allDay: false,
      },
    ]);
  });

  test("all-day events are Lisbon's days, one without an end is a day long, and DURATION works", () => {
    const [one, three] = read(
      vevent("UID:1", "SUMMARY:One", "DTSTART;VALUE=DATE:20260710"),
      vevent("UID:2", "SUMMARY:Three", "DTSTART;VALUE=DATE:20260711", "DTEND;VALUE=DATE:20260714"),
    );
    expect([one.allDay, one.startsAt, one.endsAt]).toEqual([
      true,
      "2026-07-09T23:00:00.000Z",
      "2026-07-10T23:00:00.000Z",
    ]);
    expect(three.endsAt).toBe("2026-07-13T23:00:00.000Z");
    const [timed] = read(vevent("UID:1", "SUMMARY:A", "DTSTART:20260710T080000Z", "DURATION:PT1H30M"));
    expect(timed.endsAt).toBe("2026-07-10T09:30:00.000Z");
    const [point] = read(vevent("UID:1", "SUMMARY:A", "DTSTART:20260710T080000Z"));
    expect(Date.parse(point.endsAt)).toBeGreaterThan(Date.parse(point.startsAt));
  });

  test("times in a zone: its own name, Windows', a maker's prefix, one only described, and none", () => {
    expect(starts("DTSTART;TZID=America/New_York:20260710T090000")).toEqual(["2026-07-10T13:00:00.000Z"]);
    expect(starts("DTSTART;TZID=Romance Standard Time:20260110T090000")).toEqual(["2026-01-10T08:00:00.000Z"]);
    expect(starts("DTSTART;TZID=/freeassociation.sourceforge.net/Europe/Paris:20260710T090000")).toEqual([
      "2026-07-10T07:00:00.000Z",
    ]);
    const described = [
      "BEGIN:VTIMEZONE\r\nTZID:Customized Time Zone",
      "BEGIN:STANDARD\r\nDTSTART:16010101T020000\r\nTZOFFSETFROM:-0400\r\nTZOFFSETTO:-0500\r\nEND:STANDARD",
      "BEGIN:DAYLIGHT\r\nDTSTART:16010101T020000\r\nTZOFFSETFROM:-0500\r\nTZOFFSETTO:-0400\r\nEND:DAYLIGHT\r\nEND:VTIMEZONE",
    ];
    const event = vevent("UID:1", "SUMMARY:A", "DTSTART;TZID=Customized Time Zone:20260710T090000");
    expect(read(...described, event)[0].startsAt).toBe("2026-07-10T13:00:00.000Z");
    // Without a zone: the calendar's, or Lisbon.
    expect(starts("DTSTART:20260710T090000")).toEqual(["2026-07-10T08:00:00.000Z"]);
    expect(
      read("X-WR-TIMEZONE:Europe/Paris", vevent("UID:1", "SUMMARY:A", "DTSTART:20260710T090000"))[0].startsAt,
    ).toBe("2026-07-10T07:00:00.000Z");
  });

  test("a repeated event stays at its hour on the clock when the clocks change, and skipped hours still exist", () => {
    expect(starts("DTSTART;TZID=Europe/Lisbon:20260322T090000", "RRULE:FREQ=WEEKLY;COUNT=3")).toEqual([
      "2026-03-22T09:00:00.000Z",
      "2026-03-29T08:00:00.000Z",
      "2026-04-05T08:00:00.000Z",
    ]);
    expect(starts("DTSTART;TZID=Europe/Lisbon:20260329T013000")).toEqual(["2026-03-29T01:30:00.000Z"]);
    expect(starts("DTSTART;TZID=Europe/Lisbon:20261025T013000")).toEqual(["2026-10-25T00:30:00.000Z"]);
  });

  test("the usual ways of repeating", () => {
    const from = (date: string) => `DTSTART;VALUE=DATE:${date}`;
    // Skipping the months without a 31st. (Lisbon's 31 March starts on the 30th in UTC.)
    expect(days("DTSTART:20260105T100000Z", "RRULE:FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,WE;UNTIL=20260121T100000Z")).toEqual(
      ["2026-01-05", "2026-01-07", "2026-01-19", "2026-01-21"],
    );
    expect(days(from("20260131"), "RRULE:FREQ=MONTHLY;COUNT=3")).toEqual(["2026-01-31", "2026-03-30", "2026-05-30"]);
    expect(days("DTSTART:20260113T100000Z", "RRULE:FREQ=MONTHLY;BYDAY=2TU;COUNT=3")).toEqual([
      "2026-01-13",
      "2026-02-10",
      "2026-03-10",
    ]);
    // The last working day of the month.
    expect(days("DTSTART:20260130T100000Z", "RRULE:FREQ=MONTHLY;BYDAY=MO,TU,WE,TH,FR;BYSETPOS=-1;COUNT=3")).toEqual([
      "2026-01-30",
      "2026-02-27",
      "2026-03-31",
    ]);
    expect(days("DTSTART:20260131T100000Z", "RRULE:FREQ=MONTHLY;BYMONTHDAY=-1;COUNT=3")).toEqual([
      "2026-01-31",
      "2026-02-28",
      "2026-03-31",
    ]);
    // A birthday from long ago, and every year's last Sunday of March.
    expect(days("DTSTART:19700220T100000Z", "RRULE:FREQ=YEARLY")).toEqual(["2026-02-20"]);
    expect(days("DTSTART:20200329T100000Z", "RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU")).toEqual(["2026-03-29"]);
    expect(days("DTSTART:20151224T100000Z", "RRULE:FREQ=DAILY;UNTIL=20260103")).toEqual([
      "2026-01-01",
      "2026-01-02",
      "2026-01-03",
    ]);
    // Counted from its start, also when that was before.
    expect(days("DTSTART:20251230T100000Z", "RRULE:FREQ=DAILY;COUNT=4")).toEqual(["2026-01-01", "2026-01-02"]);
    // One not understood is there once.
    expect(days("DTSTART:20260105T100000Z", "RRULE:FREQ=HOURLY")).toEqual(["2026-01-05"]);
    expect(days("DTSTART:20260105T100000Z", "RDATE:20260108T100000Z,20260109T100000Z")).toHaveLength(3);
  });

  test("times taken out, moved, or called off, each with the key it had", () => {
    const weekly = (...more: string[]) =>
      vevent(
        "UID:1",
        "SUMMARY:Class",
        "DTSTART;TZID=Europe/Lisbon:20260105T100000",
        "DTEND;TZID=Europe/Lisbon:20260105T110000",
        "RRULE:FREQ=WEEKLY;COUNT=5",
        ...more,
      );
    const before = read(weekly());
    const after = read(
      weekly("EXDATE;TZID=Europe/Lisbon:20260112T100000"),
      vevent("UID:1", "SUMMARY:Class, moved", "RECURRENCE-ID:20260119T100000Z", "DTSTART:20260120T150000Z"),
      vevent(
        "UID:1",
        "SUMMARY:Class",
        "RECURRENCE-ID:20260126T100000Z",
        "DTSTART:20260126T100000Z",
        "STATUS:CANCELLED",
      ),
    );
    expect(after.map((event) => [event.title, event.startsAt.slice(0, 13)])).toEqual([
      ["Class", "2026-01-05T10"],
      ["Class, moved", "2026-01-20T15"],
      ["Class", "2026-02-02T10"],
    ]);
    expect(after[1].key).toBe(before[2].key);
    // EXDATE as a day, though the event has an hour.
    expect(read(weekly("EXDATE;VALUE=DATE:20260112"))).toHaveLength(4);
    expect(read(vevent("UID:1", "SUMMARY:A", "DTSTART:20260105T100000Z", "STATUS:CANCELLED"))).toEqual([]);
  });

  test("only what is in the time asked for; a broken event is skipped, one without a title is Busy", () => {
    expect(
      read(
        vevent("UID:1", "SUMMARY:Before", "DTSTART:20250105T100000Z"),
        vevent("UID:2", "SUMMARY:Over new year", "DTSTART:20251231T220000Z", "DTEND:20260101T020000Z"),
        vevent("UID:3", "SUMMARY:After", "DTSTART:20270105T100000Z"),
        vevent("UID:4", "SUMMARY:Never", "DTSTART:20260230T100000Z"),
        vevent("UID:5", "DTSTART:20260105T100000Z"),
      ).map((event) => event.title),
    ).toEqual(["Over new year", "Busy"]);
  });

  test("an event from one zone to another, or while the clocks change, lasts what it lasts", () => {
    const ends = (...lines: string[]) => read(vevent("UID:1", "SUMMARY:A", ...lines)).map((event) => event.endsAt);
    const flight = ["DTSTART;TZID=Europe/Lisbon:20260705T230000", "DTEND;TZID=America/New_York:20260706T020000"];
    expect(ends(...flight)).toEqual(["2026-07-06T06:00:00.000Z"]);
    expect(ends("DTSTART;TZID=Europe/Lisbon:20261024T230000", "DTEND;TZID=Europe/Lisbon:20261025T080000")).toEqual([
      "2026-10-25T08:00:00.000Z",
    ]);
    // One that started before the days shown, and repeats into them.
    const old = flight.map((line) => line.replace("2026", "2020"));
    expect(ends(...old, "RRULE:FREQ=YEARLY;UNTIL=20270101")).toEqual(["2026-07-06T06:00:00.000Z"]);
  });

  test("what isn't a calendar, is too full or repeats without end is refused", () => {
    expect(() => parseIcs("<!doctype html><p>Log in", window)).toThrow(IcsError);
    const daily = vevent("UID:1", "SUMMARY:A", "DTSTART:20200105T100000Z", "RRULE:FREQ=DAILY");
    expect(() => parseIcs(file(daily), { ...window, maxEvents: 100 })).toThrow("too full");
    const many = Array.from({ length: 5000 }, (_, i) =>
      vevent(`UID:${i}`, "SUMMARY:A", "DTSTART:16010101T100000Z", "RRULE:FREQ=DAILY;COUNT=9999999"),
    );
    expect(() => parseIcs(file(...many), window)).toThrow("repeats too much");
  });

  // The app answers nobody while it reads one: each of these took minutes, or all its memory.
  test("a file made to take for ever is read, or refused, in a moment", () => {
    const timed = (text: string) => {
      const from = performance.now();
      try {
        parseIcs(text, window);
      } catch (error) {
        expect(error).toBeInstanceOf(IcsError);
      }
      return performance.now() - from;
    };
    const repeat = (count: number, line: (i: number) => string) => Array.from({ length: count }, (_, i) => line(i));
    const lines = (count: number, line: (i: number) => string) => repeat(count, line).join("\r\n");
    const start = "DTSTART:20260105T100000Z";
    const files = {
      "events in events": file(
        lines(50_000, () => "BEGIN:VEVENT"),
        lines(50_000, () => "X:1"),
        lines(50_000, () => "END:VEVENT"),
      ),
      "a rule with a list as long as the file": file(
        vevent("UID:1", start, `RRULE:FREQ=YEARLY;BYDAY=${repeat(500_000, () => "MO").join(",")}`),
        vevent("UID:2", start, `RRULE:FREQ=DAILY;BYMONTHDAY=${repeat(500_000, () => "1").join(",")}`),
      ),
      "every weekday of the year, many times over": file(
        lines(500, (i) => {
          const list = repeat(53, (n) => ["MO", "TU", "WE", "TH", "FR"].map((name) => `${n + 1}${name}`).join(","));
          return vevent(`UID:${i}`, "DTSTART:16010101T100000Z", `RRULE:FREQ=YEARLY;COUNT=99999999;BYDAY=${list}`);
        }),
      ),
      "every day of the year, many times over": file(
        lines(3000, (i) =>
          vevent(
            `UID:${i}`,
            "DTSTART:16010101T100000Z",
            "RRULE:FREQ=YEARLY;COUNT=99999;BYMONTH=1,2,3,4,5,6,7,8,9,10,11,12;BYDAY=SU,MO,TU,WE,TH,FR,SA",
          ),
        ),
      ),
      "a zone's name for each event": file(
        "BEGIN:VTIMEZONE",
        "TZID:0",
        "BEGIN:STANDARD",
        "TZOFFSETTO:+0007",
        "END:STANDARD",
        "END:VTIMEZONE",
        lines(20_000, (i) => vevent(`UID:${i}`, `DTSTART;TZID=a/b/c/${i}:20200105T100000`)),
      ),
      "the calendar's zone, again and again": file(lines(200_000, (i) => `X-WR-TIMEZONE:No/${i}`)),
      "times taken out again": file(
        vevent(
          "UID:1",
          "DTSTART;TZID=Europe/Paris:20260105T100000",
          `RDATE;TZID=Europe/Paris:${repeat(200_000, (i) => `202606${10 + (i % 20)}T${10 + (i % 14)}${10 + (i % 50)}${10 + (i % 49)}`).join(",")}`,
          `EXDATE;VALUE=DATE:${repeat(200_000, (i) => `202606${10 + (i % 20)}`).join(",")}`,
        ),
      ),
    };
    const slow = Object.entries(files)
      .map(([name, text]) => [name, Math.round(timed(text))] as const)
      .filter(([, ms]) => ms > 5000);
    expect(slow).toEqual([]);
  }, 60_000);

  test("a weekday or a day twice in a rule is there once", () => {
    expect(days("DTSTART:20260105T100000Z", "RRULE:FREQ=WEEKLY;COUNT=3;BYDAY=MO,+1MO,MO,WE,WE")).toEqual([
      "2026-01-05",
      "2026-01-07",
      "2026-01-12",
    ]);
  });
});

describe("Portugal's holidays", () => {
  test("Easter, and what is counted from it", () => {
    expect([2024, 2025, 2026, 2027, 2038].map(easter)).toEqual([
      "2024-03-31",
      "2025-04-20",
      "2026-04-05",
      "2027-03-28",
      "2038-04-25",
    ]);
    const holidays = portugueseHolidays(2026);
    expect(holidays).toHaveLength(13);
    expect(holidays).toContainEqual({ date: "2026-04-03", name: "Good Friday" });
    expect(holidays).toContainEqual({ date: "2026-06-04", name: "Corpus Christi" });
  });
});
