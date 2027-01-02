import { describe, expect, test } from "vitest";
import { datePlus } from "@/lib/calendar";
import { firstDay, scoreDays } from "@/lib/fitness-goals";
import {
  adherenceDays,
  adherenceSeries,
  calendarWeeks,
  chartRange,
  comparedLabel,
  comparedWith,
  countChange,
  dailySeries,
  goalOnChart,
  milestones,
  paceChange,
  percentChange,
  periodOf,
  periodStats,
  periodTitle,
  raceBests,
  rangeLabel,
  scoreLevel,
  shiftPeriod,
  weeklySeries,
  weightTrend,
  type MilestoneId,
} from "@/lib/fitness-stats";
import {
  defaultGoals,
  defaultSettings,
  emptyDay,
  type Day,
  type FitnessData,
  type LiftGoal,
  type Run,
  type Workout,
} from "@/lib/fitness-types";

const empty: FitnessData = {
  routines: [],
  workouts: [],
  runs: [],
  supplements: [],
  healthConsent: true,
  days: [],
  goals: { ...defaultGoals, steps: 10_000, waterMl: 2000 },
  earlierGoals: [],
  settings: defaultSettings,
  races: [],
  liftGoals: [],
  meals: [],
  maintenance: null,
};
const dataOf = (fields: Partial<FitnessData>): FitnessData => ({ ...empty, ...fields });
const day = (date: string, fields: Partial<Day> = {}): Day => ({ ...emptyDay(date), ...fields });
let made = 0;
const id = () => `id-${++made}`;
const workout = (date: string, weightKg: number | null = 100, reps = 10, done = true): Workout => ({
  id: id(),
  date,
  name: "Legs",
  routineId: null,
  notes: "",
  createdAt: `${date}T18:00:00Z`,
  updatedAt: `${date}T18:00:00Z`,
  exercises: [{ id: id(), name: "Squat", sets: [{ reps, weightKg, done }] }],
});
const run = (date: string, distanceM: number, durationS: number, fields: Partial<Run> = {}): Run => ({
  id: id(),
  date,
  distanceM,
  durationS,
  notes: "",
  kind: "training",
  name: "",
  goalPaceS: null,
  raceId: null,
  createdAt: `${date}T08:00:00Z`,
  updatedAt: `${date}T08:00:00Z`,
  ...fields,
});
const statsOf = (data: FitnessData, from: string, to: string, today: string) =>
  periodStats(data, scoreDays(data, today), { from, to }, today);

