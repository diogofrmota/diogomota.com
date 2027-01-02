// The Fitness app's data, as the API sends it and the browser shows it, and the
// pure logic both use: reading numbers as typed, writing weights, distances,
// times and paces, a workout's summary, what was done last time, starting a
// workout from a routine, personal records, and the series the charts draw.
// No server or browser APIs here, so it is unit tested (test/).

import { dateLabel, datePlus, localParts } from "./calendar";

/**
 * How an exercise's sets are counted: a weight and reps, the body's own weight
 * (reps, and what is added to it, if anything), or time.
 */
export const exerciseKinds = ["weight", "bodyweight", "time"] as const;
export type ExerciseKind = (typeof exerciseKinds)[number];
export const kindLabels: Record<ExerciseKind, string> = {
  weight: "Weight and reps",
  bodyweight: "Body weight",
  time: "Time",
};

/** An exercise's kind: those from before there were kinds have a weight and reps. */
export const kindOf = (exercise: { kind?: ExerciseKind }): ExerciseKind => exercise.kind ?? "weight";

/**
 * One exercise of a routine: what to do, as a plan ("Bench press", 3 sets of 8).
 * A timed one's sets last `seconds` (its reps are there, unread, for the
 * previous version of the app).
 */
export type RoutineExercise = { name: string; sets: number; reps: number; kind?: ExerciseKind; seconds?: number };

/** A plan for a kind of day at the gym ("Push day"): its exercises, in order. */
export type Routine = {
  id: string;
  name: string;
  exercises: RoutineExercise[];
  notes: string;
  createdAt: string;
  updatedAt: string;
};

export type RoutineFields = Pick<Routine, "name" | "exercises" | "notes">;

/**
 * A set of a workout: it counts (history, records) once it is done. A body
 * weight exercise's weight is what was added to it; a timed one has seconds.
 */
export type WorkoutSet = { reps: number | null; weightKg: number | null; seconds?: number | null; done: boolean };

/** An exercise of a workout, with its sets in order. Its id is the client's, for the screen. */
export type WorkoutExercise = { id: string; name: string; sets: WorkoutSet[]; kind?: ExerciseKind };

/** A change to an exercise in every workout and routine: its name (`to`; an exercise that has it already joins it), and its kind. */
export type ExerciseChange = { from: string; to: string; kind?: ExerciseKind };

/** A day's session at the gym, from a routine (routineId) or empty. `date` is a Lisbon calendar date. */
export type Workout = {
  id: string;
  date: string;
  name: string;
  routineId: string | null;
  exercises: WorkoutExercise[];
  notes: string;
  /** How long it took, in seconds, when it was done here from start to end; null or missing when that isn't known. */
  durationS?: number | null;
  createdAt: string;
  updatedAt: string;
};

export type WorkoutChange = Partial<Pick<Workout, "date" | "name" | "exercises" | "notes" | "durationS">>;

/** What a run was: training, a race among friends or on one's own, or an official one, with a bib. */
export const runKinds = ["training", "casual", "official"] as const;
export type RunKind = (typeof runKinds)[number];
export const runKindLabels: Record<RunKind, string> = {
  training: "Training run",
  casual: "Casual race",
  official: "Official race",
};

/** A run: its day, distance in metres and time in seconds; what it was, and the pace it aimed for. */
export type Run = {
  id: string;
  date: string;
  distanceM: number;
  durationS: number;
  notes: string;
  kind: RunKind;
  /** A race's name ("Lisbon Half"); "" for none. */
  name: string;
  /** Seconds a km aimed for; null for none. */
  goalPaceS: number | null;
  /** The planned race this is the result of. */
  raceId: string | null;
  createdAt: string;
  updatedAt: string;
};

export type RunFields = Pick<
  Run,
  "date" | "distanceM" | "durationS" | "notes" | "kind" | "name" | "goalPaceS" | "raceId"
>;

/** A race to run, planned with the time aimed for. Once run, its result is the run with its id (raceId). */
export type Race = {
  id: string;
  date: string;
  name: string;
  kind: Exclude<RunKind, "training">;
  distanceM: number;
  /** The time aimed for, in seconds; null for none. */
  goalS: number | null;
  notes: string;
  createdAt: string;
  updatedAt: string;
};
export type RaceFields = Pick<Race, "date" | "name" | "kind" | "distanceM" | "goalS" | "notes">;

/** What a lift's goal counts: a weight (for some reps), reps in a set, or a set's seconds. */
export const liftMeasures = ["weight", "reps", "seconds"] as const;
export type LiftMeasure = (typeof liftMeasures)[number];

/** A goal for an exercise (matched by name): 100 kg for 5 reps, 12 pull-ups, a 2-minute plank. */
export type LiftGoal = {
  id: string;
  exercise: string;
  measure: LiftMeasure;
  /** Kilograms, reps or seconds. */
  target: number;
  /** With a weight: the reps to lift it for. 1 otherwise. */
  reps: number;
  /** The day to have it by; null for whenever. */
  byDate: string | null;
  createdAt: string;
  updatedAt: string;
};
export type LiftGoalFields = Pick<LiftGoal, "exercise" | "measure" | "target" | "reps" | "byDate">;

/** A supplement taken every day ("Creatine"): its name only. */
export type Supplement = { id: string; name: string; createdAt: string };

/**
 * A day of the log: steps and body weight (null: not logged), water, and the
 * supplements taken (ids).
 */
export type Day = { date: string; steps: number | null; waterMl: number; weightKg: number | null; taken: string[] };

export type DayFields = Partial<Omit<Day, "date">>;

/** Something eaten on a day (a Lisbon date): what it was, and its kcal. Nothing more is asked. */
export type Meal = { id: string; date: string; title: string; kcal: number; createdAt: string; updatedAt: string };
export type MealFields = Pick<Meal, "title" | "kcal">;

/** The sex in the formula of the daily maintenance, which has these two only. */
export const sexes = ["male", "female"] as const;
/** How much someone moves, from least to most (lib/fitness-diet.ts has what each says and comes to). */
export const activityLevels = ["sitting", "light", "moderate", "very", "extreme"] as const;
export type ActivityLevel = (typeof activityLevels)[number];

/**
 * What the daily maintenance is worked out from, with the body weight logged last
 * (lib/fitness-diet.ts). Health data: only kept once allowed.
 */
