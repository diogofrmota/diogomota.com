import { describe, expect, test } from "vitest";
import {
  countdown,
  dayGoals,
  dayScore,
  daysUntil,
  goalPaceOf,
  liftGoalProgress,
  paceGap,
  paceGapText,
  plannedRaces,
  raceForecast,
  raceResults,
  runGoalPaceOf,
  shareOf,
  streakOf,
  weekGoals,
  weekOf,
  weekStreak,
  weightProgress,
} from "@/lib/fitness-goals";
import {
  defaultGoals,
  defaultSettings,
  emptyDay,
  type Day,
  type ExerciseKind,
  type LiftGoal,
  type Race,
  type Run,
  type Supplement,
  type TodayCard,
  type Workout,
  type WorkoutSet,
} from "@/lib/fitness-types";

const at = (date: string) => ({ createdAt: `${date}T09:00:00.000Z`, updatedAt: `${date}T09:00:00.000Z` });
const day = (date: string, fields: Partial<Day> = {}): Day => ({ ...emptyDay(date), ...fields });
const supplement = (id: string, createdAt: string): Supplement => ({ id, name: id, createdAt });
const done = (weightKg: number | null, reps: number | null, seconds?: number): WorkoutSet => ({
  weightKg,
  reps,
  ...(seconds ? { seconds } : {}),
  done: true,
});

let made = 0;
const workout = (date: string, name = "Squat", sets = [done(60, 5)], kind?: ExerciseKind): Workout => ({
  id: `w${++made}`,
  date,
  name: "Gym",
  routineId: null,
  exercises: [{ id: `e${made}`, name, sets, ...(kind ? { kind } : {}) }],
  notes: "",
  ...at(date),
});
const run = (date: string, distanceM: number, durationS: number, fields: Partial<Run> = {}): Run => ({
  id: `r${++made}`,
  date,
  distanceM,
  durationS,
  notes: "",
  kind: "training",
  name: "",
  goalPaceS: null,
  raceId: null,
  ...at(date),
  ...fields,
});
const race = (id: string, date: string, fields: Partial<Race> = {}): Race => ({
  id,
  date,
  name: id,
  kind: "official",
  distanceM: 10_000,
  goalS: 3000,
  notes: "",
  ...at("2026-12-01"),
  ...fields,
});

/** The day's data: only the cards named are shown. */
const data = (days: Day[], shown: TodayCard[], supplements: Supplement[] = [], healthConsent = true) => ({
  days,
  goals: defaultGoals,
  supplements,
  healthConsent,
  settings: {
    ...defaultSettings,
    hiddenCards: (["training", "steps", "water", "weight", "supplements"] as const).filter((c) => !shown.includes(c)),
  },
});

test("a share is from 0 to 1, and 0 without a goal", () => {
  expect(shareOf(5, 10)).toBe(0.5);
  expect(shareOf(15, 10)).toBe(1);
  expect(shareOf(-5, 10)).toBe(0);
  expect(shareOf(5, 0)).toBe(0);
});

describe("the day", () => {
  const all: TodayCard[] = ["training", "steps", "water", "weight", "supplements"];

  test("its goals in order, met or how far along", () => {
    const today = day("2026-12-10", { steps: 5000, waterMl: 2000, weightKg: 80, taken: ["a"] });
    const kept = data([today], all, [
      supplement("a", at("2026-12-01").createdAt),
      supplement("b", at("2026-12-01").createdAt),
    ]);
    expect(dayGoals(kept, "2026-12-10").map((g) => [g.id, g.value, g.goal, g.share, g.done])).toEqual([
      ["steps", 5000, 10_000, 0.5, false],
      ["water", 2000, 2000, 1, true],
      ["supplements", 1, 2, 0.5, false],
      ["weight", 1, 1, 1, true],
    ]);
    expect(dayScore(kept, "2026-12-10")).toMatchObject({
      done: 2,
      total: 4,
      share: 0.75,
      counts: true,
      perfect: false,
    });
  });

  test("nothing of health data without the consent, nor of a hidden card, nor supplements without any", () => {
    const some = [supplement("a", at("2026-12-01").createdAt)];
    expect(dayGoals(data([], all, some, false), "2026-12-10").map((g) => g.id)).toEqual(["steps", "water"]);
    expect(dayGoals(data([], ["water"], some), "2026-12-10").map((g) => g.id)).toEqual(["water"]);
    expect(dayGoals(data([], ["supplements"]), "2026-12-10")).toEqual([]);
    // With every card hidden there is nothing to have met.
    expect(dayScore(data([], []), "2026-12-10")).toMatchObject({ share: 0, counts: false, perfect: false });
  });

  test("a supplement counts from the Lisbon day it was added, and before it only when taken", () => {
    // 00:30 on 2 July in Lisbon, still the 1st in UTC.
    const added = [supplement("a", "2026-07-01T23:30:00.000Z")];
    const goals = (date: string, days: Day[] = []) => dayGoals(data(days, ["supplements"], added), date);
    expect(goals("2026-07-01")).toEqual([]);
    expect(goals("2026-07-02")).toMatchObject([{ value: 0, goal: 1 }]);
    expect(goals("2026-06-30", [day("2026-06-30", { taken: ["a"] })])).toMatchObject([{ value: 1, goal: 1 }]);
    // One removed since is no goal, though the day still names it.
    expect(goals("2026-07-02", [day("2026-07-02", { taken: ["gone"] })])).toMatchObject([{ value: 0, goal: 1 }]);
  });
});

