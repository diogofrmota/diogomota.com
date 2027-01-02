"use client";
import { useQuery, type QueryClient } from "@tanstack/react-query";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { defineChanges, setupChanges, unlessGone, useChanges } from "@/components/common/changes";
import type { useUndo } from "@/components/common/Undo";
import { apiRequest } from "@/lib/api-request";
import { localParts } from "@/lib/calendar";
import { firstDay, goalsToKeep, withoutHealthCards } from "@/lib/fitness-goals";
import {
  changeExercise,
  completeFitness,
  dayOf,
  foldName,
  isEmptyDay,
  sortFitness,
  withDay,
  withoutHealthData,
  workoutInProgress,
  workoutFromRoutine,
  type Day,
  type DayFields,
  type ExerciseChange,
  type FitnessData,
  type FitnessSettings,
  type Goals,
  type LiftGoal,
  type LiftGoalFields,
  type Maintenance,
  type Meal,
  type MealFields,
  type Race,
  type RaceFields,
  type Routine,
  type RoutineExercise,
  type RoutineFields,
  type Run,
  type RunFields,
  type Supplement,
  type Workout,
  type WorkoutChange,
  type WorkoutExercise,
} from "@/lib/fitness-types";
import { timeTaken } from "@/lib/fitness-workout";

// The Fitness app's data for the whole app (FitnessApp): the user's routines,
// workouts, runs, supplements, meals, daily log, goals and settings, in one answer, loaded with
// the app, again when the page is shown again, and kept in this browser for
// offline use (components/common/QueryProvider).
//
// Changes show at once, and wait in this browser for the connection
// (components/common/changes.ts). Each is safe to send twice: they set values,
// not add to them (a glass of water sends the day's new total).

/** Calls /api/fitness{path} and returns its data, or throws an ApiError with its message. */
function fitnessRequest<T>(
  path: string,
  options: { method?: string; body?: object; signal?: AbortSignal; queued?: boolean } = {},
): Promise<T> {
  return apiRequest<T>(`/api/fitness${path}`, { ...options, fallback: "Something went wrong. Try again." });
}

const fitnessKey = ["fitness", "/"] as const;

type Change =
  | { kind: "routine-create"; routine: Routine }
  | { kind: "routine-update"; id: string; fields: Partial<RoutineFields> }
  | { kind: "routine-delete"; id: string }
  | { kind: "workout-create"; workout: Workout }
  | { kind: "workout-update"; id: string; fields: WorkoutChange }
  | { kind: "workout-delete"; id: string }
  | { kind: "run-create"; run: Run }
  | { kind: "run-update"; id: string; fields: Partial<RunFields> }
  | { kind: "run-delete"; id: string }
  | { kind: "race-create"; race: Race }
  | { kind: "race-update"; id: string; fields: Partial<RaceFields> }
  | { kind: "race-delete"; id: string }
  | { kind: "lift-goal-create"; goal: LiftGoal }
  | { kind: "lift-goal-update"; id: string; fields: Partial<LiftGoalFields> }
  | { kind: "lift-goal-delete"; id: string }
  | { kind: "supplement-create"; supplement: Supplement }
  | { kind: "supplement-delete"; id: string }
  | { kind: "meal-create"; meal: Meal }
  | { kind: "meal-update"; id: string; fields: Partial<MealFields> }
  | { kind: "meal-delete"; id: string }
  | { kind: "maintenance"; maintenance: Maintenance | null }
  | { kind: "day"; date: string; fields: DayFields }
  | { kind: "goals"; fields: Partial<Goals> }
  | { kind: "exercise"; exercise: ExerciseChange }
  | { kind: "settings"; fields: Partial<FitnessSettings> }
  | { kind: "health-consent"; allowed: boolean };

/** Those that log something done: what they bring is celebrated (Celebrations.tsx). Meals aren't: kcal are no goal. */
const logs: ReadonlySet<Change["kind"]> = new Set([
  "day",
  "workout-create",
  "workout-update",
  "run-create",
  "run-update",
]);