export type Maintenance = {
  sex: (typeof sexes)[number];
  /** The year, not the age: it stays right. */
  birthYear: number;
  heightCm: number;
  activity: ActivityLevel;
};

/** What to aim for: each day (water, steps), each week (workouts, distance run), at a run's pace, and the body weight. Null: no goal. */
export type Goals = {
  waterMl: number;
  steps: number;
  /** Health data, as body weight is: only kept once allowed. */
  weightKg: number | null;
  /** What it was when the goal was set, to show how far along it is. */
  weightStartKg: number | null;
  workoutsWeek: number;
  runWeekM: number | null;
  /** A training run's pace, in seconds a km. */
  runPaceS: number | null;
};

/** The cards of Diet and Workout that can each be hidden, in the order they are chosen. */
export const dayCards = ["water", "supplements", "weight", "steps", "challenge"] as const;
export type DayCard = (typeof dayCards)[number];
/** What may be kept as hidden: training too, from when it could be. It is what Workout is for, so it is always shown. */
export const hideableCards = ["training", ...dayCards] as const;
export type HideableCard = (typeof hideableCards)[number];
export const cardLabels: Record<DayCard, string> = {
  steps: "Steps",
  weight: "Body weight",
  supplements: "Supplements",
  water: "Water",
  challenge: "The week’s challenge",
};

/** The cards with a goal for the day, in the order a day's goals are shown. */
export const goalCards = ["steps", "water", "supplements", "weight"] as const satisfies readonly DayCard[];
export type GoalCard = (typeof goalCards)[number];
/** Those of health data, which only count once it may be kept. */
export const healthCards: readonly GoalCard[] = ["supplements", "weight"];

/** What the days and weeks are measured by: the goals they meet or not, and the cards whose goals count. */
export type Targets = Pick<Goals, "steps" | "waterMl" | "workoutsWeek"> & { cards: GoalCard[] };

/**
 * What they were measured by up to and including a day: kept when a goal, the
 * cards shown or what may be kept changes, so a harder goal or one more card counts
 * from then on, and never undoes the days before it.
 */
export type EarlierGoals = Targets & { until: string };

/** How the user set the app up. */
export type FitnessSettings = {
  /** The cards not shown in Diet and Workout. */
  hiddenCards: HideableCard[];
  /** The rest between sets, timed once one is ticked off; 0 for no timer. */
  restSeconds: number;
  /** Whether the end of the rest is heard and felt, where the device can. */
  restSound: boolean;
  /** When to be told, on Lisbon's clock ("20:30"), that the day doesn't count yet; null for never. */
  eveningAt: string | null;
  /** The days of the week to train on: 0 is Sunday, as in the calendar's repeats. */
  trainDays: number[];
  /** When to be told, on those days, that nothing was trained yet; null for never. */
  trainAt: string | null;
  /** Whether to be told on Monday morning how the week before went. */
  recap: boolean;
};

/** Nothing is told until it is asked for. */
export const defaultSettings: FitnessSettings = {
  hiddenCards: [],
  restSeconds: 90,
  restSound: true,
  eveningAt: null,
  trainDays: [],
  trainAt: null,
  recap: false,
};

/** With nothing logged for this many days, nothing is told of it any more until something is: what nobody acts on is only noise. */
export const quietAfter = 14;

/** The rests to choose from, in seconds. */
export const restChoices = [30, 45, 60, 90, 120, 150, 180, 240, 300] as const;

/** Everything the app shows, in one answer (GET /api/fitness). */
export type FitnessData = {
  /** Oldest first, as they were made. */
  routines: Routine[];
  /** Newest first: the latest day, then the latest made. */
  workouts: Workout[];
  /** Newest first, as workouts. */
  runs: Run[];
  /** Oldest first. */
  supplements: Supplement[];
  /** Whether the user allowed their body weight, supplements and what their maintenance is worked out from to be kept (health data). */
  healthConsent: boolean;
  /** Oldest first; only the days something was logged. */
  days: Day[];
  goals: Goals;
  /** What the days before a change of the goals were measured by, the earliest first. */
  earlierGoals: EarlierGoals[];
  settings: FitnessSettings;
  /** The soonest day first, those already run too. */
  races: Race[];
  /** Oldest first. */
  liftGoals: LiftGoal[];
  /** Oldest first: the earliest day, then the order they were added in. */
  meals: Meal[];
  /** Null until the kcal calculator is filled in. */
  maintenance: Maintenance | null;
};

// The limits the API checks (lib/schemas.ts) and the forms say.
export const fitnessLimits = {
  name: 80,
  notes: 2000,
  /** Exercises in a routine or a workout. */
  exercises: 30,
  /** A routine's sets of an exercise. */
  targetSets: 20,
  /** A routine's reps a set. */
  targetReps: 100,
  /** A workout's sets of an exercise. */
  sets: 30,
  reps: 1000,
  weightKg: 1000,
  /** A timed set: 10 hours. */
  setSeconds: 36_000,
  restSeconds: 3600,
  supplementName: 60,
  supplements: 30,
  steps: 200_000,
  waterMl: 20_000,
  bodyWeightMin: 20,
  bodyWeightMax: 400,
  distanceMinM: 10,
  distanceMaxM: 500_000,
  durationMaxS: 359_999,
  waterGoalMin: 250,
  waterGoalMax: 10_000,
  stepsGoalMin: 500,
  stepsGoalMax: 100_000,
  workoutsWeekMax: 14,
  runWeekMinM: 1000,
  runWeekMaxM: 500_000,
  /** A pace to aim for: 2:00 to 30:00 a km. */
  paceMinS: 120,
  paceMaxS: 1800,
  liftGoals: 50,
  races: 200,
  /** A workout's time, when it is known: a day. */
  workoutMaxS: 86_400,
  mealTitle: 80,
  mealKcal: 20_000,
  /** Meals in a day. */
  meals: 50,
  birthYearMin: 1900,
  /** The maintenance's formula is for adults. */
  adultAge: 18,
  heightMinCm: 100,
  heightMaxCm: 250,
} as const;

export const defaultGoals: Goals = {
  waterMl: 2000,
  steps: 10_000,
  weightKg: null,
  weightStartKg: null,
  workoutsWeek: 3,
  runWeekM: null,
  runPaceS: null,
};

/** Water's buttons: a glass and a bottle, in ml. */
export const waterAmounts = [250, 500] as const;

