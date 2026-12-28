"use client";
import { memo, useDeferredValue, useId, useMemo, useState } from "react";
import {
  CheckIcon,
  ChevronRightIcon,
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
import { programs } from "@/lib/fitness-exercises";
import { daysUntil, trained, weekGoals, weekOf, weekStreak } from "@/lib/fitness-goals";
import {
  countOf,
  counts,
  foldName,
  formatKg,
  formatSeconds,
  kindOf,
  recordsByWorkout,
  shortDate,
  targetOf,
  workoutInProgress,
  workoutLine,
  type FitnessData,
  type Routine,
  type RoutineExercise,
  type Workout,
  type WorkoutSet,
} from "@/lib/fitness-types";
import { lastOf, lastSets, nextRoutine } from "@/lib/fitness-workout";
import { useFitness, useStartWorkout } from "./fitness-data";
import { LiftGoals } from "./LiftGoals";
import { Ring } from "./parts";
import shared from "./Fitness.module.css";
import styles from "./Lifting.module.css";

/**
 * Starts a workout and opens it. A second tap, before the first one's workout has
 * covered the button, doesn't start another: with a panel open already, it does nothing.
 */
function useStartNow() {
  const { today } = useFitness();
  const { openPanel } = useAppView();
  const start = useStartWorkout();
  return (routine?: Routine) => {
    if (new URLSearchParams(window.location.search).has("p")) return;
    openPanel(`workout:${start(today, routine)}`);
  };
}

/** "today", "yesterday", "6 days ago", or the day once it is over two weeks ago. */
function ago(date: string, today: string) {
  const days = -daysUntil(date, today);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  return days <= 14 ? `${days} days ago` : shortDate(date, today);
}

/** What an exercise was done at the last time (`last`, its sets then): its heaviest weight, or else its most reps or longest set. */
function lastAmount(exercise: RoutineExercise, last: WorkoutSet[] | undefined): string | null {
  if (!last) return null;
  const most = (pick: (set: WorkoutSet) => number | null | undefined) =>
    Math.max(0, ...last.map((set) => pick(set) ?? 0));
  const kind = kindOf(exercise);
  const [kg, reps, seconds] = [most((s) => s.weightKg), most((s) => s.reps), most((s) => s.seconds)];
  if (kind === "time" && seconds) return formatSeconds(seconds);
  if (kg) return `${kind === "bodyweight" ? "+" : ""}${formatKg(kg)}`;
  return reps ? countOf(reps, "rep") : null;
}

/** What is in progress, or to do next; then the week: its workouts against the goal, and the days they were on. */
const Hero = memo(function Hero({
  data,
  routines,
  workouts,
  unfinished,
}: {
  data: FitnessData;
  routines: Routine[];
  workouts: Workout[];
  /** The workout in progress. */
  unfinished: Workout | undefined;
}) {
  const { today } = useFitness();
  const { openPanel } = useAppView();
  const start = useStartNow();
  const id = useId();
  const { week, weeks, days } = useMemo(() => {
    const kept = { ...data, workouts };
    return {
      week: weekGoals(kept, today),
      weeks: weekStreak(kept, today),
      days: new Set(workouts.filter(trained).map((workout) => workout.date)),
    };
  }, [data, workouts, today]);
  const left = Math.max(0, week.workoutsGoal - week.workouts);
  const next = nextRoutine(routines, workouts);
  const last = next && lastOf(next, workouts);
  return (
    <section className={styles.hero} data-metric="lifting" aria-labelledby={id}>
      <div className={`${styles.next} ${shared.hot}`}>
        {unfinished ? (
          <div className={styles.nextText}>
            <p className={styles.eyebrow}>In progress</p>
            <p className={`${styles.nextName} ${styles.clamp}`}>{unfinished.name}</p>
            <p className={styles.meta}>{workoutLine(unfinished)}</p>
          </div>
        ) : next ? (
          <div className={styles.nextText}>
            <p className={styles.eyebrow}>{days.has(today) ? "Next time" : "Next up"}</p>
            <p className={`${styles.nextName} ${styles.clamp}`}>{next.name}</p>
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
            <Button variant="primary" className={shared.go} onClick={() => openPanel(`workout:${unfinished.id}`)}>
              <PlayIcon />
              Continue workout
            </Button>
          ) : (
            <Button
              variant="primary"
              className={shared.go}
              aria-label={next ? `Start workout: ${next.name}` : undefined}
              onClick={() => (next ? start(next) : openPanel(`start:${today}`))}
            >
              <PlayIcon />
              Start workout
            </Button>
          )}
          {(next || unfinished) && (
            <Button className={shared.soft} aria-label="Another workout" onClick={() => openPanel(`start:${today}`)}>
              Another
            </Button>
          )}
        </div>
      </div>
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
    </section>
  );
});

/** A routine: when it was done, Start (today; Continue while its workout isn't finished) and Edit, and its exercises with their sets and reps (and, with room, what they were done at last). */
function RoutineCard({
  routine,
  last,
  unfinished,
  lifted,
  index,
  settled,
}: {
  routine: Routine;
  /** Its last workout. */
  last: Workout | undefined;
  /** The workout in progress. */
  unfinished: Workout | undefined;
  /** What each exercise was done with the last time (lastSets). */
  lifted: ReadonlyMap<string, WorkoutSet[]>;
  index: number;
  settled: boolean;
}) {
  const { openPanel } = useAppView();
  const { today } = useFitness();
  const start = useStartNow();
  const goesOn = unfinished?.routineId === routine.id;
  const id = useId();
  return (
    <li className={styles.routine} style={stagger(index, settled)} aria-labelledby={id}>
      <div className={styles.routineText}>
        <h3 id={id} className={styles.clamp}>
          {routine.name}
        </h3>
        <p className={styles.meta}>
          {last ? `Last done ${ago(last.date, today)}` : countOf(routine.exercises.length, "exercise")}
        </p>
      </div>
      <div className={styles.routineActions}>
        <Button
          className={shared.soft}
          aria-label={`${goesOn ? "Continue" : "Start"} ${routine.name}`}
          onClick={() => {
            if (goesOn) openPanel(`workout:${unfinished!.id}`);
            // Another isn't finished: asked first, so it isn't left behind by mistake.
            else if (unfinished) openPanel(`start:${today}:${routine.id}`);
            else start(routine);
          }}
        >
          <PlayIcon />
          {goesOn ? "Continue" : "Start"}
        </Button>
        <Button
          variant="quiet"
          className={styles.edit}
          aria-label={`Edit ${routine.name}`}
          onClick={() => openPanel(`routine:${routine.id}`)}
        >
          <PencilIcon />
          <span className={styles.editText}>Edit</span>
        </Button>
      </div>
      {/* In a line on a phone, which would take the list's role from it. */}
      <ul role="list" className={styles.exercises}>
        {routine.exercises.map((exercise, i) => {
          const amount = lastAmount(exercise, lifted.get(foldName(exercise.name)));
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
    </li>
  );
}

/** No routine yet: what one is for, the ready-made ones, and the way to make one. `first`: nothing was logged either. */
function Welcome({ first }: { first: boolean }) {
  const { openPanel } = useAppView();
  const startNow = useStartNow();
  const id = useId();
  return (
    <section className={styles.welcome} data-metric="lifting" aria-labelledby={id}>
      <h2 id={id}>Plan your workouts</h2>
      <p>
        A routine is a list of exercises with their sets and reps. Start it at the gym and tick off each set as you
        lift. Pick a ready-made plan, or make your own.
      </p>
      <ul className={styles.programs} aria-label="Ready-made plans">
        {programs.map(({ id, name, days }) => (
          <li key={id}>
            <button type="button" onClick={() => openPanel(`programs:${id}`)}>
              <strong>{name}</strong>
              <span>{days}</span>
            </button>
          </li>
        ))}
      </ul>
      <div className={styles.nextActions}>
        <Button variant="primary" className={shared.go} onClick={() => openPanel("new-routine")}>
          <PlusIcon />
          Create your first routine
        </Button>
        {first && (
          <Button className={shared.soft} onClick={() => startNow()}>
            Start without one
          </Button>
        )}
      </div>
    </section>
  );
}

const Routines = memo(function Routines({
  routines,
  workouts,
  unfinished,
}: {
  routines: Routine[];
  workouts: Workout[];
  unfinished: Workout | undefined;
}) {
  const { openPanel } = useAppView();
  const lifted = useMemo(() => lastSets(workouts), [workouts]);
  const id = useId();
  const settled = useSettled();
  return (
    <section className={styles.section} aria-labelledby={id} data-metric="lifting">
      <div className={styles.sectionHeader}>
        <h2 id={id}>Routines</h2>
        <div className={styles.sectionActions}>
          <Button variant="quiet" onClick={() => openPanel("programs")}>
            Ready-made
          </Button>
          <Button className={shared.soft} onClick={() => openPanel("new-routine")}>
            <PlusIcon />
            New routine
          </Button>
        </div>
      </div>
      <ul className={styles.routineGrid}>
        {routines.map((routine, i) => (
          <RoutineCard
            key={routine.id}
            routine={routine}
            last={lastOf(routine, workouts)}
            unfinished={unfinished}
            lifted={lifted}
            index={i}
            settled={settled}
          />
        ))}
      </ul>
    </section>
  );
});

/** "9 sets · 5,675 kg": a workout of the history, short enough for one line on a phone. */
const setsDone = (workout: Workout) =>
  workoutLine(workout)
    .split(" · ")
    .slice(workout.exercises.length ? 1 : 0)
    .join(" · ")
    // Never a "kg" alone on the next line.
    .replace(" kg", "\u00a0kg");

/** The latest ones, and how many more Show more shows. */
const shownFirst = 5;
const pageSize = 20;

/** The latest workouts, by month, with the records set in each; the ones before them, 20 at a time. */
const History = memo(function History({ workouts }: { workouts: Workout[] }) {
  const { openPanel } = useAppView();
  const [limit, setLimit] = useState(shownFirst);
  const id = useId();
  const months = useMemo(() => {
    const records = recordsByWorkout(workouts);
    // By the month's own name, once each: a date is slow to write.
    const found: { month: string; count: number; items: { workout: Workout; records: number }[] }[] = [];
    workouts.forEach((workout, i) => {
      const month = workout.date.slice(0, 7);
      if (found.at(-1)?.month !== month) found.push({ month, count: 0, items: [] });
      // The month's count is all of its workouts', shown yet or not.
      found.at(-1)!.count++;
      if (i < limit) found.at(-1)!.items.push({ workout, records: records.get(workout.id)?.size ?? 0 });
    });
    return found
      .filter((month) => month.items.length)
      .map((month) => ({ ...month, label: dateLabel(`${month.month}-01`, { month: "long", year: "numeric" }) }));
  }, [workouts, limit]);
  return (
    <section className={styles.section} aria-labelledby={id} data-metric="lifting">
      <div className={styles.sectionHeader}>
        <h2 id={id}>History</h2>
      </div>
      <div className={styles.months}>
        {months.map((month) => (
          <div key={month.label} className={`${shared.month} ${styles.month}`}>
            <div className={styles.monthHead}>
              <h3>{month.label}</h3>
              <span>{countOf(month.count, "workout")}</span>
            </div>
            <ul className={shared.rows} aria-label={month.label}>
              {month.items.map(({ workout, records }) => (
                <li key={workout.id}>
                  <button type="button" className={shared.row} onClick={() => openPanel(`workout:${workout.id}`)}>
                    <time className={shared.dateBadge} dateTime={workout.date}>
                      <span>{dateLabel(workout.date, { weekday: "short" })}</span>
                      <strong>{Number(workout.date.slice(8))}</strong>
                    </time>
                    <span className={shared.rowText}>
                      <span className={`${shared.rowTitle} ${styles.clamp}`}>{workout.name}</span>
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
        <Button className={`${shared.soft} ${shared.showMore}`} onClick={() => setLimit((n) => n + pageSize)}>
          Show more
        </Button>
      )}
    </section>
  );
});

/** While it loads: the shape of what comes, as tall. */
function Waiting() {
  return (
    <div className={styles.waiting} aria-hidden="true">
      <span className={`${shared.skeleton} ${styles.waitingHero}`} />
      <span className={`${shared.skeleton} ${styles.waitingTitle}`} />
      <div className={styles.waitingCards}>
        {[0, 1, 2].map((i) => (
          <span key={i} className={`${shared.skeleton} ${styles.waitingCard}`} />
        ))}
      </div>
    </div>
  );
}

/** Workouts' Lifting side: what is in progress or next and the week, the routines, the goals for the lifts and the history. */
export function LiftingSection() {
  const { data: now, hidden: hiddenNow, today } = useFitness();
  const { panels } = useAppView();
  // Under an open workout it waits, and catches up once that has closed: with
  // years logged, working all this out again would hold up each tick of a set.
  const waiting = panels.some((panel) => panel.startsWith("workout:"));
  const [kept, setKept] = useState(now);
  if (now !== kept && (!waiting || !kept)) setKept(now);
  const data = useDeferredValue(kept) ?? kept;
  const hidden = useDeferredValue(hiddenNow);
  const workouts = useMemo(() => data?.workouts.filter((w) => !hidden.has(w.id)) ?? [], [data, hidden]);
  const allRoutines = data?.routines;
  const routines = useMemo(() => allRoutines?.filter((r) => !hidden.has(r.id)) ?? [], [allRoutines, hidden]);
  const unfinished = useMemo(() => workoutInProgress(workouts, today), [workouts, today]);
  if (!data) return <Waiting />;
  const first = !routines.length && !workouts.some((workout) => workout.exercises.some((e) => e.sets.some(counts)));
  return (
    <>
      {/* Nothing yet: an invitation, not a week of zeros. */}
      {(!first || workouts.length > 0) && (
        <Hero data={data} routines={routines} workouts={workouts} unfinished={unfinished} />
      )}
      {!routines.length && <Welcome first={first && !workouts.length} />}
      {routines.length > 0 && <Routines routines={routines} workouts={workouts} unfinished={unfinished} />}
      <LiftGoals goals={data.liftGoals} routines={data.routines} workouts={workouts} hidden={hidden} />
      {workouts.length > 0 && <History workouts={workouts} />}
    </>
  );
}