const upsert = <T extends { id: string }>(items: readonly T[], item: T) => [
  ...items.filter((other) => other.id !== item.id),
  item,
];
const patch = <T extends { id: string }>(items: readonly T[], id: string, fields: Partial<NoInfer<T>>) =>
  items.map((item) => (item.id === id ? { ...item, ...fields } : item));
const without = <T extends { id: string }>(items: readonly T[], id: string) => items.filter((item) => item.id !== id);

function withDayChanged(data: FitnessData, day: Day): FitnessData {
  const others = data.days.filter((other) => other.date !== day.date);
  return { ...data, days: isEmptyDay(day) ? others : [...others, day] };
}

/** The data after a change that may measure the days and weeks by something else: those before today keep what it was. */
function keepingGoals(before: FitnessData, after: FitnessData): FitnessData {
  const kept = goalsToKeep(before, after, { today: localParts(new Date()).date, since: firstDay(before) });
  return kept ? { ...after, earlierGoals: [...after.earlierGoals, kept] } : after;
}

// A change applied on screen, before the server has it.
function applyChange(kept: FitnessData, change: Change): FitnessData {
  const data = completeFitness(kept);
  switch (change.kind) {
    case "routine-create":
      return { ...data, routines: upsert(data.routines, change.routine) };
    case "routine-update":
      return { ...data, routines: patch(data.routines, change.id, change.fields) };
    case "routine-delete":
      return {
        ...data,
        routines: without(data.routines, change.id),
        workouts: data.workouts.map((w) => (w.routineId === change.id ? { ...w, routineId: null } : w)),
      };
    case "workout-create":
      return { ...data, workouts: upsert(data.workouts, change.workout) };
    case "workout-update":
      return { ...data, workouts: patch(data.workouts, change.id, change.fields) };
    case "workout-delete":
      return { ...data, workouts: without(data.workouts, change.id) };
    case "run-create":
      return { ...data, runs: upsert(data.runs, change.run) };
    case "run-update":
      return { ...data, runs: patch(data.runs, change.id, change.fields) };
    case "run-delete":
      return { ...data, runs: without(data.runs, change.id) };
    case "race-create":
      return { ...data, races: upsert(data.races, change.race) };
    case "race-update":
      return { ...data, races: patch(data.races, change.id, change.fields) };
    case "race-delete":
      return {
        ...data,
        races: without(data.races, change.id),
        runs: data.runs.map((run) => (run.raceId === change.id ? { ...run, raceId: null } : run)),
      };
    case "lift-goal-create":
      return { ...data, liftGoals: upsert(data.liftGoals, change.goal) };
    case "lift-goal-update":
      return { ...data, liftGoals: patch(data.liftGoals, change.id, change.fields) };
    case "lift-goal-delete":
      return { ...data, liftGoals: without(data.liftGoals, change.id) };
    case "supplement-create":
      return { ...data, supplements: upsert(data.supplements, change.supplement) };
    case "supplement-delete":
      return { ...data, supplements: without(data.supplements, change.id) };
    case "meal-create":
      return { ...data, meals: upsert(data.meals, change.meal) };
    case "meal-update":
      return { ...data, meals: patch(data.meals, change.id, change.fields) };
    case "meal-delete":
      return { ...data, meals: without(data.meals, change.id) };
    case "maintenance":
      return { ...data, maintenance: change.maintenance };
    case "day":
      return withDayChanged(data, withDay(dayOf(data.days, change.date), change.fields));
    case "goals": {
      const goals = { ...data.goals, ...change.fields };
      // As on the server: the weight it started from goes with the goal weight.
      if (change.fields.weightKg === null) goals.weightStartKg = null;
      return keepingGoals(data, { ...data, goals });
    }
    case "exercise": {
      const changed = <T extends { exercises: WorkoutExercise[] | RoutineExercise[] }>(item: T): T => ({
        ...item,
        exercises: changeExercise<WorkoutExercise | RoutineExercise>(item.exercises, change.exercise),
      });
      const names = [change.exercise.from, change.exercise.to].map(foldName);
      return {
        ...data,
        routines: data.routines.map(changed),
        workouts: data.workouts.map(changed),
        liftGoals: data.liftGoals.map((goal) =>
          names.includes(foldName(goal.exercise)) ? { ...goal, exercise: change.exercise.to } : goal,
        ),
      };
    }
    case "settings":
      return keepingGoals(data, { ...data, settings: { ...data.settings, ...change.fields } });
    case "health-consent":
      if (change.allowed) return keepingGoals(data, { ...data, healthConsent: true });
      return {
        ...data,
        healthConsent: false,
        earlierGoals: withoutHealthCards(data.earlierGoals),
        supplements: [],
        maintenance: null,
        goals: { ...data.goals, weightKg: null, weightStartKg: null },
        days: data.days.map(withoutHealthData).filter((day) => !isEmptyDay(day)),
      };
  }
}

