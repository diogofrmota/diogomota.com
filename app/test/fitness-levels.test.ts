import { describe, expect, test } from "vitest";
import { datePlus } from "@/lib/calendar";
import { scoreDays } from "@/lib/fitness-goals";
import { levelAt, levelOf, levelStart, pointsByDay } from "@/lib/fitness-levels";
import { momentsOf, together, type Moment } from "@/lib/fitness-moments";
import {
  defaultGoals,
  defaultSettings,
  emptyDay,
  type Day,
  type FitnessData,
  type Run,
  type Workout,
  type WorkoutSet,
} from "@/lib/fitness-types";

const empty: FitnessData = {
  routines: [],
  workouts: [],
  runs: [],
  supplements: [],
  healthConsent: false,
  days: [],
  goals: defaultGoals,
  earlierGoals: [],
  settings: defaultSettings,
  races: [],
  liftGoals: [],
  meals: [],
  maintenance: null,
};
const dataOf = (fields: Partial<FitnessData>): FitnessData => ({ ...empty, ...fields });
const at = (date: string, hour = "18") => ({
  createdAt: `${date}T${hour}:00:00Z`,
  updatedAt: `${date}T${hour}:00:00Z`,
});
const day = (date: string, fields: Partial<Day> = {}): Day => ({ ...emptyDay(date), ...fields });
const met = (date: string) => day(date, { steps: 10_000 });
const full = (date: string) => day(date, { steps: 10_000, waterMl: 2000 });
let made = 0;
const set = (weightKg: number, reps: number, done = true): WorkoutSet => ({ weightKg, reps, done });
const workout = (date: string, sets: Record<string, WorkoutSet[]> = { Squat: [set(60, 5)] }, hour = "18"): Workout => ({
  id: `w${++made}`,
  date,
  name: "Gym",
  routineId: null,
  notes: "",
  exercises: Object.entries(sets).map(([name, sets]) => ({ id: `e${++made}`, name, sets })),
  ...at(date, hour),
});
const run = (date: string, distanceM = 5000): Run => ({
  ...{ id: `r${++made}`, date, distanceM, durationS: 1500, notes: "", kind: "training", name: "" },
  ...{ goalPaceS: null, raceId: null, ...at(date) },
});
const pointsOf = (data: FitnessData, today = "2027-01-31") =>
  Object.fromEntries(pointsByDay(data, scoreDays(data, today)));

describe("levels", () => {
  test("each takes 100 points more than the one before, from its first point on", () => {
    expect([1, 2, 3, 4, 5, 10].map(levelStart)).toEqual([0, 100, 300, 600, 1000, 4500]);
    expect([0, 99, 100, 299, 300, 4499, 4500].map((total) => levelAt(total).level)).toEqual([1, 1, 2, 2, 3, 9, 10]);
    expect(levelAt(0)).toEqual({ level: 1, points: 0, into: 0, size: 100 });
    expect(levelAt(450)).toEqual({ level: 3, points: 450, into: 150, size: 300 });
  });

  test("points for each goal met, and for a day with a workout and one with a run, however many", () => {
    const data = dataOf({
      days: [met("2027-01-01"), full("2027-01-02"), day("2027-01-03", { steps: 100 })],
      workouts: [
        workout("2027-01-02"),
        workout("2027-01-04", { Bench: [set(40, 5)] }),
        workout("2027-01-04", { Row: [set(40, 5)] }),
        // Only planned.
        workout("2027-01-05", { Dips: [set(0, 5, false)] }),
      ],
      runs: [run("2027-01-04"), run("2027-01-04"), run("2027-01-06")],
    });
    expect(pointsOf(data)).toEqual({ "2027-01-01": 10, "2027-01-02": 70, "2027-01-04": 100, "2027-01-06": 50 });
    expect(levelOf(pointsByDay(data, scoreDays(data, "2027-01-31")))).toMatchObject({ points: 230, level: 2 });
    // What is still to come counts once it has.
    expect(pointsOf(data, "2027-01-02")).toEqual({ "2027-01-01": 10, "2027-01-02": 70 });
  });

  test("a personal record has some more, up to 3 a day", () => {
    const names = ["Squat", "Bench", "Row", "Press"];
    const at60 = (count: number) => Object.fromEntries(names.slice(0, count).map((name) => [name, [set(60, 5)]]));
    const heavier = (count: number) => Object.fromEntries(names.slice(0, count).map((name) => [name, [set(65, 5)]]));
    const first = workout("2027-01-01", at60(4));
    // The first time has nothing to beat.
    expect(pointsOf(dataOf({ workouts: [first] }))).toEqual({ "2027-01-01": 50 });
    expect(pointsOf(dataOf({ workouts: [workout("2027-01-02", heavier(2)), first] }))["2027-01-02"]).toBe(70);
    expect(pointsOf(dataOf({ workouts: [workout("2027-01-02", heavier(4)), first] }))["2027-01-02"]).toBe(80);
  });

  test("a harder goal takes no points back from the days before it", () => {
    const days = [met("2027-01-01"), met("2027-01-02")];
    const harder = { ...defaultGoals, steps: 20_000 };
    const earlier = { until: "2027-01-01", steps: 10_000, waterMl: 2000, workoutsWeek: 3, cards: ["steps" as const] };
    expect(pointsOf(dataOf({ days, goals: harder }))).toEqual({});
    expect(pointsOf(dataOf({ days, goals: harder, earlierGoals: [earlier] }))).toEqual({ "2027-01-01": 10 });
  });
});