/** A routine's sets, and reps or seconds, to start with. */
export const defaultTarget = { sets: 3, reps: 10, seconds: 30 } as const;

// --- Words and numbers ---------------------------------------------------------

/** "3 sets", "1 set". */
export const countOf = (count: number, one: string, many = `${one}s`) =>
  `${formatNumber(count)} ${count === 1 ? one : many}`;

const numberFormat = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 2 });

/** "10,000", "62.5". */
export const formatNumber = (value: number) => numberFormat.format(value);

/** "78.4 kg", "60 kg", "62.5 kg". */
export const formatKg = (kg: number) => `${numberFormat.format(kg)} kg`;

/** "5.2 km", "10 km", "21.1 km": to the nearest 10 m. */
export const formatKm = (metres: number) => `${numberFormat.format(Math.round(metres / 10) / 100)} km`;

/** "2,310 kcal". */
export const formatKcal = (kcal: number) => `${numberFormat.format(kcal)} kcal`;

/** "1,250 ml". */
export const formatMl = (ml: number) => `${numberFormat.format(ml)} ml`;

/** Text as typed, tidied: one space between words, none around. */
export const tidy = (text: string) => text.replace(/\s+/g, " ").trim();

/** The names folded lately: there are few, and each is asked for in every workout. */
const folded = new Map<string, string>();

/** A name for matching exercises: in any case and without accents ("Supino" is "supino", "Développé" "developpe"). */
export function foldName(name: string): string {
  const known = folded.get(name);
  if (known !== undefined) return known;
  const made = tidy(name)
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
  // On the server they are everybody's: it doesn't keep them for ever.
  if (folded.size >= 1000) folded.clear();
  folded.set(name, made);
  return made;
}

/** A number as typed, with a point or a comma ("78,4"); null for anything else, or nothing. */
export function parseDecimal(text: string): number | null {
  const typed = text.trim().replace(",", ".");
  if (!/^(\d+(\.\d*)?|\.\d+)$/.test(typed)) return null;
  return Number(typed);
}

