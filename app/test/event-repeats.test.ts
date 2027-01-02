import { describe, expect, test, onTestFinished, vi } from "vitest";
import { allDayInstants, localParts, type EventFields, type EventRepeat } from "@/lib/calendar";
import { calendarIcs, googleCalendarLink } from "@/lib/calendar-file";
import {
  changeRepeating,
  endBefore,
  firstOn,
  isOccurrence,
  nearestDate,
  nextOrLast,
  occurrence,
  occurrenceOf,
  occurrencesFrom,
  occurrencesIn,
  repeatOn,
  repeatProblem,
  repeatText,
  seriesOf,
  startDay,
  type RepeatingEvent,
} from "@/lib/event-repeats";
import { parseIcs } from "@/lib/ics";
import { instantIn } from "@/lib/time-zones";

const id = "11111111-1111-4111-8111-111111111111";
const rule = (fields: Partial<EventRepeat>): EventRepeat => ({
  every: 1,
  unit: "week",
  weekdays: [],
  monthDay: null,
  until: null,
  ...fields,
});
type Fields = Partial<Omit<RepeatingEvent, "repeat">> & { day: string; time?: string; repeat: Partial<EventRepeat> };
/** An event an hour long, at `time` in its zone; all day without one. */
function event({ day, time, repeat, ...fields }: Fields): RepeatingEvent {
  const start = time ? instantIn(fields.timeZone ?? "Europe/Lisbon", Date.parse(`${day}T${time}:00Z`)) : 0;
  const times = time
    ? { startsAt: new Date(start).toISOString(), endsAt: new Date(start + 3_600_000).toISOString() }
    : allDayInstants(day, day)!;
  return {
    ...{ id, title: "Yoga", isGroup: true, assigneeIds: [], allDay: !time, skips: [], ...times, ...fields },
    repeat: repeatOn(rule(repeat), day),
  };
}
const from2026 = "2026-01-01T00:00:00.000Z";
const days = (of: RepeatingEvent, count: number, from = from2026) =>
  occurrencesFrom(of, from, count).map((date) => date.series!.day);

