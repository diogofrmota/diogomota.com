"use client";
import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from "react";
import { TrashIcon } from "@/components/common/icons";
import { Alert, Button } from "@/components/common/ui";
import ui from "@/components/common/ui.module.css";
import { MaskedField } from "@/components/planner/MaskedField";
import { useAppView } from "@/hooks/useAppView";
import { liftGoalProgress } from "@/lib/fitness-goals";
import {
  bestOf,
  fitnessLimits,
  foldName,
  formatNumber,
  isDay,
  knownExercises,
  knownKind,
  liftMeasures,
  liftRecords,
  parseCount,
  parseDecimal,
  parseSeconds,
  roundTo,
  tidy,
  type ExerciseKind,
  type FitnessData,
  type LiftGoal,
  type LiftGoalFields,
  type LiftMeasure,
} from "@/lib/fitness-types";
import { useFitness } from "./fitness-data";
import { useFormDraft, useOnce } from "./form-guards";
import { amountOf, GoalProgress } from "./LiftGoals";
import { DraftNote, FormFooter, Segments, selectOnFocus } from "./parts";
import { FormLoading } from "./RunParts";
import { Sheet } from "./Sheet";
import shared from "./Fitness.module.css";
import styles from "./Lifting.module.css";

type Field = "exercise" | "target" | "reps" | "date";

const measures = [
  { id: "weight", label: "Weight" },
  { id: "reps", label: "Reps" },
  { id: "seconds", label: "Time" },
] as const;
const measureOf: Record<ExerciseKind, LiftMeasure> = { weight: "weight", bodyweight: "reps", time: "seconds" };
/** What the target is, as a label, its unit, an example, and what to say when it isn't one. */
const targets: Record<LiftMeasure, { label: string; unit: string; example: string; error: string }> = {
  weight: { label: "Target in kg", unit: "kg", example: "80", error: "Enter a weight up to 1,000 kg, like 80." },
  reps: { label: "Target reps", unit: "reps", example: "12", error: "Enter from 1 to 1,000 reps." },
  seconds: { label: "Target time", unit: "", example: "1:30", error: "Enter a time, like 90 or 1:30." },
};
/** How far past the best to aim, to pick from. */
const steps: Record<LiftMeasure, readonly number[]> = { weight: [2.5, 5, 10], reps: [1, 2, 5], seconds: [15, 30, 60] };

/** What is aimed for as typed, in what the goal counts; null when it isn't one. */
function readTarget(measure: LiftMeasure, text: string): number | null {
  const [value, most] =
    measure === "weight"
      ? [parseDecimal(text), fitnessLimits.weightKg]
      : measure === "reps"
        ? [parseCount(text), fitnessLimits.reps]
        : [parseSeconds(text), fitnessLimits.setSeconds];
  const rounded = value === null ? 0 : roundTo(value, 0.01);
  return rounded > 0 && rounded <= most ? rounded : null;
}

/** A target as the field shows it: a time with its minutes. */
const targetTyped = (measure: LiftMeasure, value: number) =>
  measure === "seconds" && value >= 60
    ? `${Math.floor(value / 60)}:${String(value % 60).padStart(2, "0")}`
    : String(value);

/** What is typed in the form, as it is kept until it is saved (useFormDraft). `picked`: null while it follows the exercise. */
type LiftGoalDraft = { name: string; picked: LiftMeasure | null; target: string; reps: string; byDate: string };

function isLiftGoalDraft(value: unknown): value is LiftGoalDraft {
  const draft = value as LiftGoalDraft | null;
  return (
    typeof draft === "object" &&
    draft !== null &&
    [draft.name, draft.target, draft.reps, draft.byDate].every((text) => typeof text === "string") &&
    (draft.byDate === "" || isDay(draft.byDate)) &&
    (draft.picked === null || liftMeasures.includes(draft.picked))
  );
}

