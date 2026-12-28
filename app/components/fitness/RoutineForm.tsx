"use client";
import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from "react";
import { ChevronDownIcon, ChevronUpIcon, CloseIcon, PlusIcon, TrashIcon } from "@/components/common/icons";
import { Alert, Button } from "@/components/common/ui";
import ui from "@/components/common/ui.module.css";
import { useAppView } from "@/hooks/useAppView";
import { kindFor, suggestedExercises } from "@/lib/fitness-exercises";
import {
  defaultTarget,
  exerciseKinds,
  fitnessLimits,
  foldName,
  kindOf,
  knownKind,
  parseCount,
  parseSeconds,
  tidy,
  type ExerciseChange,
  type ExerciseKind,
  type Routine,
  type RoutineExercise,
  type RoutineFields,
} from "@/lib/fitness-types";
import { KindSelect } from "./ExerciseForm";
import { useFitness } from "./fitness-data";
import { useFormDraft, useOnce } from "./form-guards";
import { DraftNote, FormFooter, selectOnFocus } from "./parts";
import { FormLoading } from "./RunParts";
import { Sheet } from "./Sheet";
import styles from "./Fitness.module.css";
import lifting from "./Lifting.module.css";

/** An exercise's row as typed; `was`: its name as the routine had it, to notice it is renamed. */
type Row = { key: string; was?: string; name: string; kind: ExerciseKind; sets: string; reps: string; seconds: string };

const emptyRow = (): Omit<Row, "key"> => ({
  name: "",
  kind: "weight",
  sets: String(defaultTarget.sets),
  reps: String(defaultTarget.reps),
  seconds: String(defaultTarget.seconds),
});
const newRow = (): Row => ({ key: crypto.randomUUID(), ...emptyRow() });

/** What is typed in the form, as it is kept until it is saved (useFormDraft). */
type RoutineDraft = { name: string; notes: string; rows: Omit<Row, "key">[] };

function isRoutineDraft(value: unknown): value is RoutineDraft {
  const draft = value as RoutineDraft | null;
  const texts = (all: unknown[]) => all.every((text) => typeof text === "string");
  return (
    typeof draft === "object" &&
    draft !== null &&
    texts([draft.name, draft.notes]) &&
    Array.isArray(draft.rows) &&
    draft.rows.length > 0 &&
    draft.rows.every(
      (row) =>
        !!row && texts([row.name, row.sets, row.reps, row.seconds, row.was ?? ""]) && exerciseKinds.includes(row.kind),
    )
  );
}

type Errors = { name?: string; exercises?: string; rows?: Record<string, string> };

/** The rows' exercises, or why they can't be saved. */
function readRows(rows: readonly Row[]): {
  exercises: RoutineExercise[];
  rows: Record<string, string>;
  error?: string;
} {
  const filled = rows.filter((row) => tidy(row.name));
  const errors: Record<string, string> = {};
  const exercises: RoutineExercise[] = [];
  for (const row of filled) {
    const sets = parseCount(row.sets);
    const timed = row.kind === "time";
    // The reps of a timed one aren't asked for: what they were stays.
    const reps = parseCount(row.reps) ?? (timed ? defaultTarget.reps : null);
    const seconds = parseSeconds(row.seconds);
    if (tidy(row.name).length > fitnessLimits.name)
      errors[row.key] = `Keep the exercise's name to ${fitnessLimits.name} characters.`;
    else if (sets === null || sets < 1 || sets > fitnessLimits.targetSets)
      errors[row.key] = `Enter from 1 to ${fitnessLimits.targetSets} sets.`;
    else if (timed && !seconds) errors[row.key] = "Enter the seconds of each set, like 45.";
    else if (reps === null || reps < 1 || reps > fitnessLimits.targetReps)
      errors[row.key] = `Enter from 1 to ${fitnessLimits.targetReps} reps.`;
    else
      exercises.push({
        name: tidy(row.name),
        sets,
        reps,
        ...(row.kind === "weight" ? {} : { kind: row.kind }),
        ...(timed ? { seconds: seconds! } : {}),
      });
  }
  const error = !filled.length
    ? "Add at least one exercise."
    : filled.length > fitnessLimits.exercises
      ? `A routine can have up to ${fitnessLimits.exercises} exercises.`
      : undefined;
  return { exercises, rows: errors, error };
}

