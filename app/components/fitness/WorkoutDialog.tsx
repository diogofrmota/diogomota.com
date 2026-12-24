"use client";
import { useEffect, useId, useMemo, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import {
  CheckIcon,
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
import { Spinner } from "@/components/common/Spinner";
import { Button, SrOnly } from "@/components/common/ui";
import ui from "@/components/common/ui.module.css";
import { MaskedField } from "@/components/planner/MaskedField";
import { useAppView } from "@/hooks/useAppView";
import { useCommitOnLeave } from "@/hooks/useCommitOnLeave";
import { useWakeLock } from "@/hooks/useWakeLock";
import { liftGoalProgress } from "@/lib/fitness-goals";
import {
  counts,
  fitnessLimits,
  foldName,
  formatKg,
  formatNumber,
  formatSeconds,
  hasAmount,
  kindOf,
  knownExercises,
  knownKind,
  lastTime,
  nextSet,
  parseCount,
  parseDecimal,
  parseSeconds,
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
  type Workout,
  type WorkoutExercise,
  type WorkoutSet,
} from "@/lib/fitness-types";
import { KindSelect } from "./ExerciseForm";
import { exerciseUndoId, setUndoId, useFitness } from "./fitness-data";
import { GoalLine, targetText } from "./LiftGoals";
import { Ring, selectOnFocus } from "./parts";
import { RestBar, startRest, stopRest } from "./RestTimer";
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

/**
 * A set: its weight and reps (or its seconds, for a timed exercise), typed
 * (saved once the field or the workout is left, or Enter), and its tick, which
 * marks it done (and saves what is typed with it). Empty fields show the last
 * time's set, which a tick takes; with nothing to take, it asks for the reps,
 * as a set without them wouldn't count. A personal record has a trophy by its
 * number.
 */
function SetRow({
  set,
  kind,
  index,
  last,
  record,
  next: isNext,
  onChange,
  onTick,
}: {
  set: WorkoutSet;
  kind: ExerciseKind;
  index: number;
  /** The same set the last time, if there was one. */
  last: WorkoutSet | undefined;
  record: boolean;
  /** The one to do now: the first not done. */
  next: boolean;
  onChange: (set: WorkoutSet) => void;
  /** Ticked off, or unticked. */
  onTick: (done: boolean) => void;
}) {
  const timed = kind === "time";
  const amount = timed ? (set.seconds ?? null) : set.reps;
  const [kg, setKg] = useState(asText(set.weightKg));
  const [typed, setTyped] = useState(asText(amount));
  const [missing, setMissing] = useState(false);
  const amountField = useRef<HTMLInputElement>(null);
  const id = useId();
  // A new value from elsewhere (another device, Undo) replaces what is typed.
  const [seen, setSeen] = useState({ weightKg: set.weightKg, amount });
  if (seen.weightKg !== set.weightKg || seen.amount !== amount) {
    setSeen({ weightKg: set.weightKg, amount });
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
      onChange(changed);
    return true;
  }
  useCommitOnLeave(commit);

  const field = {
    className: lifting.setInput,
    autoComplete: "off",
    enterKeyHint: "done",
    onFocus: selectOnFocus,
    onBlur: () => void commit(),
    onKeyDown: (e: KeyboardEvent<HTMLInputElement>) => {
      if (e.key === "Enter") e.currentTarget.blur();
    },
  } as const;

  return (
    <>
      <tr className={lifting.setRow} data-done={done || undefined} data-next={isNext || undefined}>
        <th scope="row" className={lifting.setNumber}>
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
          <td>
            <input
              {...field}
              aria-label={`Set ${n} ${kind === "bodyweight" ? "added " : ""}weight in kg`}
              value={kg}
              placeholder={asText(last?.weightKg ?? null)}
              inputMode="decimal"
              onChange={(e) => setKg(e.target.value)}
            />
          </td>
        )}
        <td>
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
        <td>
          <button
            type="button"
            className={lifting.tick}
            aria-label={`Set ${n} done`}
            aria-pressed={done}
            onClick={(e) => {
              if (!commit(!done)) return;
              if (!done) successPulse(e.currentTarget);
              onTick(!done);
            }}
          >
            <CheckIcon />
          </button>
        </td>
      </tr>
      {missing && (
        <tr>
          <td colSpan={timed ? 3 : 4}>
            <p id={id} role="alert" className={styles.fieldError}>
              {timed ? "Enter how many seconds it lasted, then tick it." : "Enter how many reps you did, then tick it."}
            </p>
          </td>
        </tr>
      )}
    </>
  );
}

