"use client";
import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type FocusEvent,
  type FormEvent,
  type KeyboardEvent,
  type MouseEvent,
} from "react";
import { createPortal } from "react-dom";
import {
  CheckIcon,
  ChevronDownIcon,
  ClockIcon,
  MedalIcon,
  MinusIcon,
  PencilIcon,
  PlusIcon,
  TargetIcon,
  TrashIcon,
  TrophyIcon,
} from "@/components/common/icons";
import { reducedMotion, successPulse } from "@/components/common/motion";
import { Button, SrOnly } from "@/components/common/ui";
import ui from "@/components/common/ui.module.css";
import { MaskedField } from "@/components/planner/MaskedField";
import { useAppView } from "@/hooks/useAppView";
import { useCommitOnLeave } from "@/hooks/useCommitOnLeave";
import { useWakeLock } from "@/hooks/useWakeLock";
import { kindFor, suggestedExercises } from "@/lib/fitness-exercises";
import { liftGoalProgress } from "@/lib/fitness-goals";
import {
  counts,
  countOf,
  fitnessLimits,
  foldName,
  formatKg,
  formatMinutes,
  formatNumber,
  formatSeconds,
  hasAmount,
  isLive,
  kindOf,
  lastTime,
  nextSet,
  parseCount,
  parseDecimal,
  parseSeconds,
  recordsAt,
  recordSets,
  roundTo,
  setsLine,
  shortDate,
  tidy,
  workoutDone,
  workoutLine,
  workoutSummary,
  type ExerciseKind,
  type LiftGoal,
  type RecordSet,
  type RoutineExercise,
  type Workout,
  type WorkoutExercise,
  type WorkoutSet,
} from "@/lib/fitness-types";
import {
  carryWeight,
  exerciseDone,
  exerciseLine,
  lastOf,
  moreThan,
  nextWeight,
  putBackLeft,
  setNumbers,
  stepped,
  withoutLeft,
} from "@/lib/fitness-workout";
import { KindSelect } from "./ExerciseForm";
import { emptyWorkoutName, exerciseUndoId, setUndoId, useFitness } from "./fitness-data";
import { useOnce } from "./form-guards";
import { InlineUndo } from "./InlineUndo";
import { GoalLine, targetText } from "./LiftGoals";
import { GoalBar, selectOnFocus } from "./parts";
import { RestBar, startRest, stopRest, useRestIn } from "./RestTimer";
import { Sheet } from "./Sheet";
import styles from "./Fitness.module.css";
import lifting from "./Lifting.module.css";

const asText = (value: number | null) => (value === null ? "" : String(value));

/** A weight as typed, to the nearest 0.01 kg; null when it isn't one (0 to 1,000 kg). */
function readKg(text: string): number | null {
  const kg = parseDecimal(text);
  return kg !== null && kg <= fitnessLimits.weightKg ? roundTo(kg, 0.01) : null;
}

/** Reps as typed; null when they aren't a whole number from 0 to 1,000. */
function readReps(text: string): number | null {
  const reps = parseCount(text);
  return reps !== null && reps <= fitnessLimits.reps ? reps : null;
}

/** The last tick: a second press right after it, at the same place, is the end of a double tap and doesn't untick it. */
let ticked: { x: number; y: number; at: number } | null = null;
const isSecondTap = (e: MouseEvent) =>
  e.detail > 0 &&
  !!ticked &&
  e.timeStamp - ticked.at < 350 &&
  Math.hypot(e.clientX - ticked.x, e.clientY - ticked.y) < 12;

/** Less and more of a number, without the keyboard. */
function Stepper({
  label,
  unit,
  less,
  more,
  said,
  onStep,
}: {
  label: string;
  /** Between the two, where there is room. */
  unit: string;
  /** What each does: "2.5 kg less". */
  less: string;
  more: string;
  /** What it came to, for screen readers; "" until it was used. */
  said: string;
  onStep: (by: -1 | 1) => void;
}) {
  return (
    <span className={lifting.stepper} role="group" aria-label={label}>
      <button type="button" aria-label={less} onClick={() => onStep(-1)}>
        <MinusIcon />
      </button>
      <span className={lifting.stepUnit} aria-hidden="true">
        {unit}
      </span>
      <button type="button" aria-label={more} onClick={() => onStep(1)}>
        <PlusIcon />
      </button>
      <span className={ui.srOnly} aria-live="polite">
        {said}
      </span>
    </span>
  );
}

/**
 * A set: its weight and reps (or its seconds, for a timed exercise), typed
 * (saved once the field or the workout is left, or Enter) or, for the one to do
 * now, changed with − and + under it (saved a moment after the last), and its tick, which
 * marks it done (and saves what is typed with it). Empty fields show the last
 * time's set, which a tick takes; with nothing to take, it asks for the reps,
 * as a set without them wouldn't count. A personal record has a trophy by its
 * number.
 */
