import { describe, expect, test } from "vitest";
import {
  average,
  bestOf,
  bracketOf,
  changeExercise,
  completeFitness,
  dayName,
  defaultGoals,
  durationOf,
  durationParts,
  exerciseProgress,
  foldName,
  formatDuration,
  formatKg,
  formatKm,
  formatPace,
  hasHealthData,
  historyOf,
  isDay,
  knownExercises,
  knownKind,
  lastDays,
  lastTime,
  liftRecords,
  measuresOf,
  niceScale,
  oneRepMax,
  paceOf,
  parseCount,
  parseDecimal,
  parsePace,
  parseSeconds,
  previousWeight,
  recordsByWorkout,
  recordSets,
  roundTo,
  routineLine,
  runBrackets,
  runPaces,
  runRecords,
  runWeeks,
  setsLine,
  sortFitness,
  tickLabels,
  trainingDone,
  weekStats,
  workoutFromRoutine,
  workoutInProgress,
  workoutLine,
  type Day,
  type ExerciseKind,
  type FitnessData,
  type Run,
  type Workout,
  type WorkoutSet,
} from "@/lib/fitness-types";
import {
  dayPatch,
  exerciseChange,
  fitnessSettingsPatch,
  goalsPatch,
  liftGoalCreate,
  raceCreate,
  racePatch,
  routineCreate,
  runCreate,
  runPatch,
  supplementCreate,
  workoutPatch,
} from "@/lib/schemas";

const done = (weightKg: number | null, reps: number): WorkoutSet => ({ weightKg, reps, done: true });
const planned = (weightKg: number | null, reps: number | null): WorkoutSet => ({ weightKg, reps, done: false });

/** A timed set, done. */
const held = (seconds: number): WorkoutSet => ({ weightKg: null, reps: null, seconds, done: true });
/** A workout with its exercises all of a kind. */
const ofKind = (w: Workout, kind: ExerciseKind): Workout => ({
  ...w,
  exercises: w.exercises.map((exercise) => ({ ...exercise, kind })),
});

let made = 0;
/** A workout on a day, made one after another (createdAt), with exercises as [name, sets]. */
function workout(date: string, exercises: [string, WorkoutSet[]][], id = `w${++made}`): Workout {
  const createdAt = `${date}T${String(8 + (made % 10)).padStart(2, "0")}:00:00.000Z`;
  return {
    id,
    date,
    name: "Push day",
    routineId: null,
    exercises: exercises.map(([name, sets], i) => ({ id: `${id}-e${i}`, name, sets })),
    notes: "",
    createdAt,
    updatedAt: createdAt,
  };
}

const run = (date: string, distanceM: number, durationS: number, id = `r${++made}`): Run => ({
  id,
  date,
  distanceM,
  durationS,
  notes: "",
  kind: "training",
  name: "",
  goalPaceS: null,
  raceId: null,
  createdAt: `${date}T07:00:00.000Z`,
  updatedAt: `${date}T07:00:00.000Z`,
});

const day = (date: string, fields: Partial<Day>): Day => ({
  date,
  steps: null,
  waterMl: 0,
  weightKg: null,
  taken: [],
  ...fields,
});