describe("the days in a row", () => {
  const met = (date: string) => day(date, { waterMl: 2000 });
  const streak = (dates: string[], today: string) => streakOf(data(dates.map(met), ["water"]), today);

  test("today adds to them, and doesn't end them until it is over", () => {
    expect(streak([], "2026-12-10")).toEqual({ current: 0, best: 0, today: false });
    expect(streak(["2026-12-10"], "2026-12-10")).toEqual({ current: 1, best: 1, today: true });
    expect(streak(["2026-12-08", "2026-12-09"], "2026-12-10")).toEqual({ current: 2, best: 2, today: false });
    expect(streak(["2026-12-08", "2026-12-09"], "2026-12-11")).toEqual({ current: 0, best: 2, today: false });
  });

  test("a gap starts them again, the best is kept, and they go over months, years and the clocks changing", () => {
    expect(streak(["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-05"], "2026-12-05")).toEqual({
      current: 1,
      best: 3,
      today: true,
    });
    expect(streak(["2026-12-30", "2026-12-31", "2027-01-01"], "2027-01-01").current).toBe(3);
    expect(streak(["2026-10-24", "2026-10-25", "2026-10-26"], "2026-10-26").current).toBe(3);
  });

  test("a day needs half its goals, and one still to come counts for nothing", () => {
    const half = data([day("2026-12-10", { waterMl: 2000 })], ["water", "steps"]);
    expect(streakOf(half, "2026-12-10").current).toBe(1);
    const third = data([day("2026-12-10", { waterMl: 2000 })], ["water", "steps", "weight"]);
    expect(streakOf(third, "2026-12-10").current).toBe(0);
    expect(streak(["2026-12-10", "2026-12-11"], "2026-12-10")).toEqual({ current: 1, best: 1, today: true });
  });
});

describe("the week", () => {
  test("is Monday to Sunday", () => {
    expect(weekOf("2026-12-27")).toEqual([
      "2026-12-21",
      "2026-12-22",
      "2026-12-23",
      "2026-12-24",
      "2026-12-25",
      "2026-12-26",
      "2026-12-27",
    ]);
    expect(weekOf("2026-12-28")[0]).toBe("2026-12-28");
  });

  test("counts the workouts something was done in, and the runs", () => {
    const planned = workout("2026-12-23", "Squat", [{ weightKg: 60, reps: 5, done: false }]);
    const week = weekGoals(
      {
        workouts: [workout("2026-12-20"), workout("2026-12-21"), planned],
        runs: [run("2026-12-20", 9000, 3000), run("2026-12-22", 5000, 1500), run("2026-12-27", 7000, 2400)],
        goals: { ...defaultGoals, runWeekM: 20_000 },
      },
      "2026-12-24",
    );
    expect(week).toEqual({ workouts: 1, workoutsGoal: 3, runs: 2, distanceM: 12_000, distanceGoalM: 20_000 });
  });

  test("the weeks in a row: this one only adds to them", () => {
    const goals = { ...defaultGoals, workoutsWeek: 2 };
    const before = ["2026-12-07", "2026-12-13", "2026-12-14", "2026-12-20"].map((date) => workout(date));
    expect(weekStreak({ workouts: before, goals }, "2026-12-21")).toBe(2);
    const now = [...before, workout("2026-12-21"), workout("2026-12-21")];
    expect(weekStreak({ workouts: now, goals }, "2026-12-21")).toBe(3);
    expect(weekStreak({ workouts: before, goals }, "2026-12-28")).toBe(0);
    expect(weekStreak({ workouts: [], goals }, "2026-12-21")).toBe(0);
  });
});

