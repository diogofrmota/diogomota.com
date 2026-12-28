"use client";
import { useState } from "react";
import { FormFooter } from "@/components/common/parts";
import { useAppView } from "@/hooks/useAppView";
import { programs } from "@/lib/fitness-exercises";
import { countOf, foldName, targetOf, type Routine } from "@/lib/fitness-types";
import { useFitness } from "./fitness-data";
import { useOnce } from "./form-guards";
import { Sheet } from "./Sheet";
import styles from "./Fitness.module.css";
import lifting from "./Lifting.module.css";

const listOf = new Intl.ListFormat("en-GB", { type: "conjunction" });

/**
 * The ready-made routines (panel programs, or programs:<id> for one of them shown
 * first): what each program is for, its routines with their exercises, and one tap that
 * adds them all, with Undo. From there on they are the user's own, to start and change.
 */
export function ProgramsDialog({ id }: { id: string }) {
  const { counted: data, createRoutine, removeRoutine, undo } = useFitness();
  const { view, setView, closePanel } = useAppView();
  const [picked, setPicked] = useState(() => (programs.some((program) => program.id === id) ? id : programs[0].id));
  const once = useOnce();
  const program = programs.find((one) => one.id === picked)!;
  const names = program.routines.map(({ name }) => name);
  const had = names.filter((name) => data?.routines.some((routine) => foldName(routine.name) === foldName(name)));

  const add = () =>
    once(() => {
      const now = Date.now();
      // Each a moment after the one before, as the routines are in the order they were made.
      const made = program.routines.map((fields, i): Routine => {
        const at = new Date(now + i).toISOString();
        return { id: crypto.randomUUID(), ...fields, createdAt: at, updatedAt: at };
      });
      made.forEach(createRoutine);
      // To where they are, ready to start.
      if (view === "workouts") closePanel();
      else setView("workouts");
      undo.schedule({
        label: `Added ${listOf.format(names)}`,
        commit: () => {},
        onUndo: () => made.forEach((routine) => removeRoutine(routine.id)),
      });
    });

  return (
    <Sheet
      title="Ready-made routines"
      onClose={closePanel}
      foot={<FormFooter save={`Add ${countOf(names.length, "routine")}`} disabled={!data} onSave={add} />}
    >
      <div className={styles.chips} role="group" aria-label="Programs">
        {programs.map(({ id, name }) => (
          <button key={id} type="button" aria-pressed={id === picked} onClick={() => setPicked(id)}>
            {name}
          </button>
        ))}
      </div>
      <p className={styles.sheetLead} aria-live="polite">
        {program.days}. {program.note}
      </p>
      <div className={lifting.scope} data-metric="lifting">
        {program.routines.map((routine) => (
          <section key={routine.name} className={lifting.planned}>
            <h3>{routine.name}</h3>
            <ul>
              {routine.exercises.map((exercise) => (
                <li key={exercise.name}>
                  <span>{exercise.name}</span>
                  <span>
                    {exercise.sets} × {targetOf(exercise)}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      <p className={styles.sheetNote}>
        Start light, with weights you could lift a few more times. Every exercise can be changed once it is yours.
        {had.length > 0 && ` You already have a routine called ${listOf.format(had)}: these are added next to it.`}
      </p>
    </Sheet>
  );
}