function SetRow({
  id: setId,
  set,
  kind,
  index,
  last,
  record,
  next: isNext,
  onChange,
  onTick,
}: {
  /** `${exerciseId}:${index}`, as records and the rest have it. */
  id: string;
  set: WorkoutSet;
  kind: ExerciseKind;
  index: number;
  /** The same set the last time, if there was one. */
  last: WorkoutSet | undefined;
  record: boolean;
  /** The one to do now: the first not done. */
  next: boolean;
  /** `justTicked`: with its tick. */
  onChange: (set: WorkoutSet, justTicked: boolean) => void;
  /** Ticked off, or unticked, with this button. */
  onTick: (done: boolean, button: HTMLElement) => void;
}) {
  const timed = kind === "time";
  const amount = timed ? (set.seconds ?? null) : set.reps;
  const [kg, setKg] = useState(asText(set.weightKg));
  const [typed, setTyped] = useState(asText(amount));
  const [missing, setMissing] = useState(false);
  const amountField = useRef<HTMLInputElement>(null);
  const id = useId();
  // A new value from elsewhere (another device, Undo) replaces what is typed. So does another
  // set in this place (finished early, the ones not done go): a step waiting isn't for it.
  const [seen, setSeen] = useState({ weightKg: set.weightKg, amount, done: set.done });
  if (seen.weightKg !== set.weightKg || seen.amount !== amount || seen.done !== set.done) {
    setSeen({ weightKg: set.weightKg, amount, done: set.done });
    setKg(asText(set.weightKg));
    setTyped(asText(amount));
    setMissing(false);
  }
  const n = index + 1;
  const done = counts(set);
  const readAmount = timed ? parseSeconds : readReps;
  const lastAmount = (timed ? last?.seconds : last?.reps) || null;

  /** What is typed, saved; a field that isn't a number goes back to what it was. With `tick`, done or not too. */
  function commit(tick?: boolean) {
    let weightKg = timed ? set.weightKg : kg.trim() ? (readKg(kg) ?? set.weightKg) : null;
    let next = typed.trim() ? (readAmount(typed) ?? amount) : null;
    if (tick) {
      // Ticked with empty fields: the last time's set.
      if (!timed && !kg.trim() && last?.weightKg) weightKg = last.weightKg;
      if (!typed.trim()) next = lastAmount;
      if (!next) {
        setMissing(true);
        amountField.current?.focus();
        return false;
      }
    }
    const changed: WorkoutSet = {
      ...set,
      weightKg,
      ...(timed ? { seconds: next } : { reps: next }),
      // Counted another way before its exercise was changed: only what it is now stays.
      ...(next && timed ? { reps: null } : {}),
      ...(next && !timed && set.seconds ? { seconds: null } : {}),
    };
    // Emptied, a set that was done has nothing to count: it isn't done any more.
    changed.done = (tick ?? set.done) && hasAmount(changed);
    setKg(asText(weightKg));
    setTyped(asText(next));
    if (
      changed.reps !== set.reps ||
      changed.weightKg !== set.weightKg ||
      (changed.seconds ?? null) !== (set.seconds ?? null) ||
      changed.done !== set.done
    )
      onChange(changed, !!tick);
    return true;
  }
  useCommitOnLeave(commit);

  // Stepped, it is saved a moment after the last tap, not at each.
  const save = useRef(commit);
  const saving = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => {
    save.current = commit;
  });
  useEffect(() => () => clearTimeout(saving.current), []);
  const [said, setSaid] = useState({ kg: "", amount: "" });
  function step(what: "kg" | "amount", by: -1 | 1) {
    if (what === "kg") {
      const from = kg.trim() ? (readKg(kg) ?? set.weightKg) : (last?.weightKg ?? null);
      const to = stepped(from, by * 2.5, 0, fitnessLimits.weightKg);
      setKg(String(to));
      setSaid({ kg: formatKg(to), amount: "" });
    } else {
      const from = typed.trim() ? (readAmount(typed) ?? amount) : lastAmount;
      const to = timed ? stepped(from, by * 5, 5, fitnessLimits.setSeconds) : stepped(from, by, 1, fitnessLimits.reps);
      setTyped(String(to));
      setMissing(false);
      setSaid({ kg: "", amount: timed ? formatSeconds(to) : countOf(to, "rep") });
    }
    clearTimeout(saving.current);
    saving.current = setTimeout(() => void save.current(), 700);
  }

  const field = {
    className: lifting.setInput,
    autoComplete: "off",
    enterKeyHint: "done",
    onFocus: (e: FocusEvent<HTMLInputElement>) => {
      clearTimeout(saving.current);
      selectOnFocus(e);
    },
    onBlur: () => void commit(),
    onKeyDown: (e: KeyboardEvent<HTMLInputElement>) => {
      if (e.key === "Enter") e.currentTarget.blur();
    },
  } as const;

  const what = timed ? "Seconds" : "Reps";
  const kgWhat = kind === "bodyweight" ? "+ kg" : "kg";
  // The roles are the table's own, said again: laid out in lines (large text), it would lose them.
  return (
    <>
      <tr
        role="row"
        className={lifting.setRow}
        data-set={setId}
        data-done={done || undefined}
        data-next={isNext || undefined}
      >
        <th role="rowheader" scope="row" className={lifting.setNumber}>
          {n}
          {record && (
            <>
              <SrOnly>, a personal record</SrOnly>
              <span className={lifting.prMark} title="Personal record" aria-hidden="true">
                <TrophyIcon />
              </span>
            </>
          )}
        </th>
        {!timed && (
          <td role="cell" data-label={kgWhat}>
            <input
              {...field}
              aria-label={`Set ${n} ${kind === "bodyweight" ? "added " : ""}weight in kg`}
              value={kg}
              placeholder={asText(last?.weightKg ?? (kind === "bodyweight" ? 0 : null))}
              inputMode="decimal"
              onChange={(e) => setKg(e.target.value)}
            />
          </td>
        )}
        <td role="cell" data-label={what}>
          <input
            {...field}
            ref={amountField}
            aria-label={timed ? `Set ${n} time in seconds` : `Set ${n} reps`}
            aria-invalid={missing || undefined}
            aria-describedby={missing ? id : undefined}
            value={typed}
            placeholder={asText(lastAmount)}
            inputMode="numeric"
            onChange={(e) => {
              setTyped(e.target.value);
              setMissing(false);
            }}
          />
        </td>
        <td role="cell">
          <button
            type="button"
            className={lifting.tick}
            aria-label={`Set ${n} done`}
            aria-pressed={done}
            onClick={(e) => {
              if (isSecondTap(e)) return;
              clearTimeout(saving.current);
              if (!commit(!done)) return;
              ticked = done ? null : { x: e.clientX, y: e.clientY, at: e.timeStamp };
              if (!done) successPulse(e.currentTarget);
              onTick(!done, e.currentTarget);
            }}
          >
            <CheckIcon />
          </button>
        </td>
      </tr>
      {missing && (
        <tr role="row">
          <td role="cell" colSpan={timed ? 3 : 4}>
            <p id={id} role="alert" className={styles.fieldError}>
              {timed ? "Enter how many seconds it lasted, then tick it." : "Enter how many reps you did, then tick it."}
            </p>
          </td>
        </tr>
      )}
      {isNext && (
        <tr role="row" className={lifting.tools} data-tools>
          <td role="cell" colSpan={timed ? 3 : 4}>
            <div className={lifting.steppers}>
              {!timed && (
                <Stepper
                  label={`Weight of set ${n}`}
                  unit={kgWhat}
                  less="2.5 kg less"
                  more="2.5 kg more"
                  said={said.kg}
                  onStep={(by) => step("kg", by)}
                />
              )}
              <Stepper
                label={timed ? `Time of set ${n}` : `Reps of set ${n}`}
                unit={timed ? "seconds" : "reps"}
                less={timed ? "5 seconds less" : "1 rep less"}
                more={timed ? "5 seconds more" : "1 rep more"}
                said={said.amount}
                onStep={(by) => step("amount", by)}
              />
            </div>
          </td>
        </tr>
      )}
    </>
  );
}