/** A row: the exercise's name, how it is counted, its sets × reps (or seconds), and Move up, Move down and Remove. */
function ExerciseRow({
  row,
  index,
  count,
  listId,
  error,
  kindOfName,
  onChange,
  onMove,
  onRemove,
}: {
  row: Row;
  index: number;
  count: number;
  listId: string;
  error?: string;
  /** How an exercise written before, or known, is counted. */
  kindOfName: (name: string) => ExerciseKind | null;
  onChange: (row: Row) => void;
  onMove: (by: -1 | 1) => void;
  onRemove: () => void;
}) {
  const n = index + 1;
  const errorId = useId();
  const invalid = { "aria-invalid": !!error || undefined, "aria-describedby": error ? errorId : undefined };
  return (
    <li className={styles.exerciseRow}>
      <input
        className={styles.exerciseName}
        aria-label={`Exercise ${n}`}
        list={listId}
        value={row.name}
        placeholder={index === 0 ? "Bench press" : "Exercise"}
        maxLength={fitnessLimits.name}
        autoComplete="off"
        onChange={(e) => onChange({ ...row, name: e.target.value })}
        onBlur={() => {
          const kind = row.name === row.was ? null : kindOfName(row.name);
          if (kind && kind !== row.kind) onChange({ ...row, kind });
        }}
      />
      <span className={styles.exerciseKind}>
        <span aria-hidden="true">Counted in</span>
        <KindSelect
          label={`How exercise ${n} is counted`}
          value={row.kind}
          onChange={(kind) => onChange({ ...row, kind })}
        />
      </span>
      <span className={styles.targets}>
        <label>
          <span>Sets</span>
          <input
            aria-label={`Sets of exercise ${n}`}
            value={row.sets}
            onFocus={selectOnFocus}
            inputMode="numeric"
            autoComplete="off"
            {...invalid}
            onChange={(e) => onChange({ ...row, sets: e.target.value })}
          />
        </label>
        <span aria-hidden="true">×</span>
        <label>
          <span>{row.kind === "time" ? "Seconds" : "Reps"}</span>
          <input
            aria-label={`${row.kind === "time" ? "Seconds" : "Reps"} of exercise ${n}`}
            value={row.kind === "time" ? row.seconds : row.reps}
            onFocus={selectOnFocus}
            inputMode="numeric"
            autoComplete="off"
            {...invalid}
            onChange={(e) => onChange({ ...row, [row.kind === "time" ? "seconds" : "reps"]: e.target.value })}
          />
        </label>
      </span>
      <span className={styles.rowTools}>
        <button
          type="button"
          className={styles.iconButton}
          aria-label={`Move exercise ${n} up`}
          disabled={index === 0}
          onClick={() => onMove(-1)}
        >
          <ChevronUpIcon />
        </button>
        <button
          type="button"
          className={styles.iconButton}
          aria-label={`Move exercise ${n} down`}
          disabled={index === count - 1}
          onClick={() => onMove(1)}
        >
          <ChevronDownIcon />
        </button>
        <button
          type="button"
          className={styles.iconButton}
          aria-label={`Remove exercise ${n}`}
          disabled={count === 1}
          onClick={onRemove}
        >
          <CloseIcon />
        </button>
      </span>
      {error && (
        <p id={errorId} className={styles.fieldError}>
          {error}
        </p>
      )}
    </li>
  );
}

type Rename = { from: string; to: string; kind: ExerciseKind; joins: boolean };