/** A whole number as typed, with thousands apart or not ("10,000", "10 000", "10.000"); null otherwise. */
export function parseCount(text: string): number | null {
  const typed = text.trim();
  if (/^\d+$/.test(typed)) return Number(typed);
  if (/^\d{1,3}([ .,'  ]\d{3})+$/.test(typed)) return Number(typed.replace(/\D/g, ""));
  return null;
}

/** Rounded to the nearest step (0.1, 0.01): 78.43 to 0.1 is 78.4. Divided, as 2240 × 0.01 is 22.400000000000002. */
export const roundTo = (value: number, step: number) => {
  const steps = Math.round(1 / step);
  return Math.round(value * steps) / steps;
};

/** "28:30", "1:05:30": a run's time. */
export function formatDuration(seconds: number): string {
  const s = Math.round(seconds);
  const [h, m, sec] = [Math.floor(s / 3600), Math.floor((s % 3600) / 60), s % 60];
  const pad = (n: number) => String(n).padStart(2, "0");
  return h ? `${h}:${pad(m)}:${pad(sec)}` : `${m}:${pad(sec)}`;
}

/** "45 s", "1:30": how long a timed set or a rest is. */
export const formatSeconds = (seconds: number) => (seconds < 60 ? `${seconds} s` : formatDuration(seconds));

/** A time written with colons, in seconds: "75:30" (minutes and seconds) or "1:15:30" (hours first); null otherwise. */
function parseTime(text: string): number | null {
  const match = /^(?:(\d{1,2}):)?(\d{1,4}):(\d{1,2})$/.exec(text.trim());
  if (!match) return null;
  const [h, m, s] = [Number(match[1] ?? 0), Number(match[2]), Number(match[3])];
  return s > 59 || (match[1] !== undefined && m > 59) ? null : h * 3600 + m * 60 + s;
}

/** A timed set as typed: seconds ("90"), or minutes and seconds ("1:30"); null when it is neither, or too long. */
export function parseSeconds(text: string): number | null {
  const seconds = text.includes(":") ? parseTime(text) : parseCount(text);
  return seconds !== null && seconds <= fitnessLimits.setSeconds ? seconds : null;
}

/**
 * A run's time, from its hours, minutes and seconds as typed: 75 minutes are an
 * hour and 15, and "1:15:30" or "75:30" in any one of the fields, with nothing
 * in the others, is the whole time. Null when it isn't a time, or is 0.
 */
export function durationOf(hours: string, minutes: string, seconds: string): number | null {
  const typed = [hours, minutes, seconds].map((part) => part.trim());
  let total: number | null;
  if (typed.some((part) => part.includes(":"))) {
    const filled = typed.filter(Boolean);
    total = filled.length === 1 ? parseTime(filled[0]) : null;
  } else {
    const [h, m, s] = typed.map((part) => (part ? parseCount(part) : 0));
    if (h === null || m === null || s === null || h > 99 || s > 59 || (h > 0 && m > 59)) return null;
    total = h * 3600 + m * 60 + s;
  }
  return total && total <= fitnessLimits.durationMaxS ? total : null;
}

/** A run's time as the form shows it: hours, minutes and seconds ("" for no hours). */
export function durationParts(seconds: number): { hours: string; minutes: string; seconds: string } {
  const s = Math.round(seconds);
  const h = Math.floor(s / 3600);
  return { hours: h ? String(h) : "", minutes: String(Math.floor((s % 3600) / 60)), seconds: String(s % 60) };
}

/** Seconds a kilometre. */
export const paceOf = (run: Pick<Run, "distanceM" | "durationS">) => (run.durationS / run.distanceM) * 1000;

/** "5:29 /km". */
export const formatPace = (secondsPerKm: number) => `${formatDuration(secondsPerKm)} /km`;

/** A pace to aim for as typed ("5:30"), in seconds a km; null when it isn't one, or out of reach. */
export function parsePace(text: string): number | null {
  const seconds = parseTime(text.replace(/\/\s*km\s*$/i, ""));
  return seconds !== null && seconds >= fitnessLimits.paceMinS && seconds <= fitnessLimits.paceMaxS ? seconds : null;
}

/** "5.2 km · 28:30 · 5:29 /km". */
export const runLine = (run: Pick<Run, "distanceM" | "durationS">) =>
  `${formatKm(run.distanceM)} · ${formatDuration(run.durationS)} · ${formatPace(paceOf(run))}`;

// --- Days ------------------------------------------------------------------------

/** Whether text is a calendar date that exists, YYYY-MM-DD (not 2026-02-31): a panel's day, from the URL. */
export function isDay(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T12:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

/** "Today", "Yesterday", "Mon 16 Nov", or with its year when it isn't this year's ("Mon 16 Nov 2025"). */
export function dayName(date: string, today: string): string {
  if (date === today) return "Today";
  if (date === datePlus(today, -1)) return "Yesterday";
  return shortDate(date, today);
}

/** "Mon 16 Nov", with the year when it isn't the year of `today` ("Wed 31 Dec 2025"). */
export function shortDate(date: string, today: string): string {
  const sameYear = date.slice(0, 4) === today.slice(0, 4);
  // en-GB puts a comma after the weekday once there is a year: written the same either way.
  return dateLabel(date, {
    weekday: "short",
    day: "numeric",
    month: "short",
    ...(sameYear ? {} : { year: "numeric" }),
  }).replace(",", "");
}

/** "Monday 16 November 2026". */
export const longDate = (date: string) =>
  dateLabel(date, { weekday: "long", day: "numeric", month: "long", year: "numeric" }).replace(",", "");

export const emptyDay = (date: string): Day => ({ date, steps: null, waterMl: 0, weightKg: null, taken: [] });

/** Whether nothing is logged on a day (the server keeps no row for it). */
export const isEmptyDay = (day: Day) =>
  day.steps === null && day.waterMl === 0 && day.weightKg === null && day.taken.length === 0;

/** A day of the log, empty when nothing was logged on it. */
export const dayOf = (days: readonly Day[], date: string) => days.find((day) => day.date === date) ?? emptyDay(date);

/** A day with some of its fields changed. */
export const withDay = (day: Day, fields: DayFields): Day => ({ ...day, ...fields });

/** The mean of the numbers, or null without any. */
export function average(values: readonly (number | null)[]): number | null {
  const present = values.filter((value): value is number => value !== null);
  return present.length ? present.reduce((sum, value) => sum + value, 0) / present.length : null;
}

/** A day without what is health data: its body weight and the supplements taken. */
export const withoutHealthData = (day: Day): Day => ({ ...day, weightKg: null, taken: [] });

/** Whether any body weight, goal weight or supplement is kept, or what the maintenance is worked out from. */
export const hasHealthData = (
  data: Pick<FitnessData, "supplements" | "days"> & Partial<Pick<FitnessData, "goals" | "maintenance">>,
): boolean =>
  data.supplements.length > 0 ||
  !!data.maintenance ||
  (data.goals?.weightKg ?? null) !== null ||
  (data.goals?.weightStartKg ?? null) !== null ||
  data.days.some((day) => day.weightKg !== null || day.taken.length > 0);

/** The body weights logged, oldest first, from `since` (a date) on. */
export function weightSeries(days: readonly Day[], since = "0000-00-00"): { date: string; value: number }[] {
  return days
    .filter((day) => day.weightKg !== null && day.date >= since)
    .map((day) => ({ date: day.date, value: day.weightKg! }));
}

/** The body weight logged last before a day, to show the change since. */
export function previousWeight(days: readonly Day[], date: string): { date: string; weightKg: number } | null {
  for (let i = days.length - 1; i >= 0; i--) {
    const day = days[i];
    if (day.date < date && day.weightKg !== null) return { date: day.date, weightKg: day.weightKg };
  }
  return null;
}

// --- Workouts ------------------------------------------------------------------------

/** Whether a set has something to count: a rep, or a second. */
export const hasAmount = (set: Pick<WorkoutSet, "reps" | "seconds">) => (set.reps ?? 0) > 0 || (set.seconds ?? 0) > 0;

/** Whether a set counts: done, with something to count. */
export const counts = (set: WorkoutSet) => set.done && hasAmount(set);

/** How much was moved in a set: its reps times its weight (none without a weight). */
const setVolume = (set: WorkoutSet) => (counts(set) ? (set.reps ?? 0) * (set.weightKg ?? 0) : 0);

type WorkoutSummary = { exercises: number; sets: number; done: number; volumeKg: number };

export function workoutSummary(workout: Pick<Workout, "exercises">): WorkoutSummary {
  const sets = workout.exercises.flatMap((exercise) => exercise.sets);
  return {
    exercises: workout.exercises.length,
    sets: sets.length,
    done: sets.filter(counts).length,
    volumeKg: Math.round(sets.reduce((sum, set) => sum + setVolume(set), 0)),
  };
}

/** A workout finished: it has sets, and every one of them is done. */
export function workoutDone(workout: Pick<Workout, "exercises">): boolean {
  const { sets, done } = workoutSummary(workout);
  return sets > 0 && done === sets;
}

/** How long after it was started yesterday's workout still goes on, past midnight. */
const sessionMs = 6 * 3_600_000;

/** Being done now: today's, or one started late yesterday and still going past midnight. */
export const isLive = (workout: Pick<Workout, "date" | "createdAt">, today: string, now = Date.now()): boolean =>
  workout.date === today ||
  (workout.date === datePlus(today, -1) &&
    now - Date.parse(workout.createdAt) < sessionMs &&
    // Started then, not put on yesterday today.
    localParts(workout.createdAt).date === workout.date);

/** The workout to go on with: the latest being done now that isn't finished. */
export const workoutInProgress = (workouts: readonly Workout[], today: string, now = Date.now()): Workout | undefined =>
  workouts
    .filter((workout) => isLive(workout, today, now) && !workoutDone(workout))
    .reduce<Workout | undefined>((latest, w) => (latest && !before(latest, w) ? latest : w), undefined);

/** A day's training done, which turns its card green: a workout finished, or a run. */
export const trainingDone = (workouts: readonly Pick<Workout, "exercises">[], runs: readonly Pick<Run, "id">[]) =>
  runs.length > 0 || workouts.some(workoutDone);

/** "52 min", "1 h 5 min": how long a workout took. */
export function formatMinutes(seconds: number): string {
  const all = Math.max(1, Math.round(seconds / 60));
  const [hours, minutes] = [Math.floor(all / 60), all % 60];
  return [hours > 0 && `${hours} h`, minutes > 0 && `${minutes} min`].filter(Boolean).join(" ");
}

/** "4 exercises · 9 of 12 sets · 3,240 kg": a workout in a line; how long it took too, once it is done. */
export function workoutLine(workout: Pick<Workout, "exercises" | "durationS">): string {
  const { exercises, sets, done, volumeKg } = workoutSummary(workout);
  if (!exercises) return "No exercises yet";
  const parts = [
    countOf(exercises, "exercise"),
    done === sets ? countOf(sets, "set") : `${done} of ${countOf(sets, "set")}`,
  ];
  if (volumeKg > 0) parts.push(formatKg(volumeKg));
  if (workout.durationS && sets > 0 && done === sets) parts.push(formatMinutes(workout.durationS));
  return parts.join(" · ");
}

/** What each set of a routine's exercise is: "8" reps, or "45 s". */
export const targetOf = (exercise: RoutineExercise) =>
  kindOf(exercise) === "time" ? formatSeconds(exercise.seconds ?? defaultTarget.seconds) : String(exercise.reps);

/** "Bench press 3×8 · Plank 3×45 s": a routine's exercises in a line. */
export const routineLine = (routine: Pick<Routine, "exercises">) =>
  routine.exercises.map((exercise) => `${exercise.name} ${exercise.sets}×${targetOf(exercise)}`).join(" · ");

/** Whether workout `a` was before `b`: an earlier day, or the same day made earlier. */
const before = (a: Pick<Workout, "date" | "createdAt">, b: Pick<Workout, "date" | "createdAt">) =>
  a.date < b.date || (a.date === b.date && a.createdAt < b.createdAt);

/**
 * The sets that counted of an exercise the last time it was done before a
 * workout (in any workout, from any routine), or null if it never was.
 */
export function lastTime(
  workouts: readonly Workout[],
  name: string,
  workout: Pick<Workout, "id" | "date" | "createdAt">,
): { date: string; sets: WorkoutSet[] } | null {
  const folded = foldName(name);
  let latest: { at: Workout; sets: WorkoutSet[] } | null = null;
  for (const other of workouts) {
    if (other.id === workout.id || !before(other, workout)) continue;
    if (latest && !before(latest.at, other)) continue;
    const sets = other.exercises.filter((e) => foldName(e.name) === folded).flatMap((e) => e.sets.filter(counts));
    if (sets.length) latest = { at: other, sets };
  }
  return latest && { date: latest.at.date, sets: latest.sets };
}

/** Whether a set is counted in time: a timed exercise's, or one from when it was timed. */
export const isTimed = (set: WorkoutSet, kind: ExerciseKind) =>
  (set.seconds ?? 0) > 0 && (kind === "time" || !set.reps);

/**
 * "60 kg × 8, 8, 7 · 62.5 kg × 6", "12, 10, 8 reps" without weights, "+10 kg × 6"
 * added to the body's, or "45 s, 1:00": sets in a line.
 */
export function setsLine(sets: readonly WorkoutSet[], kind: ExerciseKind = "weight"): string {
  const groups: { weightKg: number | null; timed: boolean; amounts: number[] }[] = [];
  for (const set of sets) {
    const timed = isTimed(set, kind);
    const weightKg = timed ? null : set.weightKg || null;
    const amount = (timed ? set.seconds : set.reps) ?? 0;
    const last = groups.at(-1);
    if (last && last.weightKg === weightKg && last.timed === timed) last.amounts.push(amount);
    else groups.push({ weightKg, timed, amounts: [amount] });
  }
  return groups
    .map(({ weightKg, timed, amounts }) =>
      timed
        ? amounts.map(formatSeconds).join(", ")
        : weightKg
          ? `${kind === "bodyweight" ? "+" : ""}${formatKg(weightKg)} × ${amounts.join(", ")}`
          : `${amounts.join(", ")} ${amounts.length === 1 && amounts[0] === 1 ? "rep" : "reps"}`,
    )
    .join(" · ");
}

/** An empty set for an exercise added to a workout, or one more like the last (its reps or time, and weight). */
export const nextSet = (sets: readonly WorkoutSet[]): WorkoutSet => {
  const last = sets.at(-1);
  return {
    reps: last?.reps ?? null,
    weightKg: last?.weightKg ?? null,
    ...(last?.seconds ? { seconds: last.seconds } : {}),
    done: false,
  };
};

/** The exercises with every one called `from` or `to` (in any case, without accents) called `to`, and of `kind`. */
export function changeExercise<T extends { name: string; kind?: ExerciseKind }>(
  exercises: readonly T[],
  { from, to, kind }: ExerciseChange,
): T[] {
  const names = [foldName(from), foldName(to)];
  return exercises.map((exercise) =>
    names.includes(foldName(exercise.name)) ? { ...exercise, name: to, ...(kind ? { kind } : {}) } : exercise,
  );
}

/**
 * A new workout from a routine: its name, and its exercises with their sets,
 * not done yet, at its reps and the weights of the last time each was done
 * (set by set; the last time's last weight for sets it didn't have).
 */
export function workoutFromRoutine(
  routine: Pick<Routine, "id" | "name" | "exercises">,
  workouts: readonly Workout[],
  { id, date, createdAt, newId }: { id: string; date: string; createdAt: string; newId: () => string },
): Workout {
  const workout = { id, date, createdAt };
  return {
    id,
    date,
    name: routine.name,
    routineId: routine.id,
    notes: "",
    createdAt,
    updatedAt: createdAt,
    exercises: routine.exercises.map((exercise) => {
      const last = lastTime(workouts, exercise.name, workout)?.sets ?? [];
      const timed = kindOf(exercise) === "time";
      return {
        id: newId(),
        name: exercise.name,
        ...(exercise.kind ? { kind: exercise.kind } : {}),
        sets: Array.from({ length: exercise.sets }, (_, i) => ({
          reps: timed ? null : exercise.reps,
          weightKg: timed ? null : ((last[i] ?? last.at(-1))?.weightKg ?? null),
          ...(timed ? { seconds: exercise.seconds ?? defaultTarget.seconds } : {}),
          done: false,
        })),
      };
    }),
  };
}

/** The exercises' names the user has written, each once (as last written), A to Z: what the forms suggest. */
export function knownExercises(routines: readonly Routine[], workouts: readonly Workout[]): string[] {
  const names = new Map<string, string>();
  // Oldest first, so the latest spelling of a name wins.
  for (const routine of [...routines].sort((a, b) => a.updatedAt.localeCompare(b.updatedAt)))
    for (const exercise of routine.exercises) names.set(foldName(exercise.name), exercise.name);
  for (const workout of [...workouts].sort((a, b) => (before(a, b) ? -1 : 1)))
    for (const exercise of workout.exercises) names.set(foldName(exercise.name), exercise.name);
  return [...names.values()].sort((a, b) => a.localeCompare(b, "en", { sensitivity: "base" }));
}

/** The kind an exercise had the last time it was written, in a workout or else a routine; null for one never written. */
export function knownKind(
  routines: readonly Routine[],
  workouts: readonly Workout[],
  name: string,
): ExerciseKind | null {
  const folded = foldName(name);
  let latest: { at: Workout; kind: ExerciseKind } | null = null;
  for (const workout of workouts) {
    const exercise = workout.exercises.findLast((e) => foldName(e.name) === folded);
    if (exercise && (!latest || before(latest.at, workout))) latest = { at: workout, kind: kindOf(exercise) };
  }
  if (latest) return latest.kind;
  const planned = routines.flatMap((routine) => routine.exercises).find((e) => foldName(e.name) === folded);
  return planned ? kindOf(planned) : null;
}

// --- Records and progress -----------------------------------------------------------

/**
 * The estimated weight for one rep (Epley's formula: weight × (1 + reps / 30)),
 * from a set of 1 to 12 reps with a weight, to 0.1 kg; null otherwise (past 12
 * reps it says little).
 */
export function oneRepMax(weightKg: number | null, reps: number | null): number | null {
  if (!weightKg || weightKg <= 0 || !reps || reps < 1 || reps > 12) return null;
  return reps === 1 ? weightKg : Math.round(weightKg * (1 + reps / 30) * 10) / 10;
}

type SetAt = { weightKg: number | null; reps: number; seconds: number; date: string; workoutId: string };

export type LiftRecord = {
  /** As it was written last. */
  name: string;
  /** What it was the last time. */
  kind: ExerciseKind;
  /** The heaviest set (more reps first at the same weight; the first time, at the same reps). */
  heaviest: SetAt | null;
  /** The best estimated one-rep max, and the set it is from. */
  oneRepMax: (SetAt & { kg: number }) | null;
  /** The most reps in a set (the heavier first at the same reps). */
  mostReps: SetAt | null;
  /** The longest set, of a timed one (the first, at the same time). */
  longest: SetAt | null;
  /** How many workouts it was done in. */
  sessions: number;
  /** The last day it was done. */
  lastDate: string;
};

/**
 * Each exercise's personal records, from the sets that counted (done, with
 * reps or a time) of every workout, the exercises matched by name in any case and
 * without accents. The ones done most recently first.
 */
export function liftRecords(workouts: readonly Workout[]): LiftRecord[] {
  const records = new Map<string, LiftRecord>();
  const chronological = [...workouts].sort((a, b) => (before(a, b) ? -1 : 1));
  for (const workout of chronological) {
    const seen = new Set<string>();
    for (const exercise of workout.exercises) {
      const sets = exercise.sets.filter(counts);
      if (!sets.length) continue;
      const key = foldName(exercise.name);
      const record = records.get(key) ?? {
        name: exercise.name,
        heaviest: null,
        oneRepMax: null,
        mostReps: null,
        longest: null,
        kind: kindOf(exercise),
        sessions: 0,
        lastDate: workout.date,
      };
      record.name = exercise.name;
      record.kind = kindOf(exercise);
      record.lastDate = workout.date;
      if (!seen.has(key)) record.sessions += 1;
      seen.add(key);
      for (const set of sets) {
        const at: SetAt = {
          weightKg: set.weightKg || null,
          reps: set.reps ?? 0,
          seconds: set.seconds ?? 0,
          date: workout.date,
          workoutId: workout.id,
        };
        const weight = at.weightKg ?? 0;
        // Strictly better only: the first time a record was set is the one kept.
        if (isTimed(set, record.kind)) {
          if (at.seconds > (record.longest?.seconds ?? 0)) record.longest = at;
          continue;
        }
        if (!at.reps) continue;
        if (
          weight > 0 &&
          (!record.heaviest ||
            weight > record.heaviest.weightKg! ||
            (weight === record.heaviest.weightKg && at.reps > record.heaviest.reps))
        )
          record.heaviest = at;
        // Added to the body's, a weight says little about one rep.
        const estimate = record.kind === "bodyweight" ? null : oneRepMax(at.weightKg, at.reps);
        if (estimate !== null && (!record.oneRepMax || estimate > record.oneRepMax.kg))
          record.oneRepMax = { ...at, kg: estimate };
        if (
          !record.mostReps ||
          at.reps > record.mostReps.reps ||
          (at.reps === record.mostReps.reps && weight > (record.mostReps.weightKg ?? 0))
        )
          record.mostReps = at;
      }
      records.set(key, record);
    }
  }
  return [...records.values()].sort((a, b) => b.lastDate.localeCompare(a.lastDate) || a.name.localeCompare(b.name));
}

/** An exercise's best, in short, and the set it is from: its longest time, its most reps or its heaviest set, as it is counted. */
export function bestOf(record: LiftRecord): { value: string; at: SetAt } {
  const { kind, longest, heaviest, mostReps } = record;
  const time = longest && { value: formatSeconds(longest.seconds), at: longest };
  const weight = heaviest && {
    value: `${kind === "bodyweight" ? "+" : ""}${formatKg(heaviest.weightKg!)} × ${heaviest.reps}`,
    at: heaviest,
  };
  const reps = mostReps && { value: countOf(mostReps.reps, "rep"), at: mostReps };
  // A record is only there with a set that counted, so one of them is.
  return (
    kind === "time" ? (time ?? weight ?? reps) : kind === "bodyweight" ? (reps ?? time) : (weight ?? reps ?? time)
  )!;
}

/** What an exercise has been done at so far: the most reps at each weight, and the longest set. */
type Best = { reps: Map<number, number>; heaviest: number; seconds: number };

/** Takes an exercise's sets that counted into what is known so far. */
function remember(best: Map<string, Best>, exercise: WorkoutExercise) {
  const sets = exercise.sets.filter(counts);
  if (!sets.length) return;
  const key = foldName(exercise.name);
  const known = best.get(key) ?? { reps: new Map(), heaviest: 0, seconds: 0 };
  for (const set of sets) {
    if (isTimed(set, kindOf(exercise))) known.seconds = Math.max(known.seconds, set.seconds!);
    else if (set.reps) {
      const kg = set.weightKg ?? 0;
      known.reps.set(kg, Math.max(known.reps.get(kg) ?? 0, set.reps));
      known.heaviest = Math.max(known.heaviest, kg);
    }
  }
  best.set(key, known);
}

/** A workout's records against what is known so far, which then has the workout in it too. */
function recordsAgainst(workout: Workout, best: Map<string, Best>): Set<string> {
  type Lift = { kg: number; reps: number };
  const records = new Set<string>();
  for (const exercise of workout.exercises) {
    const kind = kindOf(exercise);
    const previous = best.get(foldName(exercise.name));
    if (previous) {
      const isRecord = ({ kg, reps }: Lift) => {
        // The first weight added to the body's is a record; the first weight written for a barbell isn't.
        if (kg > previous.heaviest) return previous.heaviest > 0 || (kind === "bodyweight" && previous.reps.size > 0);
        if (!previous.reps.has(kg)) return false;
        for (const [at, most] of previous.reps) if (at >= kg && most >= reps) return false;
        return true;
      };
      let top: { index: number; lift: Lift } | null = null;
      let longest: { index: number; seconds: number } | null = null;
      exercise.sets.forEach((set, index) => {
        if (!counts(set)) return;
        if (isTimed(set, kind)) {
          const seconds = set.seconds!;
          if (previous.seconds > 0 && seconds > previous.seconds && seconds > (longest?.seconds ?? 0))
            longest = { index, seconds };
          return;
        }
        const lift = { kg: set.weightKg ?? 0, reps: set.reps ?? 0 };
        if (!isRecord(lift)) return;
        if (!top || lift.kg > top.lift.kg || (lift.kg === top.lift.kg && lift.reps > top.lift.reps))
          top = { index, lift };
      });
      const found = (kind === "time" ? (longest ?? top) : (top ?? longest)) as { index: number } | null;
      if (found) records.add(`${exercise.id}:${found.index}`);
    }
    // The same exercise twice in a workout: its second entry is measured against the first too.
    remember(best, exercise);
  }
  return records;
}

/**
 * The sets of a workout that are personal records, as `${exerciseId}:${index}`,
 * one for each exercise at most: its heaviest set that counted, when it is
 * heavier than any before; otherwise the heaviest set with more reps than ever
 * at that weight (or a heavier one). For a timed exercise, its longest set. The
 * first time an exercise is done has nothing to beat.
 */
export function recordSets(workout: Workout, workouts: readonly Workout[]): Set<string> {
  const best = new Map<string, Best>();
  for (const other of workouts)
    if (other.id !== workout.id && before(other, workout))
      for (const exercise of other.exercises) remember(best, exercise);
  return recordsAgainst(workout, best);
}

const recordsKept = new WeakMap<readonly Workout[], Map<string, ReadonlySet<string>>>();

/**
 * Every workout's records (recordSets), by its id: worked out in one pass, oldest
 * first, and kept for as long as the list is the same one. For lists of workouts:
 * asking for each on its own goes through all of them each time.
 */
export function recordsByWorkout(workouts: readonly Workout[]): ReadonlyMap<string, ReadonlySet<string>> {
  const kept = recordsKept.get(workouts);
  if (kept) return kept;
  const best = new Map<string, Best>();
  const found = new Map<string, ReadonlySet<string>>();
  const oldestFirst = [...workouts].sort((a, b) => (before(a, b) ? -1 : before(b, a) ? 1 : 0));
  for (const workout of oldestFirst) found.set(workout.id, recordsAgainst(workout, best));
  recordsKept.set(workouts, found);
  return found;
}

/** A personal record, to say: the exercise, and the set it was ("62.5 kg × 5"). */
export type RecordSet = { exerciseId: string; name: string; set: string };

/** The records among a workout's sets (`places`, as recordSets has them), to say, in the order of its exercises. */
export const recordsAt = (workout: Pick<Workout, "exercises">, places: ReadonlySet<string>): RecordSet[] =>
  workout.exercises.flatMap((exercise) => {
    const set = exercise.sets.find((_, i) => places.has(`${exercise.id}:${i}`));
    return set ? [{ exerciseId: exercise.id, name: exercise.name, set: setsLine([set], kindOf(exercise)) }] : [];
  });

/** A workout's records, to say, of a list that has it in it. */
export function recordsIn(workout: Workout, workouts: readonly Workout[]): RecordSet[] {
  const places = recordsByWorkout(workouts).get(workout.id);
  return places?.size ? recordsAt(workout, places) : [];
}

/** What an exercise's chart can show: a day's best of each. */
export type Measure = "oneRepMax" | "weight" | "reps" | "seconds";

/** The charts an exercise has something for, the one that says most about it first. */
export function measuresOf(record: LiftRecord): Measure[] {
  const all: [Measure, unknown][] = [
    ["oneRepMax", record.oneRepMax],
    ["weight", record.heaviest],
    ["reps", record.mostReps],
    ["seconds", record.longest],
  ];
  const has = all.filter(([, best]) => best).map(([measure]) => measure);
  if (record.kind === "time" && record.longest) return ["seconds"];
  if (record.kind === "bodyweight") return has.includes("reps") ? ["reps", ...has.filter((m) => m === "weight")] : has;
  // With the estimate, more reps at a weight show in it: the reps alone, across weights, would only mislead.
  return record.oneRepMax ? ["oneRepMax", "weight"] : has;
}

/** An exercise's best each day it was done, from the sets that counted, oldest first; the days without that measure left out. */
export function exerciseProgress(
  workouts: readonly Workout[],
  name: string,
  measure: Measure,
): { date: string; value: number }[] {
  const folded = foldName(name);
  const valueOf = (set: WorkoutSet, kind: ExerciseKind): number | null => {
    if (measure === "seconds") return isTimed(set, kind) ? set.seconds! : null;
    if (isTimed(set, kind)) return null;
    if (measure === "oneRepMax") return oneRepMax(set.weightKg, set.reps);
    return (measure === "weight" ? set.weightKg : set.reps) || null;
  };
  const byDate = new Map<string, number>();
  for (const workout of workouts)
    for (const exercise of workout.exercises) {
      if (foldName(exercise.name) !== folded) continue;
      for (const set of exercise.sets) {
        const value = counts(set) ? valueOf(set, kindOf(exercise)) : null;
        if (value !== null) byDate.set(workout.date, Math.max(byDate.get(workout.date) ?? 0, value));
      }
    }
  return [...byDate].map(([date, value]) => ({ date, value })).sort((a, b) => a.date.localeCompare(b.date));
}

/** Runs are compared with those about as long: a sprint's pace says nothing of a 10K's. Shorter ones aren't. */
export const runBrackets = [
  { id: "1k", label: "1 to 5 km", from: 1000 },
  { id: "5k", label: "5 to 10 km", from: 5000 },
  { id: "10k", label: "10 to 21 km", from: 10_000 },
  { id: "half", label: "Half marathon", from: 21_097 },
  { id: "marathon", label: "Marathon", from: 42_195 },
] as const;
export type RunBracket = (typeof runBrackets)[number];

/** The bracket a run is in (from its distance up to the next one's); null under 1 km. */
export const bracketOf = (run: Pick<Run, "distanceM">): RunBracket | null =>
  runBrackets.findLast((bracket) => run.distanceM >= bracket.from) ?? null;

type RunRecords = {
  /** The longest run (the first, at the same distance). */
  longest: Run | null;
  /** The fastest pace of each bracket there is a run in, the shortest first (the first, at the same pace). */
  fastest: { bracket: RunBracket; run: Run }[];
};

export function runRecords(runs: readonly Run[]): RunRecords {
  let longest: Run | null = null;
  const fastest = new Map<RunBracket, Run>();
  const chronological = [...runs].sort((a, b) => (before(a, b) ? -1 : 1));
  for (const run of chronological) {
    if (!longest || run.distanceM > longest.distanceM) longest = run;
    const bracket = bracketOf(run);
    const best = bracket && fastest.get(bracket);
    if (bracket && (!best || paceOf(run) < paceOf(best))) fastest.set(bracket, run);
  }
  return {
    longest,
    fastest: runBrackets.flatMap((bracket) => {
      const run = fastest.get(bracket);
      return run ? [{ bracket, run }] : [];
    }),
  };
}

/** The Monday of a date's week. */
export const mondayOf = (date: string) => datePlus(date, -((new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7));

/** The pace (seconds a km) of each day with a run in a bracket, over all of that day's, oldest first. */
export function runPaces(runs: readonly Run[], bracket: RunBracket): { date: string; value: number }[] {
  const byDate = new Map<string, { distanceM: number; durationS: number }>();
  for (const run of runs) {
    if (bracketOf(run) !== bracket) continue;
    const day = byDate.get(run.date) ?? { distanceM: 0, durationS: 0 };
    byDate.set(run.date, {
      distanceM: day.distanceM + run.distanceM,
      durationS: day.durationS + run.durationS,
    });
  }
  return [...byDate]
    .map(([date, day]) => ({ date, value: Math.round(paceOf(day)) }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

// --- Charts --------------------------------------------------------------------------

/**
 * An axis's range and its ticks, on round numbers (steps of 1, 2, 2.5 or 5 times
 * a power of ten) covering `min` to `max`, about `count` of them.
 */
export function niceScale(min: number, max: number, count = 4): { min: number; max: number; ticks: number[] } {
  if (max < min) [min, max] = [max, min];
  if (max === min) [min, max] = min === 0 ? [0, 1] : [min - Math.abs(min) * 0.05, max + Math.abs(max) * 0.05];
  const rough = (max - min) / Math.max(1, count - 1);
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * power).find((s) => s >= rough * 0.999)!;
  const low = Math.floor(min / step + 1e-9) * step;
  const high = Math.ceil(max / step - 1e-9) * step;
  const ticks: number[] = [];
  for (let value = low; value <= high + step / 2; value += step) ticks.push(Math.round(value * 1e6) / 1e6);
  return { min: low, max: ticks.at(-1)!, ticks };
}

/** An axis's ticks: in full on an axis under 10,000, compact on one that reaches it (0, 5K, 10K), one style per axis. */
export function tickLabels(ticks: readonly number[]): string[] {
  const compact = ticks.some((tick) => Math.abs(tick) >= 10_000);
  return ticks.map((tick) => (compact && tick ? `${formatNumber(tick / 1000)}K` : formatNumber(tick)));
}

// --- History and order ---------------------------------------------------------------

const newestFirst = <T extends { date: string; createdAt: string; id: string }>(a: T, b: T) =>
  b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id);
const oldestMade = <T extends { createdAt: string; id: string }>(a: T, b: T) =>
  a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id);

/** A list in order: the same one when it already is, so what was worked out from it (recordsByWorkout) is kept. */
const ordered = <T>(items: T[], compare: (a: T, b: T) => number): T[] =>
  items.every((item, i) => i === 0 || compare(items[i - 1], item) <= 0) ? items : [...items].sort(compare);

/** The data with what a version of the app before didn't have (it may have been kept on this device by one). */
export function completeFitness(data: FitnessData): FitnessData {
  return {
    ...data,
    races: data.races ?? [],
    liftGoals: data.liftGoals ?? [],
    meals: data.meals ?? [],
    maintenance: data.maintenance ?? null,
    goals: { ...defaultGoals, ...data.goals },
    earlierGoals: data.earlierGoals ?? [],
    settings: { ...defaultSettings, ...data.settings },
    runs: data.runs.every((run) => run.kind)
      ? data.runs
      : data.runs.map((run) =>
          run.kind ? run : { ...run, kind: "training", name: "", goalPaceS: null, raceId: null },
        ),
  };
}

/** The data in the order the API sends it (FitnessData), after changes made on this device. */
export function sortFitness(kept: FitnessData): FitnessData {
  const data = completeFitness(kept);
  return {
    routines: ordered(data.routines, oldestMade),
    workouts: ordered(data.workouts, newestFirst),
    runs: ordered(data.runs, newestFirst),
    supplements: ordered(data.supplements, oldestMade),
    days: ordered(data.days, (a, b) => a.date.localeCompare(b.date)),
    healthConsent: data.healthConsent,
    goals: data.goals,
    earlierGoals: ordered(data.earlierGoals, (a, b) => a.until.localeCompare(b.until)),
    settings: data.settings,
    races: ordered(data.races, (a, b) => a.date.localeCompare(b.date) || oldestMade(a, b)),
    liftGoals: ordered(data.liftGoals, oldestMade),
    meals: ordered(data.meals, (a, b) => a.date.localeCompare(b.date) || oldestMade(a, b)),
    maintenance: data.maintenance,
  };
}