/**
 * An exercise of the workout: the last time's sets, a weight to try when every rep
 * was done then, its own sets (weight, reps, done), Add set and Remove set, Edit (its
 * name and kind) and Remove. Finished and left behind (`folded`), a line that opens
 * it again.
 */
function Exercise({
  workout,
  exercise,
  workouts,
  records,
  goals,
  target,
  nextSetId,
  folded,
  onOpen,
  onTick,
  onRestored,
}: {
  workout: Workout;
  exercise: WorkoutExercise;
  /** This workout, and the others with its exercises. */
  workouts: readonly Workout[];
  records: ReadonlySet<string>;
  /** The goals for this exercise. */
  goals: LiftGoal[];
  /** What its routine asks for, while the workout is being done. */
  target: RoutineExercise | undefined;
  /** The set to do now, as records has them. */
  nextSetId: string | null;
  folded: boolean;
  onOpen: () => void;
  onTick: (exerciseId: string, index: number, done: boolean, button: HTMLElement) => void;
  /** A set removed is back (its Undo). */
  onRestored: (setId: string) => void;
}) {
  const { updateExercises, undo, today } = useFitness();
  const { openPanel } = useAppView();
  const id = useId();
  const kind = kindOf(exercise);
  const { id: workoutId, date, createdAt } = workout;
  const last = useMemo(
    () => lastTime(workouts, exercise.name, { id: workoutId, date, createdAt }),
    [workouts, exercise.name, workoutId, date, createdAt],
  );
  const lastSet = (i: number) => (last ? (last.sets[i] ?? last.sets.at(-1)) : undefined);
  const setSets = (change: (sets: WorkoutSet[]) => WorkoutSet[]) =>
    updateExercises(workout.id, (exercises) =>
      exercises.map((e) => (e.id === exercise.id ? { ...e, sets: change(e.sets) } : e)),
    );

  // What each set was going to be lifted at when the workout was opened, or the set added (carryWeight).
  const lastKg = exercise.sets.map((_, i) => lastSet(i)?.weightKg ?? null);
  const [planned, setPlanned] = useState(() => exercise.sets.map((set, i) => set.weightKg ?? lastKg[i]));
  if (planned.length !== exercise.sets.length)
    setPlanned(exercise.sets.map((set, i) => (i < planned.length ? planned[i] : (set.weightKg ?? lastKg[i]))));

  // A weight to try, until the sets still to do have it (or more).
  const heavier = last && target && kind === "weight" ? nextWeight(last.sets, target) : null;
  const lighter = (set: WorkoutSet, i: number) => !counts(set) && (set.weightKg ?? lastKg[i] ?? 0) < (heavier ?? 0);
  const offersMore = heavier !== null && exercise.sets.some(lighter);
  function goHeavier() {
    setSets((sets) => sets.map((set, i) => (lighter(set, i) ? { ...set, weightKg: heavier } : set)));
    setPlanned(planned.map((kg, i) => (exercise.sets[i] && lighter(exercise.sets[i], i) ? heavier : kg)));
  }

  function changeSet(index: number, next: WorkoutSet, justTicked: boolean) {
    if (!justTicked || kind === "time") return setSets((sets) => sets.map((s, i) => (i === index ? next : s)));
    const plan = [...planned];
    setSets((sets) => {
      const changed = sets.map((s, i) => (i === index ? next : s));
      const carried = carryWeight(changed, index, planned, lastKg);
      carried.forEach((s, i) => {
        if (i === index || s.weightKg !== changed[i].weightKg) plan[i] = s.weightKg;
      });
      return carried;
    });
    setPlanned(plan);
  }

  // The sets taken off since the last Undo went: its Undo brings back all of them.
  const removed = useRef<{ set: WorkoutSet; index: number }[]>([]);
  const [removedPlaces, setRemovedPlaces] = useState<number[]>([]);
  /** Takes the last set off, at once; Undo puts it back where it was, as it was. */
  function removeSet() {
    const taken = [...removed.current];
    setSets((sets) => {
      const set = sets.at(-1);
      if (set) taken.push({ set, index: sets.length - 1 });
      return sets.slice(0, -1);
    });
    if (taken.length === removed.current.length) return;
    undo.schedule({
      label:
        taken.length > 1 ? `Removed ${taken.length} sets of “${exercise.name}”` : `Removed a set of “${exercise.name}”`,
      id: setUndoId(exercise.id),
      commit: () => {
        removed.current = [];
      },
      onUndo: () => {
        removed.current = [];
        setSets((sets) =>
          taken
            .toReversed()
            .reduce((all, { set, index }) => [...all.slice(0, index), set, ...all.slice(index)], sets)
            .slice(0, fitnessLimits.sets),
        );
        onRestored(`${exercise.id}:${Math.min(...taken.map(({ index }) => index))}`);
      },
    });
    // After schedule, which lets the Undo before it go.
    removed.current = taken;
    setRemovedPlaces(taken.map(({ index }) => index));
  }

  if (folded)
    return (
      <section className={lifting.folded} aria-labelledby={id}>
        <h3>
          <button type="button" aria-expanded={false} onClick={onOpen}>
            <span className={lifting.foldedTick} aria-hidden="true">
              <CheckIcon />
            </span>
            <span className={lifting.foldedText}>
              <span id={id} className={lifting.foldedName}>
                {exercise.name}
              </span>
              <span className={lifting.foldedMeta}>{exerciseLine(exercise)}</span>
            </span>
            <ChevronDownIcon />
          </button>
        </h3>
      </section>
    );
  return (
    <section className={lifting.exercise} aria-labelledby={id}>
      <div className={lifting.exerciseHeader}>
        <h3 id={id}>{exercise.name}</h3>
        <button
          type="button"
          className={styles.iconButton}
          aria-label={`Edit ${exercise.name}`}
          onClick={() => openPanel(`exercise:${exercise.name}`)}
        >
          <PencilIcon />
        </button>
      </div>
      {(last || goals.length > 0) && (
        <div className={lifting.lines}>
          {last && (
            <p className={lifting.lastTime}>
              Last time, {shortDate(last.date, today)}: {setsLine(last.sets, kind)}
            </p>
          )}
          {goals.map((goal) => (
            <GoalLine key={goal.id} goal={goal} workouts={workouts} added={kind === "bodyweight"} />
          ))}
          {offersMore && (
            <button type="button" className={lifting.heavier} onClick={goHeavier}>
              Every rep done.<strong>Try {formatKg(heavier)}</strong>
            </button>
          )}
        </div>
      )}
      {exercise.sets.length > 0 && (
        <table role="table" className={lifting.sets}>
          <thead role="rowgroup">
            <tr role="row">
              <th role="columnheader" scope="col">
                Set
              </th>
              {kind !== "time" && (
                <th role="columnheader" scope="col">
                  {kind === "bodyweight" ? "+ kg" : "kg"}
                </th>
              )}
              <th role="columnheader" scope="col">
                {kind === "time" ? "Seconds" : "Reps"}
              </th>
              <th role="columnheader" scope="col">
                <SrOnly>Done</SrOnly>
              </th>
            </tr>
          </thead>
          <tbody role="rowgroup">
            {exercise.sets.map((set, i) => (
              <SetRow
                // Counted another way, its fields are others.
                key={`${kind}:${i}`}
                id={`${exercise.id}:${i}`}
                set={set}
                kind={kind}
                index={i}
                last={lastSet(i)}
                record={records.has(`${exercise.id}:${i}`)}
                next={nextSetId === `${exercise.id}:${i}`}
                onChange={(next, justTicked) => changeSet(i, next, justTicked)}
                onTick={(done, button) => onTick(exercise.id, i, done, button)}
              />
            ))}
          </tbody>
        </table>
      )}
      <InlineUndo id={setUndoId(exercise.id)}>{setNumbers(removedPlaces)} removed.</InlineUndo>
      <div className={lifting.setActions}>
        <Button
          variant="quiet"
          aria-label={`Add set to ${exercise.name}`}
          disabled={exercise.sets.length >= fitnessLimits.sets}
          onClick={() => setSets((sets) => [...sets, nextSet(sets)])}
        >
          <PlusIcon />
          Add set
        </Button>
        {exercise.sets.length > 0 && (
          <Button variant="quiet" aria-label={`Remove set from ${exercise.name}`} onClick={removeSet}>
            <MinusIcon />
            Remove set
          </Button>
        )}
        <button
          type="button"
          className={`${styles.iconButton} ${lifting.removeExercise}`}
          aria-label={`Remove ${exercise.name}`}
          onClick={() =>
            undo.schedule({
              label: `Removed “${exercise.name}”`,
              id: exerciseUndoId(exercise.id),
              commit: () => updateExercises(workout.id, (exercises) => exercises.filter((e) => e.id !== exercise.id)),
            })
          }
        >
          <TrashIcon />
        </button>
      </div>
    </section>
  );
}