describe("the dates of an event that repeats", () => {
  test("one of centuries is read at once, and one can't be so long that its dates pile up", () => {
    const old = event({ day: "1900-01-01", time: "10:00", repeat: { unit: "day", until: "2025-01-01" } });
    const started = performance.now();
    expect(nextOrLast(old, from2026)?.series?.day).toBe("2025-01-01");
    // Its last ones deleted, back to before the first look.
    const skips = Array.from({ length: 1000 }, (_, i) => new Date(Date.UTC(2025, 0, 1 - i)).toISOString().slice(0, 10));
    expect(nextOrLast({ ...old, skips }, from2026)?.series?.day).toBe("2022-04-07");
    const every = event({ day: "2020-01-01", time: "10:00", repeat: { unit: "day" } });
    for (let i = 0; i < 100; i++) occurrencesIn(every, from2026, "2027-01-01T00:00:00.000Z");
    expect(performance.now() - started).toBeLessThan(3000);
    const { startsAt } = every;
    expect(repeatProblem({ startsAt, endsAt: "2020-02-01T10:00:00.000Z" })).toBeNull();
    expect(repeatProblem({ startsAt, endsAt: "2020-02-02T10:00:00.000Z" })).toMatch(/31 days/);
    expect(repeatProblem({ startsAt: "0001-01-01T00:00:00.000Z", endsAt: "0001-01-01T01:00:00.000Z" })).toMatch(/1900/);
  });

  test("every few days, on some days of the week, every other week", () => {
    expect(days(event({ day: "2026-01-30", repeat: { unit: "day", every: 3 } }), 3)).toEqual([
      ...["2026-01-30", "2026-02-02", "2026-02-05"],
    ]);
    // From the middle of it, the same days as from its start.
    expect(
      days(event({ day: "2026-01-30", repeat: { unit: "day", every: 3 } }), 1, "2026-02-03T00:00:00.000Z"),
    ).toEqual(["2026-02-05"]);
    const class_ = event({ day: "2026-01-08", time: "19:00", repeat: { every: 2, weekdays: [4, 1] } });
    // It began on a Thursday: that week's Monday had gone.
    expect(days(class_, 4)).toEqual(["2026-01-08", "2026-01-19", "2026-01-22", "2026-02-02"]);
    expect(days(class_, 2, "2026-01-20T00:00:00.000Z")).toEqual(["2026-01-22", "2026-02-02"]);
    expect(days(event({ day: "2026-01-11", repeat: { weekdays: [0, 6] } }), 3)).toEqual([
      ...["2026-01-11", "2026-01-17", "2026-01-18"],
    ]);
  });

  test("the 31st is a shorter month's last day, and 29 February the 28th of other years", () => {
    const rent = event({ day: "2026-01-31", repeat: { unit: "month" } });
    expect(days(rent, 5)).toEqual(["2026-01-31", "2026-02-28", "2026-03-31", "2026-04-30", "2026-05-31"]);
    expect(days(event({ day: "2026-01-30", repeat: { unit: "month" } }), 3)).toEqual([
      ...["2026-01-30", "2026-02-28", "2026-03-30"],
    ]);
    expect(days(event({ day: "2024-02-29", repeat: { unit: "year" } }), 4, "2024-01-01T00:00:00.000Z")).toEqual([
      ...["2024-02-29", "2025-02-28", "2026-02-28", "2027-02-28"],
    ]);
    expect(days(event({ day: "2024-02-29", repeat: { unit: "year" } }), 1, "2028-01-01T00:00:00.000Z")).toEqual([
      "2028-02-29",
    ]);
    // From its date on 28 February, it is still the 31st's.
    expect(repeatOn(rent.repeat, "2026-02-28").monthDay).toBe(31);
    expect(repeatOn(rent.repeat, "2026-02-27").monthDay).toBe(27);
  });

  test("the hour is the clock's when the clocks change, in its own zone", () => {
    const times = (of: RepeatingEvent, from: string, count: number) =>
      occurrencesFrom(of, from, count).map(({ startsAt, endsAt }) => [startsAt, endsAt]);
    const lisbon = event({ day: "2026-03-22", time: "19:00", repeat: {} });
    expect(times(lisbon, "2026-03-22T00:00:00.000Z", 2)).toEqual([
      ["2026-03-22T19:00:00.000Z", "2026-03-22T20:00:00.000Z"],
      ["2026-03-29T18:00:00.000Z", "2026-03-29T19:00:00.000Z"],
    ]);
    expect(times(lisbon, "2026-10-25T00:00:00.000Z", 1)[0][0]).toBe("2026-10-25T19:00:00.000Z");
    // New York's change three weeks before Lisbon's.
    const call = event({ day: "2026-03-06", time: "09:00", timeZone: "America/New_York", repeat: {} });
    expect(times(call, from2026, 2).map(([start]) => start)).toEqual([
      "2026-03-06T14:00:00.000Z",
      "2026-03-13T13:00:00.000Z",
    ]);
    // An hour that isn't there one day (01:00 to 02:00), and one that is there twice.
    const night = event({ day: "2026-03-28", time: "01:30", repeat: { unit: "day" } });
    expect(times(night, "2026-03-29T00:00:00.000Z", 1)[0]).toEqual([
      "2026-03-29T01:30:00.000Z",
      "2026-03-29T02:30:00.000Z",
    ]);
    expect(times(night, "2026-10-25T00:00:00.000Z", 1)[0][0]).toBe("2026-10-25T00:30:00.000Z");
    // All day is all of each day, 23 or 25 hours long.
    const whole = event({ day: "2026-03-22", repeat: {} });
    expect(times(whole, "2026-03-29T12:00:00.000Z", 1)[0]).toEqual([
      "2026-03-29T00:00:00.000Z",
      "2026-03-29T23:00:00.000Z",
    ]);
  });

  test("a night ends at the clock's hour too, whichever date the clocks change on", () => {
    const sleep = (day: string, until: string) => ({
      ...event({ day, time: "23:00", repeat: {} }),
      endsAt: until,
    });
    // Its first night is the short one (Saturday 27 March 2027): 07:00 on every date all the same.
    const spring = sleep("2027-03-27", "2027-03-28T06:00:00.000Z");
    expect(
      occurrencesFrom(spring, "2027-03-27T00:00:00.000Z", 2).map(({ startsAt, endsAt }) => [startsAt, endsAt]),
    ).toEqual([
      ["2027-03-27T23:00:00.000Z", "2027-03-28T06:00:00.000Z"],
      ["2027-04-03T22:00:00.000Z", "2027-04-04T06:00:00.000Z"],
    ]);
    // An ordinary one, on the night they go forward and the night they go back.
    const usual = sleep("2026-03-21", "2026-03-22T07:00:00.000Z");
    const on = (day: string) => occurrencesFrom(usual, `${day}T12:00:00.000Z`, 1)[0];
    expect([on("2026-03-28").startsAt, on("2026-03-28").endsAt]).toEqual([
      "2026-03-28T23:00:00.000Z",
      "2026-03-29T06:00:00.000Z",
    ]);
    expect([on("2026-10-24").startsAt, on("2026-10-24").endsAt]).toEqual([
      "2026-10-24T22:00:00.000Z",
      "2026-10-25T07:00:00.000Z",
    ]);
  });

  test("up to its last day, without the ones left out, and only those in the days asked for", () => {
    const yoga = event({ day: "2026-01-05", time: "19:00", repeat: { until: "2026-02-02" }, skips: ["2026-01-19"] });
    expect(days(yoga, 10)).toEqual(["2026-01-05", "2026-01-12", "2026-01-26", "2026-02-02"]);
    expect(isOccurrence(yoga, "2026-01-12")).toBe(true);
    for (const day of ["2026-01-19", "2026-01-13", "2026-02-09", "2025-12-29"])
      expect(isOccurrence(yoga, day)).toBe(false);
    expect(occurrencesIn(yoga, "2026-01-12T20:00:00.000Z", "2026-02-02T19:00:00.000Z").map(({ id }) => id)).toEqual([
      `${id}_2026-01-26`,
    ]);
    expect(nextOrLast(yoga, "2026-01-13T00:00:00.000Z")!.series!.day).toBe("2026-01-26");
    expect(nextOrLast(yoga, "2030-01-13T00:00:00.000Z")!.series!.day).toBe("2026-02-02");
    // One of several days that began before them.
    const camp = event({ day: "2026-01-05", repeat: { unit: "month" } });
    camp.endsAt = "2026-01-09T00:00:00.000Z";
    expect(occurrencesIn(camp, "2026-02-07T00:00:00.000Z", "2026-02-08T00:00:00.000Z")).toHaveLength(1);
  });

  test("a date's id says its event and its day; from a date, its event again", () => {
    expect(occurrenceOf(`${id}_2026-01-05`)).toEqual({ id, day: "2026-01-05" });
    expect(occurrenceOf(id)).toBeNull();
    const yoga = event({ day: "2026-01-05", time: "19:00", repeat: {}, skips: ["2026-01-12"] });
    expect(seriesOf(occurrence(yoga, "2026-01-19"))).toEqual(yoga);
  });

  test("in words", () => {
    const text = (fields: Partial<EventRepeat>, day = "2026-01-05") => repeatText(rule(fields), day);
    expect(text({})).toBe("Every week on Monday");
    expect(text({ every: 2, weekdays: [4, 1], until: "2026-06-26" })).toBe(
      "Every 2 weeks on Monday and Thursday, until 26 June 2026",
    );
    expect(text({ weekdays: [1, 2, 3, 4, 5] })).toBe("Every weekday");
    expect(text({ unit: "day" })).toBe("Every day");
    expect(text({ unit: "month" })).toBe("Every month on day 5");
    expect(text({ unit: "month" }, "2026-01-31")).toBe("Every month on the last day");
    expect(text({ unit: "year" })).toBe("Every year on 5 January");
    expect(firstOn(repeatOn(rule({ weekdays: [2] }), "2026-01-05"), "2026-01-05")).toBe("2026-01-06");
  });
});