describe("the goal weight", () => {
  const progress = (goalKg: number | null, startKg: number | null, ...weights: number[]) =>
    weightProgress(
      weights.map((weightKg, i) => day(`2026-12-0${i + 1}`, { weightKg })),
      { ...defaultGoals, weightKg: goalKg, weightStartKg: startKg },
    );

  test("down and up, from what it was when the goal was set", () => {
    expect(progress(75, 80, 80, 78)).toEqual({
      goalKg: 75,
      startKg: 80,
      latestKg: 78,
      leftKg: 3,
      share: 0.4,
      reached: false,
    });
    expect(progress(80, 70, 75)).toMatchObject({ leftKg: 5, share: 0.5, reached: false });
    expect(progress(75, 80, 74.8)).toMatchObject({ leftKg: 0, share: 1, reached: true });
    expect(progress(80, 70, 81)).toMatchObject({ leftKg: 0, share: 1, reached: true });
    // The other way is no way along, and a long decimal isn't left over.
    expect(progress(75, 80, 82)).toMatchObject({ leftKg: 7, share: 0, reached: false });
    expect(progress(70.1, 80, 78.4)?.leftKg).toBe(8.3);
  });

  test("without a start, it starts from the last weigh-in; to stay the same, it is met there", () => {
    expect(progress(75, null, 80)).toMatchObject({ startKg: 80, share: 0, reached: false });
    expect(progress(80, 80, 80)).toMatchObject({ share: 1, reached: true });
    expect(progress(80, 80, 81)).toMatchObject({ share: 0, leftKg: 1, reached: false });
  });

  test("nothing without a goal or a weigh-in, and the last weigh-in is found past days without one", () => {
    expect(progress(null, null, 80)).toBeNull();
    expect(progress(75, 80)).toBeNull();
    const days = [day("2026-12-01", { weightKg: 79 }), day("2026-12-02", { waterMl: 500 })];
    expect(weightProgress(days, { ...defaultGoals, weightKg: 75, weightStartKg: 80 })?.latestKg).toBe(79);
  });
});

describe("a lift's goal", () => {
  const goal = (fields: Partial<LiftGoal>): LiftGoal => ({
    id: "g",
    exercise: "Squat",
    measure: "weight",
    target: 100,
    reps: 1,
    byDate: null,
    ...at("2026-12-01"),
    ...fields,
  });

  test("a weight counts for at least its reps, matched by name, done sets only", () => {
    const workouts = [
      workout("2026-12-08", "SQUAT", [done(90, 5), done(110, 2), { weightKg: 120, reps: 5, done: false }]),
      workout("2026-12-01", "Bench press", [done(130, 5)]),
    ];
    expect(liftGoalProgress(goal({ reps: 5 }), workouts)).toEqual({ best: 90, share: 0.9, reachedOn: null });
    expect(liftGoalProgress(goal({}), workouts)).toEqual({ best: 110, share: 1, reachedOn: "2026-12-08" });
    expect(liftGoalProgress(goal({ reps: 8 }), workouts)).toEqual({ best: null, share: 0, reachedOn: null });
  });

  test("is reached the first day it was, whatever the order", () => {
    const workouts = ["2026-12-15", "2026-12-01", "2026-12-08"].map((date) => workout(date, "Squat", [done(100, 1)]));
    expect(liftGoalProgress(goal({}), workouts).reachedOn).toBe("2026-12-01");
  });

  test("reps, and time, each from sets counted that way", () => {
    const pullUps = goal({ exercise: "Pull-up", measure: "reps", target: 12 });
    expect(liftGoalProgress(pullUps, [workout("2026-12-01", "Pull-up", [done(null, 9)], "bodyweight")])).toEqual({
      best: 9,
      share: 0.75,
      reachedOn: null,
    });
    const plank = goal({ exercise: "Plank", measure: "seconds", target: 120 });
    expect(liftGoalProgress(plank, [workout("2026-12-01", "Plank", [done(null, null, 120)], "time")])).toEqual({
      best: 120,
      share: 1,
      reachedOn: "2026-12-01",
    });
    // Counted in reps since, a set can still have the time it had before.
    const changed = [workout("2026-12-01", "Plank", [done(null, 10, 300)], "bodyweight")];
    expect(liftGoalProgress(plank, changed).best).toBeNull();
    expect(liftGoalProgress(goal({ exercise: "Plank", measure: "reps", target: 20 }), changed).best).toBe(10);
  });
});

