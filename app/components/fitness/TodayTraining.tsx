"use client";
import { useId, useRef } from "react";
import { ChevronRightIcon, DumbbellIcon, FlagIcon, PlayIcon, ShoeIcon } from "@/components/common/icons";
import { Button, SrOnly } from "@/components/common/ui";
import { useAppView } from "@/hooks/useAppView";
import { nextRoutine } from "@/lib/fitness-workout";
import { dateLabel, datePlus } from "@/lib/calendar";
import { countdown, daysUntil, paceGap, paceGapText, plannedRaces, trainingDay, weekGoals } from "@/lib/fitness-goals";
import {
  countOf,
  formatKm,
  formatNumber,
  mondayOf,
  runLine,
  shortDate,
  trainingDone,
  workoutLine,
  workoutSummary,
  type FitnessData,
  type Race,
  type Run,
  type Workout,
} from "@/lib/fitness-types";
import { useFitness, useStartWorkout, useWorkoutInProgress } from "./fitness-data";
import { CardHeader, GoalBar, Ring, type Metric } from "./parts";
import styles from "./Fitness.module.css";
import look from "./Today.module.css";

/** The workout going on, the first thing on Today: how far along it is, and Continue. */
function InProgress({ workout }: { workout: Workout }) {
  const { openPanel } = useAppView();
  const id = useId();
  const { sets, done } = workoutSummary(workout);
  return (
    <section className={`${styles.lead} ${look.lead} ${styles.hot}`} data-metric="lifting" aria-labelledby={id}>
      <div className={look.leadText}>
        <p className={`${styles.eyebrow} ${look.eyebrow}`}>
          <span>In progress</span>
          <span>{sets ? `${done} of ${countOf(sets, "set")}` : "No sets yet"}</span>
        </p>
        <h2 id={id} className={`${styles.leadName} ${look.clamp}`}>
          {workout.name}
        </h2>
        <GoalBar value={done} goal={sets || 1} />
      </div>
      <Button className={styles.go} onClick={() => openPanel(`workout:${workout.id}`)}>
        <PlayIcon />
        Continue workout
      </Button>
    </section>
  );
}

/** A race whose day has come or gone, without its result yet: asks for it. `quiet` under something more pressing. */
function RaceToLog({ race, today, quiet }: { race: Race; today: string; quiet: boolean }) {
  const { openPanel } = useAppView();
  const id = useId();
  const isToday = race.date === today;
  return (
    <section
      className={`${styles.lead} ${look.lead}`}
      data-metric="running"
      data-quiet={quiet || undefined}
      aria-labelledby={id}
    >
      <div className={look.leadText}>
        {!quiet && <p className={styles.eyebrow}>{isToday ? "Race today" : "Waiting for its result"}</p>}
        <h2 id={id} className={`${styles.leadName} ${look.clamp}`}>
          {race.name}
        </h2>
        <p className={styles.cardNote}>
          {isToday ? "It's today. Log your time once you're done." : `${countdown(race.date, today)}. How did it go?`}
        </p>
      </div>
      <Button
        className={quiet ? styles.soft : styles.go}
        aria-label={`Log result of ${race.name}`}
        onClick={() => openPanel(`new-run:${race.date}:${race.id}`)}
      >
        Log result
      </Button>
    </section>
  );
}

/** Today's races not logged yet, then those whose day has passed: two at most. */
function racesToLog(data: FitnessData, today: string): Race[] {
  const { coming, toLog } = plannedRaces(data, today);
  return [...coming.filter((race) => race.date === today), ...toLog].slice(0, 2);
}

/** What is going on, over everything else on Today: the workout not finished, and the races waiting for their result. */
export function Leads({ data }: { data: FitnessData }) {
  const { today } = useFitness();
  const unfinished = useWorkoutInProgress();
  const races = racesToLog(data, today);
  return (
    <>
      {unfinished && <InProgress workout={unfinished} />}
      {races.map((race, i) => (
        <RaceToLog key={race.id} race={race} today={today} quiet={!!unfinished || i > 0} />
      ))}
    </>
  );
}

