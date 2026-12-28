// The exercises Fitness knows by itself: what most people do at a gym or at home, how
// each is counted and the muscles it works. The forms suggest them, a new one is
// counted as it should be, and Progress says how much each muscle was worked. Nothing
// limits what can be written: any other name is an exercise too. And the ready-made
// routines made of them (components/fitness/ProgramsDialog.tsx). Pure, and unit tested.

import { daysUntil } from "./fitness-goals";
import type { Range } from "./fitness-stats";
import {
  counts,
  foldName,
  knownExercises,
  knownKind,
  type ExerciseKind,
  type Routine,
  type RoutineExercise,
  type RoutineFields,
  type Workout,
} from "./fitness-types";

export const muscles = ["chest", "back", "shoulders", "arms", "core", "legs"] as const;
export type Muscle = (typeof muscles)[number];
export const muscleLabels: Record<Muscle, string> = {
  chest: "Chest",
  back: "Back",
  shoulders: "Shoulders",
  arms: "Arms",
  core: "Core",
  legs: "Legs",
};

/** What a set of an exercise works: the muscles it is for, and those that help. */
export type Works = { main: readonly Muscle[]; also?: readonly Muscle[] };

type KnownExercise = Works & {
  name: string;
  /** Weight and reps, without it. */
  kind?: ExerciseKind;
  /** What else it is called, some of it in Portuguese; or a word that says enough of others with it. */
  aka?: readonly string[];
};