/** Add an exercise: its name (those written before, and the known ones, suggested), and for any other how it is counted; its sets as many as the last time. */
function AddExercise({
  workout,
  workouts,
  suggested,
}: {
  workout: Workout;
  /** The others. */
  workouts: readonly Workout[];
  suggested: string[];
}) {
  const { data, updateExercises } = useFitness();
  const [name, setName] = useState("");
  const [picked, setPicked] = useState<ExerciseKind>("weight");
  const id = useId();
  const routines = data?.routines;
  // Those of this workout too: what was just added isn't asked about again.
  const knownAs = useMemo(
    () => (name.trim() ? kindFor(routines ?? [], [workout, ...workouts], name) : null),
    [routines, workouts, workout, name],
  );
  const full = workout.exercises.length >= fitnessLimits.exercises;
  function add(e: FormEvent) {
    e.preventDefault();
    const tidied = tidy(name).slice(0, fitnessLimits.name);
    if (!tidied || full) return;
    const count = Math.max(1, lastTime(workouts, tidied, workout)?.sets.length ?? 1);
    const sets = Array.from({ length: Math.min(count, fitnessLimits.sets) }, () => ({
      reps: null,
      weightKg: null,
      done: false,
    }));
    updateExercises(workout.id, (exercises) => [
      ...exercises,
      { id: crypto.randomUUID(), name: tidied, kind: knownAs ?? picked, sets },
    ]);
    setName("");
    setPicked("weight");
  }
  return (
    <form className={`${styles.addExercise} ${lifting.add}`} onSubmit={add}>
      <label htmlFor={id} className={ui.srOnly}>
        Add an exercise
      </label>
      <input
        id={id}
        list={`${id}-known`}
        value={name}
        placeholder={full ? `Up to ${fitnessLimits.exercises} exercises` : "Add an exercise, like Squat"}
        disabled={full}
        maxLength={fitnessLimits.name}
        autoComplete="off"
        enterKeyHint="done"
        onChange={(e) => setName(e.target.value)}
      />
      <datalist id={`${id}-known`}>
        {suggested.map((exercise) => (
          <option key={exercise} value={exercise} />
        ))}
      </datalist>
      {name.trim() && !knownAs && <KindSelect label="Counted in" value={picked} onChange={setPicked} />}
      <Button type="submit" className={styles.soft} disabled={!name.trim() || full}>
        <PlusIcon />
        Add
      </Button>
    </form>
  );
}