/** An exercise of the workout: the last time's sets, its own (weight, reps, done), Add set and Remove set, and Edit (its name and kind). */
function Exercise({
  workout,
  exercise,
  workouts,
  records,
  goals,
  nextSetId,
  onTick,
}: {
  workout: Workout;
  exercise: WorkoutExercise;
  workouts: readonly Workout[];
  records: ReadonlySet<string>;
  /** The goals for this exercise. */
  goals: LiftGoal[];
  /** The set to do now, as records has them. */
  nextSetId: string | null;
  onTick: (exerciseId: string, index: number, done: boolean) => void;
}) {
  const { updateExercises, undo, today } = useFitness();
  const { openPanel } = useAppView();
  const id = useId();
  const kind = kindOf(exercise);
  const last = lastTime(workouts, exercise.name, workout);
  const setSets = (change: (sets: WorkoutSet[]) => WorkoutSet[]) =>
    updateExercises(workout.id, (exercises) =>
      exercises.map((e) => (e.id === exercise.id ? { ...e, sets: change(e.sets) } : e)),
    );

  /** Takes the last set off, at once; Undo puts it back where it was, as it was. */
  function removeSet() {
    let removed: { set: WorkoutSet; index: number } | null = null;
    setSets((sets) => {
      const set = sets.at(-1);
      if (set) removed = { set, index: sets.length - 1 };
      return sets.slice(0, -1);
    });
    undo.schedule({
      label: `Removed a set of “${exercise.name}”`,
      id: setUndoId(exercise.id),
      commit: () => {},
      onUndo: () => {
        if (!removed) return;
        const { set, index } = removed;
        setSets((sets) => [...sets.slice(0, index), set, ...sets.slice(index)].slice(0, fitnessLimits.sets));
      },
    });
  }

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
        <button
          type="button"
          className={styles.iconButton}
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
        </div>
      )}
      {exercise.sets.length > 0 && (
        <table className={lifting.sets}>
          <thead>
            <tr>
              <th scope="col">Set</th>
              {kind !== "time" && <th scope="col">{kind === "bodyweight" ? "+ kg" : "kg"}</th>}
              <th scope="col">{kind === "time" ? "Seconds" : "Reps"}</th>
              <th scope="col">
                <SrOnly>Done</SrOnly>
              </th>
            </tr>
          </thead>
          <tbody>
            {exercise.sets.map((set, i) => (
              <SetRow
                // Counted another way, its fields are others.
                key={`${kind}:${i}`}
                set={set}
                kind={kind}
                index={i}
                last={last ? (last.sets[i] ?? last.sets.at(-1)) : undefined}
                record={records.has(`${exercise.id}:${i}`)}
                next={nextSetId === `${exercise.id}:${i}`}
                onChange={(next) => setSets((sets) => sets.map((s, j) => (j === i ? next : s)))}
                onTick={(done) => onTick(exercise.id, i, done)}
              />
            ))}
          </tbody>
        </table>
      )}
      {undo.pending?.id === setUndoId(exercise.id) && <Removed>Set {exercise.sets.length + 1} removed.</Removed>}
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
      </div>
    </section>
  );
}

/** An exercise or a set just removed, in its place, with its Undo (paused while the pointer or focus is on it, as the page's is). */
function Removed({ children }: { children: ReactNode }) {
  const { undo } = useFitness();
  // Closed with the pointer on it, it never gets its leave: the page's message goes on from there.
  const { resume } = undo;
  useEffect(() => resume, [resume]);
  return (
    <div role="status" className={styles.removed} {...undo.hold}>
      <span>{children}</span>
      <Button variant="quiet" onClick={undo.undo}>
        Undo
      </Button>
    </div>
  );
}

