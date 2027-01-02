import { describe, expect, test } from "vitest";
import { datePlus } from "@/lib/calendar";
import { scoreDays } from "@/lib/fitness-goals";
import { liftedLike, liftedText, recapsOn, weekLine, weekRecap, yearRecap } from "@/lib/fitness-recap";
import { eveningMessage, trainingMessage, weekMessage } from "@/lib/fitness-reminders";
import {
  defaultGoals,
  defaultSettings,
  emptyDay,
  type Day,
  type FitnessData,
  type Routine,
  type Run,
  type Workout,
} from "@/lib/fitness-types";

let made = 0;
const at = (date: string) => ({ createdAt: `${date}T18:00:00Z`, updatedAt: `${date}T18:00:00Z` });
const met = (date: string): Day => ({ ...emptyDay(date), steps: 10_000 });
const workout = (date: string, weightKg = 60, name = "Squat", done = true): Workout => ({
  ...{ id: `w${++made}`, date, name: "Gym", routineId: null, notes: "", ...at(date) },
  exercises: [{ id: `e${made}`, name, sets: [{ weightKg, reps: 5, done }] }],
});
const run = (date: string, distanceM = 5000): Run => ({
  ...{ id: `r${++made}`, date, distanceM, durationS: 1500, notes: "", kind: "training", name: "" },
  ...{ goalPaceS: null, raceId: null, ...at(date) },
});
const routine = (name: string): Routine => ({ id: name, name, exercises: [], notes: "", ...at("2026-01-01") });
const dataOf = (fields: Partial<FitnessData>): FitnessData => ({
  ...{ routines: [], workouts: [], runs: [], supplements: [], days: [], races: [], liftGoals: [], earlierGoals: [] },
  ...{ healthConsent: false, goals: defaultGoals, settings: defaultSettings, meals: [], maintenance: null },
  ...fields,
});
const week = (data: FitnessData, monday: string, today: string) =>
  weekRecap(data, scoreDays(data, today), monday, today);
const year = (data: FitnessData, of: string, today: string) => yearRecap(data, scoreDays(data, today), of, today);

describe("when a recap is offered", () => {
  test("last week's from Monday to Wednesday", () => {
    expect(recapsOn("2026-11-02").monday).toBe("2026-10-26");
    expect(recapsOn("2026-11-04").monday).toBe("2026-10-26");
    expect(recapsOn("2026-11-05").monday).toBeNull();
  });
  test("the year's from its last days to the middle of January", () => {
    expect(recapsOn("2026-12-25").year).toBeNull();
    expect(recapsOn("2026-12-26").year).toBe("2026");
    expect(recapsOn("2027-01-15").year).toBe("2026");
    expect(recapsOn("2027-01-16").year).toBeNull();
  });
});

describe("a week", () => {
  const data = dataOf({
    workouts: [workout("2026-12-23", 70), workout("2026-12-21", 60), workout("2026-12-15", 50)],
    runs: [run("2026-12-24", 12_400)],
    days: [met("2026-12-22")],
  });
  test("in numbers, its records and whether it is the best", () => {
    const recap = week(data, "2026-12-21", "2026-12-28")!;
    expect(recap).toMatchObject({ from: "2026-12-21", to: "2026-12-27", best: true });
    expect(recap.stats).toMatchObject({ workouts: 2, runs: 1, counted: 4, days: 7 });
    expect(recap.before.workouts).toBe(1);
    // Of an exercise with two, the last.
    expect(recap.records.map(({ name, set }) => [name, set])).toEqual([["Squat", expect.stringContaining("70")]]);
    expect(weekLine(recap)).toBe("2 workouts · 12.4 km run · 4 of 7 days counted");
  });
  test("the first is no best, and one with nothing is none", () => {
    expect(week(data, "2026-12-14", "2026-12-28")!.best).toBe(false);
    expect(week(data, "2026-12-07", "2026-12-28")).toBeNull();
  });
});