describe("numbers as typed and written", () => {
  test("rounded to a step, without a long decimal (which was heavier than the same weight)", () => {
    expect(roundTo(78.43, 0.1)).toBe(78.4);
    for (let i = 0; i <= 100_000; i++) if (roundTo(i / 100, 0.01) !== i / 100) throw new Error(`${i / 100} kg`);
  });

  test("decimals with a point or a comma; whole numbers with their thousands apart or not", () => {
    expect(parseDecimal("78.4")).toBe(78.4);
    expect(parseDecimal("78,4")).toBe(78.4);
    expect(parseDecimal(" 60 ")).toBe(60);
    expect(parseDecimal(".5")).toBe(0.5);
    expect(parseDecimal("")).toBeNull();
    expect(parseDecimal("6O")).toBeNull();
    expect(parseDecimal("-5")).toBeNull();
    expect(parseCount("10000")).toBe(10000);
    expect(parseCount("10,000")).toBe(10000);
    expect(parseCount("10 000")).toBe(10000);
    expect(parseCount("10.000")).toBe(10000);
    expect(parseCount("10.5")).toBeNull();
    expect(parseCount("1,00")).toBeNull();
  });

  test("weights, distances, times and paces", () => {
    expect(formatKg(62.5)).toBe("62.5 kg");
    expect(formatKg(3240)).toBe("3,240 kg");
    expect(formatKm(5210)).toBe("5.21 km");
    expect(formatKm(10000)).toBe("10 km");
    expect(formatDuration(1710)).toBe("28:30");
    expect(formatDuration(3930)).toBe("1:05:30");
    expect(formatDuration(59)).toBe("0:59");
    // 5.2 km in 28:30 is 5:29 a km.
    expect(formatPace(paceOf({ distanceM: 5200, durationS: 1710 }))).toBe("5:29 /km");
  });

  test("a run's time from its hours, minutes and seconds, and back", () => {
    expect(durationOf("", "28", "30")).toBe(1710);
    expect(durationOf("1", "5", "")).toBe(3900);
    // Over an hour in minutes, and a whole time typed in one of the fields.
    expect(durationOf("", "75", "30")).toBe(4530);
    expect(durationOf("", "75:30", "")).toBe(4530);
    expect(durationOf("1:15:30", "", "")).toBe(4530);
    expect(durationOf("75:30", "", "")).toBe(4530);
    expect(durationOf("1", "75", "")).toBeNull();
    expect(durationOf("", "28", "75")).toBeNull();
    expect(durationOf("", "28:75", "")).toBeNull();
    expect(durationOf("1:75:00", "", "")).toBeNull();
    expect(durationOf("1", "15:30", "")).toBeNull();
    expect(durationOf("99", "59", "59")).toBe(359_999);
    expect(durationOf("", "", "")).toBeNull();
    expect(durationOf("", "2a", "")).toBeNull();
    expect(durationParts(3930)).toEqual({ hours: "1", minutes: "5", seconds: "30" });
    expect(durationParts(1710)).toEqual({ hours: "", minutes: "28", seconds: "30" });
  });

  test("a timed set's time, in seconds or with minutes", () => {
    expect(parseSeconds("90")).toBe(90);
    expect(parseSeconds("1:30")).toBe(90);
    expect(parseSeconds("1:75")).toBeNull();
    expect(parseSeconds("long")).toBeNull();
    expect(parseSeconds("36001")).toBeNull();
  });

  test("a pace to aim for, with or without its unit, from 2:00 to 30:00 a km", () => {
    expect(parsePace("5:30")).toBe(330);
    expect(parsePace(" 5:30 /km ")).toBe(330);
    expect(parsePace("5:30/KM")).toBe(330);
    expect(parsePace("2:00")).toBe(120);
    expect(parsePace("1:59")).toBeNull();
    expect(parsePace("30:00")).toBe(1800);
    expect(parsePace("30:01")).toBeNull();
    expect(parsePace("5:75")).toBeNull();
    expect(parsePace("5")).toBeNull();
    expect(parsePace("")).toBeNull();
  });

  test("exercises match in any case and without accents", () => {
    expect(foldName("  Bench   Press ")).toBe("bench press");
    expect(foldName("Développé couché")).toBe("developpe couche");
  });

  test("days: real dates only, and their names", () => {
    expect(isDay("2026-11-17")).toBe(true);
    expect(isDay("2026-02-31")).toBe(false);
    expect(isDay("2026-13-01")).toBe(false);
    expect(isDay("17/11/2026")).toBe(false);
    expect(dayName("2026-11-17", "2026-11-17")).toBe("Today");
    expect(dayName("2026-11-16", "2026-11-17")).toBe("Yesterday");
    expect(dayName("2026-11-12", "2026-11-17")).toBe("Thu 12 Nov");
    expect(dayName("2025-12-31", "2026-11-17")).toBe("Wed 31 Dec 2025");
  });
});