/** Add an exercise: its name (the ones written before suggested), and for a new one how it is counted; its sets as many as the last time. */
function AddExercise({
  workout,
  workouts,
  known,
}: {
  workout: Workout;
  workouts: readonly Workout[];
  known: string[];
}) {
  const { data, updateExercises } = useFitness();
  const [name, setName] = useState("");
  const [picked, setPicked] = useState<ExerciseKind>("weight");
  const id = useId();
  const knownAs = knownKind(data?.routines ?? [], workouts, name);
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
    <form className={styles.addExercise} onSubmit={add}>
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
        {known.map((exercise) => (
          <option key={exercise} value={exercise} />
        ))}
      </datalist>
      {name.trim() && !knownAs && <KindSelect label="Counted in" value={picked} onChange={setPicked} />}
      <Button type="submit" variant="primary" disabled={!name.trim() || full}>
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
  // Typed, and not saved: Today never goes past today, so it would be out of reach there.
  const future = day !== workout.date && day > today;
  const id = useId();
  function saveName() {
    const tidied = tidy(name);
    if (!tidied) setName(workout.name);
    else if (tidied !== workout.name) updateWorkout(workout.id, { name: tidied });
  }
  useCommitOnLeave(saveName);
  return (
    <div className={styles.details}>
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

/** Every set done: what the workout came to, the goals it reached, and Done. */
function Finish({
  workout,
  records,
  reached,
  bodyweight,
  onDone,
}: {
  workout: Pick<Workout, "exercises">;
  records: number;
  reached: LiftGoal[];
  /** Whether a goal's exercise is one with the body's weight. */
  bodyweight: (goal: LiftGoal) => boolean;
  onDone: () => void;
}) {
  const id = useId();
  const { sets, volumeKg } = workoutSummary(workout);
  return (
    <section className={lifting.finish} aria-labelledby={id}>
      <span className={lifting.medal} aria-hidden="true">
        <MedalIcon />
      </span>
      <h3 id={id}>All sets done</h3>
      <dl className={lifting.totals}>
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
        {records > 0 && (
          <div>
            <dt>{records === 1 ? "Record" : "Records"}</dt>
            <dd>{formatNumber(records)}</dd>
          </div>
        )}
      </dl>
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
      <Button variant="primary" className={lifting.finishDone} onClick={onDone}>
        Done
      </Button>
    </section>
  );
}

function WorkoutBody({ workout, workouts }: { workout: Workout; workouts: readonly Workout[] }) {
  const { data, today, hidden, removeWorkout, undo } = useFitness();
  const { closePanel, openPanel } = useAppView();
  // The dialog opens this only once it has loaded.
  const { routines, settings, liftGoals } = data!;
  const { restSeconds, restSound } = settings;
  const records = useMemo(() => recordSets(workout, workouts), [workout, workouts]);
  const known = useMemo(() => knownExercises(routines, workouts), [routines, workouts]);
  const shown = { ...workout, exercises: workout.exercises.filter((e) => !hidden.has(exerciseUndoId(e.id))) };
  const { sets, done } = workoutSummary(shown);
  const finished = workoutDone(shown);
  const nextSetId =
    shown.exercises.flatMap((e) => e.sets.map((set, i) => (counts(set) ? null : `${e.id}:${i}`))).find(Boolean) ?? null;
  const goals = liftGoals.filter((goal) => !hidden.has(goal.id));
  const goalsOf = (name: string) => goals.filter((goal) => foldName(goal.exercise) === foldName(name));
  // Reached for the first time on this day, and by this workout.
  const reached = goals.filter(
    (goal) =>
      liftGoalProgress(goal, [shown]).reachedOn !== null && liftGoalProgress(goal, workouts).reachedOn === workout.date,
  );
  const end = useRef<HTMLDivElement>(null);
  const justFinished = useRef(false);
  // The last set ticked off: what it came to is brought in sight.
  useEffect(() => {
    if (!finished || !justFinished.current) return;
    justFinished.current = false;
    end.current?.scrollIntoView({ block: "nearest", behavior: reducedMotion() ? "auto" : "smooth" });
  }, [finished]);

  /** A set ticked off starts the rest, but the last one of a routine, and in a workout logged later. */
  function ticked(exerciseId: string, index: number, isDone: boolean) {
    const set = `${exerciseId}:${index}`;
    if (!isDone) return stopRest(set);
    const more =
      workout.routineId === null ||
      shown.exercises.some((e) => e.sets.some((s, i) => !counts(s) && !(e.id === exerciseId && i === index)));
    if (!more) {
      justFinished.current = true;
      stopRest();
    } else if (restSeconds && workout.date === today) startRest(restSeconds, set, restSound);
  }

  return (
    <div className={lifting.scope} data-metric="lifting">
      <div className={lifting.progress} data-done={finished || undefined}>
        <Ring share={sets ? done / sets : 0} size={64} width={7}>
          <span className={lifting.progressCount} aria-hidden="true">
            {done}
            <small>/{sets}</small>
          </span>
        </Ring>
        <p className={lifting.progressText} aria-live="polite">
          <span>{workoutLine(shown)}</span>
          {records.size > 0 && (
            <span className={lifting.recordNote}>
              <TrophyIcon />
              {records.size === 1 ? "A personal record" : `${formatNumber(records.size)} personal records`}
            </span>
          )}
        </p>
      </div>
      {workout.exercises.map((exercise) =>
        hidden.has(exerciseUndoId(exercise.id)) ? (
          <Removed key={exercise.id}>{exercise.name} removed.</Removed>
        ) : (
          <Exercise
            key={exercise.id}
            workout={workout}
            exercise={exercise}
            workouts={workouts}
            records={records}
            goals={goalsOf(exercise.name)}
            nextSetId={nextSetId}
            onTick={ticked}
          />
        ),
      )}
      {workout.exercises.length === 0 && (
        <p className={styles.empty}>Add the exercises you do, one at a time, and their sets as you go.</p>
      )}
      <AddExercise workout={workout} workouts={workouts} known={known} />
      {finished && (
        <div ref={end} className={lifting.end}>
          <Finish
            workout={shown}
            records={records.size}
            reached={reached}
            bodyweight={(goal) =>
              shown.exercises.some((e) => foldName(e.name) === foldName(goal.exercise) && kindOf(e) === "bodyweight")
            }
            onDone={closePanel}
          />
        </div>
      )}
      {/* Looked at less than the sets, so under them. */}
      <Details workout={workout} />
      <Notes workout={workout} />
      {workout.date === today && (
        <div>
          <Button variant="quiet" onClick={() => openPanel("rest")}>
            <ClockIcon />
            Rest timer: {restSeconds ? formatSeconds(restSeconds) : "off"}
          </Button>
        </div>
      )}
      <div className={styles.dialogFooter}>
        {/* Everything is saved already: Done only closes it, as × does, here at the end of a long workout. */}
        {!finished && (
          <Button variant="primary" className={lifting.go} onClick={closePanel}>
            Done
          </Button>
        )}
        <Button
          variant="remove"
          onClick={() => {
            closePanel();
            undo.schedule({
              label: `Deleted “${workout.name}”`,
              id: workout.id,
              commit: () => removeWorkout(workout.id),
            });
          }}
        >
          <TrashIcon />
          Delete workout
        </Button>
      </div>
      <RestBar />
    </div>
  );
}

/**
 * A workout (workout:<id>): how much of it is done, then each exercise with the
 * last time's sets, its goal and its own sets, weight, reps and a tick each, a
 * trophy on a personal record, and the rest timed from a tick (RestTimer); Add
 * an exercise; what it came to once every set is done; its name, day and notes;
 * and Delete workout, which closes it with Undo.
 * Everything is saved as it is done.
 */
export function WorkoutDialog({ id }: { id: string }) {
  const { data, loadError, hidden } = useFitness();
  const { closePanel } = useAppView();
  const workout = hidden.has(id) ? undefined : data?.workouts.find((w) => w.id === id);
  // Looked at between sets, without touching the screen.
  useWakeLock();
  if (!workout || !data)
    return (
      <Sheet title={data || loadError ? "Workout not found" : "Workout"} onClose={closePanel}>
        {data || loadError ? (
          <p className={ui.muted}>{loadError || "It may have been deleted, on this device or another."}</p>
        ) : (
          <Spinner label="Loading the workout…" />
        )}
      </Sheet>
    );
  return (
    <Sheet title={workout.name} onClose={closePanel} wide>
      <WorkoutBody workout={workout} workouts={data.workouts} />
    </Sheet>
  );
}
