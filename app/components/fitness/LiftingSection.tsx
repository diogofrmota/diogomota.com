"use client";
import { useId, useMemo, useState } from "react";
import {
  CheckIcon,
  ChevronRightIcon,
  DumbbellIcon,
  FlameIcon,
  PencilIcon,
  PlayIcon,
  PlusIcon,
  TrophyIcon,
} from "@/components/common/icons";
import { stagger, useSettled } from "@/components/common/motion";
import { Button, SrOnly } from "@/components/common/ui";
import { useAppView } from "@/hooks/useAppView";
import { dateLabel } from "@/lib/calendar";
import { daysUntil, trained, weekGoals, weekOf, weekStreak } from "@/lib/fitness-goals";
import {
  countOf,
  counts,
  formatKg,
  formatSeconds,
  kindOf,
  lastTime,
  recordSets,
  shortDate,
  targetOf,
  workoutLine,
  type FitnessData,
  type Routine,
  type RoutineExercise,
  type Workout,
  type WorkoutSet,
} from "@/lib/fitness-types";
import { useFitness, useStartWorkout, useWorkoutInProgress } from "./fitness-data";
import { LiftGoals } from "./LiftGoals";
import { Ring } from "./parts";
import shared from "./Fitness.module.css";
import styles from "./Lifting.module.css";

/** The last workout with something done from a routine; the workouts are newest first. */
const lastOf = (routine: Routine, workouts: readonly Workout[]) =>
  workouts.find((workout) => workout.routineId === routine.id && trained(workout));

/** The routine to do next: the one done least recently, or never (the first of those). */
function nextRoutine(routines: readonly Routine[], workouts: readonly Workout[]): Routine | undefined {
  const dates = new Map(routines.map((routine) => [routine.id, lastOf(routine, workouts)?.date ?? ""]));
  return [...routines].sort((a, b) => dates.get(a.id)!.localeCompare(dates.get(b.id)!))[0];
}

/** "today", "yesterday", "6 days ago", or the day once it is over two weeks ago. */
function ago(date: string, today: string) {
  const days = -daysUntil(date, today);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  return days <= 14 ? `${days} days ago` : shortDate(date, today);
}

/** What an exercise was done at the last time: its heaviest weight, or else its most reps or longest set. */
function lastAmount(exercise: RoutineExercise, workouts: readonly Workout[]): string | null {
  const last = lastTime(workouts, exercise.name, { id: "", date: "9999-12-31", createdAt: "" });
  if (!last) return null;
  const { sets } = last;
  const most = (pick: (set: WorkoutSet) => number | null | undefined) =>
    Math.max(0, ...sets.map((set) => pick(set) ?? 0));
  const kind = kindOf(exercise);
  const [kg, reps, seconds] = [most((s) => s.weightKg), most((s) => s.reps), most((s) => s.seconds)];
  if (kind === "time" && seconds) return formatSeconds(seconds);
  if (kg) return `${kind === "bodyweight" ? "+" : ""}${formatKg(kg)}`;
  return reps ? countOf(reps, "rep") : null;
}

