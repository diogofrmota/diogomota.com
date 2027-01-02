import { describe, expect, test } from "vitest";
import {
  countdown,
  dayGoals,
  dayScore,
  daysUntil,
  goalPaceOf,
  goalsToCount,
  goalsToKeep,
  liftGoalProgress,
  paceGap,
  paceGapText,
  plannedRaces,
  raceForecast,
  raceResults,
  runGoalPaceOf,
  scoreDays,
  shareOf,
  streakOf,
  weekGoals,
  weekOf,
  weekStreak,
  weightProgress,
  withoutHealthCards,
} from "@/lib/fitness-goals";
import { datePlus } from "@/lib/calendar";
import {
  defaultGoals,
  defaultSettings,
  emptyDay,
  type Day,
  type EarlierGoals,
  type ExerciseKind,
  type LiftGoal,
  type Race,
  type Run,
  type Supplement,
  type HideableCard,
  type Workout,
  type WorkoutSet,
} from "@/lib/fitness-types";

const streakIn = (data: Parameters<typeof scoreDays>[0], today: string) => streakOf(scoreDays(data, today), today);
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
const data = (days: Day[], shown: HideableCard[], supplements: Supplement[] = [], healthConsent = true) => ({
  days,
  goals: defaultGoals,
  earlierGoals: [] as EarlierGoals[],
  supplements,
  healthConsent,
  workouts: [] as Workout[],
  runs: [] as Run[],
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
  const all: HideableCard[] = ["training", "steps", "water", "weight", "supplements"];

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

  test("how many more of its goals make it count: up to half of them, none once it does", () => {
    const more = (fields: Partial<Day>, shown = all, workouts: Workout[] = []) => {
      const taken = [supplement("a", at("2026-12-01").createdAt)];
      const kept = { ...data([day("2026-12-10", fields)], shown, taken), workouts };
      return goalsToCount(dayScore(kept, "2026-12-10"));
    };
    expect([more({}), more({ waterMl: 2000 }), more({ waterMl: 2000, taken: ["a"] })]).toEqual([2, 1, 0]);
    expect([more({}, ["steps", "water", "weight"]), more({}, ["steps"]), more({}, [])]).toEqual([2, 1, 0]);
    expect(more({}, all, [workout("2026-12-10")])).toBe(0);
  });

  test("a supplement counts from the Lisbon day it was added, and before it only when taken", () => {
    // 00:30 on 2 July in Lisbon, still the 1st in UTC.
    const added = [supplement("a", "2026-07-01T23:30:00.000Z")];
    const goals = (date: string, days: Day[] = []) => dayGoals(data(days, ["supplements"], added), date);
    expect(goals("2026-07-01")).toEqual([]);
    expect(goals("2026-07-02")).toMatchObject([{ value: 0, goal: 1 }]);
    expect(goals("2026-06-30", [day("2026-06-30", { taken: ["a"] })])).toMatchObject([{ value: 1, goal: 1 }]);
  });

  test("removing a supplement takes nothing from the days it was taken on", () => {
    const [a, b] = [supplement("a", "2026-07-01T10:00:00.000Z"), supplement("b", "2026-07-01T10:00:00.000Z")];
    const taken = (ids: string[], left: Supplement[]) =>
      dayGoals(data([day("2026-07-02", { taken: ids })], ["supplements"], left), "2026-07-02");
    expect(taken(["a"], [a, b])).toMatchObject([{ value: 1, goal: 2 }]);
    // Taken that day: as it was. Not taken: no longer asked for.
    expect(taken(["a"], [b])).toMatchObject([{ value: 1, goal: 2 }]);
    expect(taken(["a"], [a])).toMatchObject([{ value: 1, goal: 1 }]);
    expect(taken(["a"], [])).toMatchObject([{ value: 1, goal: 1, done: true }]);
    expect(taken([], [])).toEqual([]);
  });
});