describe("changing one that repeats", () => {
  const yoga = event({ day: "2026-01-05", time: "19:00", repeat: {}, skips: ["2026-01-12", "2026-02-02"] });
  const fields = (of: RepeatingEvent, day: string): EventFields => {
    const { title, startsAt, endsAt, allDay, isGroup, assigneeIds, repeat, timeZone } = occurrence(of, day);
    return { title, startsAt, endsAt, allDay, isGroup, assigneeIds, repeat, timeZone };
  };
  const change = (of: RepeatingEvent, scope: "all" | "following", day: string, to: Partial<EventFields>) =>
    changeRepeating(of, { scope, day, event: { ...fields(of, day), ...to }, was: fields(of, day), newId: "new" });
  const at = (day: string, time: string) => {
    const start = instantIn("Europe/Lisbon", Date.parse(`${day}T${time}:00Z`));
    return { startsAt: new Date(start).toISOString(), endsAt: new Date(start + 3_600_000).toISOString() };
  };

  test("all of them: another name or hour keeps the days left out", () => {
    const named = change(yoga, "all", "2026-01-26", { title: "Pilates" });
    expect(named).toMatchObject({ before: null, newDays: false, after: { id, title: "Pilates", skips: yoga.skips } });
    expect(named.after.startsAt).toBe(yoga.startsAt);
    // From a date in summer, the hour of the clock.
    const later = change(yoga, "all", "2026-07-06", at("2026-07-06", "20:00"));
    expect(later.newDays).toBe(false);
    expect(later.after.startsAt).toBe("2026-01-05T20:00:00.000Z");
  });

  test("all of them on another day: from its first, and the days left out start over", () => {
    const tuesdays = change(yoga, "all", "2026-01-26", {
      ...at("2026-01-27", "19:00"),
      repeat: { ...yoga.repeat, weekdays: [2] },
    });
    expect(tuesdays.newDays).toBe(true);
    expect(tuesdays.after.skips).toEqual([]);
    expect(startDay(tuesdays.after)).toBe("2026-01-06");
    const twice = event({ day: "2026-01-08", time: "19:00", repeat: { weekdays: [1, 4] } });
    const moved = change(twice, "all", "2026-01-15", {
      ...at("2026-01-16", "19:00"),
      repeat: { ...twice.repeat, weekdays: [1, 5] },
    });
    // Not the Monday before it began.
    expect(startDay(moved.after)).toBe("2026-01-09");
    const monthly = change(yoga, "all", "2026-01-26", { repeat: rule({ unit: "month" }) });
    expect(startDay(monthly.after)).toBe("2026-01-26");
    const rent = event({ day: "2026-02-28", repeat: { unit: "month", monthDay: 31 } });
    const earlier = change(rent, "all", "2026-04-30", { ...allDayInstants("2026-04-10", "2026-04-10")! });
    expect(startDay(earlier.after)).toBe("2026-02-10");
    expect(earlier.after.repeat!.monthDay).toBe(10);
  });

  test("one and the ones after it: the event is cut in two, each with its days left out", () => {
    const { before, after, newDays } = change(yoga, "following", "2026-01-26", at("2026-01-26", "20:00"));
    expect(newDays).toBe(false);
    expect(before!.repeat.until).toBe("2026-01-25");
    expect(after).toMatchObject({ id: "new", ...at("2026-01-26", "20:00"), skips: ["2026-02-02"] });
    // From the first on, it is all of them.
    expect(change(yoga, "following", "2026-01-05", { title: "Pilates" })).toMatchObject({
      before: null,
      after: { id },
    });
    expect(endBefore(yoga, "2026-01-26")!.repeat.until).toBe("2026-01-25");
    expect(endBefore(yoga, "2026-01-05")).toBeNull();
  });

  test("no longer repeating: once, on the date open", () => {
    const once = change(yoga, "all", "2026-01-26", { repeat: null });
    expect(once.after).toMatchObject({ id, repeat: null, ...at("2026-01-26", "19:00") });
    expect(change(yoga, "following", "2026-01-26", { repeat: null }).before!.repeat.until).toBe("2026-01-25");
  });
});