/** The workout's name and day (up to today), changed in place (saved once the name's field is left, or a whole date typed). */
function Details({ workout }: { workout: Workout }) {
  const { updateWorkout, today } = useFitness();
  const [name, setName] = useState(workout.name);
  const [seen, setSeen] = useState(workout.name);
  if (seen !== workout.name) {
    setSeen(workout.name);
    setName(workout.name);
  }
  const [day, setDay] = useState(workout.date);
  const [seenDay, setSeenDay] = useState(workout.date);
  if (seenDay !== workout.date) {
    setSeenDay(workout.date);
    setDay(workout.date);
  }
  // Typed, and not saved: the days shown never go past today, so it would be out of reach there.
  const future = day !== workout.date && day > today;
  const id = useId();
  function saveName() {
    const tidied = tidy(name);
    if (!tidied) setName(workout.name);
    else if (tidied !== workout.name) updateWorkout(workout.id, { name: tidied });
  }
  useCommitOnLeave(saveName);
  return (
    <div className={`${styles.details} ${lifting.details}`}>
      <label className={styles.field} htmlFor={`${id}-name`}>
        Name
        <input
          id={`${id}-name`}
          value={name}
          maxLength={fitnessLimits.name}
          autoComplete="off"
          enterKeyHint="done"
          onChange={(e) => setName(e.target.value)}
          onBlur={saveName}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
          }}
        />
      </label>
      <label className={`${styles.field} ${styles.dateField}`}>
        Day
        <MaskedField
          kind="date"
          label="Day"
          value={day}
          onChange={(date) => {
            setDay(date);
            if (date <= today && date !== workout.date) updateWorkout(workout.id, { date });
          }}
        />
        {future && (
          <p role="alert" className={styles.fieldError}>
            Enter a day up to today.
          </p>
        )}
      </label>
    </div>
  );
}

/** The workout's notes, saved once the field, or the workout, is left. */
function Notes({ workout }: { workout: Workout }) {
  const { updateWorkout } = useFitness();
  const [notes, setNotes] = useState(workout.notes);
  const [seen, setSeen] = useState(workout.notes);
  if (seen !== workout.notes) {
    setSeen(workout.notes);
    setNotes(workout.notes);
  }
  function save() {
    if (notes.trim() !== workout.notes) updateWorkout(workout.id, { notes: notes.trim() });
  }
  useCommitOnLeave(save);
  return (
    <label className={styles.field}>
      Notes
      <textarea
        name="workout-notes"
        rows={2}
        value={notes}
        maxLength={fitnessLimits.notes}
        placeholder="How it went, what to change next time"
        onChange={(e) => setNotes(e.target.value)}
        onBlur={save}
      />
    </label>
  );
}

/** Every set done: what the workout came to, how it went against the last time, its records, the goals it reached, and Done. */
function Finish({
  workout,
  last,
  records,
  reached,
  bodyweight,
  onDone,
}: {
  workout: Pick<Workout, "exercises" | "durationS">;
  /** The one before it from the same routine. */
  last: Workout | undefined;
  records: RecordSet[];
  reached: LiftGoal[];
  /** Whether a goal's exercise is one with the body's weight. */
  bodyweight: (goal: LiftGoal) => boolean;
  onDone: () => void;
}) {
  const id = useId();
  const { sets, volumeKg } = workoutSummary(workout);
  const more = last && moreThan(workout, last);
  return (
    <section className={lifting.finish} aria-labelledby={id}>
      <span className={lifting.medal} aria-hidden="true">
        <MedalIcon />
      </span>
      <h3 id={id}>All sets done</h3>
      <dl className={lifting.totals}>
        {!!workout.durationS && (
          <div>
            <dt>Time</dt>
            <dd>{formatMinutes(workout.durationS)}</dd>
          </div>
        )}
        <div>
          <dt>{sets === 1 ? "Set" : "Sets"}</dt>
          <dd>{formatNumber(sets)}</dd>
        </div>
        {volumeKg > 0 && (
          <div>
            <dt>Lifted</dt>
            <dd>{formatKg(volumeKg)}</dd>
          </div>
        )}
        {records.length > 0 && (
          <div>
            <dt>{records.length === 1 ? "Record" : "Records"}</dt>
            <dd>{formatNumber(records.length)}</dd>
          </div>
        )}
      </dl>
      {more && <p className={lifting.more}>{more}</p>}
      {records.length > 0 && (
        <ul className={lifting.recordsSet} aria-label="Personal records">
          {records.map(({ exerciseId, name, set }) => (
            <li key={exerciseId}>
              <TrophyIcon />
              <span>
                {name}: {set}
              </span>
            </li>
          ))}
        </ul>
      )}
      {reached.length > 0 && (
        <ul className={lifting.goalsReached} aria-label="Goals reached">
          {reached.map((goal) => (
            <li key={goal.id}>
              <TargetIcon />
              Goal reached: {goal.exercise}, {targetText(goal, bodyweight(goal))}
            </li>
          ))}
        </ul>
      )}
      <Button variant="primary" className={`${styles.go} ${lifting.finishDone}`} onClick={onDone}>
        Done
      </Button>
    </section>
  );
}