describe("a workout", () => {
  test("its summary counts the sets done (with reps) and what was moved", () => {
    const w = workout("2026-11-17", [
      ["Bench press", [done(60, 8), done(60, 8), planned(60, 8)]],
      ["Pull-up", [done(null, 10), done(0, 0)]],
    ]);
    expect(workoutLine(w)).toBe("2 exercises · 3 of 5 sets · 960 kg");
    expect(workoutLine(workout("2026-11-17", [["Plank", [done(null, 1)]]]))).toBe("1 exercise · 1 set");
    expect(workoutLine(workout("2026-11-17", []))).toBe("No exercises yet");
  });

  test("the one to go on with: today's latest that isn't finished", () => {
    const finished = workout("2026-11-17", [["Squat", [done(60, 8)]]]);
    const empty = workout("2026-11-17", []);
    const yesterday = workout("2026-11-16", [["Squat", [planned(60, 8)]]]);
    expect(workoutInProgress([finished, yesterday], "2026-11-17")).toBeUndefined();
    expect(workoutInProgress([finished, empty, yesterday], "2026-11-17")).toBe(empty);
    const early = { ...workout("2026-11-17", []), createdAt: "2026-11-17T06:00:00.000Z" };
    expect(workoutInProgress([empty, early], "2026-11-17")).toBe(empty);
  });

  test("one started late goes on past midnight, for a few hours", () => {
    const late = { ...workout("2026-11-16", [["Squat", [planned(60, 8)]]]), createdAt: "2026-11-16T23:30:00.000Z" };
    const at = (time: string) => Date.parse(`2026-11-17T${time}:00.000Z`);
    expect(workoutInProgress([late], "2026-11-17", at("00:20"))).toBe(late);
    expect(workoutInProgress([late], "2026-11-17", at("06:00"))).toBeUndefined();
    // Put on yesterday today, to have it logged: nobody is doing it now.
    const logged = { ...late, createdAt: "2026-11-17T09:00:00.000Z" };
    expect(workoutInProgress([logged], "2026-11-17", at("09:05"))).toBeUndefined();
    // One of today's comes before it.
    const now = { ...workout("2026-11-17", []), createdAt: "2026-11-17T00:10:00.000Z" };
    expect(workoutInProgress([now, late], "2026-11-17", at("00:20"))).toBe(now);
  });

  test("an exercise renamed everywhere it is, whatever its case; one with the new name joins it", () => {
    const exercises = [{ name: "bench press" }, { name: "Squat" }, { name: "Flat Bench", kind: "time" as const }];
    expect(changeExercise(exercises, { from: "Bench Press", to: "Flat bench" })).toEqual([
      { name: "Flat bench" },
      { name: "Squat" },
      { name: "Flat bench", kind: "time" },
    ]);
    const kinds = changeExercise(exercises, { from: "Squat", to: "Squat", kind: "bodyweight" });
    expect(kinds[1]).toEqual({ name: "Squat", kind: "bodyweight" });
    expect(kinds[0]).toEqual({ name: "bench press" });
  });

  test("renamed, its last time and its records stay with it", () => {
    const old = workout("2026-11-10", [["Bench press", [done(60, 8)]]]);
    const now = workout("2026-11-17", [["Flat bench", [done(62.5, 8)]]]);
    expect(lastTime([now, old], "Flat bench", now)).toBeNull();
    const renamed = { ...old, exercises: changeExercise(old.exercises, { from: "Bench press", to: "Flat bench" }) };
    expect(lastTime([now, renamed], "Flat bench", now)?.date).toBe("2026-11-10");
    expect(recordSets(now, [now, renamed]).size).toBe(1);
    expect(liftRecords([now, renamed])).toHaveLength(1);
  });

  test("an exercise's kind: the last workout's, else a routine's", () => {
    const old = ofKind(workout("2026-11-03", [["Plank", [held(30)]]]), "time");
    const last = ofKind(workout("2026-11-10", [["plank", [done(null, 10)]]]), "bodyweight");
    expect(knownKind([], [last, old], "Plank")).toBe("bodyweight");
    expect(knownKind([], [workout("2026-11-10", [["Squat", []]])], "Squat")).toBe("weight");
    expect(knownKind([], [], "Plank")).toBeNull();
  });

  test("a day's training is done with a workout finished (every set done) or a run", () => {
    const halfway = workout("2026-11-17", [["Bench press", [done(60, 8), planned(60, 8)]]]);
    const finished = workout("2026-11-17", [["Bench press", [done(60, 8), done(60, 8)]]]);
    expect(trainingDone([], [])).toBe(false);
    expect(trainingDone([halfway, workout("2026-11-17", [])], [])).toBe(false);
    expect(trainingDone([halfway, finished], [])).toBe(true);
    expect(trainingDone([], [run("2026-11-17", 5000, 1500)])).toBe(true);
  });

  test("the last time an exercise was done: the latest earlier workout with a set done of it", () => {
    const old = workout("2026-11-03", [["Bench press", [done(55, 8)]]]);
    const last = workout("2026-11-10", [["bench PRESS", [done(60, 8), done(60, 7), planned(60, 8)]]]);
    const skipped = workout("2026-11-12", [["Bench press", [planned(65, 8)]]]);
    const now = workout("2026-11-17", [["Bench press", []]]);
    const later = workout("2026-11-20", [["Bench press", [done(70, 5)]]]);
    const workouts = [later, now, skipped, last, old];
    expect(lastTime(workouts, "Bench press", now)).toEqual({ date: "2026-11-10", sets: [done(60, 8), done(60, 7)] });
    expect(lastTime(workouts, "Squat", now)).toBeNull();
    expect(lastTime(workouts, "Bench press", old)).toBeNull();
  });

  test("sets in a line, grouped by weight", () => {
    expect(setsLine([done(60, 8), done(60, 8), done(62.5, 6)])).toBe("60 kg × 8, 8 · 62.5 kg × 6");
    expect(setsLine([done(null, 12), done(null, 10)])).toBe("12, 10 reps");
    expect(setsLine([done(null, 12), done(10, 8)], "bodyweight")).toBe("12 reps · +10 kg × 8");
    expect(setsLine([held(45), held(60)], "time")).toBe("45 s, 1:00");
  });

  test("started from a routine: its sets at its reps and the last time's weights, none done", () => {
    const last = workout("2026-11-10", [["Squat", [done(100, 5), done(105, 5)]]]);
    let n = 0;
    const started = workoutFromRoutine(
      {
        id: "routine",
        name: "Legs",
        exercises: [
          { name: "Squat", sets: 3, reps: 5 },
          { name: "Lunge", sets: 2, reps: 10 },
        ],
      },
      [last],
      { id: "new", date: "2026-11-17", createdAt: "2026-11-17T18:00:00.000Z", newId: () => `id${++n}` },
    );
    expect(started).toMatchObject({ id: "new", date: "2026-11-17", name: "Legs", routineId: "routine" });
    expect(started.exercises).toEqual([
      { id: "id1", name: "Squat", sets: [planned(100, 5), planned(105, 5), planned(105, 5)] },
      { id: "id2", name: "Lunge", sets: [planned(null, 10), planned(null, 10)] },
    ]);
  });

  test("a timed exercise started from a routine has its seconds, and no reps", () => {
    const plank = { name: "Plank", sets: 2, reps: 10, kind: "time" as const, seconds: 45 };
    expect(routineLine({ exercises: [plank] })).toBe("Plank 2×45 s");
    const started = workoutFromRoutine({ id: "r", name: "Core", exercises: [plank] }, [], {
      id: "new",
      date: "2026-11-17",
      createdAt: "2026-11-17T18:00:00.000Z",
      newId: () => "id",
    });
    const set = { reps: null, weightKg: null, seconds: 45, done: false };
    expect(started.exercises).toEqual([{ id: "id", name: "Plank", kind: "time", sets: [set, set] }]);
  });

  test("the exercises written before, each once as last written, A to Z", () => {
    const routine = {
      id: "r",
      name: "Push",
      exercises: [{ name: "bench press", sets: 3, reps: 8 }],
      notes: "",
      createdAt: "2026-11-01T00:00:00.000Z",
      updatedAt: "2026-11-01T00:00:00.000Z",
    };
    const workouts = [
      workout("2026-11-10", [
        ["Bench Press", []],
        ["Dips", []],
      ]),
    ];
    expect(knownExercises([routine], workouts)).toEqual(["Bench Press", "Dips"]);
  });
});

