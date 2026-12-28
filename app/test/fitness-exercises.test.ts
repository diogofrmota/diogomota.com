import { describe, expect, test } from "vitest";
import { kindFor, muscleSets, muscleWeek, programs, suggestedExercises, worksOf } from "@/lib/fitness-exercises";
import type { Workout, WorkoutSet } from "@/lib/fitness-types";
import { routineCreate } from "@/lib/schemas";

const set = (done = true): WorkoutSet => ({ weightKg: 60, reps: 8, done });
let made = 0;
const workout = (date: string, exercises: Record<string, WorkoutSet[]>): Workout => ({
  ...{ id: `w${++made}`, date, name: "Gym", routineId: null, notes: "" },
  ...{ createdAt: `${date}T18:00:00Z`, updatedAt: `${date}T18:00:00Z` },
  exercises: Object.entries(exercises).map(([name, sets]) => ({ id: `e${++made}`, name, sets })),
});

describe("the exercises known", () => {
  test("found however they are written", () => {
    const main = (name: string) => worksOf(name)?.main;
    for (const name of ["Push-up", "push ups", "PUSH-UPS", "Press ups", "Flexões"])
      expect(main(name)).toEqual(["chest"]);
    for (const name of ["Pull-ups", "Pull ups (assisted)", "Chin-ups"]) expect(main(name)).toEqual(["back"]);
    for (const name of ["Abs", "Crunches", "Sit-ups"]) expect(main(name)).toEqual(["core"]);
    for (const name of ["Leg presses", "Leg day", "Calves", "Agachamento"]) expect(main(name)).toEqual(["legs"]);
    expect(main("Shoulder presses")).toEqual(["shoulders"]);
  });

  test("the name that says the most wins", () => {
    expect(worksOf("Lying leg curl")!.main).toEqual(["legs"]);
    expect(worksOf("Hanging leg raises")!.main).toEqual(["core"]);
    expect(worksOf("Close-grip bench press")!.main).toEqual(["arms"]);
  });

  test("a word in another isn't it, and what isn't known is said", () => {
    expect(worksOf("Dipping")).toBeNull();
    expect(worksOf("Sled drag")).toBeNull();
    expect(worksOf("")).toBeNull();
  });

  test("counted as the user had it, or as it is known by just that name", () => {
    expect(kindFor([], [], "Planks")).toBe("time");
    expect(kindFor([], [], "pull ups")).toBe("bodyweight");
    expect(kindFor([], [], "Squat")).toBe("weight");
    // A kind of plank may be anything.
    expect(kindFor([], [], "Weighted plank")).toBeNull();
    const own = workout("2026-12-01", { Plank: [set()] });
    own.exercises[0].kind = "weight";
    expect(kindFor([], [own], "plank")).toBe("weight");
  });

  test("the user's own come first in what is suggested, each once", () => {
    const names = suggestedExercises([], [workout("2026-12-01", { "Push ups": [set()], "Zercher squat": [set()] })]);
    expect(names.slice(0, 2).sort()).toEqual(["Push ups", "Zercher squat"]);
    expect(names).not.toContain("Push-up");
    expect(names).toContain("Bench press");
  });
});

describe("the muscles trained", () => {
  test("a set done counts once for what it is for and half for what helps", () => {
    const { sets, unknown } = muscleSets([
      workout("2026-12-01", { Squat: [set(), set(), set(false)], "Sled drag": [set()], "sled drag": [set()] }),
    ]);
    expect(sets).toMatchObject({ legs: 2, core: 1, chest: 0 });
    expect(unknown).toEqual(["Sled drag"]);
  });

  test("a week as it is, and more than one as an average week from the first workout", () => {
    const workouts = [
      workout("2026-12-22", { Squat: [set(), set()] }),
      workout("2026-12-15", { Squat: [set(), set(), set(), set()] }),
    ];
    expect(muscleWeek(workouts, { from: "2026-12-21", to: "2026-12-22" })).toMatchObject({
      sets: { legs: 2 },
      total: 2,
      average: false,
    });
    // Two weeks from the 15th, though the time goes back to the 1st.
    expect(muscleWeek(workouts, { from: "2026-12-01", to: "2026-12-28" })).toMatchObject({
      sets: { legs: 3 },
      total: 3,
      average: true,
    });
    expect(muscleWeek([], { from: "2026-12-01", to: "2026-12-28" })).toMatchObject({ total: 0, average: false });
  });
});

describe("the ready-made routines", () => {
  test("each can be saved as it is, and is made of exercises that are known", () => {
    expect(new Set(programs.map(({ id }) => id)).size).toBe(programs.length);
    for (const { routines } of programs)
      for (const routine of routines) {
        expect(routineCreate.safeParse(routine).success, routine.name).toBe(true);
        for (const { name, kind } of routine.exercises) {
          expect(worksOf(name), name).not.toBeNull();
          expect(kind ?? "weight", name).toBe(kindFor([], [], name));
        }
      }
  });
});