describe("what there is to celebrate", () => {
  const today = "2027-01-14";
  const moments = (fields: Partial<FitnessData>, on = today) => {
    const data = dataOf(fields);
    return momentsOf(data, scoreDays(data, on), on);
  };
  const of = (kind: Moment["kind"], fields: Partial<FitnessData>, on = today) =>
    moments(fields, on).filter((moment) => moment.kind === kind);
  const daysTo = (count: number, make = met) => Array.from({ length: count }, (_, i) => make(datePlus(today, -i)));

  test("nothing logged, nothing to celebrate", () => {
    expect(moments({})).toEqual([]);
    expect(moments({ days: [day(today, { steps: 100 })] })).toEqual([]);
  });

  test("milestones, each with its own key, and the next one of its kind", () => {
    const workouts = Array.from({ length: 10 }, (_, i) => workout(datePlus(today, -i)));
    expect(of("medal", { workouts }).filter(({ medal }) => medal?.id === "workouts")).toEqual([
      {
        key: "medal:workouts:1",
        kind: "medal",
        title: "First workout",
        text: "A new milestone. Next: 25 workouts.",
        medal: { id: "workouts", at: 1 },
      },
      expect.objectContaining({ key: "medal:workouts:10", title: "10 workouts" }),
    ]);
  });

  test("a level from the second on, and what the next one takes", () => {
    expect(of("level", { workouts: [workout(today)] })).toEqual([]);
    expect(of("level", { workouts: [workout(today)], runs: [run(today)] })).toEqual([
      { key: "level:2", kind: "level", title: "Level 2", text: "200 points to level 3.", level: 2 },
    ]);
  });

  test("the week's workouts, once the goal is met, and the weeks in a row", () => {
    const goals = { ...defaultGoals, workoutsWeek: 2 };
    const week = [workout("2027-01-11"), workout("2027-01-13")];
    expect(of("week", { goals, workouts: [week[0]] })).toEqual([]);
    expect(of("week", { goals, workouts: week })).toEqual([
      { key: "week:2027-01-11", kind: "week", title: "Week’s goal met", text: "2 workouts this week." },
    ]);
    const before = [workout("2027-01-04"), workout("2027-01-08")];
    expect(of("week", { goals, workouts: [...week, ...before] })[0].text).toBe(
      "2 workouts this week. That’s 2 weeks in a row.",
    );
  });

  test("every goal of today, when there is more than one", () => {
    expect(of("day", { days: [met(today)] })).toEqual([]);
    expect(of("day", { days: [full(today)] })).toEqual([
      { key: `day:${today}`, kind: "day", title: "Every goal met", text: "All 2 of today’s goals." },
    ]);
    const settings = { ...defaultSettings, hiddenCards: ["water" as const] };
    expect(of("day", { days: [met(today)], settings })).toEqual([]);
    expect(of("day", { days: [full(datePlus(today, -1))] })).toEqual([]);
  });

  test("today's records, one for each exercise, and nothing of the days before", () => {
    const before = workout("2027-01-10");
    const now = workout(today, { squat: [set(60, 5), set(65, 5), set(70, 4)] });
    expect(of("record", { workouts: [now, before] })).toEqual([
      {
        key: `record:${now.id}:${now.exercises[0].id}`,
        kind: "record",
        title: "New record",
        text: "squat: 70 kg × 4.",
      },
    ]);
    expect(of("record", { workouts: [now, before] }, "2027-01-15")).toEqual([]);
  });

  test("the day counting for the streak, with what it brought", () => {
    const text = (count: number) => of("streak", { days: daysTo(count) })[0];
    expect(text(1)).toEqual({
      key: `streak:${today}`,
      kind: "streak",
      title: "Your streak has started",
      text: "Come back tomorrow to make it 2.",
    });
    expect(text(3)).toMatchObject({ title: "3-day streak", text: "Today counts." });
    expect(text(5)).toMatchObject({ title: "5-day streak", text: "Your longest so far." });
    expect(text(7).text).toBe("You earned a rest day: a day you miss won’t end it.");
    expect(text(14).text).toBe("You earned a rest day: a day you miss won’t end it.");
    // Both kept already: the 21st earns none.
    expect(text(21).text).toBe("Your longest so far.");
    // Not one of the days yet.
    expect(of("streak", { days: daysTo(5).slice(1) })).toEqual([]);
  });

  test("what is logged late, for a day gone by, isn't celebrated as today's", () => {
    const yesterday = datePlus(today, -1);
    const late = {
      days: [full(yesterday)],
      workouts: [workout(datePlus(today, -9), { Bench: [set(60, 5)] }), workout(yesterday, { Bench: [set(70, 5)] })],
    };
    expect(["day", "record", "streak"].flatMap((kind) => of(kind as Moment["kind"], late))).toEqual([]);
    // The day itself counts as any other.
    expect(of("streak", { ...late, days: [full(yesterday), full(today)] })).toMatchObject([{ title: "2-day streak" }]);
  });

  test("several at once are said as one: the rarest leads, the others are named", () => {
    const some = moments({ days: daysTo(3, full), workouts: [workout(today)] });
    const said = together(some.filter(({ key }) => !key.startsWith("medal:")))!;
    expect(said).toMatchObject({ kind: "level", text: "Challenge complete · Every goal met · 3-day streak" });
    // Three days in a row is a medal of its own, and says so.
    const medal = together(some.filter(({ key }) => /streak/.test(key)))!;
    expect(medal).toMatchObject({ title: "3 days in a row", text: "A new milestone. Next: 7 days in a row." });
    expect(together([])).toBeNull();
  });
});
