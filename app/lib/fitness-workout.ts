// A workout while it is being done: what a tick, a step of a number and finishing
// early do to its sets, and what a finished exercise says in a line. Pure, for
// components/fitness/WorkoutDialog.tsx; what a workout is, is lib/fitness-types.ts's.

import {
  countOf,
  counts,
  foldName,
  formatKg,
  formatSeconds,
  isLive,
  kindOf,
  roundTo,
  workoutDone,
  workoutSummary,
  type Routine,
  type RoutineExercise,
  type Workout,
  type WorkoutExercise,
  type WorkoutSet,
} from "./fitness-types";
import { trained } from "./fitness-goals";

/** A number one step up or down from what it was (nothing: from 0), kept within its limits. */
export const stepped = (from: number | null, by: number, min: number, max: number) =>
  Math.min(max, Math.max(min, roundTo((from ?? 0) + by, 0.01)));

/**
 * An exercise's sets once set `index` is ticked off. At another weight than it was
 * planned with, the later ones still to do that were planned with that weight too,
 * and still have it, take the new one: 62.5 kg in the first set is 62.5 in the
 * next. Sets that are done, planned with another weight or changed since stay.
 * `planned`: what each was going to be lifted at when the workout was opened; a set
 * left empty is going to be what it was the last time (`lastKg`).
 */
export function carryWeight(
  sets: readonly WorkoutSet[],
  index: number,
  planned: readonly (number | null)[],
  lastKg: readonly (number | null)[] = [],
): WorkoutSet[] {
  const weightKg = sets[index]?.weightKg ?? null;
  const plan = planned[index] ?? null;
  if (weightKg === null || weightKg === plan) return [...sets];
  return sets.map((set, i) => {
    const now = set.weightKg ?? lastKg[i] ?? null;
    return i > index && !set.done && now === (planned[i] ?? null) && now === plan ? { ...set, weightKg } : set;
  });
}

/** How much more to try, by how heavy it is already: a dumbbell goes up by a kilo or two, a heavy bar by five. */
const stepUp = (kg: number) => (kg < 10 ? 1 : kg < 20 ? 2 : kg < 100 ? 2.5 : 5);

/**
 * The weight to try next in an exercise, once every set its routine asks for was done
 * the last time with all of its reps, at the same weight. Null while there is still
 * something to do at that weight, or for one that isn't counted in a weight.
 */
export function nextWeight(
  last: readonly WorkoutSet[],
  target: Pick<RoutineExercise, "sets" | "reps" | "kind">,
): number | null {
  if (kindOf(target) !== "weight") return null;
  const top = Math.max(0, ...last.map((set) => set.weightKg ?? 0));
  const there = last.filter((set) => set.weightKg === top && (set.reps ?? 0) >= target.reps);
  return top > 0 && there.length >= target.sets ? roundTo(top + stepUp(top), 0.01) : null;
}

/** More than this and it was left open, not going on; less than this for each set and it was written down afterwards. */
const longestS = 4 * 3600;
const leastASetS = 20;

/**
 * How long a workout took, in seconds, when changing its exercises to these is what
 * finishes it: from when it was started. Null when it isn't, or when that says nothing.
 */
export function timeTaken(
  workout: Workout,
  exercises: readonly WorkoutExercise[],
  today: string,
  now = Date.now(),
): number | null {
  const after = { exercises: [...exercises] };
  if (!isLive(workout, today, now) || workoutDone(workout) || !workoutDone(after)) return null;
  const seconds = Math.round((now - Date.parse(workout.createdAt)) / 1000);
  return seconds >= workoutSummary(after).sets * leastASetS && seconds <= longestS ? seconds : null;
}

/** What a workout did more of than the one before it: "320 kg more than last time", or reps without a weight; null for nothing. */
export function moreThan(workout: Pick<Workout, "exercises">, last: Pick<Workout, "exercises">): string | null {
  const [now, then] = [workoutSummary(workout).volumeKg, workoutSummary(last).volumeKg];
  if (now && then) return now > then ? `${formatKg(now - then)} more than last time` : null;
  const reps = ({ exercises }: Pick<Workout, "exercises">) =>
    exercises.reduce((sum, e) => sum + e.sets.reduce((all, set) => all + (counts(set) ? (set.reps ?? 0) : 0), 0), 0);
  const more = reps(workout) - reps(last);
  return !now && !then && more > 0 ? `${countOf(more, "more rep")} than last time` : null;
}

/** The last workout with something done from a routine; `workouts` newest first. */
export const lastOf = (routine: Pick<Routine, "id">, workouts: readonly Workout[]) =>
  workouts.find((workout) => workout.routineId === routine.id && trained(workout));