describe("records and progress", () => {
  test("the estimated one-rep max, from 1 to 12 reps with a weight", () => {
    expect(oneRepMax(100, 1)).toBe(100);
    expect(oneRepMax(100, 5)).toBe(116.7);
    expect(oneRepMax(100, 13)).toBeNull();
    expect(oneRepMax(null, 5)).toBeNull();
    expect(oneRepMax(0, 5)).toBeNull();
  });

  test("each exercise's heaviest set, best estimate and most reps, from the sets done", () => {
    const workouts = [
      workout("2026-11-17", [["Bench press", [done(80, 3), planned(120, 1)]]]),
      workout("2026-11-10", [
        ["bench press", [done(80, 5), done(70, 10)]],
        ["Pull-up", [done(null, 12)]],
      ]),
      workout("2026-11-03", [["Bench press", [done(80, 5)]]]),
    ];
    const [bench, pullUp] = liftRecords(workouts);
    expect(bench.name).toBe("Bench press");
    expect(bench.sessions).toBe(3);
    expect(bench.lastDate).toBe("2026-11-17");
    // 80 × 5 first on the 3rd: the same set again on the 10th isn't a new record.
    expect(bench.heaviest).toMatchObject({ weightKg: 80, reps: 5, date: "2026-11-03" });
    // 70 × 10 is about 93.3, more than 80 × 5 (93.3 too, but not more).
    expect(bench.oneRepMax).toMatchObject({ kg: 93.3, date: "2026-11-03" });
    expect(bench.mostReps).toMatchObject({ reps: 10, weightKg: 70 });
    expect(pullUp).toMatchObject({ name: "Pull-up", heaviest: null, oneRepMax: null });
    expect(pullUp.mostReps).toMatchObject({ reps: 12, weightKg: null });
  });

  test("a workout's personal records: its heaviest set of an exercise, heavier than any before", () => {
    const before = workout("2026-11-10", [["Squat", [done(100, 5)]]]);
    const today = workout("2026-11-17", [
      ["Squat", [done(100, 5), done(105, 3), done(105, 2), planned(110, 1)]],
      ["Deadlift", [done(140, 5)]],
    ]);
    const after = workout("2026-11-20", [["Squat", [done(120, 1)]]]);
    // The first 105 is the record; Deadlift's first time has nothing to beat; later workouts don't count.
    expect(recordSets(today, [after, today, before])).toEqual(new Set([`${today.id}-e0:1`]));
    expect(recordSets(before, [after, today, before]).size).toBe(0);
  });

  test("more reps than ever at a weight are a record too, one an exercise", () => {
    const before = workout("2026-11-10", [["Squat", [done(60, 10), done(80, 5), done(100, 3)]]]);
    const marks = (...sets: WorkoutSet[]) => {
      const w = workout("2026-11-17", [["Squat", sets]]);
      return [...recordSets(w, [w, before])].map((mark) => Number(mark.split(":")[1]));
    };
    expect(marks(done(80, 6))).toEqual([0]);
    // The heaviest of them, with the most reps.
    expect(marks(done(60, 12), done(80, 6), done(80, 7))).toEqual([2]);
    expect(marks(done(80, 5), done(100, 3))).toEqual([]);
    // Heavier than ever comes first; a weight never lifted before is no record by its reps.
    expect(marks(done(80, 8), done(105, 1))).toEqual([1]);
    expect(marks(done(70, 9))).toEqual([]);
    // As many were done with more weight.
    const strong = workout("2026-11-12", [["Squat", [done(100, 8)]]]);
    const now = workout("2026-11-17", [["Squat", [done(80, 6)]]]);
    expect(recordSets(now, [now, strong, before]).size).toBe(0);
  });

  test("every workout's records at once are what each one's are on its own", () => {
    const list = Array.from({ length: 40 }, (_, i) => {
      const day = `2026-${String(1 + Math.floor(i / 20)).padStart(2, "0")}-${String(1 + (i % 20)).padStart(2, "0")}`;
      const lift = workout(day, [
        ["Squat", [done(60 + ((i * 7) % 25), 3 + ((i * 5) % 6)), planned(200, 1), done(60, 5 + (i % 4))]],
        ["squat", [done(70 + (i % 9), 5)]],
      ]);
      const other = i % 2 ? ofKind(workout(day, [["Plank", [held(30 + ((i * 11) % 40))]]]), "time") : null;
      return [lift, ...(other ? [other] : [])].map((w, j) => ({
        ...w,
        id: `w${i}-${j}`,
        createdAt: `${day}T1${j}:00:00.000Z`,
      }));
    })
      .flat()
      .reverse();
    const all = recordsByWorkout(list);
    for (const w of list) expect(all.get(w.id), w.id).toEqual(recordSets(w, list));
    expect([...all.values()].some((records) => records.size > 0)).toBe(true);
    expect(recordsByWorkout(list)).toBe(all);
  });

  test("records of body weight and timed exercises: reps, the first weight added, the longest", () => {
    const body = (date: string, ...sets: WorkoutSet[]) => ofKind(workout(date, [["Pull-up", sets]]), "bodyweight");
    const before = body("2026-11-10", done(null, 8));
    const more = body("2026-11-17", done(null, 8), done(null, 9));
    const added = body("2026-11-17", done(5, 3));
    expect(recordSets(more, [more, before])).toEqual(new Set([`${more.id}-e0:1`]));
    expect(recordSets(added, [added, before])).toEqual(new Set([`${added.id}-e0:0`]));
    const plank = (date: string, ...sets: WorkoutSet[]) => ofKind(workout(date, [["Plank", sets]]), "time");
    const short = plank("2026-11-10", held(60));
    const long = plank("2026-11-17", held(60), held(75), held(70));
    expect(recordSets(long, [long, short])).toEqual(new Set([`${long.id}-e0:1`]));

    const [pullUp] = liftRecords([more, added, before]);
    expect(bestOf(pullUp).value).toBe("9 reps");
    expect(pullUp.oneRepMax).toBeNull();
    expect(measuresOf(pullUp)).toEqual(["reps", "weight"]);
    const [held75] = liftRecords([long, short]);
    expect(bestOf(held75).value).toBe("1:15");
    expect(exerciseProgress([long, short], "Plank", measuresOf(held75)[0])).toEqual([
      { date: "2026-11-10", value: 60 },
      { date: "2026-11-17", value: 75 },
    ]);
  });

  test("an exercise's best each day, oldest first; more reps at a weight move the estimate", () => {
    const workouts = [
      workout("2026-11-17", [["Squat", [done(110, 3)]]]),
      workout("2026-11-17", [["squat", [done(100, 8)]]]),
      workout("2026-11-10", [["Squat", [done(100, 5), planned(130, 1)]]]),
    ];
    expect(exerciseProgress(workouts, "SQUAT", "weight")).toEqual([
      { date: "2026-11-10", value: 100 },
      { date: "2026-11-17", value: 110 },
    ]);
    expect(exerciseProgress(workouts, "SQUAT", "oneRepMax")).toEqual([
      { date: "2026-11-10", value: 116.7 },
      { date: "2026-11-17", value: 126.7 },
    ]);
    const more = [
      workout("2026-11-10", [["Squat", [done(100, 5)]]]),
      workout("2026-11-17", [["Squat", [done(100, 6)]]]),
    ];
    const [first, second] = exerciseProgress(more, "Squat", "oneRepMax");
    expect(second.value).toBeGreaterThan(first.value);
  });

  test("runs: the longest, and the fastest pace of each distance from 1 km, the first at the same", () => {
    const sprint = run("2026-11-01", 400, 60);
    const first = run("2026-11-03", 5000, 1500);
    const same = run("2026-11-05", 5000, 1500);
    const long = run("2026-11-10", 10000, 3300);
    const { longest, fastest } = runRecords([long, same, first, sprint]);
    expect(longest).toBe(long);
    // The 10 km is slower, and has its own: a short fast run doesn't beat it.
    expect(fastest.map(({ bracket, run }) => [bracket.id, run])).toEqual([
      ["5k", first],
      ["10k", long],
    ]);
    expect(runRecords([])).toEqual({ longest: null, fastest: [] });
    expect(bracketOf(sprint)).toBeNull();
    expect(bracketOf(run("2026-11-01", 4990, 1500))?.id).toBe("1k");
    expect(bracketOf(run("2026-11-01", 21_100, 6000))?.id).toBe("half");
  });

  test("runs by week from Monday, and the pace of each day's runs of a distance", () => {
    // 2026-11-17 is a Tuesday.
    const runs = [
      run("2026-11-16", 5000, 1500),
      run("2026-11-17", 5000, 1600),
      run("2026-11-17", 5000, 1400),
      run("2026-11-15", 3000, 900),
      run("2026-10-01", 9000, 900),
    ];
    expect(runWeeks(runs, "2026-11-17", 3)).toEqual([
      { date: "2026-11-02", value: 0 },
      { date: "2026-11-09", value: 3 },
      { date: "2026-11-16", value: 15 },
    ]);
    expect(runPaces(runs.slice(0, 4), runBrackets[1])).toEqual([
      { date: "2026-11-16", value: 300 },
      { date: "2026-11-17", value: 300 },
    ]);
  });

  test("the last 7 days: workouts with a set done, distance, and the mean of the days logged", () => {
    const data = {
      workouts: [
        workout("2026-11-17", [["Squat", [done(100, 5)]]]),
        workout("2026-11-15", [["Squat", [planned(100, 5)]]]),
        workout("2026-11-10", [["Squat", [done(100, 5)]]]),
      ],
      runs: [run("2026-11-16", 5000, 1500), run("2026-11-11", 8000, 2400), run("2026-11-10", 3000, 900)],
      days: [
        day("2026-11-10", { steps: 20000 }),
        day("2026-11-14", { steps: 8000, waterMl: 1500 }),
        day("2026-11-17", { steps: 10000, waterMl: 2500 }),
      ],
    };
    expect(weekStats(data, "2026-11-17")).toEqual({ workouts: 1, runs: 2, distanceM: 13000, waterMl: 2000 });
  });

  test("the days to today, oldest first, and the weight before a day", () => {
    const days = [day("2026-11-10", { weightKg: 79 }), day("2026-11-15", { weightKg: 78.4, steps: 500 })];
    expect(lastDays(days, "2026-11-16", 3, (d) => d.steps)).toEqual([
      { date: "2026-11-14", value: null },
      { date: "2026-11-15", value: 500 },
      { date: "2026-11-16", value: null },
    ]);
    expect(previousWeight(days, "2026-11-15")).toEqual({ date: "2026-11-10", weightKg: 79 });
    expect(previousWeight(days, "2026-11-10")).toBeNull();
    expect(average([null, 2, 4])).toBe(3);
    expect(average([null])).toBeNull();
  });

  test("kept on a device from before there were settings, it has the ones to start with", () => {
    const { settings, ...old } = sortFitness({
      routines: [],
      workouts: [],
      runs: [],
      supplements: [],
      days: [],
      healthConsent: false,
      goals: defaultGoals,
      settings: { hiddenCards: ["water"], restSeconds: 0, restSound: false },
      races: [],
      liftGoals: [],
    });
    expect(settings.hiddenCards).toEqual(["water"]);
    expect(sortFitness(old as Parameters<typeof sortFitness>[0]).settings.restSeconds).toBe(90);
  });

  test("workouts and runs together, newest first", () => {
    const w = workout("2026-11-15", []);
    const r = run("2026-11-16", 5000, 1500);
    expect(historyOf([w], [r]).map((item) => item.kind)).toEqual(["run", "workout"]);
  });

  test("an axis on round numbers", () => {
    expect(niceScale(0, 10000, 4)).toEqual({ min: 0, max: 10000, ticks: [0, 5000, 10000] });
    expect(niceScale(0, 2600, 4)).toEqual({ min: 0, max: 3000, ticks: [0, 1000, 2000, 3000] });
    expect(niceScale(76.3, 79.1, 4)).toEqual({ min: 76, max: 80, ticks: [76, 77, 78, 79, 80] });
    expect(niceScale(0, 0).ticks).toEqual([0, 0.5, 1]);
    expect(tickLabels([0, 2500, 5000])).toEqual(["0", "2,500", "5,000"]);
    expect(tickLabels([0, 5000, 10000, 15000])).toEqual(["0", "5K", "10K", "15K"]);
  });
});