describe("the days in a row", () => {
  const met = (date: string) => day(date, { waterMl: 2000 });
  const streak = (dates: string[], today: string) => streakIn(data(dates.map(met), ["water"]), today);
  /** `count` days that count, from one on. */
  const from = (date: string, count: number) => Array.from({ length: count }, (_, i) => datePlus(date, i));

  test("today adds to them, and doesn't end them until it is over", () => {
    expect(streak([], "2026-12-10")).toMatchObject({ current: 0, best: 0, today: false });
    expect(streak(["2026-12-10"], "2026-12-10")).toMatchObject({ current: 1, best: 1, today: true });
    expect(streak(["2026-12-08", "2026-12-09"], "2026-12-10")).toMatchObject({ current: 2, best: 2, today: false });
    expect(streak(["2026-12-08", "2026-12-09"], "2026-12-11")).toMatchObject({ current: 0, best: 2, today: false });
  });

  test("every 7 earn a rest day, up to 2", () => {
    expect(streak([], "2026-12-10")).toMatchObject({ rests: 0, toRest: 7 });
    expect(streak(from("2026-12-01", 6), "2026-12-06")).toMatchObject({ current: 6, rests: 0, toRest: 1 });
    expect(streak(from("2026-12-01", 7), "2026-12-07")).toMatchObject({ current: 7, rests: 1, toRest: 7 });
    expect(streak(from("2026-12-01", 16), "2026-12-16")).toMatchObject({ current: 16, rests: 2, toRest: null });
    expect(streak(from("2026-12-01", 28), "2026-12-28")).toMatchObject({ current: 28, rests: 2, toRest: null });
    // The day that earns one says so, that day only; with both kept, there is nothing to earn.
    const earned = (days: number, today: string) => streak(from("2026-12-01", days), today).earned;
    expect([earned(6, "2026-12-06"), earned(7, "2026-12-07"), earned(7, "2026-12-08")]).toEqual([false, true, false]);
    expect([earned(14, "2026-12-14"), earned(21, "2026-12-21")]).toEqual([true, false]);
  });

  test("a day missed uses one, and isn't one of the days in a row", () => {
    const week = from("2026-12-01", 7);
    // The 8th is still going, then missed.
    expect(streak(week, "2026-12-08")).toMatchObject({ current: 7, rests: 1, today: false, rested: new Set() });
    expect(streak(week, "2026-12-09")).toEqual({
      current: 7,
      best: 7,
      today: false,
      earned: false,
      rests: 0,
      toRest: 7,
      rested: new Set(["2026-12-08"]),
    });
    expect(streak([...week, "2026-12-09"], "2026-12-09")).toMatchObject({
      current: 8,
      today: true,
      rests: 0,
      toRest: 6,
    });
    // Logged late, the day counts and the rest day is back.
    expect(streak([...week, "2026-12-08", "2026-12-09"], "2026-12-09")).toMatchObject({
      current: 9,
      rests: 1,
      rested: new Set(),
    });
  });

  test("with more days missed than rest days, they start again, without any", () => {
    const week = from("2026-12-01", 7);
    expect(streak(week, "2026-12-10")).toMatchObject({ current: 0, best: 7, rests: 0, toRest: 7, rested: new Set() });
    expect(streak([...week, "2026-12-10"], "2026-12-10")).toMatchObject({ current: 1, best: 7, rests: 0, toRest: 6 });
    // Two in a row with both, and one used for each of two gaps.
    const two = from("2026-12-01", 14);
    expect(streak(two, "2026-12-17")).toMatchObject({ current: 14, rests: 0, toRest: 7 });
    expect(streak(two, "2026-12-18").current).toBe(0);
    expect(streak([...two, "2026-12-16", "2026-12-18"], "2026-12-18")).toMatchObject({
      current: 16,
      rests: 0,
      rested: new Set(["2026-12-15", "2026-12-17"]),
    });
  });

  test("a workout or a run makes a day count, whatever its goals", () => {
    const kept = {
      ...data([met("2026-12-08")], ["water"]),
      workouts: [
        workout("2026-12-10"),
        workout("2026-12-09", "Squat", [{ weightKg: 60, reps: 5, done: false }]),
        workout("2026-12-07"),
        workout("2026-12-12"),
      ],
      runs: [run("2026-12-09", 5000, 1500)],
    };
    expect(streakIn(kept, "2026-12-10")).toMatchObject({ current: 4, today: true });
    expect(dayScore(kept, "2026-12-10")).toMatchObject({ trained: true, counts: true, perfect: false, share: 0 });
    expect(dayScore(kept, "2026-12-08")).toMatchObject({ trained: false, counts: true, perfect: true });
    // Only planned, nothing of it done.
    expect(dayScore({ ...kept, runs: [] }, "2026-12-09")).toMatchObject({ trained: false, counts: false });
    // With every card hidden, training is what is left to count.
    expect(dayScore({ ...data([], []), workouts: kept.workouts }, "2026-12-10").counts).toBe(true);
  });

  test("a gap starts them again, the best is kept, and they go over months, years and the clocks changing", () => {
    expect(streak(["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-05"], "2026-12-05")).toMatchObject({
      current: 1,
      best: 3,
      today: true,
    });
    expect(streak(["2026-12-30", "2026-12-31", "2027-01-01"], "2027-01-01").current).toBe(3);
    expect(streak(["2026-10-24", "2026-10-25", "2026-10-26"], "2026-10-26").current).toBe(3);
  });

  test("a day needs half its goals, and one still to come counts for nothing", () => {
    const half = data([day("2026-12-10", { waterMl: 2000 })], ["water", "steps"]);
    expect(streakIn(half, "2026-12-10").current).toBe(1);
    const third = data([day("2026-12-10", { waterMl: 2000 })], ["water", "steps", "weight"]);
    expect(streakIn(third, "2026-12-10").current).toBe(0);
    expect(streak(["2026-12-10", "2026-12-11"], "2026-12-10")).toMatchObject({ current: 1, best: 1, today: true });
  });
});