function send(change: Change): Promise<unknown> {
  const request = <T,>(path: string, options: { method: string; body?: object }) =>
    fitnessRequest<T>(path, { ...options, queued: true });
  switch (change.kind) {
    case "routine-create": {
      const { id, name, exercises, notes } = change.routine;
      return request<Routine>("/routines", { method: "POST", body: { id, name, exercises, notes } });
    }
    case "routine-update":
      return request<Routine>(`/routines/${change.id}`, { method: "PATCH", body: change.fields });
    case "routine-delete":
      return request<null>(`/routines/${change.id}`, { method: "DELETE" }).catch(unlessGone);
    case "workout-create": {
      const { id, date, name, routineId, exercises, notes, durationS } = change.workout;
      return request<Workout>("/workouts", {
        method: "POST",
        body: { id, date, name, routineId, exercises, notes, durationS },
      });
    }
    case "workout-update":
      return request<Workout>(`/workouts/${change.id}`, { method: "PATCH", body: change.fields });
    case "workout-delete":
      return request<null>(`/workouts/${change.id}`, { method: "DELETE" }).catch(unlessGone);
    case "run-create": {
      const { id, date, distanceM, durationS, notes, kind, name, goalPaceS, raceId } = change.run;
      return request<Run>("/runs", {
        method: "POST",
        body: { id, date, distanceM, durationS, notes, kind, name, goalPaceS, raceId },
      });
    }
    case "run-update":
      return request<Run>(`/runs/${change.id}`, { method: "PATCH", body: change.fields });
    case "run-delete":
      return request<null>(`/runs/${change.id}`, { method: "DELETE" }).catch(unlessGone);
    case "race-create": {
      const { id, date, name, kind, distanceM, goalS, notes } = change.race;
      return request<Race>("/races", { method: "POST", body: { id, date, name, kind, distanceM, goalS, notes } });
    }
    case "race-update":
      return request<Race>(`/races/${change.id}`, { method: "PATCH", body: change.fields });
    case "race-delete":
      return request<null>(`/races/${change.id}`, { method: "DELETE" }).catch(unlessGone);
    case "lift-goal-create": {
      const { id, exercise, measure, target, reps, byDate } = change.goal;
      return request<LiftGoal>("/lift-goals", {
        method: "POST",
        body: { id, exercise, measure, target, reps, byDate },
      });
    }
    case "lift-goal-update":
      return request<LiftGoal>(`/lift-goals/${change.id}`, { method: "PATCH", body: change.fields });
    case "lift-goal-delete":
      return request<null>(`/lift-goals/${change.id}`, { method: "DELETE" }).catch(unlessGone);
    case "supplement-create": {
      const { id, name } = change.supplement;
      return request<Supplement>("/supplements", { method: "POST", body: { id, name } });
    }
    case "supplement-delete":
      return request<null>(`/supplements/${change.id}`, { method: "DELETE" }).catch(unlessGone);
    case "meal-create": {
      const { id, date, title, kcal } = change.meal;
      return request<Meal>("/meals", { method: "POST", body: { id, date, title, kcal } });
    }
    case "meal-update":
      return request<Meal>(`/meals/${change.id}`, { method: "PATCH", body: change.fields });
    case "meal-delete":
      return request<null>(`/meals/${change.id}`, { method: "DELETE" }).catch(unlessGone);
    case "maintenance":
      return request<Maintenance | null>("/maintenance", {
        method: "PATCH",
        body: { maintenance: change.maintenance },
      });
    case "day":
      return request<Day>(`/days/${change.date}`, { method: "PATCH", body: change.fields });
    case "goals":
      return request<Goals>("/goals", { method: "PATCH", body: change.fields });
    case "exercise":
      return request<null>("/exercises", { method: "PATCH", body: change.exercise });
    case "settings":
      return request<FitnessSettings>("/settings", { method: "PATCH", body: change.fields });
    case "health-consent":
      return request("/health-consent", { method: "PATCH", body: { allowed: change.allowed } });
  }
}