describe("data kept by a version from before races and goals", () => {
  const { id, date, distanceM, durationS, notes, createdAt, updatedAt } = run("2026-12-01", 5000, 1500);
  const oldRun = { id, date, distanceM, durationS, notes, createdAt, updatedAt };
  const old = {
    routines: [],
    workouts: [],
    runs: [oldRun],
    supplements: [],
    days: [],
    healthConsent: false,
    goals: { waterMl: 2500, steps: 8000 },
    settings: { hiddenCards: ["water"], restSeconds: 60, restSound: true },
  } as unknown as FitnessData;

  test("gets what it lacks, and keeps what it has", () => {
    const data = completeFitness(old);
    expect(data.races).toEqual([]);
    expect(data.liftGoals).toEqual([]);
    expect(data.goals).toEqual({ ...defaultGoals, waterMl: 2500, steps: 8000 });
    expect(data.settings).toEqual(old.settings);
    expect(data.runs).toEqual([{ ...oldRun, kind: "training", name: "", goalPaceS: null, raceId: null }]);
    // Done again, it changes nothing: a race stays a race.
    const race = { ...data.runs[0], kind: "official" as const, name: "Lisbon Half" };
    expect(completeFitness({ ...data, runs: [race] })).toEqual({ ...data, runs: [race] });
  });

  test("a goal weight alone is health data too", () => {
    expect(hasHealthData(completeFitness(old))).toBe(false);
    expect(hasHealthData({ supplements: [], days: [], goals: { ...defaultGoals, weightKg: 75 } })).toBe(true);
    expect(hasHealthData({ supplements: [], days: [day("2026-12-01", { weightKg: 80 })] })).toBe(true);
  });
});

