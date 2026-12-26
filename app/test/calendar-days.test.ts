import { describe, expect, test } from "vitest";
import { dayParts, eventsByDay, soonText } from "@/components/planner/calendar-days";
import { canMove, moveChange, resizedBy, shifted, startOver } from "@/components/planner/calendar-move";
import { agendaByDay } from "@/components/planner/CalendarAgenda";
import { localInstants, type CalendarEvent } from "@/lib/calendar";

const at = (day: string, time: string) => localInstants(day, time)[0];
const make = (id: string, startsAt: string, endsAt: string, more: Partial<CalendarEvent> = {}) =>
  ({ id, title: id, startsAt, endsAt, allDay: false, isGroup: true, assigneeIds: [], ...more }) as CalendarEvent;
const days = (id: string, from: string, after: string, more = {}) =>
  make(id, at(from, "00:00"), at(after, "00:00"), { allDay: true, ...more });
const ids = (events: CalendarEvent[] = []) => events.map(({ id }) => id);

describe("the days' events", () => {
  const bus = make("bus", at("2026-12-26", "23:15"), at("2026-12-27", "02:45"));
  const porto = days("porto", "2026-12-27", "2026-12-30");
  const lunch = make("lunch", at("2026-12-27", "13:00"), at("2026-12-27", "14:00"));
  const rent = days("rent", "2026-12-27", "2026-12-28", { task: { id: "rent", list: "Home", repeats: false } });
  const events = [rent, lunch, bus, porto];

  test("each on every day it is on, in order; one past midnight on its evening alone", () => {
    const byDay = eventsByDay(events, "2026-12-26", "2026-12-28");
    expect([...byDay].map(([day, list]) => [day, ids(list)]).sort()).toEqual([
      ["2026-12-26", ["bus"]],
      ["2026-12-27", ["porto", "lunch", "rent"]],
      ["2026-12-28", ["porto"]],
    ]);
  });
  test("the agenda has one past midnight once, and one that began the night before under its first day", () => {
    const agenda = (first: string) => agendaByDay(events, first, null).map(([day, list]) => [day, ids(list)]);
    expect(agenda("2026-12-26")[0]).toEqual(["2026-12-26", ["bus"]]);
    expect(
      agenda("2026-12-26")
        .slice(1)
        .flatMap(([, list]) => list),
    ).not.toContain("bus");
    expect(agenda("2026-12-27")[0][1]).toContain("bus");
    // A task that was due before isn't.
    expect(agenda("2026-12-28").flatMap(([, list]) => list)).toEqual(["porto", "porto"]);
  });
});

describe("today by the clock", () => {
  const day = "2026-12-24";
  const dentist = make("dentist", at(day, "11:00"), at(day, "11:45"));
  const lunch = make("lunch", at(day, "13:00"), at(day, "14:30"));
  const call = make("call", at(day, "13:00"), at(day, "13:15"));
  const dinner = make("dinner", at(day, "20:00"), at(day, "23:30"));
  const eve = days("eve", day, "2026-12-25");
  const wrap = days("wrap", day, "2026-12-25", { task: { id: "wrap", list: "Home", repeats: false } });
  const all = [eve, dentist, lunch, call, dinner, wrap];
  const parts = (time: string) => {
    const { main, isOn, earlier, rest, tasks } = dayParts(all, at(day, time));
    return { main: ids(main), isOn, earlier: ids(earlier), rest: ids(rest), tasks: ids(tasks) };
  };

  test("what is next, two together where they start together; then what is on; then nothing", () => {
    expect(parts("12:00")).toEqual({
      main: ["lunch", "call"],
      isOn: false,
      earlier: ["dentist"],
      rest: ["eve", "dinner"],
      tasks: ["wrap"],
    });
    expect(parts("14:00")).toMatchObject({ main: ["lunch"], isOn: true, earlier: ["dentist", "call"] });
    expect(parts("23:30")).toMatchObject({ main: [], isOn: false, rest: ["eve"] });
  });
  test("how soon", () => {
    const soon = (time: string) => soonText(at(day, "20:00"), Date.parse(at(day, time)));
    expect(["19:38", "18:00", "18:40", "11:00"].map(soon)).toEqual(["in 22 min", "in 2 h", "in 1 h 20 min", "in 9 h"]);
  });
});