// The server's answer to a change, put in what it last sent.
function keepAnswer(kept: FitnessData, change: Change, answer: unknown): FitnessData {
  const data = completeFitness(kept);
  switch (change.kind) {
    case "routine-create":
    case "routine-update":
      return { ...data, routines: upsert(data.routines, answer as Routine) };
    case "workout-create":
    case "workout-update":
      return { ...data, workouts: upsert(data.workouts, answer as Workout) };
    case "run-create":
    case "run-update":
      return { ...data, runs: upsert(data.runs, answer as Run) };
    case "race-create":
    case "race-update":
      return { ...data, races: upsert(data.races, answer as Race) };
    case "lift-goal-create":
    case "lift-goal-update":
      return { ...data, liftGoals: upsert(data.liftGoals, answer as LiftGoal) };
    case "supplement-create":
      return { ...data, supplements: upsert(data.supplements, answer as Supplement) };
    case "meal-create":
    case "meal-update":
      return { ...data, meals: upsert(data.meals, answer as Meal) };
    case "day":
      return withDayChanged(data, answer as Day);
    case "goals":
      return keepingGoals(data, { ...data, goals: answer as Goals });
    case "settings":
      return keepingGoals(data, { ...data, settings: answer as FitnessSettings });
    default:
      return applyChange(data, change);
  }
}

const fitnessChanges = defineChanges<FitnessData, Change>({
  queryKey: fitnessKey,
  changeKey: ["fitness", "change"],
  scope: "fitness",
  apply: applyChange,
  send,
  keep: (data, change, answer) => sortFitness(keepAnswer(data, change, answer)),
  reloadKey: ["fitness"],
});

/** QueryProvider's setup. */
export const setupFitness = (client: QueryClient) => setupChanges(client, fitnessChanges);

/** Today in Lisbon (a calendar date), and again each minute, so a page left open past midnight moves on. */
function useToday(): string {
  const [today, setToday] = useState(() => localParts(new Date()).date);
  useEffect(() => {
    const look = () => setToday(localParts(new Date()).date);
    const timer = setInterval(look, 60_000);
    // A phone woken in the morning: at once, not up to a minute later, with yesterday's day still on screen.
    document.addEventListener("visibilitychange", look);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", look);
    };
  }, []);
  return today;
}

/** The id an exercise removed from a workout waits for its Undo under (in the workout's dialog). */
export const exerciseUndoId = (exerciseId: string) => `exercise:${exerciseId}`;
/** The id a set removed waits for its Undo under (in the workout's dialog, by its exercise). */
export const setUndoId = (exerciseId: string) => `set:${exerciseId}`;
/** The id a supplement removed waits for its Undo under (in Supplements). */
export const supplementUndoId = (supplementId: string) => `supplement:${supplementId}`;

/** The data without what was just deleted, while its Undo is there. */
function withoutHidden(data: FitnessData, hidden: ReadonlySet<string>): FitnessData {
  if (!hidden.size) return data;
  const kept = (item: { id: string }) => !hidden.has(item.id);
  return {
    ...data,
    routines: data.routines.filter(kept),
    workouts: data.workouts.filter(kept),
    runs: data.runs.filter(kept),
    races: data.races.filter(kept),
    liftGoals: data.liftGoals.filter(kept),
    meals: data.meals.filter(kept),
    supplements: data.supplements.filter(({ id }) => !hidden.has(supplementUndoId(id))),
  };
}

