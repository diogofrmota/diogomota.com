"use client";
import { ChevronRightIcon, DumbbellIcon, PlayIcon, PlusIcon } from "@/components/common/icons";
import { useOpenAfterClose } from "@/components/common/OpenAfterClose";
import { Button } from "@/components/common/ui";
import ui from "@/components/common/ui.module.css";
import { useAppView } from "@/hooks/useAppView";
import { datePlus } from "@/lib/calendar";
import { isDay, routineLine, shortDate, workoutLine, type Routine } from "@/lib/fitness-types";
import { useFitness, useStartWorkout, useWorkoutInProgress } from "./fitness-data";
import { useOnce } from "./form-guards";
import { FormLoading } from "./RunParts";
import { Sheet } from "./Sheet";
import styles from "./Fitness.module.css";
import lifting from "./Lifting.module.css";

/**
 * Start a workout on a day (start:<date>; today, or an earlier day for one
 * done then): one of the routines, at the weights of the last time, or an
 * empty one; with no routine yet, a ready-made one or making the first is offered
 * too. The workout opens in its place. With one going on (last night's too),
 * it says so first, and Continue opens that one: starting another is a choice.
 * With `routineId` (Start on a routine's card), it only offers that routine.
 */
export function StartWorkout({ date, routineId }: { date: string; routineId?: string }) {
  const { data, today, hidden, loadError } = useFitness();
  const { closePanel } = useAppView();
  const openAfterClose = useOpenAfterClose();
  const start = useStartWorkout();
  const once = useOnce();
  const day = isDay(date) && date <= today ? date : today;
  const inProgress = useWorkoutInProgress();
  const unfinished = day === today ? inProgress : undefined;
  const routines = data?.routines.filter((routine) => !hidden.has(routine.id)) ?? [];
  const asked = routines.find((routine) => routine.id === routineId);

  // Once: this stays under the finger a moment longer, and a second tap would start a second workout.
  const begin = (routine?: Routine) =>
    once(() => {
      openAfterClose(`workout:${start(day, routine)}`);
      closePanel();
    });

  return (
    <Sheet title={day === today ? "Start a workout" : "Add a workout"} onClose={closePanel}>
      {day !== today && (
        <p className={styles.sheetLead}>For {day === datePlus(today, -1) ? "yesterday" : shortDate(day, today)}.</p>
      )}
      {!data ? (
        loadError ? (
          <p className={ui.muted}>{loadError}</p>
        ) : (
          <FormLoading label="Loading your routines…" />
        )
      ) : (
        <div className={lifting.scope} data-metric="lifting">
          {unfinished && (
            <>
              <div className={styles.lead}>
                <p className={lifting.unfinished}>
                  <strong>{unfinished.name}</strong> isn&rsquo;t finished: {workoutLine(unfinished)}.
                </p>
                <Button
                  variant="primary"
                  className={styles.go}
                  onClick={() =>
                    once(() => {
                      openAfterClose(`workout:${unfinished.id}`);
                      closePanel();
                    })
                  }
                >
                  <PlayIcon />
                  Continue workout
                </Button>
              </div>
              <p className={styles.sheetLead}>Or start another:</p>
            </>
          )}
          {routines.length > 0 && (
            <ul className={styles.rows} aria-label="Routines">
              {(asked ? [asked] : routines).map((routine) => (
                <li key={routine.id}>
                  <button type="button" className={styles.row} onClick={() => begin(routine)}>
                    <span className={styles.rowIcon} aria-hidden="true">
                      <DumbbellIcon />
                    </span>
                    <span className={styles.rowText}>
                      <span className={`${styles.rowTitle} ${lifting.clamp}`}>{routine.name}</span>
                      <span className={`${styles.rowMeta} ${lifting.clamp}`}>{routineLine(routine)}</span>
                    </span>
                    <ChevronRightIcon />
                  </button>
                </li>
              ))}
            </ul>
          )}
          {!asked && (
            <div className={ui.actions}>
              <Button
                variant={routines.length || unfinished ? undefined : "primary"}
                className={routines.length || unfinished ? styles.soft : styles.go}
                onClick={() => begin()}
              >
                <PlusIcon />
                {day === today ? "Start without a routine" : "Without a routine"}
              </Button>
              {routines.length === 0 &&
                [
                  { panel: "programs", label: "Pick a ready-made routine" },
                  { panel: "new-routine", label: "Make a routine first" },
                ].map(({ panel, label }) => (
                  <Button
                    key={panel}
                    className={styles.soft}
                    onClick={() =>
                      once(() => {
                        openAfterClose(panel);
                        closePanel();
                      })
                    }
                  >
                    {label}
                  </Button>
                ))}
            </div>
          )}
          {routines.length === 0 && (
            <p className={styles.sheetNote}>
              Add exercises as you go. Or use a routine, a list of exercises to start from each time.
            </p>
          )}
        </div>
      )}
    </Sheet>
  );
}