describe("periods", () => {
  test("weeks from Monday, across the New Year", () => {
    const week = periodOf("week", "2027-01-01");
    expect(week).toEqual({ kind: "week", from: "2026-12-28", to: "2027-01-03" });
    expect(periodTitle(week)).toBe("28 Dec 2026 – 3 Jan 2027");
    expect(shiftPeriod(week, 1)).toEqual({ kind: "week", from: "2027-01-04", to: "2027-01-10" });
    expect(shiftPeriod(week, -1)).toEqual({ kind: "week", from: "2026-12-21", to: "2026-12-27" });
    expect(periodTitle(shiftPeriod(week, -1))).toBe("21–27 Dec 2026");
    expect(periodOf("week", "2027-01-03")).toEqual(week);
  });

  test("months and years, their edges and leap days", () => {
    expect(periodOf("month", "2026-12-31")).toEqual({ kind: "month", from: "2026-12-01", to: "2026-12-31" });
    expect(shiftPeriod(periodOf("month", "2026-12-31"), 1).to).toBe("2027-01-31");
    expect(periodOf("month", "2028-02-10").to).toBe("2028-02-29");
    expect(periodOf("month", "2027-02-10").to).toBe("2027-02-28");
    expect(periodTitle(periodOf("month", "2027-02-10"))).toBe("February 2027");
    expect(shiftPeriod(periodOf("year", "2027-01-01"), -1)).toEqual({
      kind: "year",
      from: "2026-01-01",
      to: "2026-12-31",
    });
    expect(periodOf("all", "2027-01-05", "2026-11-02")).toEqual({ kind: "all", from: "2026-11-02", to: "2027-01-05" });
    expect(periodOf("all", "2027-01-05")).toEqual({ kind: "all", from: "2027-01-05", to: "2027-01-05" });
    expect(shiftPeriod(periodOf("all", "2027-01-05"), -1).to).toBe("2027-01-05");
  });

  test("the clocks changing doesn't move a day: 28 March and 31 October 2027", () => {
    expect(periodOf("week", "2027-03-28")).toEqual({ kind: "week", from: "2027-03-22", to: "2027-03-28" });
    expect(shiftPeriod(periodOf("week", "2027-03-28"), 1).from).toBe("2027-03-29");
    expect(periodOf("week", "2027-10-31")).toEqual({ kind: "week", from: "2027-10-25", to: "2027-10-31" });
    const march = dailySeries([day("2027-03-28", { steps: 5 })], periodOf("month", "2027-03-28"), (d) => d.steps);
    expect(march.bars).toHaveLength(31);
    expect(march.bars[27]).toEqual({ date: "2027-03-28", value: 5 });
  });

  test("compared with the period before, to the same point", () => {
    expect(comparedWith(periodOf("week", "2027-01-01"), "2027-01-01")).toEqual({
      from: "2026-12-21",
      to: "2026-12-25",
    });
    expect(comparedWith(periodOf("month", "2027-01-12"), "2027-01-12")).toEqual({
      from: "2026-12-01",
      to: "2026-12-12",
    });
    // A longer month than the one before: to its end.
    expect(comparedWith(periodOf("month", "2027-03-30"), "2027-03-30")?.to).toBe("2027-02-28");
    // Over, or on its last day: all of it.
    expect(comparedWith(periodOf("month", "2027-02-28"), "2027-02-28")?.to).toBe("2027-01-31");
    expect(comparedWith(periodOf("month", "2026-11-05"), "2027-01-12")).toEqual({
      from: "2026-10-01",
      to: "2026-10-31",
    });
    expect(comparedWith(periodOf("year", "2028-02-29"), "2028-02-29")).toEqual({
      from: "2027-01-01",
      to: "2027-02-28",
    });
    expect(comparedWith(periodOf("all", "2027-01-12"), "2027-01-12")).toBeNull();
    expect(comparedLabel(periodOf("month", "2027-01-12"), "2027-01-12")).toBe("last month");
    expect(comparedLabel(periodOf("month", "2026-11-12"), "2027-01-12")).toBe("the month before");
  });

  test("days in words", () => {
    expect(rangeLabel({ from: "2026-12-01", to: "2026-12-12" })).toBe("1–12 Dec");
    expect(rangeLabel({ from: "2026-11-30", to: "2026-12-06" }, true)).toBe("30 Nov – 6 Dec 2026");
    expect(rangeLabel({ from: "2026-12-01", to: "2026-12-01" })).toBe("1 Dec");
  });
});

describe("a period's numbers", () => {
  test("only what is in it, the means over the days logged", () => {
    const data = dataOf({
      workouts: [
        workout("2027-01-05"),
        workout("2027-01-04", 50, 10),
        workout("2027-01-04", 50, 10, false),
        workout("2026-12-31"),
      ],
      runs: [run("2027-01-06", 5000, 1500), run("2027-01-02", 10_000, 3300), run("2026-12-31", 5000, 1500)],
      days: [
        day("2026-12-31", { steps: 1, waterMl: 1, weightKg: 90 }),
        day("2027-01-01", { steps: 10_000, waterMl: 2000, weightKg: 80 }),
        day("2027-01-03", { steps: 5000 }),
        day("2027-01-06", { waterMl: 1000, weightKg: 78.8 }),
      ],
    });
    const stats = statsOf(data, "2027-01-01", "2027-01-31", "2027-01-07");
    expect(stats).toMatchObject({
      workouts: 2,
      volumeKg: 1500,
      sets: 2,
      runs: 2,
      distanceM: 15_000,
      durationS: 4800,
      paceS: 320,
      steps: 7500,
      stepsDays: 2,
      waterMl: 1500,
      waterDays: 2,
      weight: { from: 80, to: 78.8, changeKg: -1.2 },
      supplements: null,
    });
    // The 1st has all 3 of its goals, and 4 days a workout or a run; 6 days are over, today hasn't counted yet.
    expect([stats.counted, stats.days]).toEqual([5, 6]);
  });

  test("nothing in it is nothing, not 0", () => {
    const stats = statsOf(
      dataOf({ days: [day("2027-02-01", { weightKg: 80 })] }),
      "2027-01-01",
      "2027-01-31",
      "2027-02-02",
    );
    expect(stats).toMatchObject({ steps: null, waterMl: null, paceS: null, supplements: null, weight: null, days: 0 });
    expect(statsOf(empty, "2027-01-01", "2027-01-31", "2027-01-05")).toMatchObject({ days: 0, counted: 0 });
    expect(firstDay(empty)).toBeNull();
  });

  test("body weight only once it may be kept", () => {
    const days = [day("2027-01-01", { weightKg: 80 }), day("2027-01-02", { weightKg: 79 })];
    expect(statsOf(dataOf({ days, healthConsent: false }), "2027-01-01", "2027-01-31", "2027-01-05").weight).toBeNull();
  });

  test("changes, in words", () => {
    expect(percentChange(112, 100)).toEqual({ text: "+12% on", trend: "better" });
    expect(percentChange(90, 100)).toEqual({ text: "−10% on", trend: "less" });
    expect(percentChange(100.1, 100)?.trend).toBe("same");
    expect(percentChange(5, 0)).toBeNull();
    expect(percentChange(null, 5)).toBeNull();
    expect(countChange(3, 1)).toEqual({ text: "+2 on", trend: "better" });
    expect(countChange(3, 0)).toBeNull();
    expect(paceChange(322, 330)).toEqual({ text: "0:08 /km faster than", trend: "better" });
    expect(paceChange(null, 330)).toBeNull();
  });
});