type FitnessContextValue = {
  /** Whose it is: what is typed in a form is kept under it (useFormDraft). */
  userId: string;
  /** Everything, newest workouts and runs first; null until it has loaded. */
  data: FitnessData | null;
  /**
   * The same without what waits for its Undo: what is shown and counted. One for
   * the whole app, so what is worked out from it (habits.ts) is worked out once.
   */
  counted: FitnessData | null;
  /** Today in Lisbon. */
  today: string;
  /** Why the last load failed ("" once one works), also while what was kept from before is shown. */
  loadError: string;
  /** Why the last refused change was undone. */
  error: string;
  dismissError: () => void;
  reload: () => void;
  createRoutine: (routine: Routine) => void;
  updateRoutine: (id: string, fields: Partial<RoutineFields>) => void;
  removeRoutine: (id: string) => void;
  createWorkout: (workout: Workout) => void;
  updateWorkout: (id: string, fields: WorkoutChange) => void;
  /** Changes a workout's exercises from what they are now (with the changes not sent yet); once that finishes it, how long it took is kept too. */
  updateExercises: (id: string, change: (exercises: WorkoutExercise[]) => WorkoutExercise[]) => void;
  removeWorkout: (id: string) => void;
  createRun: (run: Run) => void;
  updateRun: (id: string, fields: Partial<RunFields>) => void;
  removeRun: (id: string) => void;
  /** Plans a race; its result is a run with its id (raceId). */
  createRace: (race: Race) => void;
  updateRace: (id: string, fields: Partial<RaceFields>) => void;
  removeRace: (id: string) => void;
  createLiftGoal: (goal: LiftGoal) => void;
  updateLiftGoal: (id: string, fields: Partial<LiftGoalFields>) => void;
  removeLiftGoal: (id: string) => void;
  createSupplement: (supplement: Supplement) => void;
  removeSupplement: (id: string) => void;
  /** Adds a meal to its day. */
  createMeal: (meal: Meal) => void;
  updateMeal: (id: string, fields: Partial<MealFields>) => void;
  removeMeal: (id: string) => void;
  /** Keeps what the daily maintenance is worked out from; null deletes it. */
  setMaintenance: (maintenance: Maintenance | null) => void;
  /** Changes a day of the log from what it is now (a glass of water more, a supplement ticked off). */
  updateDay: (date: string, change: (day: Day) => DayFields) => void;
  updateGoals: (fields: Partial<Goals>) => void;
  /** Renames an exercise in every workout and routine, or changes how it is counted; one called that already joins it. */
  updateExercise: (exercise: ExerciseChange) => void;
  updateSettings: (fields: Partial<FitnessSettings>) => void;
  /** Allows body weight, supplements and the calculator's answers to be kept, or stops it, which deletes them. */
  setHealthConsent: (allowed: boolean) => void;
  /** Deletes wait for their Undo (components/common/Undo). */
  undo: ReturnType<typeof useUndo>;
  /** What is waiting for its Undo, hidden meanwhile: workouts', runs', routines', races', lift goals' and meals' ids, and exercise:<id>, supplement:<id>. */
  hidden: ReadonlySet<string>;
  /** How many times something done was logged on this device since the page loaded. */
  logged: RefObject<number>;
};

const FitnessContext = createContext<FitnessContextValue | null>(null);

export function useFitness(): FitnessContextValue {
  const value = useContext(FitnessContext);
  if (!value) throw new Error("useFitness must be used inside a FitnessProvider");
  return value;
}

/**
 * Starts a workout on a day and returns its id: from a routine (its exercises
 * and sets, at the weights of the last time), or an empty one, "Workout".
 * Opening it is the caller's (from a dialog, once that has closed).
 */
/** One started without a routine is called this until it is given a name. */
export const emptyWorkoutName = "Workout";

export function useStartWorkout() {
  const { data, createWorkout } = useFitness();
  return (date: string, routine?: Routine) => {
    const id = crypto.randomUUID();
    const createdAt = new Date().toISOString();
    createWorkout(
      routine
        ? workoutFromRoutine(routine, data?.workouts ?? [], { id, date, createdAt, newId: () => crypto.randomUUID() })
        : {
            id,
            date,
            name: emptyWorkoutName,
            routineId: null,
            exercises: [],
            notes: "",
            createdAt,
            updatedAt: createdAt,
          },
    );
    return id;
  };
}

