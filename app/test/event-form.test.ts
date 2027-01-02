import { expect, test } from "vitest";
import { agendaByDay } from "@/components/planner/CalendarAgenda";
import {
  changedBoth,
  draftOn,
  eventOf,
  fieldsOf,
  isFormFields,
  movedTo,
  newFields,
  startingAt,
} from "@/components/planner/event-form";
import { movedTo as whereMoved } from "@/components/planner/calendar-open";
import { taskEvents } from "@/components/planner/calendar-tasks";
import { localInstants, type CalendarEvent } from "@/lib/calendar";
import { overNow } from "@/lib/form-draft";
import type { Group } from "@/lib/group-types";
import type { Task } from "@/lib/task-types";

const group = { members: [{ id: "ana" }, { id: "rui" }] } as Group;
const empty = { ...newFields("2027-01-04", undefined, "ana"), title: "Class" };
const saved = (fields: typeof empty) => {
  const read = eventOf(fields);
  if ("error" in read) throw new Error(read.error);
  return read.event;
};

test("the form's fields and an event are each other's, with a time zone and a repeat", () => {
  const fields = {
    ...empty,
    timeZone: "America/New_York",
    repeat: { every: 2, unit: "week" as const, weekdays: [1], monthDay: null, until: "2027-06-28" },
    place: "Pier 3",
    link: "https://example.com/tickets",
    notes: "Bring the tickets",
  };
  const event = saved(fields);
  expect(event).toMatchObject({ startsAt: "2027-01-04T14:00:00.000Z", timeZone: "America/New_York" });
  expect(fieldsOf({ ...event, id: "a" } as CalendarEvent, group)).toEqual(fields);
  expect(isFormFields(JSON.parse(JSON.stringify(fields)))).toBe(true);
  // From an older release, or not a draft at all.
  expect([null, {}, { ...fields, place: undefined }].some(isFormFields)).toBe(false);
});

test("the second 01:30 of the night the clocks go back stays the second one", () => {
  const [, second] = localInstants("2026-10-25", "01:30");
  const event = { ...saved(empty), id: "a", startsAt: second, endsAt: "2026-10-25T03:00:00.000Z" } as CalendarEvent;
  expect(saved(fieldsOf(event, group)).startsAt).toBe(second);
});

test("moving the start keeps the length, and the day a repeat is on", () => {
  expect(startingAt(empty, "16:45").endTime).toBe("17:45");
  const weekly = { every: 1, unit: "week" as const, weekdays: [1, 4], monthDay: null, until: null };
  const moved = movedTo({ ...empty, endDate: "2027-01-05", repeat: weekly }, "2027-01-12");
  expect(moved).toMatchObject({ startDate: "2027-01-12", endDate: "2027-01-13" });
  expect(moved.repeat!.weekdays).toEqual([2, 4]);
});

test("a new event left unsaved is on the day it is opened on now, as long as it was, unless its own was typed", () => {
  const base = newFields("2027-01-04", "14:00", "ana");
  const on = (typed: object, day = "2027-01-09", time?: string) => {
    const now = newFields(day, time, "ana");
    const draft = draftOn({ fields: { ...base, title: "Trip", ...typed }, base }, now);
    return overNow(draft, now)?.fields;
  };
  expect(on({})).toEqual({ ...newFields("2027-01-09", undefined, "ana"), title: "Trip" });
  // An end typed alone isn't left before the start.
  expect(on({ endTime: "17:00" }, "2027-01-09", "20:00")).toMatchObject({ startTime: "20:00", endTime: "23:00" });
  expect(on({ allDay: true, endDate: "2027-01-06" })).toMatchObject({ startDate: "2027-01-09", endDate: "2027-01-11" });
  expect(on({ startDate: "2027-02-01", endDate: "2027-02-01", startTime: "10:00", endTime: "11:00" })).toMatchObject({
    startDate: "2027-02-01",
    endDate: "2027-02-01",
    startTime: "10:00",
    endTime: "11:00",
  });
  // The page loaded again: as it was typed, whatever it was.
  expect(on({ endTime: "08:00" }, "2027-01-04", "14:00")).toMatchObject({ startTime: "14:00", endTime: "08:00" });
});

test("what can't be saved says why", () => {
  const error = (change: object) => (eventOf({ ...empty, ...change }) as { error?: string }).error;
  expect(error({ endTime: "08:00" })).toContain("after start time");
  expect(error({ startDate: "2026-03-29", endDate: "2026-03-29", startTime: "01:30" })).toContain("does not exist");
  expect(error({ who: [] })).toContain("who it's for");
  expect(error({ link: "javascript:alert(1)" })).toContain("isn't a website's");
  expect(error({ link: "example.com" })).toBeUndefined();
});

test("tasks to do are on the day they are due; the agenda has none past the events it has loaded", () => {
  const task = (id: string, dueDate: string | null, isComplete = false) =>
    ({ id, title: id, dueDate, isComplete, assigneeIds: [], repeat: null }) as unknown as Task;
  const tasks = taskEvents([
    {
      id: "l",
      name: "House",
      tasks: [
        task("late", "2027-03-20"),
        task("rent", "2027-03-02"),
        task("none", null),
        task("done", "2027-03-02", true),
      ],
    },
  ]);
  expect(tasks.map(({ id }) => id)).toEqual(["task:rent", "task:late"]);
  expect(agendaByDay(tasks, "2027-03-01", "2027-03-10").map(([day]) => day)).toEqual(["2027-03-02"]);
  expect(agendaByDay(tasks, "2027-03-01", null).map(([day]) => day)).toEqual(["2027-03-02", "2027-03-20"]);
});

test("what someone else changed too, in the parts typed in, is theirs beside yours", () => {
  const base = { ...empty, who: ["ana", "rui"], notes: "start" };
  const mine = { ...base, startTime: "20:30", notes: "ana's", place: "Porto" };
  const draft = { fields: mine, base };
  // Their place is as it was; the time is one part, whichever of its fields each changed.
  expect(changedBoth(draft, { ...base, startDate: "2027-01-05", notes: "rui's" })).toEqual(["when", "notes"]);
  expect(changedBoth(draft, { ...base, title: "Theirs", who: ["rui", "ana"], notes: "ana's" })).toEqual([]);
});

test("a date whose series moved is at its nearest one; one deleted, or past the last, is gone", () => {
  const repeat = { every: 1, unit: "week" as const, weekdays: [2], monthDay: null, until: "2027-05-01" };
  const [startsAt, endsAt] = ["2027-02-02T19:00:00.000Z", "2027-02-02T20:00:00.000Z"];
  const series = { id: "yoga", day: "2027-02-02", startsAt, endsAt, skips: ["2027-03-01"] };
  const yoga = { ...saved(empty), id: "yoga_2027-02-02", startsAt, endsAt, repeat, series } as CalendarEvent;
  expect(whereMoved(yoga, "2027-02-15")).toMatchObject({
    id: "yoga_2027-02-16",
    startsAt: "2027-02-16T19:00:00.000Z",
  });
  expect(whereMoved(yoga, "2027-03-01")).toBeNull();
  expect(whereMoved(yoga, "2027-05-03")).toBeNull();
});