describe("the Fitness API's schemas", () => {
  test("a routine needs a name and an exercise; its sets and reps are whole numbers in range", () => {
    expect(
      routineCreate.safeParse({ name: "  Push  ", exercises: [{ name: "Bench", sets: 3, reps: 8 }] }).data,
    ).toEqual({ name: "Push", exercises: [{ name: "Bench", sets: 3, reps: 8 }], notes: "" });
    expect(routineCreate.safeParse({ name: "Push", exercises: [] }).error?.issues[0].message).toBe(
      "Add at least one exercise.",
    );
    expect(routineCreate.safeParse({ name: "Push", exercises: [{ name: "Bench", sets: 0, reps: 8 }] }).success).toBe(
      false,
    );
    expect(routineCreate.safeParse({ name: "Push", exercises: [{ name: "Bench", sets: 3, reps: 8.5 }] }).success).toBe(
      false,
    );
  });

  test("a workout's sets: reps and weights in range, or none; ids are the client's", () => {
    const exercise = { id: "00000000-0000-4000-8000-00000000000A", name: "Squat", sets: [done(100.004, 5)] };
    expect(workoutPatch.safeParse({ exercises: [exercise] }).data?.exercises?.[0]).toEqual({
      id: "00000000-0000-4000-8000-00000000000a",
      name: "Squat",
      sets: [{ weightKg: 100, reps: 5, done: true }],
    });
    expect(workoutPatch.safeParse({ exercises: [{ ...exercise, sets: [done(1001, 5)] }] }).success).toBe(false);
    expect(workoutPatch.safeParse({ exercises: [{ ...exercise, id: "e1" }] }).success).toBe(false);
    expect(workoutPatch.safeParse({ date: "2026-02-30" }).success).toBe(false);
  });

  test("kinds and times of exercises, their rename, and the settings", () => {
    const plank = { name: "Plank", sets: 3, reps: 10, kind: "time", seconds: 45 };
    expect(routineCreate.safeParse({ name: "Core", exercises: [plank] }).data?.exercises).toEqual([plank]);
    expect(routineCreate.safeParse({ name: "Core", exercises: [{ ...plank, kind: "laps" }] }).success).toBe(false);
    const exercise = { id: "00000000-0000-4000-8000-00000000000a", name: "Plank", kind: "time", sets: [held(45)] };
    expect(workoutPatch.safeParse({ exercises: [exercise] }).data?.exercises?.[0]).toEqual(exercise);
    expect(exerciseChange.safeParse({ from: " Bench ", to: "Bench press" }).data).toEqual({
      from: "Bench",
      to: "Bench press",
    });
    expect(exerciseChange.safeParse({ from: "Bench", to: " " }).success).toBe(false);
    expect(fitnessSettingsPatch.safeParse({ hiddenCards: ["water", "water"] }).data).toEqual({
      hiddenCards: ["water"],
    });
    expect(fitnessSettingsPatch.safeParse({ hiddenCards: ["steps"] }).success).toBe(true);
    expect(fitnessSettingsPatch.safeParse({ hiddenCards: ["sleep"] }).success).toBe(false);
    expect(fitnessSettingsPatch.safeParse({ restSeconds: -1 }).success).toBe(false);
  });

  test("a run, a supplement, a day and the goals", () => {
    expect(runCreate.safeParse({ date: "2026-11-17", distanceM: 5200, durationS: 1710 }).success).toBe(true);
    expect(runCreate.safeParse({ date: "2026-11-17", distanceM: 5, durationS: 1710 }).success).toBe(false);
    // A dose, from an older version's change still waiting to be sent, is left out.
    expect(supplementCreate.safeParse({ name: "  Creatine ", dose: "5 g" }).data).toEqual({ name: "Creatine" });
    expect(supplementCreate.safeParse({ name: "Vitamin D" }).data).toEqual({ name: "Vitamin D" });
    expect(dayPatch.safeParse({ weightKg: 78.44, steps: null }).data).toEqual({ weightKg: 78.4, steps: null });
    expect(dayPatch.safeParse({ weightKg: 15 }).success).toBe(false);
    expect(dayPatch.safeParse({ waterMl: 250.5 }).success).toBe(false);
    expect(goalsPatch.safeParse({ waterMl: 100 }).success).toBe(false);
    expect(goalsPatch.safeParse({ steps: 8000 }).data).toEqual({ steps: 8000 });
    // Null is no goal, where there can be none.
    const none = { weightKg: null, weightStartKg: null, runWeekM: null, runPaceS: null };
    expect(goalsPatch.safeParse(none).data).toEqual(none);
    expect(goalsPatch.safeParse({ workoutsWeek: null }).success).toBe(false);
    expect(goalsPatch.safeParse({ workoutsWeek: 15 }).success).toBe(false);
    expect(goalsPatch.safeParse({ weightKg: 74.96 }).data).toEqual({ weightKg: 75 });
    expect(goalsPatch.safeParse({ weightKg: 10 }).success).toBe(false);
    expect(goalsPatch.safeParse({ runPaceS: 119 }).success).toBe(false);
  });

  test("a run is training unless it says; a change to one touches only what it names", () => {
    const sent = { date: "2026-11-17", distanceM: 5200, durationS: 1710 };
    expect(runCreate.safeParse(sent).data).toMatchObject({
      kind: "training",
      name: "",
      goalPaceS: null,
      raceId: null,
    });
    expect(runPatch.safeParse({ notes: "Windy" }).data).toEqual({ notes: "Windy" });
    expect(runCreate.safeParse({ ...sent, kind: "parkrun" }).success).toBe(false);
    expect(runCreate.safeParse({ ...sent, goalPaceS: 330.5 }).success).toBe(false);
  });

  test("a race and a lift's goal", () => {
    const race = { date: "2027-03-14", name: " Lisbon Half ", kind: "official", distanceM: 21_097 };
    expect(raceCreate.safeParse(race).data).toEqual({ ...race, name: "Lisbon Half", goalS: null, notes: "" });
    expect(raceCreate.safeParse({ ...race, kind: "training" }).success).toBe(false);
    expect(raceCreate.safeParse({ ...race, name: " " }).success).toBe(false);
    expect(racePatch.safeParse({ goalS: null }).data).toEqual({ goalS: null });
    const goal = { exercise: "Squat", measure: "weight", target: 100.004 };
    expect(liftGoalCreate.safeParse(goal).data).toEqual({ ...goal, target: 100, reps: 1, byDate: null });
    expect(liftGoalCreate.safeParse({ ...goal, target: 0.001 }).success).toBe(false);
    expect(liftGoalCreate.safeParse({ ...goal, reps: 0 }).success).toBe(false);
    expect(liftGoalCreate.safeParse({ ...goal, byDate: "2027-02-30" }).success).toBe(false);
  });
});