describe("supplements", () => {
  const data = dataOf({
    supplements: [
      { id: "a", name: "Creatine", createdAt: "2027-01-02T09:00:00Z" },
      { id: "b", name: "Omega 3", createdAt: "2027-01-04T09:00:00Z" },
    ],
    days: [
      day("2027-01-02", { taken: ["a"] }),
      day("2027-01-04", { taken: ["a"] }),
      day("2027-01-05", { taken: ["b"] }),
    ],
  });
  test("due from the day each was added, the days not logged too; today's still to take aren't", () => {
    expect(adherenceDays(data, { from: "2027-01-01", to: "2027-01-31" }, "2027-01-05")).toEqual([
      { date: "2027-01-02", taken: 1, due: 1 },
      { date: "2027-01-03", taken: 0, due: 1 },
      { date: "2027-01-04", taken: 1, due: 2 },
      { date: "2027-01-05", taken: 1, due: 1 },
    ]);
    expect(statsOf(data, "2027-01-01", "2027-01-31", "2027-01-05").supplements).toBeCloseTo(3 / 5);
    const bars = adherenceSeries(data, { from: "2027-01-01", to: "2027-01-05" }, "2027-01-05").bars;
    expect(bars.map((bar) => bar.value)).toEqual([null, 100, 0, 50, 100]);
  });
  test("their card hidden on Today changes nothing; without consent there are none", () => {
    const hidden = { ...data, settings: { ...defaultSettings, hiddenCards: ["supplements" as const] } };
    expect(statsOf(hidden, "2027-01-01", "2027-01-31", "2027-01-05").supplements).toBeCloseTo(3 / 5);
    expect(
      adherenceDays({ ...data, healthConsent: false }, { from: "2027-01-01", to: "2027-01-05" }, "2027-01-05"),
    ).toEqual([]);
  });
});