/** The week: its workouts against the goal, the days they were on; then what to do next. */
function Hero({ data, routines, workouts }: { data: FitnessData; routines: Routine[]; workouts: Workout[] }) {
  const { today } = useFitness();
  const { openPanel } = useAppView();
  const start = useStartWorkout();
  const unfinished = useWorkoutInProgress();
  const id = useId();
  const kept = { ...data, workouts };
  const week = weekGoals(kept, today);
  const weeks = weekStreak(kept, today);
  const left = Math.max(0, week.workoutsGoal - week.workouts);
  const days = new Set(workouts.filter(trained).map((workout) => workout.date));
  const next = nextRoutine(routines, workouts);
  const last = next && lastOf(next, workouts);
  return (
    <section className={styles.hero} data-metric="lifting" aria-labelledby={id}>
      <div className={styles.week}>
        <div className={styles.weekText}>
          <h2 id={id}>This week</h2>
          <p className={styles.weekLead}>{left ? `${countOf(left, "workout")} to go` : "Goal met"}</p>
          {weeks > 1 && (
            <p className={styles.streak}>
              <FlameIcon />
              {weeks} weeks in a row
            </p>
          )}
        </div>
        <Ring share={week.workoutsGoal ? week.workouts / week.workoutsGoal : 0} size={112} width={12}>
          <span className={styles.ringNumber}>{week.workouts}</span>
          <span className={styles.ringOf}>
            of {week.workoutsGoal}
            <SrOnly> workouts</SrOnly>
          </span>
        </Ring>
        <ol className={styles.days} aria-label="Days trained">
          {weekOf(today).map((date) => (
            <li key={date} data-on={days.has(date) || undefined} data-today={date === today || undefined}>
              <span aria-hidden="true">{dateLabel(date, { weekday: "narrow" })}</span>
              <span className={styles.day} aria-hidden="true">
                {days.has(date) && <CheckIcon />}
              </span>
              <SrOnly>
                {dateLabel(date, { weekday: "long" })}
                {days.has(date) ? ", trained" : ""}
              </SrOnly>
            </li>
          ))}
        </ol>
      </div>
      <div className={styles.next}>
        {unfinished ? (
          <div className={styles.nextText}>
            <p className={styles.eyebrow}>In progress</p>
            <p className={styles.nextName}>{unfinished.name}</p>
            <p className={styles.meta}>{workoutLine(unfinished)}</p>
          </div>
        ) : next ? (
          <div className={styles.nextText}>
            <p className={styles.eyebrow}>{days.has(today) ? "Next time" : "Next up"}</p>
            <p className={styles.nextName}>{next.name}</p>
            <p className={styles.meta}>
              {last ? `Last done ${ago(last.date, today)}` : countOf(next.exercises.length, "exercise")}
            </p>
          </div>
        ) : (
          <div className={styles.nextText}>
            <p className={styles.eyebrow}>Next up</p>
            <p className={styles.nextName}>Your next workout</p>
          </div>
        )}
        <div className={styles.nextActions}>
          {unfinished ? (
            <Button variant="primary" className={styles.go} onClick={() => openPanel(`workout:${unfinished.id}`)}>
              <PlayIcon />
              Continue workout
            </Button>
          ) : (
            <Button
              variant="primary"
              className={styles.go}
              aria-label={next ? `Start workout: ${next.name}` : undefined}
              onClick={() => openPanel(next ? `workout:${start(today, next)}` : `start:${today}`)}
            >
              <PlayIcon />
              Start workout
            </Button>
          )}
          {(next || unfinished) && (
            <Button className={styles.soft} aria-label="Another workout" onClick={() => openPanel(`start:${today}`)}>
              Another
            </Button>
          )}
        </div>
      </div>
    </section>
  );
}

/** A routine: its exercises with their sets and reps and what they were done at last, when it was done, Start (today; Continue while its workout isn't finished) and Edit. */
function RoutineCard({
  routine,
  workouts,
  index,
  settled,
}: {
  routine: Routine;
  workouts: Workout[];
  index: number;
  settled: boolean;
}) {
  const { openPanel } = useAppView();
  const { today } = useFitness();
  const start = useStartWorkout();
  const unfinished = useWorkoutInProgress();
  const goesOn = unfinished?.routineId === routine.id;
  const last = lastOf(routine, workouts);
  const id = useId();
  return (
    <li className={styles.routine} style={stagger(index, settled)} aria-labelledby={id}>
      <div>
        <h3 id={id}>{routine.name}</h3>
        <p className={styles.meta}>
          {last ? `Last done ${ago(last.date, today)}` : countOf(routine.exercises.length, "exercise")}
        </p>
      </div>
      <ul className={styles.exercises}>
        {routine.exercises.map((exercise, i) => {
          const amount = lastAmount(exercise, workouts);
          return (
            <li key={i}>
              <span className={styles.exerciseName}>{exercise.name}</span>
              <span className={styles.plan}>
                {exercise.sets} × {targetOf(exercise)}
              </span>
              {amount && (
                <span className={styles.lastAmount}>
                  <SrOnly>, last time </SrOnly>
                  {amount}
                </span>
              )}
            </li>
          );
        })}
      </ul>
      <div className={styles.routineActions}>
        <Button
          className={styles.soft}
          aria-label={`${goesOn ? "Continue" : "Start"} ${routine.name}`}
          onClick={() =>
            openPanel(
              goesOn
                ? `workout:${unfinished!.id}`
                : // Another isn't finished: asked first, so it isn't left behind by mistake.
                  unfinished
                  ? `start:${today}:${routine.id}`
                  : `workout:${start(today, routine)}`,
            )
          }
        >
          <PlayIcon />
          {goesOn ? "Continue" : "Start"}
        </Button>
        <Button variant="quiet" aria-label={`Edit ${routine.name}`} onClick={() => openPanel(`routine:${routine.id}`)}>
          <PencilIcon />
          Edit
        </Button>
      </div>
    </li>
  );
}

const samples = ["Push", "Pull", "Legs"];