describe("moving an event", () => {
  const dinner = make("dinner", at("2026-12-24", "20:00"), at("2026-12-24", "23:30"), { place: "Mum's" });

  test("by days and minutes, past midnight too, or only its end", () => {
    expect(shifted(dinner, { days: 1 })).toEqual({
      startsAt: at("2026-12-25", "20:00"),
      endsAt: at("2026-12-25", "23:30"),
    });
    expect(shifted(dinner, { days: 0, minutes: 45 })).toEqual({
      startsAt: at("2026-12-24", "20:45"),
      endsAt: at("2026-12-25", "00:15"),
    });
    expect(shifted(dinner, { days: 0, minutes: -60, endOnly: true })).toEqual({
      startsAt: dinner.startsAt,
      endsAt: at("2026-12-24", "22:30"),
    });
    // It would end before it starts.
    expect(shifted(dinner, { days: 0, minutes: -240, endOnly: true })).toBeNull();
  });
  test("one of whole days by days, as long as it was", () => {
    const porto = days("porto", "2026-12-27", "2026-12-30");
    expect(shifted(porto, { days: -2, minutes: 90 })).toEqual({
      startsAt: at("2026-12-25", "00:00"),
      endsAt: at("2026-12-28", "00:00"),
    });
    expect(shifted(porto, { days: -3, endOnly: true })).toBeNull();
  });
  test("by the clock over a night it changes; a time that doesn't exist is refused", () => {
    const sleep = make("sleep", at("2027-03-26", "23:00"), at("2027-03-27", "07:00"));
    expect(shifted(sleep, { days: 1 })).toEqual({
      startsAt: "2027-03-27T23:00:00.000Z",
      endsAt: "2027-03-28T06:00:00.000Z",
    });
    const early = make("early", at("2027-03-27", "01:30"), at("2027-03-27", "03:00"));
    expect(shifted(early, { days: 1 })).toBeNull();
    // On the clock where it is: New York's.
    const show = make("show", "2027-03-05T00:00:00.000Z", "2027-03-05T03:00:00.000Z", { timeZone: "America/New_York" });
    expect(shifted(show, { days: 14, zone: "America/New_York" })?.startsAt).toBe("2027-03-18T23:00:00.000Z");
  });
  test("what is sent says how it was, and changes only when it is", () => {
    const change = moveChange(dinner, shifted(dinner, { days: 1 })!);
    expect(change).toMatchObject({
      kind: "updateEvent",
      id: "dinner",
      was: { title: "dinner", startsAt: dinner.startsAt, endsAt: dinner.endsAt, place: "Mum's" },
      event: { title: "dinner", startsAt: at("2026-12-25", "20:00"), place: "Mum's" },
    });
    expect(change).not.toHaveProperty("scope");
  });
  test("of a repeating one, that date alone; or the others too, on the new weekday", () => {
    const repeat = { every: 1, unit: "week" as const, weekdays: [4], monthDay: null, until: null };
    const series = {
      id: "yoga",
      day: "2026-12-24",
      startsAt: "2026-12-03T19:00:00.000Z",
      endsAt: "2026-12-03T20:00:00.000Z",
      skips: [],
    };
    const yoga = make("yoga_2026-12-24", at("2026-12-24", "19:00"), at("2026-12-24", "20:00"), { repeat, series });
    const times = shifted(yoga, { days: 1 })!;
    const one = moveChange(yoga, times);
    expect(one).toMatchObject({ series, event: { repeat } });
    expect(one).not.toHaveProperty("scope");
    expect(moveChange(yoga, times, "all")).toMatchObject({ scope: "all", event: { repeat: { weekdays: [5] } } });
    expect(moveChange(yoga, times, "following")).toMatchObject({ scope: "following", newId: expect.any(String) });
  });
  test("moved to other days, those changed or deleted on their own start over, and it says how many", () => {
    const repeat = { every: 1, unit: "week" as const, weekdays: [1], monthDay: null, until: null };
    const series = {
      ...{ id: "yoga", day: "2027-02-08", startsAt: at("2027-02-01", "19:00"), endsAt: at("2027-02-01", "20:00") },
      skips: ["2027-02-01", "2027-02-15", "2027-02-22"],
    };
    const yoga = make("yoga_2027-02-08", at("2027-02-08", "19:00"), at("2027-02-08", "20:00"), { repeat, series });
    const tuesday = shifted(yoga, { days: 1 })!;
    expect(startOver(yoga, tuesday, "all")).toBe(3);
    expect(startOver(yoga, tuesday, "following")).toBe(2);
    // This date alone, as a drag does; and at another time on the same days, they stay.
    expect(startOver(yoga, tuesday, "this")).toBe(0);
    expect(startOver(yoga, shifted(yoga, { days: 0, minutes: 60 })!, "all")).toBe(0);
  });
  test("a time that comes twice is the one nearest the move", () => {
    // 01:30 again, once the clocks have gone back: from 02:30 it is an hour before.
    const late = make("late", "2027-10-31T02:30:00.000Z", "2027-10-31T03:30:00.000Z");
    expect(shifted(late, { days: 0, minutes: -60 })).toEqual({
      startsAt: "2027-10-31T01:30:00.000Z",
      endsAt: "2027-10-31T02:30:00.000Z",
    });
  });
  test("made shorter, it is never shorter than a quarter of an hour, nor longer than its day", () => {
    const lunch = make("lunch", at("2027-02-08", "13:00"), at("2027-02-08", "14:00"));
    expect(resizedBy(lunch, -300)).toBe(-45);
    expect(resizedBy(lunch, 30)).toBe(30);
    expect(resizedBy(lunch, 900)).toBe(600);
  });
  test("a task, a game or a followed calendar's can't be", () => {
    const calendar = { id: "school", kind: "link" as const, name: "School", color: "#123456" };
    expect(canMove(dinner)).toBe(true);
    expect(canMove({ ...dinner, sourceId: "benfica:1" })).toBe(false);
    expect(canMove({ ...dinner, calendar })).toBe(false);
    expect(canMove({ ...dinner, task: { id: "a", list: "Home", repeats: false } })).toBe(false);
  });
});