const known: readonly KnownExercise[] = [
  // Chest
  { name: "Bench press", main: ["chest"], also: ["arms", "shoulders"], aka: ["bench", "chest press", "supino"] },
  { name: "Incline bench press", main: ["chest"], also: ["shoulders", "arms"], aka: ["supino inclinado"] },
  { name: "Dumbbell bench press", main: ["chest"], also: ["arms", "shoulders"] },
  { name: "Incline dumbbell press", main: ["chest"], also: ["shoulders", "arms"], aka: ["incline press"] },
  { name: "Chest fly", main: ["chest"], aka: ["fly", "flye", "flies", "pec deck", "cable crossover", "aberturas"] },
  {
    name: "Push-up",
    main: ["chest"],
    also: ["arms", "core"],
    kind: "bodyweight",
    aka: ["press up", "flexao", "flexoes"],
  },
  { name: "Dip", main: ["chest", "arms"], kind: "bodyweight", aka: ["fundos"] },
  // Back
  { name: "Pull-up", main: ["back"], also: ["arms"], kind: "bodyweight", aka: ["elevacoes na barra"] },
  { name: "Chin-up", main: ["back"], also: ["arms"], kind: "bodyweight" },
  { name: "Lat pulldown", main: ["back"], also: ["arms"], aka: ["pulldown", "pull down", "puxada"] },
  { name: "Barbell row", main: ["back"], also: ["arms"], aka: ["row", "bent over row", "remada"] },
  { name: "Dumbbell row", main: ["back"], also: ["arms"] },
  { name: "Seated cable row", main: ["back"], also: ["arms"] },
  { name: "Inverted row", main: ["back"], also: ["arms"], kind: "bodyweight" },
  { name: "Deadlift", main: ["back", "legs"], also: ["core"], aka: ["peso morto", "levantamento terra"] },
  { name: "Back extension", main: ["back"], also: ["legs"], kind: "bodyweight", aka: ["hyperextension", "superman"] },
  { name: "Shrug", main: ["back"], aka: ["encolhimento"] },
  // Shoulders
  {
    name: "Overhead press",
    main: ["shoulders"],
    also: ["arms"],
    aka: ["shoulder press", "military press", "ohp", "press militar", "desenvolvimento"],
  },
  { name: "Dumbbell shoulder press", main: ["shoulders"], also: ["arms"], aka: ["arnold press"] },
  { name: "Lateral raise", main: ["shoulders"], aka: ["side raise", "elevacao lateral", "elevacoes laterais"] },
  { name: "Front raise", main: ["shoulders"], aka: ["elevacao frontal", "elevacoes frontais"] },
  { name: "Rear delt fly", main: ["shoulders"], also: ["back"], aka: ["rear delt", "reverse fly", "delt"] },
  { name: "Face pull", main: ["shoulders"], also: ["back"] },
  { name: "Pike push-up", main: ["shoulders"], also: ["arms"], kind: "bodyweight" },
  // Arms
  { name: "Biceps curl", main: ["arms"], aka: ["curl", "bicep", "rosca"] },
  { name: "Hammer curl", main: ["arms"] },
  { name: "Preacher curl", main: ["arms"] },
  { name: "Triceps pushdown", main: ["arms"], aka: ["pushdown", "push down", "tricep"] },
  { name: "Triceps extension", main: ["arms"] },
  { name: "Skull crusher", main: ["arms"] },
  { name: "Close-grip bench press", main: ["arms"], also: ["chest"] },
  // Legs
  { name: "Squat", main: ["legs"], also: ["core"], aka: ["agachamento"] },
  { name: "Front squat", main: ["legs"], also: ["core"] },
  { name: "Goblet squat", main: ["legs"], also: ["core"] },
  { name: "Hack squat", main: ["legs"] },
  { name: "Bodyweight squat", main: ["legs"], kind: "bodyweight", aka: ["air squat"] },
  { name: "Bulgarian split squat", main: ["legs"], aka: ["split squat"] },
  {
    name: "Romanian deadlift",
    main: ["legs"],
    also: ["back"],
    aka: ["rdl", "stiff leg deadlift", "peso morto romeno"],
  },
  { name: "Leg press", main: ["legs"], aka: ["prensa"] },
  { name: "Leg extension", main: ["legs"], aka: ["leg", "perna"] },
  { name: "Leg curl", main: ["legs"], aka: ["hamstring curl"] },
  { name: "Lunge", main: ["legs"], aka: ["afundo"] },
  { name: "Step-up", main: ["legs"] },
  { name: "Hip thrust", main: ["legs"], aka: ["hip", "glute"] },
  { name: "Glute bridge", main: ["legs"], kind: "bodyweight" },
  { name: "Calf raise", main: ["legs"], aka: ["calf", "calve", "gemeo"] },
  { name: "Kettlebell swing", main: ["legs"], also: ["back"] },
  { name: "Wall sit", main: ["legs"], kind: "time" },
  { name: "Burpee", main: ["legs"], also: ["chest", "core"], kind: "bodyweight" },
  // Core
  { name: "Plank", main: ["core"], kind: "time", aka: ["prancha"] },
  { name: "Side plank", main: ["core"], kind: "time" },
  { name: "Crunch", main: ["core"], kind: "bodyweight", aka: ["sit up", "abdominal", "abdominai", "ab"] },
  { name: "Hanging leg raise", main: ["core"], kind: "bodyweight", aka: ["leg raise", "knee raise"] },
  { name: "Russian twist", main: ["core"], kind: "bodyweight" },
  { name: "Dead bug", main: ["core"], kind: "bodyweight" },
  { name: "Ab wheel rollout", main: ["core"], kind: "bodyweight" },
  { name: "Mountain climber", main: ["core"], also: ["legs"], kind: "time" },
  {
    name: "Farmer’s walk",
    main: ["core"],
    also: ["arms", "legs"],
    kind: "time",
    aka: ["farmer walk", "farmers carry"],
  },
];