function LiftGoalFormBody({
  goal,
  exercise,
  data,
  startedOver,
  onStartOver,
}: {
  goal?: LiftGoal;
  exercise: string;
  data: FitnessData;
  /** Start over was pressed: it starts again, with the focus in it. */
  startedOver: boolean;
  onStartOver: () => void;
}) {
  const { today, hidden, createLiftGoal, updateLiftGoal, removeLiftGoal, undo } = useFitness();
  const { closePanel } = useAppView();
  const id = useId();
  const form = useRef<HTMLFormElement>(null);
  // As it was when the form opened: only what is changed from it is saved, not what another device changed since.
  const [base] = useState(goal);
  const draft = useFormDraft(
    "lift-goal",
    goal?.id ?? `new:${foldName(exercise)}`,
    {
      name: goal?.exercise ?? exercise,
      picked: goal?.measure ?? null,
      target: goal ? targetTyped(goal.measure, goal.target) : "",
      reps: goal?.measure === "weight" ? String(goal.reps) : "5",
      byDate: goal?.byDate ?? "",
    },
    isLiftGoalDraft,
  );
  const [name, setName] = useState(draft.start.name);
  // Until it is picked, what the exercise is counted in.
  const [picked, setPicked] = useState<LiftMeasure | null>(draft.start.picked);
  const [target, setTarget] = useState(draft.start.target);
  const [reps, setReps] = useState(draft.start.reps);
  const [byDate, setByDate] = useState(draft.start.byDate);
  useEffect(() => {
    draft.keep({ name, picked, target, reps, byDate });
  }, [draft, name, picked, target, reps, byDate]);
  const once = useOnce();
  // Start over took its button, which had the focus, away.
  useEffect(() => {
    if (startedOver) form.current?.querySelector<HTMLElement>("[data-autofocus]")?.focus();
  }, [startedOver]);
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});

  // Years of workouts: gone through once, not at each letter.
  const workouts = useMemo(() => data.workouts.filter((workout) => !hidden.has(workout.id)), [data, hidden]);
  const records = useMemo(() => liftRecords(workouts), [workouts]);
  const known = useMemo(() => {
    const best = new Map(records.map((record) => [foldName(record.name), bestOf(record).value]));
    return knownExercises(data.routines, workouts).map((name) => {
      const value = best.get(foldName(name));
      return { name, label: value && `${name}, best ${value}` };
    });
  }, [data.routines, workouts, records]);
  const kind = useMemo(() => knownKind(data.routines, workouts, name), [data.routines, workouts, name]);
  const measure = picked ?? measureOf[kind ?? "weight"];
  const added = kind === "bodyweight" && measure === "weight";
  const aim = targets[measure];
  const wanted = readTarget(measure, target);
  const typedReps = parseCount(reps);
  const wantedReps = typedReps && typedReps <= fitnessLimits.reps ? typedReps : null;
  const best = useMemo(
    () =>
      liftGoalProgress(
        {
          id: "",
          exercise: name,
          measure,
          target: 1,
          reps: wantedReps ?? 1,
          byDate: null,
          createdAt: "",
          updatedAt: "",
        },
        workouts,
      ).best,
    [name, measure, wantedReps, workouts],
  );
  // The lifts done lately without a goal yet, to pick one.
  const withGoal = new Set(data.liftGoals.filter((g) => !hidden.has(g.id)).map((g) => foldName(g.exercise)));
  const suggested = records.filter((record) => !withGoal.has(foldName(record.name))).slice(0, 6);
  const choices = (
    best === null ? [] : steps[measure].map((step) => ({ step, value: roundTo(best + step, 0.01) }))
  ).filter(({ value }) => readTarget(measure, String(value)) !== null);

  const clear = (field: Field) =>
    setErrors((current) => Object.fromEntries(Object.entries(current).filter(([key]) => key !== field)));

  function choose(next: string) {
    setName(next);
    if (!goal) setPicked(null);
    clear("exercise");
  }

  function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const found: Partial<Record<Field, string>> = {};
    const tidied = tidy(name);
    if (!tidied) found.exercise = "Enter an exercise, like Bench press.";
    if (wanted === null) found.target = aim.error;
    if (measure === "weight" && wantedReps === null) found.reps = "Enter from 1 to 1,000 reps.";
    // The day's field holds its last whole date while one is being typed: it says when it isn't one.
    const dayInput = e.currentTarget.querySelector<HTMLInputElement>("input[aria-label='By (optional)']");
    if ((byDate && !isDay(byDate)) || (dayInput && !dayInput.validity.valid))
      found.date = "Enter the day as dd/mm/yyyy, or leave it empty.";
    // One that has passed can stay as it was.
    else if (byDate && byDate < today && byDate !== base?.byDate) found.date = "Enter a day from today on.";
    setErrors(found);
    if (Object.keys(found).length) {
      requestAnimationFrame(() => form.current?.querySelector<HTMLElement>("[aria-invalid='true']")?.focus());
      return;
    }
    const fields: LiftGoalFields = {
      exercise: tidied,
      measure,
      target: wanted!,
      reps: measure === "weight" ? wantedReps! : 1,
      byDate: byDate || null,
    };
    once(() => write(fields));
  }

  function write(fields: LiftGoalFields) {
    if (goal && base) {
      const changed = Object.fromEntries(
        Object.entries(fields).filter(([key, value]) => base[key as keyof LiftGoalFields] !== value),
      ) as Partial<LiftGoalFields>;
      if (Object.keys(changed).length) updateLiftGoal(goal.id, changed);
    } else {
      const now = new Date().toISOString();
      createLiftGoal({ id: crypto.randomUUID(), ...fields, createdAt: now, updatedAt: now });
    }
    draft.drop();
    closePanel();
  }

  const invalid = (field: Field) => ({
    "aria-invalid": !!errors[field] || undefined,
    "aria-describedby": errors[field] ? `${id}-${field}` : undefined,
  });
  const error = (field: Field) =>
    errors[field] && (
      <p id={`${id}-${field}`} className={shared.fieldError}>
        {errors[field]}
      </p>
    );

  return (
    <form ref={form} className={shared.form} onSubmit={save} noValidate>
      {draft.restored && (
        <DraftNote
          changedSince={draft.changedSince}
          onStartOver={() => {
            draft.drop();
            onStartOver();
          }}
        />
      )}
      {Object.keys(errors).length > 0 && <Alert>Check the fields marked below.</Alert>}
      {goal && (
        <div className={styles.formProgress}>
          <GoalProgress goal={goal} workouts={workouts} added={kind === "bodyweight"} />
        </div>
      )}
      <label className={shared.field}>
        Exercise
        <input
          value={name}
          list={`${id}-known`}
          maxLength={fitnessLimits.name}
          autoComplete="off"
          placeholder="Bench press"
          data-autofocus={!goal && !name ? true : undefined}
          {...invalid("exercise")}
          onChange={(e) => choose(e.target.value)}
        />
        {error("exercise")}
      </label>
      <datalist id={`${id}-known`}>
        {known.map(({ name, label }) => (
          <option key={name} value={name} label={label} />
        ))}
      </datalist>
      {!goal && !exercise && suggested.length > 0 && (
        <div className={styles.picks} role="group" aria-label="Your exercises">
          {suggested.map((record) => (
            <button
              key={record.name}
              type="button"
              className={styles.pick}
              aria-pressed={foldName(name) === foldName(record.name)}
              onClick={() => choose(record.name)}
            >
              {record.name}
              <small>Best {bestOf(record).value}</small>
            </button>
          ))}
        </div>
      )}
      <div className={shared.field}>
        <span aria-hidden="true">What it counts</span>
        <Segments
          label="What it counts"
          layoutId="lift-goal-measure"
          options={measures}
          value={measure}
          onChange={(next) => {
            if (next === measure) return;
            setPicked(next);
            // A number of another thing.
            setTarget("");
            setErrors({});
          }}
        />
      </div>
      <div className={styles.targetFields}>
        <label className={shared.field}>
          {added ? "Added weight" : "Target"}
          <span className={shared.entryField}>
            <input
              aria-label={aim.label}
              value={target}
              inputMode={measure === "weight" ? "decimal" : measure === "reps" ? "numeric" : "text"}
              autoComplete="off"
              placeholder={aim.example}
              data-autofocus={!goal && name ? true : undefined}
              onFocus={selectOnFocus}
              {...invalid("target")}
              onChange={(e) => setTarget(e.target.value)}
            />
            {aim.unit && (
              <span className={shared.entryUnit} aria-hidden="true">
                {aim.unit}
              </span>
            )}
          </span>
          {error("target")}
        </label>
        {measure === "weight" && (
          <label className={shared.field}>
            For
            <span className={shared.entryField}>
              <input
                aria-label="For how many reps"
                value={reps}
                inputMode="numeric"
                autoComplete="off"
                onFocus={selectOnFocus}
                {...invalid("reps")}
                onChange={(e) => setReps(e.target.value)}
              />
              <span className={shared.entryUnit} aria-hidden="true">
                reps
              </span>
            </span>
            {error("reps")}
          </label>
        )}
      </div>
      {choices.length > 0 && (
        <div className={styles.targets} role="group" aria-label="Targets near your best">
          {choices.map(({ step, value }) => (
            <button
              key={step}
              type="button"
              className={styles.pick}
              aria-pressed={wanted === value}
              onClick={() => {
                setTarget(targetTyped(measure, value));
                clear("target");
              }}
            >
              +{measure === "seconds" ? `${step} s` : amountOf(measure, step)}
              <small>{measure === "reps" ? formatNumber(value) : amountOf(measure, value)}</small>
            </button>
          ))}
        </div>
      )}
      {tidy(name) && (
        <p className={styles.hint} aria-live="polite">
          {best === null
            ? "No set logged for this yet. The first one will show how close you are."
            : `Your best${measure === "weight" ? ` for ${wantedReps ?? 1} or more reps` : ""}: ${amountOf(measure, best)}.${
                wanted === null
                  ? ""
                  : wanted <= best
                    ? " You have reached this already."
                    : ` ${amountOf(measure, roundTo(wanted - best, 0.01))} to go.`
              }`}
        </p>
      )}
      <label className={`${shared.field} ${shared.dateField}`}>
        By (optional)
        <MaskedField kind="date" label="By (optional)" value={byDate} required={false} onChange={setByDate} />
        {error("date")}
      </label>
      <FormFooter>
        {goal && (
          <Button
            variant="remove"
            onClick={() =>
              once(() => {
                draft.drop();
                closePanel();
                undo.schedule({
                  label: `Deleted the goal for “${goal.exercise}”`,
                  id: goal.id,
                  commit: () => removeLiftGoal(goal.id),
                });
              })
            }
          >
            <TrashIcon />
            Delete goal
          </Button>
        )}
      </FormFooter>
    </form>
  );
}

