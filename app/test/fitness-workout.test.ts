import { describe, expect, it } from "vitest";
import type { Workout, WorkoutExercise, WorkoutSet } from "@/lib/fitness-types";
import {
  carryWeight,
  exerciseDone,
  exerciseLine,
  lastSets,
  moreThan,
  nextRoutine,
  nextWeight,
  putBackLeft,
  setNumbers,
  stepped,
  timeTaken,
  withoutLeft,
  workoutOfSet,
} from "@/lib/fitness-workout";

const set = (weightKg: number | null, reps: number | null = 8, done = false): WorkoutSet => ({ weightKg, reps, done });
const exercise = (id: string, sets: WorkoutSet[], more: Partial<WorkoutExercise> = {}): WorkoutExercise => ({
  id,
  name: id,
  sets,
  ...more,
});
const kgs = (sets: WorkoutSet[]) => sets.map((s) => s.weightKg);

describe("stepped", () => {
  it("adds and takes off a step, from 0 with nothing yet", () => {
    expect(stepped(60, 2.5, 0, 1000)).toBe(62.5);
    expect(stepped(61.25, -2.5, 0, 1000)).toBe(58.75);
    expect(stepped(null, 2.5, 0, 1000)).toBe(2.5);
    expect(stepped(0.1, 0.2, 0, 1000)).toBe(0.3);
  });
  it("stays within its limits", () => {
    expect(stepped(1, -2.5, 0, 1000)).toBe(0);
    expect(stepped(1, -1, 1, 1000)).toBe(1);
    expect(stepped(999, 2.5, 0, 1000)).toBe(1000);
  });
});

describe("nextWeight", () => {
  const target = { sets: 3, reps: 8 };
  const all = (kg: number, reps = 8, count = 3) => Array.from({ length: count }, () => set(kg, reps, true));
  it("goes up by more the heavier it is, once every set had all of its reps", () => {
    expect([8, 12, 60, 100].map((kg) => nextWeight(all(kg), target))).toEqual([9, 14, 62.5, 105]);
    expect(nextWeight(all(60, 10, 4), target)).toBe(62.5);
  });
  it("says nothing with a set short of its reps, missing or lighter", () => {
    expect(nextWeight([...all(60, 8, 2), set(60, 7, true)], target)).toBeNull();
    expect(nextWeight(all(60, 8, 2), target)).toBeNull();
    expect(nextWeight([...all(60, 8, 2), set(55, 8, true)], target)).toBeNull();
    expect(nextWeight([], target)).toBeNull();
  });
  it("is only for what is counted in a weight", () => {
    expect(nextWeight(all(10), { ...target, kind: "bodyweight" })).toBeNull();
    expect(nextWeight(all(10), { ...target, kind: "time" })).toBeNull();
  });
});

describe("timeTaken", () => {
  const today = "2026-12-28";
  const start = Date.parse(`${today}T18:00:00Z`);
  const going: Workout = {
    ...{ id: "w", date: today, name: "Push", routineId: null, notes: "" },
    ...{ createdAt: `${today}T18:00:00Z`, updatedAt: `${today}T18:00:00Z` },
    exercises: [exercise("a", [set(60, 8, true), set(60)])],
  };
  const done = [exercise("a", [set(60, 8, true), set(60, 8, true)])];
  const after = (minutes: number, exercises = done, workout = going) =>
    timeTaken(workout, exercises, today, start + minutes * 60_000);
  it("is from its start to the change that finishes it", () => {
    expect(after(45)).toBe(2700);
    expect(after(45, going.exercises)).toBeNull();
    expect(after(45, done, { ...going, exercises: done })).toBeNull();
  });
  it("is left out when it says nothing: written down at once, left open, or of another day", () => {
    expect(after(0.5)).toBeNull();
    expect(after(5 * 60)).toBeNull();
    expect(after(45, done, { ...going, date: "2026-12-20" })).toBeNull();
  });
});

describe("moreThan", () => {
  const of = (...sets: WorkoutSet[]) => ({ exercises: [exercise("a", sets)] });
  it("compares the weight, or else the reps, and only says it when it is more", () => {
    expect(moreThan(of(set(60, 10, true)), of(set(60, 8, true)))).toBe("120 kg more than last time");
    expect(moreThan(of(set(60, 8, true)), of(set(60, 8, true)))).toBeNull();
    expect(moreThan(of(set(50, 8, true)), of(set(60, 8, true)))).toBeNull();
    expect(moreThan(of(set(null, 12, true)), of(set(null, 10, true)))).toBe("2 more reps than last time");
    expect(moreThan(of(set(60, 12, true)), of(set(null, 10, true)))).toBeNull();
  });
});

describe("carryWeight", () => {
  it("gives the new weight to the later sets planned with the old one", () => {
    const sets = [set(62.5, 8, true), set(60), set(60)];
    expect(kgs(carryWeight(sets, 0, [60, 60, 60]))).toEqual([62.5, 62.5, 62.5]);
  });
  it("leaves sets done, planned with another weight, changed since, or before it", () => {
    const sets = [set(60), set(62.5, 8, true), set(60, 8, true), set(55), set(65), set(60), set(60)];
    // The sixth was planned with 55, and changed to 60 by the user.
    expect(kgs(carryWeight(sets, 1, [60, 60, 60, 55, 60, 55, 60]))).toEqual([60, 62.5, 60, 55, 65, 60, 62.5]);
  });
  it("does nothing at the planned weight, or without one", () => {
    const sets = [set(60, 8, true), set(60)];
    expect(carryWeight(sets, 0, [60, 60])).toEqual(sets);
    expect(kgs(carryWeight([set(null, 8, true), set(60)], 0, [60, 60]))).toEqual([null, 60]);
  });
  it("counts an empty set as what it was the last time", () => {
    const last = [60, 60, 55];
    expect(kgs(carryWeight([set(62.5, 8, true), set(null), set(null)], 0, last, last))).toEqual([62.5, 62.5, null]);
    // Ticked empty, it took the last time's: nothing new.
    expect(kgs(carryWeight([set(60, 8, true), set(null), set(null)], 0, last, last))).toEqual([60, null, null]);
    // Never done before: the first weight written is the others' too.
    expect(kgs(carryWeight([set(20, 8, true), set(null)], 0, [null, null]))).toEqual([20, 20]);
  });
});