describe("series", () => {
  test("a week or a month is charted by the week over 12 weeks; a year as it is", () => {
    expect(chartRange(periodOf("month", "2027-01-06"), "2027-01-06")).toEqual({ from: "2026-10-19", to: "2027-01-06" });
    expect(chartRange(periodOf("year", "2027-01-06"), "2027-01-06")).toEqual({ from: "2027-01-01", to: "2027-12-31" });
  });
  test("each day up to a month, then the mean of the days logged of each week, then month", () => {
    const days = [day("2027-01-04", { steps: 4000 }), day("2027-01-06", { steps: 6000 })];
    const steps = (d: Day) => d.steps;
    const year = dailySeries(days, { from: "2027-01-01", to: "2027-12-31" }, steps);
    expect([year.by, year.bars[0].date, year.bars[0].value, year.bars[1]]).toEqual([
      "week",
      "2026-12-28",
      null,
      { date: "2027-01-04", value: 5000 },
    ]);
    const all = dailySeries(days, { from: "2026-01-10", to: "2027-01-10" }, steps);
    expect(all.by).toBe("week");
    const longer = dailySeries(days, { from: "2025-11-10", to: "2027-01-10" }, steps);
    expect([longer.by, longer.bars.length, longer.bars.at(-1)]).toEqual([
      "month",
      15,
      { date: "2027-01-01", value: 5000 },
    ]);
  });
  test("totals a week, whole weeks at the New Year; over years, a month's average week", () => {
    const runs = [run("2026-12-30", 3000, 1000), run("2027-01-02", 4000, 1000)];
    const km = (r: Run) => r.distanceM / 1000;
    const year = weeklySeries(runs, { from: "2027-01-01", to: "2027-01-10" }, km);
    expect(year.bars).toEqual([
      { date: "2026-12-28", value: 7 },
      { date: "2027-01-04", value: 0 },
    ]);
    const long = weeklySeries([run("2027-02-02", 40_000, 9000)], { from: "2025-01-01", to: "2027-02-28" }, km);
    expect([long.by, long.bars.at(-1)]).toEqual(["month", { date: "2027-02-01", value: 10 }]);
  });
  test("a 7-day average of the weigh-ins", () => {
    const points = [
      { date: "2027-01-01", value: 80 },
      { date: "2027-01-07", value: 79 },
      { date: "2027-01-08", value: 78 },
      { date: "2027-02-01", value: 77 },
    ];
    expect(weightTrend(points).map((p) => p.value)).toEqual([80, 79.5, 78.5, 77]);
  });
  test("a goal on an exercise's chart", () => {
    const goal: LiftGoal = {
      id: "g",
      exercise: "Squat",
      measure: "weight",
      target: 90,
      reps: 5,
      byDate: null,
      createdAt: "",
      updatedAt: "",
    };
    expect(goalOnChart(goal, "weight")).toBe(90);
    expect(goalOnChart(goal, "oneRepMax")).toBe(105);
    expect(goalOnChart(goal, "reps")).toBeNull();
    expect(goalOnChart({ ...goal, measure: "reps", target: 12 }, "reps")).toBe(12);
  });
  test("the calendar's weeks, and how full a day is", () => {
    const weeks = calendarWeeks("2027-01-01");
    expect([weeks.length, weeks[0], weeks.at(-1)]).toEqual([53, "2025-12-29", "2026-12-28"]);
    const data = dataOf({
      days: [
        day("2027-01-01", { steps: 100 }),
        day("2027-01-02", { steps: 10_000, waterMl: 2000 }),
        day("2027-01-03", { steps: 10_000, waterMl: 2000, weightKg: 80 }),
      ],
    });
    const scores = scoreDays(data, "2027-01-03");
    expect(["2027-01-01", "2027-01-02", "2027-01-03", "2027-01-04"].map((d) => scoreLevel(scores.get(d)))).toEqual([
      1, 2, 3, 0,
    ]);
  });
  test("a day only trained on counts too, in its place in the calendar and in the period's days", () => {
    const data = dataOf({
      days: [day("2027-01-01", { steps: 10_000, waterMl: 2000 }), day("2027-01-04", { steps: 100 })],
      workouts: [workout("2027-01-03"), workout("2027-01-06"), workout("2027-01-02", 100, 10, false)],
      runs: [run("2027-01-02", 5000, 1500)],
    });
    const scores = scoreDays(data, "2027-01-05");
    expect([...scores.keys()]).toEqual(["2027-01-01", "2027-01-02", "2027-01-03", "2027-01-04"]);
    expect([...scores.values()].map(scoreLevel)).toEqual([2, 2, 2, 1]);
    expect(statsOf(data, "2027-01-01", "2027-01-31", "2027-01-05")).toMatchObject({ counted: 3, days: 4 });
    expect(statsOf(data, "2027-01-03", "2027-01-04", "2027-01-05")).toMatchObject({ counted: 1, days: 2 });
  });
});

