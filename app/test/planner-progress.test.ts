import { describe, expect, test } from "vitest";
import { datePlus } from "@/lib/calendar";
import { mondayOf, runDays, runOf } from "@/lib/day-streak";
import { eveningMessage } from "@/lib/planner-evening";
import {
  bestDay,
  doneDays,
  doneOn,
  noProgress,
  plannerMoments,
  plannerStreak,
  plannerStreakLine,
  weekDone,
  weekLine,
  withTaskChange,
  type DoneDay,
} from "@/lib/planner-progress";

// Monday 14 December 2026 to Sunday 20 December.
const monday = "2026-12-14";
const day = (n: number) => datePlus(monday, n);
const done = (...days: number[]): DoneDay[] => days.map((n) => ({ date: day(n), done: 1 }));

describe("days in a row, with two off a week", () => {
  test("a weekend off, or any two days, don't end it, and only the days that count are counted", () => {
    // Monday to Friday, then Monday again.
    const streak = plannerStreak(done(0, 1, 2, 3, 4, 7), day(7));
    expect(streak).toMatchObject({ days: 6, since: day(0), today: true, best: 6, daysOff: [], endsToday: false });
    // Tuesday and Thursday off.
    expect(plannerStreak(done(0, 2, 4), day(4))).toMatchObject({ days: 3, daysOff: [day(1), day(3)] });
  });

  test("the third day without in one week ends it, and the day before says so", () => {
    expect(plannerStreak(done(0, 3), day(4))).toMatchObject({ days: 2, endsToday: true, today: false });
    const after = plannerStreak(done(0, 3), day(5));
    expect(after.days).toBeLessThan(2);
    expect(plannerStreak(done(0), day(4))).toMatchObject({ days: 0, best: 1 });
  });

  test("today without anything yet is never held against it", () => {
    const streak = plannerStreak(done(0, 1, 2), day(3));
    expect(streak).toMatchObject({ days: 3, today: false, daysOff: [], endsToday: false });
    expect(plannerStreakLine(streak)).toBe("Nothing yet today. Two days off a week don’t end it.");
    expect(plannerStreakLine(plannerStreak(done(0, 3), day(4)))).toBe("One task today keeps it.");
    expect(plannerStreakLine(plannerStreak([], day(0)))).toBe("Tick off a task, and your streak starts.");
  });

  test("with one off a week it is Trackers' streak, and the days say how each went", () => {
    const dates = [day(0), day(2), day(3)];
    const run = runOf(dates, day(4), 1);
    expect(run).toMatchObject({ days: 3, daysOff: [day(1)], endsToday: true });
    expect(runDays(dates, run.since, day(4), mondayOf(day(4)), 7).map(({ state }) => state)).toEqual([
      ...["done", "off", "done", "done"],
      ...["today", "ahead", "ahead"],
    ]);
  });
});

describe("what a change to a task does to the days", () => {
  const ticked = (id: string, today = day(1), fields = {}) => ({ id, fields: { isComplete: true, ...fields }, today });

  test("a tick counts once a day, for the day it was made on, and its Undo takes it back", () => {
    let progress = withTaskChange(noProgress, ticked("a"));
    expect(withTaskChange(progress, ticked("a"))).toBe(progress);
    progress = withTaskChange(progress, ticked("b", day(1), { tickedAt: `${day(0)}T21:00:00.000Z` }));
    expect(doneDays(progress)).toEqual([
      { date: day(0), done: 1 },
      { date: day(1), done: 1 },
    ]);
    progress = withTaskChange(progress, { id: "a", fields: { isComplete: false }, today: day(1) });
    expect(doneDays(progress)).toEqual([{ date: day(0), done: 1 }]);
    // A repeating one's Undo says the day it repeats on, not that it isn't complete.
    progress = withTaskChange(progress, { id: "b", fields: { dueDate: day(0), repeatDay: null }, today: day(1) });
    expect(doneDays(progress)).toEqual([]);
  });

  test("anything else about a task is left out of it", () => {
    const progress = withTaskChange(noProgress, ticked("a"));
    expect(withTaskChange(progress, { id: "a", fields: { title: "New", dueDate: day(3) }, today: day(1) })).toBe(
      progress,
    );
  });

  test("what was done before adds to what was ticked one by one", () => {
    const progress = { days: [{ date: day(0), done: 4 }], ticks: [{ taskId: "a", date: day(2) }] };
    expect(doneOn(doneDays(progress), day(0))).toBe(4);
    expect(doneOn(doneDays(progress), day(1))).toBe(0);
    expect(bestDay(doneDays(progress))).toEqual({ date: day(0), done: 4 });
  });
});

test("the week is told next to the last one by the same day, and never says fewer", () => {
  const days = [
    { date: day(-7), done: 3 },
    { date: day(-4), done: 9 },
    { date: day(0), done: 5 },
  ];
  expect(weekDone(days, day(1))).toEqual({ done: 5, before: 3 });
  expect(weekLine({ done: 5, before: 3 })).toBe("2 more than by this day last week.");
  expect(weekLine({ done: 1, before: 3 })).toBe("By this day last week it was 3.");
  expect(weekLine({ done: 0, before: 0 })).toBe("It starts with one.");
});

describe("what is celebrated", () => {
  const days = (count: number, last: number): DoneDay[] => [
    { date: day(0), done: count },
    { date: day(1), done: last },
  ];

  test("the day's last task clears it, once nothing is due", () => {
    expect(plannerMoments({ days: days(1, 2), due: 1 }, { days: days(1, 3), due: 0 }, day(1))).toEqual([
      { kind: "clear", done: 3 },
    ]);
    expect(plannerMoments({ days: days(1, 2), due: 2 }, { days: days(1, 3), due: 1 }, day(1))).toEqual([]);
    // Nothing was due: ticking one without a date clears nothing.
    expect(plannerMoments({ days: days(1, 2), due: 0 }, { days: days(1, 3), due: 0 }, day(1))).toEqual([]);
  });

  test("so are the marks of all that was done, and of the days in a row", () => {
    expect(plannerMoments({ days: days(8, 1), due: 3 }, { days: days(8, 2), due: 2 }, day(1))).toEqual([
      { kind: "tasks", mark: 10 },
    ]);
    expect(plannerMoments({ days: done(0, 1), due: 3 }, { days: done(0, 1, 2), due: 2 }, day(2))).toEqual([
      { kind: "streak", days: 3 },
    ]);
  });
});

describe("the evening's message", () => {
  const streak = { days: 5, today: true, endsToday: false };

  test("says what was done and what tomorrow has, with the way to plan it", () => {
    expect(eveningMessage({ done: 3, tomorrow: 2, streak })).toEqual({
      title: "3 tasks done today",
      body: "Tomorrow has 2 tasks. Pick the ones that matter.",
      url: "/tasks?p=plan",
      tag: "evening",
    });
    expect(eveningMessage({ done: 1, tomorrow: 0, streak })?.title).toBe("1 task done today");
  });

  test("with nothing done it doesn't say so, and with nothing to say there is none", () => {
    const quiet = { days: 1, today: false, endsToday: false };
    expect(eveningMessage({ done: 0, tomorrow: 1, streak: quiet })?.title).toBe("Two minutes for tomorrow");
    expect(eveningMessage({ done: 0, tomorrow: 0, streak: quiet })).toBeNull();
    const ends = { days: 5, today: false, endsToday: true };
    expect(eveningMessage({ done: 0, tomorrow: 0, streak: ends })?.title).toBe("One task keeps your 5-day streak");
  });
});