/** One of the week's numbers, with a ring filling up to its goal (full without one, once there is something). */
function WeekStat({
  metric,
  icon,
  label,
  value,
  of,
  share,
}: {
  metric: Metric;
  icon: React.ReactNode;
  label: string;
  value: string;
  of: string;
  share: number;
}) {
  return (
    <li className={look.weekStat} data-metric={metric}>
      <Ring share={share} size={44} width={5}>
        <span className={look.weekStatIcon}>{icon}</span>
      </Ring>
      <p>
        <span>{label}</span>
        <span>
          <strong>{value}</strong> {of}
        </span>
      </p>
    </li>
  );
}

/** The week of the day shown: its workouts and the distance run, against their goals. */
function Week({ day, today, data }: { day: string; today: string; data: FitnessData }) {
  const week = weekGoals(data, day);
  const goal = week.distanceGoalM;
  return (
    <div className={look.block}>
      <h4>{mondayOf(day) === mondayOf(today) ? "This week" : "That week"}</h4>
      <ul className={look.weekStats}>
        <WeekStat
          metric="lifting"
          icon={<DumbbellIcon />}
          label="Workouts"
          value={formatNumber(week.workouts)}
          of={`of ${week.workoutsGoal}`}
          share={week.workouts / week.workoutsGoal}
        />
        <WeekStat
          metric="running"
          icon={<ShoeIcon />}
          label="Distance"
          value={goal ? formatNumber(Math.round(week.distanceM / 100) / 10) : formatKm(week.distanceM)}
          of={goal ? `of ${formatKm(goal)}` : week.runs ? `in ${countOf(week.runs, "run")}` : ""}
          share={goal ? week.distanceM / goal : week.distanceM ? 1 : 0}
        />
      </ul>
    </div>
  );
}

/** The next race: the days left, how long it is and its day. */
function NextRace({ race, today }: { race: Race; today: string }) {
  const { openPanel } = useAppView();
  const days = daysUntil(race.date, today);
  return (
    <button type="button" className={look.race} data-metric="running" onClick={() => openPanel(`race:${race.id}`)}>
      <span className={look.raceDays}>
        {days > 1 ? (
          <>
            <strong>{days}</strong> <span>days</span>
          </>
        ) : (
          <>
            <FlagIcon />
            <span>{countdown(race.date, today)}</span>
          </>
        )}
      </span>
      <span className={styles.rowText}>
        <span className={`${look.raceName} ${look.clamp}`}>
          <SrOnly>, next race: </SrOnly>
          {race.name}
        </span>
        <span className={styles.rowMeta}>
          {formatKm(race.distanceM)} · {shortDate(race.date, today)}
        </span>
      </span>
      <ChevronRightIcon />
    </button>
  );
}

const runTitle = (run: Run) => (run.kind === "training" ? "Run" : run.name || "Race");

/** What is still to do of the day's training: the next routine in one tap, another workout, a run. */
function TrainingActions({ day, data, done }: { day: string; data: FitnessData; done: boolean }) {
  const { today } = useFitness();
  const { openPanel } = useAppView();
  const start = useStartWorkout();
  const unfinished = useWorkoutInProgress();
  const started = useRef(-Infinity);
  const isToday = day === today;
  // Something else is the main thing on the screen, or the day's is done: nothing filled here.
  const busy = !!unfinished || racesToLog(data, today).length > 0;
  const next = isToday && !unfinished && !done ? nextRoutine(data.routines, data.workouts) : undefined;
  const main = isToday && !busy && !done ? styles.go : styles.soft;
  return (
    <div className={look.actions}>
      {next && (
        <Button
          className={`${main} ${look.startNext}`}
          onClick={(event) => {
            // A double tap starts one workout.
            if (event.timeStamp - started.current < 1000) return;
            started.current = event.timeStamp;
            openPanel(`workout:${start(day, next)}`);
          }}
        >
          <PlayIcon />
          <span className={look.clamp}>Start {next.name}</span>
        </Button>
      )}
      <Button className={next ? styles.soft : main} onClick={() => openPanel(`start:${day}`)}>
        <DumbbellIcon />
        {next || (isToday && unfinished) ? "Start another" : isToday ? "Start workout" : "Add workout"}
      </Button>
      <Button className={styles.soft} data-metric="running" onClick={() => openPanel(`new-run:${day}`)}>
        <ShoeIcon />
        Log a run
      </Button>
    </div>
  );
}

