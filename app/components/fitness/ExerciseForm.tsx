"use client";
import { useId, useState, type FormEvent } from "react";
import { ChevronDownIcon } from "@/components/common/icons";
import { Button, Confirm } from "@/components/common/ui";
import ui from "@/components/common/ui.module.css";
import { useAppView } from "@/hooks/useAppView";
import {
  exerciseKinds,
  fitnessLimits,
  foldName,
  kindLabels,
  knownKind,
  tidy,
  type ExerciseKind,
} from "@/lib/fitness-types";
import { useFitness } from "./fitness-data";
import { Sheet } from "./Sheet";
import styles from "./Fitness.module.css";

/** How an exercise is counted: weight and reps, body weight or time. */
export function KindSelect({
  value,
  label,
  onChange,
}: {
  value: ExerciseKind;
  label: string;
  onChange: (kind: ExerciseKind) => void;
}) {
  return (
    <span className={styles.select}>
      <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value as ExerciseKind)}>
        {exerciseKinds.map((kind) => (
          <option key={kind} value={kind}>
            {kindLabels[kind]}
          </option>
        ))}
      </select>
      <ChevronDownIcon />
    </span>
  );
}

const hints: Record<ExerciseKind, string> = {
  weight: "Each set has a weight and its reps.",
  bodyweight: "Each set has its reps, and the weight you add, if any.",
  time: "Each set has how long it lasted.",
};

function ExerciseFormBody({ from, wasKind }: { from: string; wasKind: ExerciseKind }) {
  const { data, updateExercise } = useFitness();
  const { closePanel } = useAppView();
  const id = useId();
  const [name, setName] = useState(from);
  const [kind, setKind] = useState(wasKind);
  const [error, setError] = useState("");
  // The exercise that has the name already, while it is asked whether they are one.
  const [joining, setJoining] = useState<{ to: string; kind: ExerciseKind } | null>(null);

  function save(e: FormEvent) {
    e.preventDefault();
    const to = tidy(name);
    if (!to) {
      setError("Enter the exercise's name, like Bench press.");
      document.getElementById(id)?.focus();
      return;
    }
    const other = foldName(to) === foldName(from) ? null : knownKind(data?.routines ?? [], data?.workouts ?? [], to);
    // Counted as the one it joins, unless something else was picked here.
    if (other) return setJoining({ to, kind: kind === wasKind ? other : kind });
    if (to !== from || kind !== wasKind) updateExercise({ from, to, kind });
    closePanel();
  }

  return (
    <form className={styles.form} onSubmit={save} noValidate>
      <p className={styles.sheetLead}>
        Changes it in all your workouts and routines, so its history and records stay with it.
      </p>
      <label className={styles.field}>
        Name
        <input
          id={id}
          value={name}
          maxLength={fitnessLimits.name}
          autoComplete="off"
          data-autofocus
          aria-invalid={!!error || undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          onChange={(e) => {
            setName(e.target.value);
            setError("");
            setJoining(null);
          }}
        />
        {error && (
          <p id={`${id}-error`} className={styles.fieldError}>
            {error}
          </p>
        )}
      </label>
      <div className={styles.field}>
        Counted in
        <KindSelect
          label="Counted in"
          value={kind}
          onChange={(next) => {
            setKind(next);
            setJoining(null);
          }}
        />
        <p className={styles.cardNote}>{hints[kind]}</p>
      </div>
      {joining ? (
        <div role="alert">
          <Confirm
            confirmLabel="Put them together"
            onCancel={() => setJoining(null)}
            onConfirm={() => {
              updateExercise({ from, ...joining });
              closePanel();
            }}
          >
            You already have “{joining.to}”. Put “{from}” together with it? Their history becomes one, and can&rsquo;t
            be taken apart again.
          </Confirm>
        </div>
      ) : (
        <div className={ui.actions}>
          <Button variant="primary" type="submit">
            Save
          </Button>
        </div>
      )}
    </form>
  );
}

/** An exercise (exercise:<name>), wherever it is written: its name, and how it is counted. */
export function ExerciseForm({ name }: { name: string }) {
  const { data } = useFitness();
  const { closePanel } = useAppView();
  const kind = data && knownKind(data.routines, data.workouts, name);
  return (
    <Sheet title="Edit exercise" onClose={closePanel} keepTyped>
      {kind ? (
        <ExerciseFormBody from={name} wasKind={kind} />
      ) : (
        <p className={ui.muted}>{data ? "It isn’t in any of your workouts or routines." : "Loading…"}</p>
      )}
    </Sheet>
  );
}
