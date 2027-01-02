import { describe, expect, test } from "vitest";
import { datePlus } from "@/lib/calendar";
import { eveningMessage } from "@/lib/planner-evening";
import { doneDays, doneOn, noProgress, plannerMoments, withTaskChange, type DoneDay } from "@/lib/planner-progress";

/** Days from Monday 14 December 2026. */
const day = (n: number) => datePlus("2026-12-14", n);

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
  });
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

  test("so are the marks of all that was done", () => {
    expect(plannerMoments({ days: days(8, 1), due: 3 }, { days: days(8, 2), due: 2 }, day(1))).toEqual([
      { kind: "tasks", mark: 10 },
    ]);
    expect(plannerMoments({ days: days(4, 1), due: 3 }, { days: days(4, 2), due: 2 }, day(1))).toEqual([]);
  });
});

describe("the evening's message", () => {
  test("says what was done and what tomorrow has, and opens the tasks", () => {
    expect(eveningMessage({ done: 3, tomorrow: 2 })).toEqual({
      title: "3 tasks done today",
      body: "Tomorrow has 2 tasks.",
      url: "/tasks",
      tag: "evening",
    });
    expect(eveningMessage({ done: 1, tomorrow: 0 })).toMatchObject({
      title: "1 task done today",
      body: "Nothing is due tomorrow.",
    });
  });

  test("with nothing done it doesn't say so, and with nothing to say there is none", () => {
    expect(eveningMessage({ done: 0, tomorrow: 1 })?.title).toBe("Tomorrow has 1 task");
    expect(eveningMessage({ done: 0, tomorrow: 0 })).toBeNull();
  });
});