describe("races and pace", () => {
  test("the days to one, in words", () => {
    expect(daysUntil("2027-01-01", "2026-12-24")).toBe(8);
    // Over the clocks changing.
    expect(daysUntil("2027-03-29", "2027-03-27")).toBe(2);
    expect(
      ["2026-12-24", "2026-12-25", "2026-12-23", "2027-01-01", "2026-12-20"].map((date) =>
        countdown(date, "2026-12-24"),
      ),
    ).toEqual(["Today", "Tomorrow", "Yesterday", "In 8 days", "4 days ago"]);
  });

  test("to come, the soonest first; past and not logged, the latest first; not those run", () => {
    const races = [
      race("march", "2027-03-14"),
      race("today", "2026-12-24"),
      race("old", "2026-11-01"),
      race("last", "2026-12-20"),
      race("ran", "2026-12-13"),
    ];
    const runs = [run("2026-12-13", 10_000, 2950, { raceId: "ran", kind: "official" }), run("2026-12-20", 5000, 1500)];
    const { coming, toLog } = plannedRaces({ races, runs }, "2026-12-24");
    expect(coming.map((r) => r.id)).toEqual(["today", "march"]);
    expect(toLog.map((r) => r.id)).toEqual(["last", "old"]);
    expect(raceResults(runs)).toEqual([runs[0]]);
  });

  test("the pace a goal time asks for, and as a run keeps it", () => {
    expect(goalPaceOf(race("a", "2027-01-01"))).toBe(300);
    expect(goalPaceOf(race("a", "2027-01-01", { goalS: null }))).toBeNull();
    // 1:45:00 for a half: 4:58.6 a km.
    expect(runGoalPaceOf({ distanceM: 21_097, goalS: 6300 })).toBe(299);
    expect(runGoalPaceOf({ distanceM: 10_000, goalS: null })).toBeNull();
    // A 100 m sprint and a day's walk are out of what a run's goal can be: none, rather than a run refused.
    expect(runGoalPaceOf({ distanceM: 100, goalS: 11 })).toBeNull();
    expect(runGoalPaceOf({ distanceM: 5000, goalS: 10_800 })).toBeNull();
  });

  test("how a run compared with its goal", () => {
    const gap = (durationS: number, goalPaceS: number | null) => paceGap({ distanceM: 5000, durationS, goalPaceS });
    expect(gap(1500, null)).toBeNull();
    expect(gap(1440, 300)).toBe(-12);
    expect(gap(1525, 300)).toBe(5);
    expect(gap(1502, 300)).toBe(0);
    expect([-12, 0, 65].map(paceGapText)).toEqual([
      "0:12 /km faster than your goal",
      "On your goal pace",
      "1:05 /km slower than your goal",
    ]);
  });

  test("what a race would take, from the best of the last 90 days' runs long enough to say", () => {
    const today = "2026-12-24";
    expect(raceForecast([], 10_000, today)).toBeNull();
    expect(raceForecast([run("2026-12-20", 10_000, 3000)], 10_000, today)).toBe(3000);
    expect(raceForecast([run("2026-12-20", 5000, 1500)], 10_000, today)).toBe(Math.round(1500 * 2 ** 1.06));
    expect(raceForecast([run("2026-12-20", 5000, 1500), run("2026-12-21", 10_000, 3000)], 10_000, today)).toBe(3000);
    // Too short, too long ago, or not yet.
    expect(raceForecast([run("2026-12-20", 2400, 600)], 10_000, today)).toBeNull();
    expect(raceForecast([run("2026-12-20", 900, 200)], 1000, today)).toBeNull();
    expect(raceForecast([run("2026-09-25", 10_000, 3000)], 10_000, today)).toBe(3000);
    expect(raceForecast([run("2026-09-24", 10_000, 3000)], 10_000, today)).toBeNull();
    expect(raceForecast([run("2026-12-25", 10_000, 3000)], 10_000, today)).toBeNull();
  });
});