/** No routine yet: what one is for, and the way to make it. `first`: nothing was logged either. */
function Welcome({ first }: { first: boolean }) {
  const { openPanel } = useAppView();
  const { today } = useFitness();
  const id = useId();
  return (
    <section className={styles.welcome} data-metric="lifting" aria-labelledby={id}>
      <ul className={styles.samples} aria-hidden="true">
        {samples.map((name) => (
          <li key={name}>
            <DumbbellIcon />
            {name}
          </li>
        ))}
      </ul>
      <h2 id={id}>Plan your workouts</h2>
      <p>
        Make a routine for each kind of day at the gym, with its exercises, sets and reps. Start it there and tick off
        each set as you lift.
      </p>
      <div className={styles.nextActions}>
        <Button variant="primary" className={styles.go} onClick={() => openPanel("new-routine")}>
          <PlusIcon />
          Create your first routine
        </Button>
        {first && (
          <Button className={styles.soft} onClick={() => openPanel(`start:${today}`)}>
            Start without one
          </Button>
        )}
      </div>
    </section>
  );
}

function Routines({ routines, workouts }: { routines: Routine[]; workouts: Workout[] }) {
  const { openPanel } = useAppView();
  const id = useId();
  const settled = useSettled();
  return (
    <section className={styles.section} aria-labelledby={id} data-metric="lifting">
      <div className={styles.sectionHeader}>
        <h2 id={id}>Routines</h2>
        <Button className={styles.soft} onClick={() => openPanel("new-routine")}>
          <PlusIcon />
          New routine
        </Button>
      </div>
      <ul className={styles.routineGrid}>
        {routines.map((routine, i) => (
          <RoutineCard key={routine.id} routine={routine} workouts={workouts} index={i} settled={settled} />
        ))}
      </ul>
    </section>
  );
}

/** "9 sets · 5,675 kg": a workout of the history, short enough for one line on a phone. */
const setsDone = (workout: Workout) =>
  workoutLine(workout)
    .split(" · ")
    .slice(workout.exercises.length ? 1 : 0)
    .join(" · ")
    // Never a "kg" alone on the next line.
    .replace(" kg", "\u00a0kg");

const pageSize = 20;

/** Every workout, newest first, by month, with the records set in each; 20 at a time. */
function History({ workouts }: { workouts: Workout[] }) {
  const { openPanel } = useAppView();
  const [limit, setLimit] = useState(pageSize);
  const id = useId();
  const months = useMemo(() => {
    const found: { label: string; items: { workout: Workout; records: number }[] }[] = [];
    for (const workout of workouts.slice(0, limit)) {
      const label = dateLabel(workout.date, { month: "long", year: "numeric" });
      const item = { workout, records: recordSets(workout, workouts).size };
      if (found.at(-1)?.label === label) found.at(-1)!.items.push(item);
      else found.push({ label, items: [item] });
    }
    return found;
  }, [workouts, limit]);
  return (
    <section className={styles.section} aria-labelledby={id} data-metric="lifting">
      <div className={styles.sectionHeader}>
        <h2 id={id}>History</h2>
      </div>
      <div className={styles.months}>
        {months.map((month) => (
          <div key={month.label} className={shared.month}>
            <h3>{month.label}</h3>
            <ul className={shared.rows} aria-label={month.label}>
              {month.items.map(({ workout, records }) => (
                <li key={workout.id}>
                  <button type="button" className={shared.row} onClick={() => openPanel(`workout:${workout.id}`)}>
                    <time className={shared.dateBadge} dateTime={workout.date}>
                      <span>{dateLabel(workout.date, { weekday: "short" })}</span>
                      <strong>{Number(workout.date.slice(8))}</strong>
                    </time>
                    <span className={shared.rowText}>
                      <span className={shared.rowTitle}>{workout.name}</span>
                      <span className={shared.rowMeta}>{setsDone(workout)}</span>
                    </span>
                    {records > 0 && (
                      <span className={styles.records}>
                        <TrophyIcon />
                        {records}
                        <SrOnly>{records === 1 ? " record" : " records"}</SrOnly>
                      </span>
                    )}
                    <ChevronRightIcon />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      {workouts.length > limit && (
        <Button className={shared.showMore} onClick={() => setLimit((n) => n + pageSize)}>
          Show more
        </Button>
      )}
    </section>
  );
}

/** Workouts' Lifting side: the week and what is next, the goals for the lifts, the routines and the history. */
export function LiftingSection() {
  const { data, hidden } = useFitness();
  const workouts = useMemo(() => data?.workouts.filter((w) => !hidden.has(w.id)) ?? [], [data, hidden]);
  if (!data) return null;
  const routines = data.routines.filter((routine) => !hidden.has(routine.id));
  const first = !routines.length && !workouts.some((workout) => workout.exercises.some((e) => e.sets.some(counts)));
  return (
    <>
      {/* Nothing yet: an invitation, not a week of zeros. */}
      {(!first || workouts.length > 0) && <Hero data={data} routines={routines} workouts={workouts} />}
      {!routines.length && <Welcome first={first && !workouts.length} />}
      <LiftGoals workouts={workouts} />
      {routines.length > 0 && <Routines routines={routines} workouts={workouts} />}
      {workouts.length > 0 && <History workouts={workouts} />}
    </>
  );
}