describe("a year", () => {
  test("what was done in it, and not in another", () => {
    const data = dataOf({
      workouts: [
        workout("2026-11-20", 80, "Deadlift"),
        workout("2026-11-10", 60),
        workout("2026-03-10", 70),
        workout("2025-12-30", 200),
      ],
      runs: [run("2026-11-11", 21_100), run("2026-03-10")],
    });
    const recap = year(data, "2026", "2026-12-28")!;
    expect(recap).toMatchObject({
      trainedDays: 4,
      favourite: { name: "Squat", workouts: 2 },
      heaviest: { name: "Deadlift", kg: 80 },
      longestRun: { distanceM: 21_100 },
      bestMonth: { month: "2026-11", days: 3 },
    });
    expect(recap.stats.workouts).toBe(3);
    expect(year(data, "2024", "2026-12-28")).toBeNull();
  });
  test("the weight lifted, in what it is quickest read in", () => {
    expect([liftedText(8240), liftedText(124_300)]).toEqual(["8,240 kg", "124 tonnes"]);
    expect([liftedLike(11_000), liftedLike(124_300)]).toEqual(["", "about 21 elephants"]);
  });
});

describe("the reminders", () => {
  const today = "2026-12-28";
  const streak = (days: number) => Array.from({ length: days }, (_, i) => met(datePlus(today, i - days)));

  test("in the evening, only while the day doesn't count", () => {
    expect(eveningMessage(dataOf({}), today)).toMatchObject({ title: "How was today?" });
    const going = eveningMessage(dataOf({ days: streak(8) }), today)!;
    expect(going.title).toBe("Your 8-day streak");
    expect(going.body).toContain("makes it 9");
    expect(going.body).toContain("1 rest day");
    expect(eveningMessage(dataOf({ days: streak(3) }), today)!.body).not.toContain("rest day");
    expect(eveningMessage(dataOf({ days: [met(today)] }), today)).toBeNull();
    expect(eveningMessage(dataOf({ runs: [run(today)] }), today)).toBeNull();
  });

  test("on a day to train, until something of it is started", () => {
    // A Monday.
    const settings = { ...defaultSettings, trainDays: [1] };
    expect(trainingMessage(dataOf({}), today)).toBeNull();
    expect(trainingMessage(dataOf({ settings }), "2026-12-29")).toBeNull();
    expect(trainingMessage(dataOf({ settings }), today)!.body).toBe("A workout or a run, as you like.");
    expect(trainingMessage(dataOf({ settings, routines: [routine("Push")] }), today)!.body).toBe("Next: Push.");
    expect(trainingMessage(dataOf({ settings, workouts: [workout(today, 60, "Squat", false)] }), today)).toBeNull();
    expect(trainingMessage(dataOf({ settings, runs: [run(today)] }), today)).toBeNull();
  });

  test("on Monday, of a week with something in it", () => {
    const data = dataOf({ workouts: [workout("2026-12-23")] });
    expect(weekMessage(data, today)).toMatchObject({
      title: "Your week in Fitness",
      url: "/fitness/stats?p=week%3A2026-12-21",
    });
    expect(weekMessage(data, "2026-12-29")).toBeNull();
    expect(weekMessage(dataOf({ workouts: [workout("2026-12-01")] }), today)).toBeNull();
  });

  test("nothing of the body weight or the supplements is in any of them, nor in a recap", () => {
    const days = streak(9).map((day) => ({ ...day, weightKg: 81.7, taken: ["s"] }));
    const data = dataOf({
      days: [...days, { ...emptyDay(today), weightKg: 81.7 }],
      healthConsent: true,
      supplements: [{ id: "s", name: "Creatine", createdAt: "2026-01-01T10:00:00Z" }],
      goals: { ...defaultGoals, weightKg: 77.3 },
      settings: { ...defaultSettings, trainDays: [1] },
    });
    const told = [eveningMessage(data, today), trainingMessage(data, today), weekMessage(data, today)];
    expect(told.every(Boolean)).toBe(true);
    expect(JSON.stringify(told)).not.toMatch(/81\.7|77\.3|creatine|supplement|weigh/i);
  });
});