/**
 * A goal for a lift, new (new-lift-goal:<exercise>, which may be empty) or one
 * to change (lift-goal:<id>): the exercise, what it counts (a weight for some
 * reps, reps, or time; as the exercise is counted, to start with), how much,
 * with a few just past the best so far to pick, and by when. What is typed is kept
 * until it's saved (useFormDraft). Delete goal closes it with Undo.
 */
export function LiftGoalForm({ id, exercise = "" }: { id?: string; exercise?: string }) {
  const { data, loadError, hidden } = useFitness();
  const { closePanel } = useAppView();
  const [round, setRound] = useState(0);
  const goal = id && !hidden.has(id) ? data?.liftGoals.find((g) => g.id === id) : undefined;
  if (!data || (id && !goal))
    return (
      <Sheet title={data || loadError ? "Goal not found" : "Lift goal"} onClose={closePanel}>
        {data || loadError ? (
          <p className={ui.muted}>{loadError || "It may have been deleted, on this device or another."}</p>
        ) : (
          <FormLoading label="Loading the goal…" />
        )}
      </Sheet>
    );
  return (
    <Sheet title={goal ? "Lift goal" : "New lift goal"} onClose={closePanel} keepTyped>
      <div className={styles.scope} data-metric="lifting">
        <LiftGoalFormBody
          key={round}
          goal={goal}
          exercise={tidy(exercise).slice(0, fitnessLimits.name)}
          data={data}
          startedOver={round > 0}
          onStartOver={() => setRound((n) => n + 1)}
        />
      </div>
    </Sheet>
  );
}