/** The routine whose turn it is: the one done least recently, or never (the first of those). */
export function nextRoutine<R extends Pick<Routine, "id">>(
  routines: readonly R[],
  workouts: readonly Workout[],
): R | undefined {
  const dates = new Map(routines.map((routine) => [routine.id, lastOf(routine, workouts)?.date ?? ""]));
  return [...routines].sort((a, b) => dates.get(a.id)!.localeCompare(dates.get(b.id)!))[0];
}

/** An exercise finished: it has sets, and every one of them counts. */
export const exerciseDone = (exercise: Pick<WorkoutExercise, "sets">) =>
  exercise.sets.length > 0 && exercise.sets.every(counts);

/** "4 sets · 60 kg": a finished exercise in a line, with its heaviest weight, or else its most reps or longest set. */
export function exerciseLine(exercise: WorkoutExercise): string {
  const sets = exercise.sets.filter(counts);
  const most = (pick: (set: WorkoutSet) => number | null | undefined) => Math.max(0, ...sets.map((s) => pick(s) ?? 0));
  const kind = kindOf(exercise);
  const [kg, reps, seconds] = [most((s) => s.weightKg), most((s) => s.reps), most((s) => s.seconds)];
  const amount =
    seconds && (kind === "time" || !reps)
      ? formatSeconds(seconds)
      : kg
        ? `${kind === "bodyweight" ? "+" : ""}${formatKg(kg)}`
        : reps
          ? countOf(reps, "rep")
          : null;
  return [countOf(sets.length, "set"), amount].filter(Boolean).join(" · ");
}

/** A workout's exercises finished as they are: without the sets not done, or the exercises left with none. */
export const withoutLeft = (exercises: readonly WorkoutExercise[]): WorkoutExercise[] =>
  exercises.map((e) => ({ ...e, sets: e.sets.filter(counts) })).filter((e) => e.sets.length > 0);

/**
 * Undoes withoutLeft: `before` with what it took out back in its place, and what
 * changed since (a set edited, an exercise added or removed) as it is now.
 */
export function putBackLeft(now: readonly WorkoutExercise[], before: readonly WorkoutExercise[]): WorkoutExercise[] {
  const back = before.flatMap((was) => {
    const is = now.find((e) => e.id === was.id);
    // Taken out by the user since: it stays out. Taken out with all its sets: it comes back.
    if (!is) return was.sets.some(counts) ? [] : [was];
    const kept = [...is.sets];
    const sets = was.sets.flatMap((set) => (counts(set) ? kept.splice(0, 1) : [set]));
    return [{ ...is, sets: [...sets, ...kept] }];
  });
  return [...back, ...now.filter((e) => !before.some((was) => was.id === e.id))];
}

/** "Set 4", "Sets 3 and 4", "Sets 2 to 4": sets by their number, from their places in the list. */
export function setNumbers(places: readonly number[]): string {
  const numbers = [...places].sort((a, b) => a - b).map((place) => place + 1);
  if (numbers.length < 2) return `Set ${numbers[0] ?? ""}`.trim();
  return numbers.length === 2
    ? `Sets ${numbers[0]} and ${numbers[1]}`
    : `Sets ${numbers[0]} to ${numbers[numbers.length - 1]}`;
}

/** The workout a set (`${exerciseId}:${index}`) is in, while it still is. `gone`: its exercise or workout waits for its Undo. */
export function workoutOfSet<W extends Pick<Workout, "id" | "exercises">>(
  set: string,
  workouts: readonly W[],
  gone: (exerciseId: string, workoutId: string) => boolean = () => false,
): W | undefined {
  const at = set.lastIndexOf(":");
  const exerciseId = set.slice(0, at);
  const index = Number(set.slice(at + 1));
  return workouts.find((workout) =>
    workout.exercises.some((e) => e.id === exerciseId && index < e.sets.length && !gone(e.id, workout.id)),
  );
}

/** What each exercise was done with the last time, by its folded name; `workouts` newest first, as the app has them. */
export function lastSets(workouts: readonly Workout[]): ReadonlyMap<string, WorkoutSet[]> {
  const found = new Map<string, WorkoutSet[]>();
  // The same few names in every workout: folded once each.
  const folded = new Map<string, string>();
  for (const workout of workouts) {
    const here = new Map<string, WorkoutSet[]>();
    for (const exercise of workout.exercises) {
      const sets = exercise.sets.filter(counts);
      if (!sets.length) continue;
      const name = folded.get(exercise.name) ?? foldName(exercise.name);
      folded.set(exercise.name, name);
      if (!found.has(name)) here.set(name, [...(here.get(name) ?? []), ...sets]);
    }
    for (const [name, sets] of here) found.set(name, sets);
  }
  return found;
}