/** A list with the same things in it as before is the one before: what is worked out from it stays. */
function useSame<T>(list: readonly T[]): readonly T[] {
  const [kept, setKept] = useState(list);
  if (kept === list || (kept.length === list.length && kept.every((item, i) => item === list[i]))) return kept;
  setKept(list);
  return list;
}

const rowOf = (root: Element, setId: string) => root.querySelector(`[data-set="${CSS.escape(setId)}"]`);
const tickOf = (root: Element, setId: string | null) =>
  setId ? rowOf(root, setId)?.querySelector<HTMLElement>("button") : null;

/**
 * Brings a set, with what is under it to change it, in view between the progress
 * line and the end of the sheet; its exercise from the top when that fits.
 * Nothing moves (false) when it is in view already. `least`: no further than it
 * takes, so the tick just pressed with the keyboard, which has the focus, stays in view.
 */
function bringToSet(root: HTMLElement, setId: string, behavior: ScrollBehavior, least = false): boolean {
  const row = rowOf(root, setId);
  const body = root.parentElement;
  const line = root.querySelector<HTMLElement>("[data-place='progress']");
  if (!row || !body || !line) return false;
  const under = row.nextElementSibling;
  const box = body.getBoundingClientRect();
  // The sheet may still be growing in: measured at its own size.
  const scale = box.height / body.offsetHeight || 1;
  const at = (y: number) => (y - box.top) / scale;
  const from = at(row.getBoundingClientRect().top);
  const to = at((under?.matches("[data-tools]") ? under : row).getBoundingClientRect().bottom);
  if (from >= at(line.getBoundingClientRect().bottom) && to <= body.clientHeight) return false;
  const stuck = getComputedStyle(line).position === "sticky" ? line.offsetHeight : 0;
  const room = body.clientHeight - stuck - 16;
  const exercise = at(row.closest("section")!.getBoundingClientRect().top);
  const top = least ? to - room : to - exercise <= room ? exercise : from - Math.max(0, room - (to - from)) / 2;
  body.scrollTo({ top: body.scrollTop + top - stuck - 8, behavior });
  return true;
}