/** Whether an exercise with a new name is the same one, to keep its history and records, or another in its place. */
function RenameQuestion({
  rename: { from, to, joins },
  onAnswer,
  onBack,
}: {
  rename: Rename;
  onAnswer: (same: boolean) => void;
  onBack: () => void;
}) {
  const heading = useRef<HTMLParagraphElement>(null);
  useEffect(() => heading.current?.focus(), []);
  return (
    <div className={styles.form}>
      <p ref={heading} tabIndex={-1} className={styles.question}>
        “{from}” is now “{to}”. Is it the same exercise?
      </p>
      <p className={styles.sheetNote}>
        If it is, its history and records take the new name, in all your workouts and routines.
        {joins && ` You already have “${to}”: the two become one, and can’t be taken apart again.`} If it isn&rsquo;t, “
        {from}” keeps its history.
      </p>
      <div className={ui.actions}>
        <Button variant="primary" className={styles.go} onClick={() => onAnswer(true)}>
          {joins ? "Put them together" : "The same exercise"}
        </Button>
        <Button onClick={() => onAnswer(false)}>A different one</Button>
        <Button variant="quiet" onClick={onBack}>
          Back
        </Button>
      </div>
    </div>
  );
}

function RoutineFormBody({
  routine,
  startedOver,
  onStartOver,
}: {
  routine?: Routine;
  /** Start over was pressed: it starts again, with the focus in it. */
  startedOver: boolean;
  onStartOver: () => void;
}) {
  const { data, createRoutine, updateRoutine, updateExercise, removeRoutine, undo } = useFitness();
  const { closePanel, replacePanel } = useAppView();
  // As it was when the form opened: only what is changed from it is saved, not what another device changed since.
  const [base] = useState(routine);
  const draft = useFormDraft(
    "routine",
    routine?.id ?? "new",
    {
      name: routine?.name ?? "",
      notes: routine?.notes ?? "",
      rows: routine
        ? routine.exercises.map((exercise) => ({
            was: exercise.name,
            name: exercise.name,
            kind: kindOf(exercise),
            sets: String(exercise.sets),
            reps: String(exercise.reps),
            seconds: String(exercise.seconds ?? defaultTarget.seconds),
          }))
        : [emptyRow()],
    },
    isRoutineDraft,
  );
  const [name, setName] = useState(draft.start.name);
  const [notes, setNotes] = useState(draft.start.notes);
  const [rows, setRows] = useState<Row[]>(() => draft.start.rows.map((row) => ({ ...row, key: crypto.randomUUID() })));
  useEffect(() => {
    draft.keep({
      name,
      notes,
      rows: rows.map(({ was, name, kind, sets, reps, seconds }) => ({
        ...(was === undefined ? {} : { was }),
        name,
        kind,
        sets,
        reps,
        seconds,
      })),
    });
  }, [draft, name, notes, rows]);
  const once = useOnce();
  const [errors, setErrors] = useState<Errors>({});
  const form = useRef<HTMLFormElement>(null);
  const id = useId();
  // Start over took its button, which had the focus, away.
  useEffect(() => {
    if (startedOver) form.current?.querySelector<HTMLElement>("[data-autofocus]")?.focus();
  }, [startedOver]);
  const suggested = useMemo(() => suggestedExercises(data?.routines ?? [], data?.workouts ?? []), [data]);
  // Exercises whose name changed, asked about one at a time before saving: the
  // same exercise under a new name, or another one in its place.
  const [asking, setAsking] = useState<{ fields: RoutineFields; left: Rename[]; same: ExerciseChange[] } | null>(null);

  /** The exercises renamed here that have a history, in a workout or another routine, to lose. */
  function renamesIn(): Rename[] {
    const names = new Set(rows.map((row) => foldName(row.name)));
    const others = data?.routines.filter((r) => r.id !== routine?.id) ?? [];
    return rows.flatMap((row) => {
      if (!row.was || !tidy(row.name) || names.has(foldName(row.was))) return [];
      if (!knownKind(others, data?.workouts ?? [], row.was)) return [];
      const joins = !!knownKind(data?.routines ?? [], data?.workouts ?? [], row.name);
      return [{ from: row.was, to: tidy(row.name), kind: row.kind, joins }];
    });
  }

  function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const tidied = tidy(name);
    const read = readRows(rows);
    const found: Errors = { rows: read.rows };
    if (!tidied) found.name = "Enter a name, like Push day.";
    else if (tidied.length > fitnessLimits.name) found.name = `Keep the name to ${fitnessLimits.name} characters.`;
    if (read.error) found.exercises = read.error;
    setErrors(found);
    if (found.name || found.exercises || Object.keys(read.rows).length) {
      // The first field that needs fixing, to fix it.
      requestAnimationFrame(() => form.current?.querySelector<HTMLElement>("[aria-invalid='true']")?.focus());
      return;
    }
    const fields: RoutineFields = { name: tidied, exercises: read.exercises, notes: notes.trim() };
    const renames = renamesIn();
    if (renames.length) setAsking({ fields, left: renames, same: [] });
    else finish(fields, []);
  }

  /** Saves the routine, after the exercises renamed everywhere. */
  const finish = (fields: RoutineFields, same: ExerciseChange[]) => once(() => write(fields, same));

  function write(fields: RoutineFields, same: ExerciseChange[]) {
    for (const exercise of same) updateExercise(exercise);
    if (routine && base) {
      const changed = Object.fromEntries(
        Object.entries(fields).filter(
          ([key, value]) => JSON.stringify(base[key as keyof RoutineFields]) !== JSON.stringify(value),
        ),
      ) as Partial<RoutineFields>;
      if (Object.keys(changed).length) updateRoutine(routine.id, changed);
    } else {
      const now = new Date().toISOString();
      createRoutine({ id: crypto.randomUUID(), ...fields, createdAt: now, updatedAt: now });
    }
    draft.drop();
    closePanel();
  }

  /** The answer about the first of the renamed exercises: the next one, or save. */
  function answer(isSame: boolean) {
    if (!asking) return;
    const [{ from, to, kind }, ...left] = asking.left;
    const same = isSame ? [...asking.same, { from, to, kind }] : asking.same;
    if (left.length) setAsking({ ...asking, left, same });
    else finish(asking.fields, same);
  }

  const move = (index: number, by: -1 | 1) =>
    setRows((current) => {
      const next = [...current];
      [next[index], next[index + by]] = [next[index + by], next[index]];
      return next;
    });
  const failed = !!(errors.name || errors.exercises || Object.keys(errors.rows ?? {}).length);

  return (
    <>
      {asking && (
        <RenameQuestion
          key={asking.left[0].from}
          rename={asking.left[0]}
          onAnswer={answer}
          onBack={() => setAsking(null)}
        />
      )}
      {/* Kept while it asks, with what is typed in it. */}
      <form
        ref={form}
        className={styles.form}
        style={asking ? { display: "none" } : undefined}
        onSubmit={save}
        noValidate
      >
        {draft.restored && (
          <DraftNote
            changedSince={draft.changedSince}
            onStartOver={() => {
              draft.drop();
              onStartOver();
            }}
          />
        )}
        {failed && <Alert>Check the fields marked below.</Alert>}
        {!routine && !draft.restored && (
          <p className={styles.sheetLead}>
            Or pick a{" "}
            <button type="button" className={styles.inlineLink} onClick={() => replacePanel("programs")}>
              ready-made one
            </button>
            .
          </p>
        )}
        <label className={styles.field}>
          Name
          <input
            name="name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Push day"
            maxLength={fitnessLimits.name}
            autoComplete="off"
            aria-invalid={!!errors.name || undefined}
            aria-describedby={errors.name ? `${id}-name` : undefined}
            data-autofocus
          />
          {errors.name && (
            <p id={`${id}-name`} className={styles.fieldError}>
              {errors.name}
            </p>
          )}
        </label>
        <fieldset className={styles.fieldset} aria-describedby={errors.exercises ? `${id}-exercises` : undefined}>
          <legend>Exercises</legend>
          <ol className={styles.exerciseRows}>
            {rows.map((row, i) => (
              <ExerciseRow
                key={row.key}
                row={row}
                index={i}
                count={rows.length}
                listId={`${id}-known`}
                error={errors.rows?.[row.key]}
                kindOfName={(name) => kindFor(data?.routines ?? [], data?.workouts ?? [], name)}
                onChange={(next) => setRows((current) => current.map((r) => (r.key === row.key ? next : r)))}
                onMove={(by) => move(i, by)}
                onRemove={() => setRows((current) => current.filter((r) => r.key !== row.key))}
              />
            ))}
          </ol>
          <datalist id={`${id}-known`}>
            {suggested.map((exercise) => (
              <option key={exercise} value={exercise} />
            ))}
          </datalist>
          {errors.exercises && (
            <p id={`${id}-exercises`} className={styles.fieldError}>
              {errors.exercises}
            </p>
          )}
          <div>
            <Button
              className={styles.soft}
              disabled={rows.length >= fitnessLimits.exercises}
              onClick={() => setRows((current) => [...current, newRow()])}
            >
              <PlusIcon />
              Add exercise
            </Button>
          </div>
          <p className={styles.sheetNote}>You add the weights when you lift.</p>
        </fieldset>
        <label className={styles.field}>
          Notes
          <textarea
            name="notes"
            rows={2}
            maxLength={fitnessLimits.notes}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Warm-up, rest between sets"
          />
        </label>
        {/* No Cancel: the × at the top closes it without saving. */}
        <FormFooter>
          {routine && (
            <Button
              variant="remove"
              onClick={() =>
                once(() => {
                  draft.drop();
                  closePanel();
                  undo.schedule({
                    label: `Deleted “${routine.name}”`,
                    id: routine.id,
                    commit: () => removeRoutine(routine.id),
                  });
                })
              }
            >
              <TrashIcon />
              Delete routine
            </Button>
          )}
        </FormFooter>
      </form>
    </>
  );
}