describe("goals changed", () => {
  const today = "2026-12-27";
  const all: HideableCard[] = ["training", "steps", "water", "weight", "supplements"];
  const days = Array.from({ length: 40 }, (_, i) => day(datePlus(today, i - 39), { steps: 8000 }));
  const before = {
    ...data(days, all, [], false),
    goals: { ...defaultGoals, steps: 8000 },
  };
  type Data = typeof before;
  /** The data after a change made on a day, with what the days before were measured by. */
  const changed = (was: Data, fields: Partial<Data>, on = today): Data => {
    const after = { ...was, ...fields };
    const kept = goalsToKeep(was, after, { today: on, since: was.days[0]?.date ?? null });
    return kept ? { ...after, earlierGoals: [...after.earlierGoals, kept] } : after;
  };

  test("a harder goal counts from today: the days before stay as they were", () => {
    expect(streakIn(before, today)).toMatchObject({ current: 40, best: 40 });
    const harder = changed(before, { goals: { ...before.goals, steps: 12_000 } });
    expect(harder.earlierGoals).toEqual([
      { until: "2026-12-26", steps: 8000, waterMl: 2000, workoutsWeek: 3, cards: ["steps", "water"] },
    ]);
    // Today's 8,000 are no longer enough; yesterday's were.
    expect(streakIn(harder, today)).toMatchObject({ current: 39, best: 39, today: false });
    expect(dayGoals(harder, today)[0]).toMatchObject({ goal: 12_000, done: false });
    expect(dayGoals(harder, "2026-12-26")[0]).toMatchObject({ goal: 8000, done: true });
  });

  test("nor does one more card, or allowing body weight, undo them", () => {
    const allowed = changed(before, { healthConsent: true });
    expect(dayGoals(allowed, today).map((g) => g.id)).toEqual(["steps", "water", "weight"]);
    expect(dayGoals(allowed, "2026-12-26").map((g) => g.id)).toEqual(["steps", "water"]);
    expect(streakIn(allowed, today)).toMatchObject({ current: 39, best: 39 });
    const settings = { ...before.settings, hiddenCards: ["water" as const] };
    const hidden = changed(before, { settings });
    expect(dayGoals(hidden, "2026-12-26").map((g) => g.id)).toEqual(["steps", "water"]);
    expect(dayGoals(hidden, today).map((g) => g.id)).toEqual(["steps"]);
  });

  test("each day is measured by what it was then, and by the last change of a day before it", () => {
    const first = changed(before, { goals: { ...before.goals, steps: 9000 } }, "2026-12-10");
    const again = changed(first, { goals: { ...before.goals, steps: 9500 } }, "2026-12-10");
    const last = changed(again, { goals: { ...before.goals, steps: 5000 } }, "2026-12-20");
    expect(last.earlierGoals.map(({ until, steps }) => [until, steps])).toEqual([
      ["2026-12-09", 8000],
      ["2026-12-19", 9500],
    ]);
    const goalOn = (date: string) => dayGoals(last, date)[0].goal;
    expect(["2026-11-20", "2026-12-09", "2026-12-10", "2026-12-19", "2026-12-20", today].map(goalOn)).toEqual([
      8000, 8000, 9500, 9500, 5000, 5000,
    ]);
  });

  test("nothing to keep when nothing they are measured by changed, or nothing was done before", () => {
    expect(changed(before, { goals: { ...before.goals, runWeekM: 20_000, weightKg: 75 } }).earlierGoals).toEqual([]);
    expect(changed(before, { settings: { ...before.settings, restSeconds: 60 } }).earlierGoals).toEqual([]);
    expect(changed(before, { settings: { ...before.settings, hiddenCards: ["training"] } }).earlierGoals).toEqual([]);
    const harder = { goals: { ...before.goals, steps: 12_000 } };
    expect(changed({ ...before, days: [] }, harder).earlierGoals).toEqual([]);
    expect(changed({ ...before, days: [day(today, { steps: 1 })] }, harder).earlierGoals).toEqual([]);
  });

  test("a week is measured by the goal it ended with, and a harder one keeps the weeks in a row", () => {
    const workouts = ["2026-12-07", "2026-12-14", "2026-12-21"].flatMap((monday) => [
      workout(monday),
      workout(datePlus(monday, 2)),
    ]);
    const twice = { ...before, workouts, goals: { ...before.goals, workoutsWeek: 2 } };
    expect(weekStreak(twice, today)).toBe(3);
    const harder = changed(twice, { goals: { ...twice.goals, workoutsWeek: 4 } });
    expect(weekStreak(harder, today)).toBe(2);
    expect(weekGoals(harder, today).workoutsGoal).toBe(4);
    expect(weekGoals(harder, "2026-12-14").workoutsGoal).toBe(2);
  });

  test("no longer allowed, body weight and supplements count for no day", () => {
    const allowed = { ...before, healthConsent: true };
    const kept = changed(allowed, { goals: { ...before.goals, steps: 12_000 } }).earlierGoals;
    expect(kept[0].cards).toEqual(["steps", "water", "supplements", "weight"]);
    expect(withoutHealthCards(kept)[0].cards).toEqual(["steps", "water"]);
    const goals = dayGoals({ ...allowed, healthConsent: false, earlierGoals: kept }, "2026-12-20");
    expect(goals.map((g) => g.id)).toEqual(["steps", "water"]);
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
        ...data([], []),
        workouts: [workout("2026-12-20"), workout("2026-12-21"), planned],
        runs: [run("2026-12-20", 9000, 3000), run("2026-12-22", 5000, 1500), run("2026-12-27", 7000, 2400)],
        goals: { ...defaultGoals, runWeekM: 20_000 },
      },
      "2026-12-24",
    );
    expect(week).toEqual({ workouts: 1, workoutsGoal: 3, runs: 2, distanceM: 12_000, distanceGoalM: 20_000 });
  });

  test("the weeks in a row: this one only adds to them", () => {
    const goals = { ...data([], []), goals: { ...defaultGoals, workoutsWeek: 2 } };
    const before = ["2026-12-07", "2026-12-13", "2026-12-14", "2026-12-20"].map((date) => workout(date));
    expect(weekStreak({ ...goals, workouts: before }, "2026-12-21")).toBe(2);
    const now = [...before, workout("2026-12-21"), workout("2026-12-21")];
    expect(weekStreak({ ...goals, workouts: now }, "2026-12-21")).toBe(3);
    expect(weekStreak({ ...goals, workouts: before }, "2026-12-28")).toBe(0);
    expect(weekStreak({ ...goals, workouts: [] }, "2026-12-21")).toBe(0);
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