function WorkoutBody({
  workout,
  workouts,
  onClose,
}: {
  workout: Workout;
  workouts: readonly Workout[];
  onClose: () => void;
}) {
  const { data, today, hidden, removeWorkout, updateExercises, undo } = useFitness();
  const { closePanel, openPanel } = useAppView();
  const once = useOnce();
  // The dialog opens this only once it has loaded.
  const { routines, settings, liftGoals } = data!;
  const { restSeconds, restSound } = settings;
  const live = isLive(workout, today);

  // Years of workouts, and only this one changes with a tick: what the others say is worked out once.
  const others = useSame(workouts.filter((w) => w.id !== workout.id));
  const earlier = others.filter(
    (w) => w.date < workout.date || (w.date === workout.date && w.createdAt < workout.createdAt),
  );
  const names = [...new Set(workout.exercises.map((e) => foldName(e.name)))].sort().join("\n");
  const related = useMemo(() => {
    const wanted = new Set(names.split("\n"));
    const folded = new Map<string, string>();
    const fold = (name: string) => {
      if (!folded.has(name)) folded.set(name, foldName(name));
      return folded.get(name)!;
    };
    return others.filter((w) => w.exercises.some((e) => wanted.has(fold(e.name))));
  }, [others, names]);
  const history = useMemo(() => [workout, ...related], [workout, related]);
  const records = useMemo(() => recordSets(workout, related), [workout, related]);
  const suggested = useMemo(() => suggestedExercises(routines, others), [routines, others]);

  const shown = { ...workout, exercises: workout.exercises.filter((e) => !hidden.has(exerciseUndoId(e.id))) };
  const { sets, done } = workoutSummary(shown);
  const finished = workoutDone(shown);
  const nextSetId =
    shown.exercises.flatMap((e) => e.sets.map((set, i) => (counts(set) ? null : `${e.id}:${i}`))).find(Boolean) ?? null;
  const routine = routines.find((r) => r.id === workout.routineId);
  const targetOf = (name: string) => routine?.exercises.find((e) => foldName(e.name) === foldName(name));
  const goals = liftGoals.filter((goal) => !hidden.has(goal.id));
  const goalsOf = (name: string) => goals.filter((goal) => foldName(goal.exercise) === foldName(name));
  // Reached for the first time on this day, and by this workout.
  const reached = finished
    ? goals.filter(
        (goal) =>
          liftGoalProgress(goal, [shown]).reachedOn !== null &&
          liftGoalProgress(goal, history).reachedOn === workout.date,
      )
    : [];
  const resting = useRestIn(shown);
  const finishUndoId = `finish:${workout.id}`;

  const [root, setRoot] = useState<HTMLElement | null>(null);
  const dialog = root?.closest("dialog");
  const scrolling = (): ScrollBehavior => (reducedMotion() ? "auto" : "smooth");

  // The exercises finished are folded once they are left behind: those done when
  // it is opened, and then only as another's set is ticked off, never by themselves.
  const [folded, setFolded] = useState<ReadonlySet<string>>(
    () => new Set(live && !finished ? shown.exercises.filter(exerciseDone).map((e) => e.id) : []),
  );
  // What was pressed stays under the finger as those over it fold.
  const held = useRef<{ button: HTMLElement; top: number } | null>(null);
  useLayoutEffect(() => {
    const body = root?.parentElement;
    if (!held.current || !body) return;
    const { button, top } = held.current;
    held.current = null;
    if (button.isConnected) body.scrollBy({ top: button.getBoundingClientRect().top - top, behavior: "instant" });
  }, [folded, root]);

  // Opened, or loaded again, on the set to do now.
  const started = useRef(false);
  useEffect(() => {
    if (!root || started.current) return;
    started.current = true;
    if (live && nextSetId && bringToSet(root, nextSetId, "auto"))
      rowOf(root, nextSetId)?.closest<HTMLElement>("[data-place]")?.focus({ preventScroll: true });
  }, [root, live, nextSetId]);

  // A set ticked off: the next one is brought in sight; after the last, what it all came to.
  const end = useRef<HTMLDivElement>(null);
  const moveOn = useRef(false);
  const byKeyboard = useRef(false);
  useEffect(() => {
    if (!root || !moveOn.current) return;
    moveOn.current = false;
    if (nextSetId) bringToSet(root, nextSetId, scrolling(), byKeyboard.current);
    else end.current?.scrollIntoView({ block: "nearest", behavior: scrolling() });
  }, [root, nextSetId]);

  // What had the focus is gone (removed, folded, the rest skipped): it goes to
  // what took its place, or to the set to do now, not to the top of the page.
  const focused = useRef<{ element: Element; place: string | null } | null>(null);
  const restored = useRef<string | null>(null);
  useEffect(() => {
    if (!root || !focused.current) return;
    const { element, place } = focused.current;
    const active = document.activeElement;
    const lost = !element.isConnected && (active === document.body || !active);
    const back = tickOf(root, restored.current);
    if (back && (lost || (active as HTMLElement | null)?.dataset.place === place)) {
      restored.current = null;
      return back.focus({ preventScroll: !byKeyboard.current });
    }
    if (!lost) return;
    const there = place && root.querySelector<HTMLElement>(`[data-place="${CSS.escape(place)}"]`);
    const target =
      (there && ((byKeyboard.current && there.querySelector<HTMLElement>("[data-undo] button")) || there)) ||
      tickOf(root, nextSetId) ||
      root.querySelector<HTMLElement>("[data-place='progress']");
    target?.focus({ preventScroll: !byKeyboard.current });
  });

  /** A set ticked off starts the rest, but the last one of a routine, and in a workout logged later. */
  function onTick(exerciseId: string, index: number, isDone: boolean, button: HTMLElement) {
    const set = `${exerciseId}:${index}`;
    if (!isDone) return stopRest(set);
    moveOn.current = true;
    // On to this one: those finished before it fold, but one with something to undo in it.
    const left = shown.exercises.filter(
      (e) => e.id !== exerciseId && !folded.has(e.id) && exerciseDone(e) && undo.pending?.id !== setUndoId(e.id),
    );
    if (live && left.length) {
      held.current = { button, top: button.getBoundingClientRect().top };
      setFolded(new Set([...folded, ...left.map((e) => e.id)]));
    }
    const more =
      workout.routineId === null ||
      shown.exercises.some((e) => e.sets.some((s, i) => !counts(s) && !(e.id === exerciseId && i === index)));
    if (!more) stopRest();
    else if (restSeconds && live) startRest(restSeconds, set, restSound);
  }

  /** Done for today: the sets not done go, with an Undo that has them back. */
  function finishEarly() {
    // What waits for its Undo goes first, so this one brings back only what it took.
    undo.commit();
    let before: WorkoutExercise[] = [];
    updateExercises(workout.id, (exercises) => {
      before = exercises;
      return withoutLeft(exercises);
    });
    stopRest();
    moveOn.current = true;
    undo.schedule({
      label: `Finished “${workout.name}” without ${countOf(sets - done, "set")}`,
      id: finishUndoId,
      commit: () => {},
      onUndo: () => {
        moveOn.current = true;
        updateExercises(workout.id, (exercises) => putBackLeft(exercises, before));
      },
    });
  }

  return (
    <div
      ref={setRoot}
      className={lifting.scope}
      data-metric="lifting"
      data-live
      onFocus={(e) => {
        focused.current = {
          element: e.target,
          place: e.target.closest<HTMLElement>("[data-place]")?.dataset.place ?? null,
        };
      }}
      onPointerDownCapture={() => {
        byKeyboard.current = false;
      }}
      onKeyDownCapture={(e) => {
        byKeyboard.current = true;
        // From the tick that started it to the rest, and from there to the next set (RestBar).
        if (e.key !== "Tab" || e.shiftKey || !resting || !root || !dialog) return;
        if (e.target !== tickOf(root, resting)) return;
        e.preventDefault();
        dialog.querySelector<HTMLElement>("[data-place='rest'] button")?.focus();
      }}
    >
      <div className={lifting.progress} data-place="progress" tabIndex={-1}>
        <p className={lifting.progressText}>{workoutLine(shown)}</p>
        <div className={lifting.progressBar}>
          <GoalBar value={done} goal={sets} />
          {records.size > 0 && (
            <span className={lifting.recordNote}>
              <TrophyIcon />
              {records.size === 1 ? "A personal record" : `${formatNumber(records.size)} personal records`}
            </span>
          )}
        </div>
        <p className={ui.srOnly} aria-live="polite">
          {sets > 0 && `${done} of ${countOf(sets, "set")}`}
        </p>
      </div>
      {workout.exercises.map((exercise) => (
        // The same place through its removal and its Undo, for the focus.
        <div key={exercise.id} className={lifting.place} data-place={exercise.id} tabIndex={-1}>
          {hidden.has(exerciseUndoId(exercise.id)) ? (
            <div data-undo>
              <InlineUndo id={exerciseUndoId(exercise.id)}>{exercise.name} removed.</InlineUndo>
            </div>
          ) : (
            <Exercise
              workout={workout}
              exercise={exercise}
              workouts={history}
              records={records}
              goals={goalsOf(exercise.name)}
              target={live ? targetOf(exercise.name) : undefined}
              nextSetId={nextSetId}
              folded={folded.has(exercise.id) && exerciseDone(exercise)}
              onOpen={() => setFolded(new Set([...folded].filter((id) => id !== exercise.id)))}
              onTick={onTick}
              onRestored={(set) => {
                restored.current = set;
              }}
            />
          )}
        </div>
      ))}
      {workout.exercises.length === 0 && (
        <p className={styles.empty}>Add the exercises you do, one at a time, and their sets as you go.</p>
      )}
      <AddExercise workout={workout} workouts={others} suggested={suggested} />
      <div ref={end} className={lifting.end} data-place="end" tabIndex={-1}>
        <div data-undo>
          <InlineUndo id={finishUndoId}>Finished without the sets left.</InlineUndo>
        </div>
        {finished && (
          <Finish
            workout={shown}
            last={routine && lastOf(routine, earlier)}
            records={recordsAt(shown, records)}
            reached={reached}
            bodyweight={(goal) =>
              shown.exercises.some((e) => foldName(e.name) === foldName(goal.exercise) && kindOf(e) === "bodyweight")
            }
            onDone={closePanel}
          />
        )}
      </div>
      {/* Looked at less than the sets, so under them. */}
      <Details workout={workout} />
      <Notes workout={workout} />
      {live && (
        <div>
          <Button variant="quiet" onClick={() => openPanel("rest")}>
            <ClockIcon />
            Rest timer: {restSeconds ? formatSeconds(restSeconds) : "off"}
          </Button>
        </div>
      )}
      <div className={lifting.footer}>
        {/* Typed isn't done: said here, where someone who hasn't found the tick comes to finish. */}
        {sets > 0 && !done && (
          <p className={`${styles.sheetNote} ${lifting.tickNote}`}>
            Tick <CheckIcon /> each set once you&rsquo;ve done it: only ticked sets count.
          </p>
        )}
        {done > 0 && !finished && (
          <Button variant="primary" className={`${styles.go} ${lifting.footerDone}`} onClick={finishEarly}>
            Finish without the {sets - done === 1 ? "set" : `${sets - done} sets`} left
          </Button>
        )}
        {/* Everything is saved already: this only closes it, as × does, here at the end of a long workout. */}
        {!finished && (
          <Button className={`${styles.soft} ${lifting.footerDone}`} onClick={onClose}>
            {live ? "Continue later" : "Close"}
          </Button>
        )}
        <Button
          variant="remove"
          onClick={() =>
            once(() => {
              closePanel();
              undo.schedule({
                label: `Deleted “${workout.name}”`,
                id: workout.id,
                commit: () => removeWorkout(workout.id),
              });
            })
          }
        >
          <TrashIcon />
          Delete workout
        </Button>
      </div>
      {/* The foot of the sheet, after what scrolls: it takes its own room, and covers nothing. */}
      {resting &&
        dialog &&
        createPortal(
          <RestBar
            onLeave={(to) => {
              if (!root) return;
              const row = to === "next" && nextSetId ? rowOf(root, nextSetId) : null;
              (row?.querySelector("input") ?? tickOf(root, resting))?.focus();
            }}
          />,
          dialog,
        )}
    </div>
  );
}