/** The words of a name as they are compared: without accents, hyphens or a plural's s ("Push-ups" is "push up"). */
const wordsOf = (name: string) =>
  foldName(name)
    .replace(/[’']/g, "")
    .replace(/[^\p{Letter}\p{Number}]+/gu, " ")
    .trim()
    .split(" ")
    .map((word) => (word.length < 3 ? word : word.replace(/(ch|sh|ss)es$/, "$1").replace(/s$/, "")))
    .join(" ");

/** Every name they go by, the one with the most to say first: "leg curl" is a leg curl, not a curl. */
const byName = known
  .flatMap((exercise) => [exercise.name, ...(exercise.aka ?? [])].map((name) => ({ words: wordsOf(name), exercise })))
  .sort((a, b) => b.words.length - a.words.length);

const found = new Map<string, KnownExercise | null>();

/** The exercise a name is of, or is a kind of ("Bench press (machine)"); null for one that isn't known. */
function exerciseNamed(name: string): KnownExercise | null {
  const kept = found.get(name);
  if (kept !== undefined) return kept;
  const words = ` ${wordsOf(name)} `;
  const exercise = byName.find((other) => words.includes(` ${other.words} `))?.exercise ?? null;
  // On the server they are everybody's: it doesn't keep them for ever.
  if (found.size >= 1000) found.clear();
  found.set(name, exercise);
  return exercise;
}

/** The muscles an exercise works; null when it isn't known. */
export function worksOf(name: string): Works | null {
  const exercise = exerciseNamed(name);
  return exercise && { main: exercise.main, also: exercise.also };
}

/** What the forms suggest: the names the user has written, then the others known, A to Z in each. */
export function suggestedExercises(routines: readonly Routine[], workouts: readonly Workout[]): string[] {
  const own = knownExercises(routines, workouts);
  const written = new Set(own.map(wordsOf));
  const others = known.map(({ name }) => name).filter((name) => !written.has(wordsOf(name)));
  return [...own, ...others.sort((a, b) => a.localeCompare(b, "en"))];
}

/** How an exercise is counted: as the user had it, or as one known by just that name; null for any other. */
export function kindFor(routines: readonly Routine[], workouts: readonly Workout[], name: string): ExerciseKind | null {
  const own = knownKind(routines, workouts, name);
  if (own) return own;
  const words = wordsOf(name);
  const exercise = known.find((other) => wordsOf(other.name) === words);
  return exercise ? (exercise.kind ?? "weight") : null;
}

// --- How much each muscle was worked ---------------------------------------------------

/** What a set counts for in a muscle that only helps. */
const helped = 0.5;

/**
 * The sets done for each muscle in some workouts: whole for those an exercise is
 * for, half for those that help. And the exercises whose muscles aren't known.
 */
export function muscleSets(workouts: readonly Pick<Workout, "exercises">[]): {
  sets: Record<Muscle, number>;
  unknown: string[];
} {
  const sets = Object.fromEntries(muscles.map((muscle) => [muscle, 0])) as Record<Muscle, number>;
  const unknown = new Map<string, string>();
  for (const workout of workouts)
    for (const exercise of workout.exercises) {
      const done = exercise.sets.filter(counts).length;
      if (!done) continue;
      const works = exerciseNamed(exercise.name);
      if (!works) {
        const key = foldName(exercise.name);
        if (!unknown.has(key)) unknown.set(key, exercise.name);
        continue;
      }
      for (const muscle of works.main) sets[muscle] += done;
      for (const muscle of works.also ?? []) sets[muscle] += done * helped;
    }
  return { sets, unknown: [...unknown.values()] };
}

/**
 * What each muscle got in a time: the sets done in it, or an average week's of
 * them when it is longer than a week, from the first workout there is.
 */
export function muscleWeek(
  workouts: readonly Pick<Workout, "date" | "exercises">[],
  range: Range,
): ReturnType<typeof muscleSets> & {
  /** The sets done, each once. */ total: number;
  /** An average week's. */ average: boolean;
} {
  const inside = workouts.filter(({ date }) => date >= range.from && date <= range.to);
  const { sets, unknown } = muscleSets(inside);
  const total = inside.reduce(
    (sum, { exercises }) => sum + exercises.reduce((n, exercise) => n + exercise.sets.filter(counts).length, 0),
    0,
  );
  const first = workouts.reduce((min, { date }) => (date < min ? date : min), range.to);
  const days = daysUntil(range.to, first > range.from ? first : range.from) + 1;
  const weeks = Math.max(1, days / 7);
  for (const muscle of muscles) sets[muscle] /= weeks;
  return { sets, unknown, total: total / weeks, average: weeks > 1 };
}

// --- Ready-made routines -----------------------------------------------------------------

export type Program = {
  /** In its panel's address (program:<id>), for good. */
  id: string;
  name: string;
  /** How often: "2 or 3 days a week". */
  days: string;
  /** What it is, in a line. */
  note: string;
  routines: RoutineFields[];
};

/** An exercise of a program, counted as it is known: "Plank" with 45 is 45 seconds. */
function plan(name: string, sets: number, amount: number): RoutineExercise {
  const kind = known.find((exercise) => exercise.name === name)?.kind;
  if (kind === "time") return { name, sets, reps: 8, kind, seconds: amount };
  return { name, sets, reps: amount, ...(kind ? { kind } : {}) };
}

const routine = (name: string, ...exercises: [name: string, sets: number, amount: number][]): RoutineFields => ({
  name,
  exercises: exercises.map((exercise) => plan(...exercise)),
  notes: "",
});

export const programs: readonly Program[] = [
  {
    id: "full-body",
    name: "Full body",
    days: "2 or 3 days a week",
    note: "Everything each time: the one to start with.",
    routines: [
      routine(
        "Full body A",
        ["Squat", 3, 8],
        ["Bench press", 3, 8],
        ["Lat pulldown", 3, 10],
        ["Lateral raise", 3, 12],
        ["Plank", 3, 30],
      ),
      routine(
        "Full body B",
        ["Romanian deadlift", 3, 8],
        ["Overhead press", 3, 8],
        ["Seated cable row", 3, 10],
        ["Leg press", 3, 10],
        ["Crunch", 3, 12],
      ),
    ],
  },
  {
    id: "push-pull-legs",
    name: "Push, pull, legs",
    days: "3 to 6 days a week",
    note: "A third of the body each time, for longer rests between.",
    routines: [
      routine(
        "Push",
        ["Bench press", 4, 8],
        ["Overhead press", 3, 8],
        ["Incline dumbbell press", 3, 10],
        ["Lateral raise", 3, 12],
        ["Triceps pushdown", 3, 12],
      ),
      routine(
        "Pull",
        ["Deadlift", 3, 5],
        ["Lat pulldown", 3, 10],
        ["Barbell row", 3, 8],
        ["Face pull", 3, 15],
        ["Biceps curl", 3, 12],
      ),
      routine(
        "Legs",
        ["Squat", 4, 8],
        ["Romanian deadlift", 3, 8],
        ["Leg press", 3, 10],
        ["Leg curl", 3, 12],
        ["Calf raise", 4, 12],
      ),
    ],
  },
  {
    id: "upper-lower",
    name: "Upper and lower",
    days: "4 days a week",
    note: "Each half of the body twice.",
    routines: [
      routine(
        "Upper",
        ["Bench press", 4, 8],
        ["Barbell row", 4, 8],
        ["Overhead press", 3, 10],
        ["Lat pulldown", 3, 10],
        ["Biceps curl", 3, 12],
        ["Triceps pushdown", 3, 12],
      ),
      routine(
        "Lower",
        ["Squat", 4, 8],
        ["Romanian deadlift", 3, 8],
        ["Leg press", 3, 10],
        ["Leg curl", 3, 12],
        ["Calf raise", 4, 12],
        ["Plank", 3, 45],
      ),
    ],
  },
  {
    id: "home",
    name: "At home",
    days: "2 or 3 days a week",
    note: "Nothing needed but a bit of floor.",
    routines: [
      routine(
        "Home A",
        ["Push-up", 3, 10],
        ["Bodyweight squat", 3, 15],
        ["Glute bridge", 3, 15],
        ["Plank", 3, 30],
        ["Dead bug", 3, 10],
      ),
      routine(
        "Home B",
        ["Pike push-up", 3, 8],
        ["Lunge", 3, 12],
        ["Mountain climber", 3, 30],
        ["Side plank", 3, 20],
        ["Burpee", 3, 8],
      ),
    ],
  },
];