/** The workout going on, not finished: Continue rather than Start. */
export function useWorkoutInProgress() {
  const { data, today, hidden } = useFitness();
  return useMemo(
    () => workoutInProgress(data?.workouts.filter((workout) => !hidden.has(workout.id)) ?? [], today),
    [data, today, hidden],
  );
}

export function FitnessProvider({ userId, children }: { userId: string; children: React.ReactNode }) {
  const query = useQuery({
    queryKey: fitnessKey,
    queryFn: ({ signal }) => fitnessRequest<FitnessData>("", { signal }),
    meta: { persist: true },
  });
  const {
    shown,
    latest,
    change: make,
    error,
    dismissError,
    reload,
    undo,
    hidden,
  } = useChanges(fitnessChanges, query.data);
  const logged = useRef(0);
  const change = useCallback(
    (next: Change) => {
      if (logs.has(next.kind)) logged.current++;
      make(next);
    },
    [make],
  );
  const data = useMemo(() => (shown ? sortFitness(shown) : null), [shown]);
  const counted = useMemo(() => data && withoutHidden(data, hidden), [data, hidden]);
  const today = useToday();

  const value = useMemo<FitnessContextValue>(() => {
    return {
      userId,
      data,
      counted,
      today,
      loadError: query.error?.message ?? "",
      error,
      dismissError,
      reload,
      createRoutine: (routine) => change({ kind: "routine-create", routine }),
      updateRoutine: (id, fields) => change({ kind: "routine-update", id, fields }),
      removeRoutine: (id) => change({ kind: "routine-delete", id }),
      createWorkout: (workout) => change({ kind: "workout-create", workout }),
      updateWorkout: (id, fields) => change({ kind: "workout-update", id, fields }),
      updateExercises: (id, next) => {
        const workout = latest.current?.workouts.find((w) => w.id === id);
        if (!workout) return;
        const exercises = next(workout.exercises);
        const durationS = timeTaken(workout, exercises, today);
        change({ kind: "workout-update", id, fields: durationS === null ? { exercises } : { exercises, durationS } });
      },
      removeWorkout: (id) => change({ kind: "workout-delete", id }),
      createRun: (run) => change({ kind: "run-create", run }),
      updateRun: (id, fields) => change({ kind: "run-update", id, fields }),
      removeRun: (id) => change({ kind: "run-delete", id }),
      createRace: (race) => change({ kind: "race-create", race }),
      updateRace: (id, fields) => change({ kind: "race-update", id, fields }),
      removeRace: (id) => change({ kind: "race-delete", id }),
      createLiftGoal: (goal) => change({ kind: "lift-goal-create", goal }),
      updateLiftGoal: (id, fields) => change({ kind: "lift-goal-update", id, fields }),
      removeLiftGoal: (id) => change({ kind: "lift-goal-delete", id }),
      createSupplement: (supplement) => change({ kind: "supplement-create", supplement }),
      removeSupplement: (id) => change({ kind: "supplement-delete", id }),
      createMeal: (meal) => change({ kind: "meal-create", meal }),
      updateMeal: (id, fields) => change({ kind: "meal-update", id, fields }),
      removeMeal: (id) => change({ kind: "meal-delete", id }),
      setMaintenance: (maintenance) => change({ kind: "maintenance", maintenance }),
      updateDay: (date, next) => {
        if (!latest.current) return;
        change({ kind: "day", date, fields: next(dayOf(latest.current.days, date)) });
      },
      updateGoals: (fields) => change({ kind: "goals", fields }),
      updateExercise: (exercise) => change({ kind: "exercise", exercise }),
      updateSettings: (fields) => change({ kind: "settings", fields }),
      setHealthConsent: (allowed) => change({ kind: "health-consent", allowed }),
      undo,
      hidden,
      logged,
    };
  }, [userId, data, counted, latest, today, query.error, error, dismissError, reload, change, undo, hidden]);

  return <FitnessContext value={value}>{children}</FitnessContext>;
}
