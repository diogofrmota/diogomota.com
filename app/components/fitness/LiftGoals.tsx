"use client";
import { memo, useId, useMemo } from "react";
import { CheckIcon, ChevronRightIcon, PlusIcon, TargetIcon } from "@/components/common/icons";
import { Button } from "@/components/common/ui";
import { useAppView } from "@/hooks/useAppView";
import { daysUntil, liftGoalProgress, type LiftGoalProgress } from "@/lib/fitness-goals";
import {
  countOf,
  formatKg,
  formatNumber,
  formatSeconds,
  knownKind,
  roundTo,
  shortDate,
  type LiftGoal,
  type LiftMeasure,
  type Routine,
  type Workout,
} from "@/lib/fitness-types";
import { useFitness } from "./fitness-data";
import { GoalBar } from "./parts";
import shared from "./Fitness.module.css";
import styles from "./Lifting.module.css";

/** An amount of what a goal counts: "80 kg", "15 reps", "2:00". */
export const amountOf = (measure: LiftMeasure, value: number) =>
  measure === "weight" ? formatKg(value) : measure === "reps" ? countOf(value, "rep") : formatSeconds(value);

/** What a goal asks for: "80 kg × 5" ("+10 kg × 5" added to the body's), "15 reps", "2:00". */
export const targetText = (goal: Pick<LiftGoal, "measure" | "target" | "reps">, added = false) =>
  `${added && goal.measure === "weight" ? "+" : ""}${amountOf(goal.measure, goal.target)}${goal.measure === "weight" ? ` × ${goal.reps}` : ""}`;

/** "10 kg to go"; without a set that says how far it is, what would. */
export function leftText(goal: Pick<LiftGoal, "measure" | "target" | "reps">, { best }: LiftGoalProgress) {
  if (best === null)
    return goal.measure === "weight"
      ? `Log a set of ${goal.reps} or more to see how close`
      : "Log a set to see how close";
  return `${amountOf(goal.measure, roundTo(Math.max(0, goal.target - best), 0.01))} to go`;
}

/** An exercise's goal in the workout: "Goal 80 kg × 5 · 10 kg to go", as the sets are ticked off. */
export function GoalLine({ goal, workouts, added }: { goal: LiftGoal; workouts: readonly Workout[]; added: boolean }) {
  const progress = useMemo(() => liftGoalProgress(goal, workouts), [goal, workouts]);
  const reached = progress.reachedOn !== null;
  return (
    <p className={styles.goalLine} data-reached={reached || undefined}>
      {reached ? <CheckIcon /> : <TargetIcon />}
      <span>
        Goal <strong>{targetText(goal, added)}</strong> ·{" "}
        {reached
          ? "reached"
          : progress.best === null
            ? `a set of ${goal.measure === "weight" ? goal.reps : "any length"} to start`
            : leftText(goal, progress)}
      </span>
    </p>
  );
}

/** How far a goal is: the best so far out of what it asks for, a bar, what is left and by when. */
export function GoalProgress({
  goal,
  workouts,
  added,
}: {
  goal: LiftGoal;
  workouts: readonly Workout[];
  added: boolean;
}) {
  const { today } = useFitness();
  const progress = useMemo(() => liftGoalProgress(goal, workouts), [goal, workouts]);
  const { best, reachedOn } = progress;
  const shown =
    best === null
      ? null
      : goal.measure === "seconds"
        ? formatSeconds(best)
        : `${added && goal.measure === "weight" ? "+" : ""}${formatNumber(best)}`;
  const days = goal.byDate ? daysUntil(goal.byDate, today) : null;
  return (
    <span className={styles.goalProgress}>
      <span className={styles.goalAmount}>
        {shown && <strong>{shown}</strong>}
        <span data-alone={!shown || undefined}>
          {shown ? "of " : ""}
          {targetText(goal, added)}
        </span>
      </span>
      <GoalBar value={best ?? 0} goal={goal.target} />
      <span className={styles.goalMeta}>
        {reachedOn ? (
          <span className={styles.reached}>
            <CheckIcon />
            Reached {shortDate(reachedOn, today)}
          </span>
        ) : (
          <>
            <span>{leftText(goal, progress)}</span>
            {goal.byDate && (
              <span className={styles.by}>
                {days! > 1
                  ? `${formatNumber(days!)} days left`
                  : days === 1
                    ? "1 day left"
                    : days === 0
                      ? "Due today"
                      : `Was for ${shortDate(goal.byDate, today)}`}
              </span>
            )}
          </>
        )}
      </span>
    </span>
  );
}

/** The goals for the lifts, those still to reach first; without any, what one looks like. */
export const LiftGoals = memo(function LiftGoals({
  goals: kept,
  routines,
  workouts,
  hidden,
}: {
  goals: readonly LiftGoal[];
  routines: readonly Routine[];
  workouts: readonly Workout[];
  /** What waits for its Undo. */
  hidden: ReadonlySet<string>;
}) {
  const { openPanel } = useAppView();
  const id = useId();
  const goals = useMemo(
    () =>
      kept
        .filter((goal) => !hidden.has(goal.id))
        .map((goal) => ({
          goal,
          reached: liftGoalProgress(goal, workouts).reachedOn !== null,
          added: knownKind(routines, workouts, goal.exercise) === "bodyweight",
        }))
        .sort((a, b) => Number(a.reached) - Number(b.reached)),
    [kept, routines, hidden, workouts],
  );
  const add = (
    <Button className={shared.soft} onClick={() => openPanel("new-lift-goal:")}>
      <PlusIcon />
      Add goal
    </Button>
  );
  return (
    <section className={styles.section} aria-labelledby={id} data-metric="lifting">
      <div className={styles.sectionHeader}>
        <h2 id={id}>Goals for your lifts</h2>
        {goals.length > 0 && add}
      </div>
      {goals.length ? (
        <ul className={styles.goalGrid}>
          {goals.map(({ goal, reached, added }) => (
            <li key={goal.id}>
              <button
                type="button"
                className={styles.goalCard}
                data-reached={reached || undefined}
                onClick={() => openPanel(`lift-goal:${goal.id}`)}
              >
                <span className={styles.goalName}>
                  <span className={styles.clamp}>{goal.exercise}</span>
                  <ChevronRightIcon />
                </span>
                <GoalProgress goal={goal} workouts={workouts} added={added} />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <div className={styles.goalEmpty}>
          <div className={styles.sample} aria-hidden="true">
            <span className={styles.goalName}>For example, bench press</span>
            <span className={styles.goalAmount}>
              <strong>50</strong>
              <span>of 60 kg × 5</span>
            </span>
            <GoalBar value={50} goal={60} />
          </div>
          <div className={styles.goalInvite}>
            <p>Pick a lift and a number to reach. Each set you log moves it along.</p>
            {add}
          </div>
        </div>
      )}
    </section>
  );
});