/** While it loads: as tall as a workout, so the sheet doesn't grow under the finger. */
function Loading() {
  return (
    <div className={lifting.loading} role="status">
      <SrOnly>Loading the workout…</SrOnly>
      <span className={`${styles.skeleton} ${lifting.loadingLine}`} />
      {[0, 1, 2].map((i) => (
        <span key={i} className={`${styles.skeleton} ${lifting.loadingCard}`} />
      ))}
    </div>
  );
}

/**
 * A workout (workout:<id>): how much of it is done, always in sight; each
 * exercise with the last time's sets, its goal and its own sets, weight, reps and
 * a tick each, a trophy on a personal record; the set to do now can be changed
 * without the keyboard, and what is finished folds as it is left behind. The rest
 * is timed from a tick (RestTimer), at the foot of the sheet. Then Add an
 * exercise; what it came to once every set is done, or finishing without those
 * left; its name, day and notes; and Delete workout, which closes it with Undo.
 * Closed with nothing put in it, it isn't kept.
 * Everything is saved as it is done.
 */
export function WorkoutDialog({ id }: { id: string }) {
  const { data, loadError, hidden, removeWorkout } = useFitness();
  const { closePanel } = useAppView();
  const workout = hidden.has(id) ? undefined : data?.workouts.find((w) => w.id === id);
  // Only looked at, with nothing put in it: it isn't kept, or Workout would say it is in progress.
  function close() {
    const notes = document.querySelector<HTMLTextAreaElement>("dialog[open] textarea[name='workout-notes']")?.value;
    if (workout && !workout.exercises.length && workout.name === emptyWorkoutName && !workout.notes && !notes?.trim())
      removeWorkout(workout.id);
    closePanel();
  }
  // Looked at between sets, without touching the screen.
  useWakeLock();
  if (!workout || !data) {
    const missing = !!(data || loadError);
    return (
      <Sheet title={missing ? "Workout not found" : "Workout"} onClose={closePanel} wide={!missing}>
        {missing ? (
          <p className={ui.muted}>{loadError || "It may have been deleted, on this device or another."}</p>
        ) : (
          <Loading />
        )}
      </Sheet>
    );
  }
  return (
    <Sheet title={workout.name} onClose={close} wide>
      <WorkoutBody workout={workout} workouts={data.workouts} onClose={close} />
    </Sheet>
  );
}