/**
 * A routine's form: New routine (new-routine) or Edit routine (routine:<id>).
 * Its name, its exercises in order (each its sets × reps, moved up and down),
 * and notes. What is typed is kept until it's saved (useFormDraft). Save checks them
 * as the API does and closes. Delete routine closes it with Undo; the workouts
 * started from it stay.
 */
export function RoutineForm({ id }: { id?: string }) {
  const { data, loadError, hidden } = useFitness();
  const { closePanel } = useAppView();
  const [round, setRound] = useState(0);
  const routine = id && !hidden.has(id) ? data?.routines.find((r) => r.id === id) : undefined;
  if (id && !routine)
    return (
      <Sheet title={data || loadError ? "Routine not found" : "Edit routine"} onClose={closePanel}>
        {data || loadError ? (
          <p className={ui.muted}>{loadError || "It may have been deleted, on this device or another."}</p>
        ) : (
          <FormLoading label="Loading the routine…" />
        )}
      </Sheet>
    );
  // What was typed before is in this browser only, so a new one waits for it too: the server's page hasn't got it.
  if (!data && !loadError)
    return (
      <Sheet title="New routine" onClose={closePanel}>
        <FormLoading label="Loading your exercises…" />
      </Sheet>
    );
  return (
    <Sheet title={routine ? "Edit routine" : "New routine"} onClose={closePanel} keepTyped>
      <div className={lifting.scope} data-metric="lifting">
        <RoutineFormBody
          key={round}
          routine={routine}
          startedOver={round > 0}
          onStartOver={() => setRound((n) => n + 1)}
        />
      </div>
    </Sheet>
  );
}