/** With nothing trained on the day: whether it is one to train on, for who chose theirs (Reminders), or when the next one is. */
function noneYet({ settings }: FitnessData, day: string, today: string): string {
  if (day !== today) return "No workout or run on this day.";
  if (!settings.trainDays.length) return "No workout or run yet today.";
  if (trainingDay(settings, today)) return "Today is a training day.";
  const next = [1, 2, 3, 4, 5, 6].map((days) => datePlus(today, days)).find((date) => trainingDay(settings, date));
  if (!next) return "No workout or run yet today.";
  const when = next === datePlus(today, 1) ? "tomorrow" : `on ${dateLabel(next, { weekday: "long" })}`;
  return `A day off from training. The next one is ${when}.`;
}

/**
 * The day's training: its workouts and runs, each opening its panel (the one in
 * progress is over it all, in Leads); starting the next routine, another workout
 * (Add workout on another day) or logging a run; the week against its goals; and,
 * today, the next race.
 */
export function Training({ day, data }: { day: string; data: FitnessData }) {
  const { today } = useFitness();
  const { openPanel } = useAppView();
  const id = useId();
  const inProgress = useWorkoutInProgress();
  const unfinished = day === today ? inProgress : undefined;
  const all = data.workouts.filter((workout) => workout.date === day);
  const workouts = all.filter((workout) => workout.id !== unfinished?.id);
  const runs = data.runs.filter((run) => run.date === day);
  const next = day === today ? plannedRaces(data, today).coming.find((race) => race.date > today) : undefined;
  const started = data.workouts.length > 0 || data.runs.length > 0;
  const done = trainingDone(all, runs);
  return (
    <section
      className={`${styles.card} ${look.card}`}
      data-metric="lifting"
      data-done={done || undefined}
      aria-labelledby={id}
    >
      <CardHeader
        id={id}
        icon={<DumbbellIcon />}
        title="Training"
        action={
          <Button
            variant="quiet"
            className={styles.cardAction}
            aria-label="Goals of the week"
            onClick={() => openPanel("goals")}
          >
            Goals
          </Button>
        }
      />
      <div className={look.training}>
        <div className={look.trainingDay}>
          {workouts.length > 0 || runs.length > 0 ? (
            <ul className={styles.rows}>
              {workouts.map((workout) => (
                <li key={workout.id}>
                  <button type="button" className={styles.row} onClick={() => openPanel(`workout:${workout.id}`)}>
                    <span className={styles.rowIcon} aria-hidden="true">
                      <DumbbellIcon />
                    </span>
                    <span className={styles.rowText}>
                      <span className={look.rowName}>{workout.name}</span>
                      <span className={styles.rowMeta}>{workoutLine(workout)}</span>
                    </span>
                    <ChevronRightIcon />
                  </button>
                </li>
              ))}
              {runs.map((run) => {
                const gap = paceGap(run);
                return (
                  <li key={run.id} data-metric="running">
                    <button type="button" className={styles.row} onClick={() => openPanel(`run:${run.id}`)}>
                      <span className={styles.rowIcon} aria-hidden="true">
                        {run.kind === "training" ? <ShoeIcon /> : <FlagIcon />}
                      </span>
                      <span className={styles.rowText}>
                        <span className={look.rowName}>{runTitle(run)}</span>
                        <span className={styles.rowMeta}>{runLine(run)}</span>
                        {gap !== null && <span className={styles.rowMeta}>{paceGapText(gap)}</span>}
                      </span>
                      <ChevronRightIcon />
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            !unfinished && <p className={styles.empty}>{noneYet(data, day, today)}</p>
          )}
          <TrainingActions day={day} data={data} done={done} />
        </div>
        <div className={look.trainingWeek}>
          {started ? (
            <Week day={day} today={today} data={data} />
          ) : (
            <p className={styles.cardNote}>
              Your week fills up here. The goal is {countOf(data.goals.workoutsWeek, "workout")} to start with.
            </p>
          )}
          {next && <NextRace race={next} today={today} />}
        </div>
      </div>
    </section>
  );
}