describe("for other calendars", () => {
  /** What our own reader of calendar files (lib/ics.ts) makes of the file. */
  const read = (ics: string, from: string, to: string) =>
    parseIcs(ics, { from: new Date(from), to: new Date(to), maxEvents: 5000 }).events.map(
      ({ title, startsAt, endsAt, allDay }) => ({ title, startsAt, endsAt, allDay }),
    );
  const own = (of: RepeatingEvent, from: string, to: string) =>
    occurrencesIn(of, from, to).map(({ title, startsAt, endsAt, allDay }) => ({ title, startsAt, endsAt, allDay }));

  test("another calendar has the same dates, over years and clock changes", () => {
    const all = [
      event({ day: "2026-01-05", time: "19:00", repeat: { every: 2, weekdays: [1, 4] }, skips: ["2026-01-22"] }),
      event({ day: "2026-01-31", time: "08:15", repeat: { unit: "month" }, skips: ["2026-02-28"] }),
      event({ day: "2026-01-30", repeat: { unit: "month" } }),
      event({ day: "2026-01-29", repeat: { unit: "month", every: 3 } }),
      event({ day: "2024-02-29", repeat: { unit: "year" }, skips: ["2027-02-28"] }),
      event({ day: "2026-03-01", time: "23:30", repeat: { unit: "day", every: 5, until: "2026-12-31" } }),
      event({ day: "2026-03-06", time: "09:00", timeZone: "America/New_York", repeat: { until: "2027-04-02" } }),
      event({ day: "2026-03-06", time: "09:00", timeZone: "Asia/Tokyo", repeat: {} }),
      event({ day: "2026-05-31", repeat: { until: "2026-08-30" } }),
    ];
    for (const each of all) {
      const [from, to] = ["2026-01-01T00:00:00.000Z", "2029-01-01T00:00:00.000Z"];
      expect(own(each, from, to).length).toBeGreaterThan(1);
      expect(read(calendarIcs([each], new Map()), from, to), each.repeat.unit).toEqual(own(each, from, to));
    }
  });

  test("one changed on its own takes its date's place; a deleted one is left out", () => {
    const yoga = event({ day: "2026-01-05", time: "19:00", repeat: {}, skips: ["2026-01-12", "2026-01-19"] });
    const alone = {
      ...yoga,
      ...{ id: `${id}_2026-01-19`, title: "Yoga outside", repeat: null, skips: undefined },
      ...{ startsAt: "2026-01-20T10:00:00.000Z", endsAt: "2026-01-20T11:00:00.000Z" },
      series: { id, day: "2026-01-19", changed: true },
    };
    const ics = calendarIcs([yoga, alone], new Map());
    expect(ics).toContain("EXDATE;TZID=Europe/Lisbon:20260112T190000\r\n");
    expect(ics).not.toContain("EXDATE;TZID=Europe/Lisbon:20260119");
    expect(ics).toContain("RECURRENCE-ID;TZID=Europe/Lisbon:20260119T190000\r\n");
    expect(ics.match(new RegExp(`UID:${id}@`, "g"))).toHaveLength(2);
    expect(
      read(ics, from2026, "2026-01-27T00:00:00.000Z").map(({ title, startsAt }) => `${title} ${startsAt.slice(0, 13)}`),
    ).toEqual(["Yoga 2026-01-05T19", "Yoga outside 2026-01-20T10", "Yoga 2026-01-26T19"]);
  });

  test("the file says what its zone is, for a calendar that doesn't know it by name", () => {
    const ics = calendarIcs([event({ day: "2026-01-05", time: "19:00", repeat: {} })], new Map());
    expect(ics).toContain(
      [
        ...["BEGIN:DAYLIGHT", "DTSTART:19700329T010000", "TZOFFSETFROM:+0000", "TZOFFSETTO:+0100"],
        ...["RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU", "END:DAYLIGHT"],
      ].join("\r\n"),
    );
    expect(ics).toContain("DTSTART:19701025T020000");
    const zone = (timeZone: string) =>
      calendarIcs([event({ day: "2026-01-05", time: "19:00", timeZone, repeat: {} })], new Map());
    expect(zone("America/New_York")).toContain("BYMONTH=3;BYDAY=2SU");
    expect(zone("America/New_York")).toContain("DTSTART:19700308T020000");
    expect(zone("Asia/Tokyo").match(/BEGIN:STANDARD/g)).toHaveLength(1);
    // Not by a rule: each change of the coming years. In 2026, the last in which Morocco changed its clocks.
    vi.useFakeTimers({ now: new Date("2026-01-05T12:00:00Z"), toFake: ["Date"] });
    onTestFinished(() => void vi.useRealTimers());
    expect(zone("Africa/Casablanca").match(/TZOFFSETTO/g)!.length).toBeGreaterThan(1);
    expect(zone("Africa/Casablanca")).not.toContain("RRULE:FREQ=YEARLY");
  });

  test("the place, link and notes go too", () => {
    const yoga = event({
      ...{ day: "2026-01-05", time: "19:00", repeat: {} },
      ...{ place: "Rua A, 1", link: "https://a.pt/x?a=1;b=2,3", notes: "Bring:\nmat" },
    });
    const ics = calendarIcs([yoga], new Map()).replace(/\r\n /g, "");
    expect(ics).toContain("LOCATION:Rua A\\, 1\r\n");
    expect(ics).toContain("URL:https://a.pt/x?a=1;b=2,3\r\n");
    expect(ics).toContain("DESCRIPTION:Bring:\\nmat\\n\\nhttps://a.pt/x?a=1\\;b=2\\,3\\n\\nFor: Whole group\r\n");
    const google = new URL(googleCalendarLink(occurrence(yoga, "2026-01-19"), "Whole group")).searchParams;
    expect(google.get("recur")).toBe("RRULE:FREQ=WEEKLY;BYDAY=MO;WKST=MO");
    expect(google.get("dates")).toBe("20260105T190000Z/20260105T200000Z");
    expect(google.get("location")).toBe("Rua A, 1");
    expect(localParts(yoga.startsAt).time).toBe("19:00");
  });
});

test("the date nearest a day it has moved off, the deleted ones left out", () => {
  const near = (of: RepeatingEvent, day: string) => nearestDate(of, day)?.series?.day;
  // Mondays, now Tuesdays: the 16th for the 15th, not the next from today.
  const tuesdays = event({ day: "2027-02-02", time: "19:00", repeat: {} });
  expect(near(tuesdays, "2027-02-15")).toBe("2027-02-16");
  expect(near(tuesdays, "2027-02-18")).toBe("2027-02-16");
  expect(near({ ...tuesdays, skips: ["2027-02-16"] }, "2027-02-15")).toBe("2027-02-09");
  // Before its first, and after its last.
  expect(near(tuesdays, "2027-01-01")).toBe("2027-02-02");
  const ended = event({ day: "2027-02-02", repeat: { until: "2027-02-20" } });
  expect(near(ended, "2030-01-01")).toBe("2027-02-16");
  expect(near({ ...ended, skips: ["2027-02-02", "2027-02-09", "2027-02-16"] }, "2027-02-15")).toBeUndefined();
  const rare = event({ day: "2020-06-01", repeat: { unit: "year", every: 5 } });
  expect(near(rare, "2027-01-01")).toBe("2025-06-01");
});