describe("races and milestones", () => {
  const today = "2027-06-30";
  const of = (data: FitnessData, family: MilestoneId) =>
    milestones(data, scoreDays(data, today), today).find((f) => f.id === family)!;

  test("the best official and casual times of the usual distances", () => {
    const runs = [
      run("2027-03-01", 10_050, 3000, { kind: "official" }),
      run("2027-02-01", 10_000, 3000, { kind: "official" }),
      run("2027-02-02", 10_000, 2900, { kind: "casual" }),
      run("2027-02-03", 10_000, 2500),
      run("2027-02-04", 8000, 2000, { kind: "official" }),
    ];
    const bests = raceBests(runs);
    expect(bests.map((row) => [row.label, row.official?.date, row.casual?.date])).toEqual([
      ["10K", "2027-02-01", "2027-02-02"],
    ]);
  });

  test("nothing yet: every family, with its first step next", () => {
    const families = milestones(empty, new Map(), today);
    expect(families).toHaveLength(7);
    expect(families.every((family) => family.value === 0 && !family.reached.length && family.next)).toBe(true);
  });

  test("workouts, tonnes and km, on the day each step was reached", () => {
    const workouts = Array.from({ length: 11 }, (_, i) => workout(datePlus("2027-01-01", i))).reverse();
    const data = dataOf({
      workouts: [workout("2027-01-01", 100, 10, false), ...workouts],
      runs: [run("2027-01-09", 60_000, 9000), run("2027-01-02", 9990, 3000), run("2027-07-01", 90_000, 9000)],
    });
    expect(of(data, "workouts")).toEqual({
      id: "workouts",
      value: 11,
      reached: [
        { at: 1, date: "2027-01-01" },
        { at: 10, date: "2027-01-10" },
      ],
      next: 25,
    });
    // 1,000 kg each.
    expect(of(data, "lifted").reached).toEqual([
      { at: 1, date: "2027-01-01" },
      { at: 10, date: "2027-01-10" },
    ]);
    // Two steps in one run; one dated later isn't run yet.
    expect(of(data, "distance")).toMatchObject({
      value: 69.99,
      reached: [
        { at: 10, date: "2027-01-09" },
        { at: 50, date: "2027-01-09" },
      ],
      next: 100,
    });
  });

  test("a streak's steps on the day first got to, the longest run kept", () => {
    const good = (date: string) => day(date, { steps: 10_000, waterMl: 2000 });
    const days = [
      ...Array.from({ length: 4 }, (_, i) => good(datePlus("2027-03-26", i))),
      ...Array.from({ length: 7 }, (_, i) => good(datePlus("2027-04-10", i))),
    ];
    expect(of(dataOf({ days }), "streak")).toEqual({
      id: "streak",
      value: 7,
      reached: [
        { at: 3, date: "2027-03-28" },
        { at: 7, date: "2027-04-16" },
      ],
      next: 14,
    });
    // A rest day carries it over the 17th: the 14th day is the 24th.
    const rested = [...days, ...Array.from({ length: 7 }, (_, i) => good(datePlus("2027-04-18", i)))];
    expect(of(dataOf({ days: rested }), "streak")).toMatchObject({ value: 14, next: 30 });
    expect(of(dataOf({ days: rested }), "streak").reached.at(-1)).toEqual({ at: 14, date: "2027-04-24" });
  });

  test("lift goals reached, and the goal pace met in a race", () => {
    const goal = { id: "g", exercise: "squat", measure: "weight" as const, target: 100, reps: 5, byDate: null };
    const race = {
      id: "r",
      date: "2027-02-01",
      name: "10K",
      kind: "official" as const,
      distanceM: 10_000,
      goalS: 3000,
    };
    const stamps = { createdAt: "2027-01-01T00:00:00Z", updatedAt: "2027-01-01T00:00:00Z" };
    const data = dataOf({
      workouts: [workout("2027-02-05"), workout("2027-02-01"), workout("2027-01-01", 100, 4)],
      liftGoals: [
        { ...goal, ...stamps },
        { ...goal, ...stamps, id: "h", target: 200 },
      ],
      races: [{ ...race, notes: "", ...stamps }],
      runs: [
        run("2027-02-01", 10_000, 2990, { kind: "official", raceId: "r" }),
        run("2027-01-20", 5000, 1600, { kind: "casual", goalPaceS: 300 }),
        run("2027-01-10", 5000, 1400, { goalPaceS: 300 }),
      ],
    });
    expect(of(data, "lift-goals").reached).toEqual([{ at: 1, date: "2027-02-01" }]);
    expect(of(data, "races").value).toBe(2);
    expect(of(data, "race-goals").reached).toEqual([{ at: 1, date: "2027-02-01" }]);
  });

  test("ten years of days stay quick", () => {
    const days = Array.from({ length: 3650 }, (_, i) =>
      day(datePlus("2017-07-01", i), { steps: 10_000, waterMl: 2000 }),
    );
    const supplements = [{ id: "a", name: "Creatine", createdAt: "2017-07-01T00:00:00Z" }];
    const data = dataOf({ days, supplements });
    const start = performance.now();
    const scores = scoreDays(data, today);
    periodStats(data, scores, periodOf("all", today, firstDay(data)), today);
    milestones(data, scores, today);
    expect(performance.now() - start).toBeLessThan(500);
  });
});