describe("a finished exercise", () => {
  it("is one with every set done, and at least one", () => {
    expect(exerciseDone(exercise("a", []))).toBe(false);
    expect(exerciseDone(exercise("a", [set(60, 8, true), set(60)]))).toBe(false);
    expect(exerciseDone(exercise("a", [set(60, 8, true)]))).toBe(true);
  });
  it("says its sets and its most", () => {
    expect(exerciseLine(exercise("a", [set(60, 8, true), set(62.5, 6, true)]))).toBe("2 sets · 62.5 kg");
    expect(exerciseLine(exercise("a", [set(null, 12, true)]))).toBe("1 set · 12 reps");
    expect(exerciseLine(exercise("a", [set(10, 6, true)], { kind: "bodyweight" }))).toBe("1 set · +10 kg");
    expect(exerciseLine(exercise("a", [{ ...set(null, null, true), seconds: 75 }], { kind: "time" }))).toBe(
      "1 set · 1:15",
    );
  });
});

describe("finishing without the sets left", () => {
  const before = [
    exercise("bench", [set(60, 8, true), set(60, 7), set(60, 6, true)]),
    exercise("press", [set(35), set(35)]),
    exercise("dips", [set(null, 12, true)]),
  ];
  it("keeps what was done, and Undo puts back exactly what was there", () => {
    const now = withoutLeft(before);
    expect(now.map((e) => [e.id, e.sets.length])).toEqual([
      ["bench", 2],
      ["dips", 1],
    ]);
    expect(putBackLeft(now, before)).toEqual(before);
  });
  it("keeps what changed since", () => {
    const [bench] = withoutLeft(before);
    const changed = [
      { ...bench, name: "Bench", sets: [set(65, 8, true), bench.sets[1], set(70, 1, true)] },
      exercise("squat", [set(80)]),
    ];
    const back = putBackLeft(changed, before);
    expect(back.map((e) => e.id)).toEqual(["bench", "press", "squat"]);
    expect(back[0].name).toBe("Bench");
    expect(kgs(back[0].sets)).toEqual([65, 60, 60, 70]);
    expect(back[0].sets.map((s) => s.done)).toEqual([true, false, true, true]);
  });
});

it("setNumbers names one, two or more sets", () => {
  expect(setNumbers([3])).toBe("Set 4");
  expect(setNumbers([3, 2])).toBe("Sets 3 and 4");
  expect(setNumbers([3, 2, 1])).toBe("Sets 2 to 4");
});

it("workoutOfSet finds a set's workout while the set is there", () => {
  const workouts = [
    { id: "w1", exercises: [exercise("a", [set(60)])] },
    { id: "w2", exercises: [exercise("b", [set(60), set(60)])] },
  ];
  expect(workoutOfSet("b:1", workouts)?.id).toBe("w2");
  expect(workoutOfSet("b:2", workouts)).toBeUndefined();
  expect(workoutOfSet("c:0", workouts)).toBeUndefined();
  expect(workoutOfSet("b:1", workouts, (exerciseId) => exerciseId === "b")).toBeUndefined();
});

it("lastSets has each exercise's sets that counted, from the newest workout with any", () => {
  const workout = (exercises: WorkoutExercise[]) => ({ exercises }) as Workout;
  const found = lastSets([
    workout([exercise("Bench", [set(70)])]),
    workout([exercise("bench", [set(65, 8, true), set(65)]), exercise("BENCH", [set(50, 8, true)])]),
    workout([exercise("Bench", [set(40, 8, true)]), exercise("Dips", [set(null, 9, true)])]),
  ]);
  expect(kgs(found.get("bench")!)).toEqual([65, 50]);
  expect(found.get("dips")).toHaveLength(1);
});

describe("nextRoutine", () => {
  const routines = [{ id: "push" }, { id: "pull" }, { id: "legs" }];
  const workout = (routineId: string, date: string, done = true) =>
    ({ id: `${routineId}-${date}`, routineId, date, exercises: [exercise("a", [set(60, 8, done)])] }) as Workout;
  it("is the one done longest ago, or never", () => {
    const [push, pull] = [workout("push", "2026-12-20"), workout("pull", "2026-12-18")];
    expect(nextRoutine(routines, [push, pull])?.id).toBe("legs");
    expect(nextRoutine(routines, [workout("legs", "2026-12-22"), push, pull])?.id).toBe("pull");
    expect(nextRoutine(routines, [])?.id).toBe("push");
    expect(nextRoutine([], [push])).toBeUndefined();
  });
  it("doesn't count a workout with nothing done", () => {
    const started = workout("pull", "2026-12-23", false);
    expect(nextRoutine(routines.slice(0, 2), [started, workout("push", "2026-12-20")])?.id).toBe("pull");
  });
});
