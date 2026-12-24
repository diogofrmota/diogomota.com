"use client";
import { useId } from "react";
import { ChevronRightIcon, DumbbellIcon, FlagIcon, PlayIcon, ShoeIcon } from "@/components/common/icons";
import { Button } from "@/components/common/ui";
import { useAppView } from "@/hooks/useAppView";
import { countdown, daysUntil, goalPaceOf, paceGap, paceGapText, plannedRaces, weekGoals } from "@/lib/fitness-goals";
import {
  countOf,
  formatDuration,
  formatKm,
  formatNumber,
  formatPace,
  mondayOf,
  runLine,
  shortDate,
  trainingDone,
  workoutLine,
  type FitnessData,
  type Race,
  type Run,
} from "@/lib/fitness-types";
import { useFitness, useWorkoutInProgress } from "./fitness-data";
import { CardHeader, Ring, type Metric } from "./parts";
import { RestBar } from "./RestTimer";
import styles from "./Fitness.module.css";
import look from "./Today.module.css";

/** One of the week's numbers, in a ring filling up to its goal (full without one, once there is something). */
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
      <Ring share={share} size={52} width={6}>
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

/** A race whose day has come or gone, without its result yet: asks for it. */
function RaceToLog({ race, today }: { race: Race; today: string }) {
  const { openPanel } = useAppView();
  return (
    <div className={look.toLog} data-metric="running">
      <p>
        <strong>{race.name}</strong>
        <span>
          {race.date === today ? "It's today. " : `${countdown(race.date, today)}. `}
          {race.date === today ? "Log your time once you're done." : "How did it go?"}
        </span>
      </p>
      <Button aria-label={`Log result of ${race.name}`} onClick={() => openPanel(`new-run:${race.date}:${race.id}`)}>
        Log result
      </Button>
    </div>
  );
}

/** The next race: the days left, and the time and pace aimed for. */
function NextRace({ race, today }: { race: Race; today: string }) {
  const { openPanel } = useAppView();
  const days = daysUntil(race.date, today);
  const pace = goalPaceOf(race);
  return (
    <div className={look.block} data-metric="running">
      <h4>Next race</h4>
      <button type="button" className={look.race} onClick={() => openPanel(`race:${race.id}`)}>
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
          <span className={look.raceName}>{race.name}</span>
          <span className={styles.rowMeta}>
            {formatKm(race.distanceM)} · {shortDate(race.date, today)}
          </span>
          <span className={styles.rowMeta}>
            {pace && race.goalS ? `Goal ${formatDuration(race.goalS)} · ${formatPace(pace)}` : "No goal time yet"}
          </span>
        </span>
        <ChevronRightIcon />
      </button>
    </div>
  );
}

const runTitle = (run: Run) => (run.kind === "training" ? "Run" : run.name || "Race");

/**
 * The day's workouts and runs, each opening its panel; Start workout (Continue
 * workout while today's isn't finished, Add workout on another day) and Log a
 * run; the week against its goals; and, today, the next race and the result of
 * one already run.
 */
export function Training({ day, data }: { day: string; data: FitnessData }) {
  const { today } = useFitness();
  const { openPanel } = useAppView();
  const id = useId();
  const inProgress = useWorkoutInProgress();
  const unfinished = day === today ? inProgress : undefined;
  const workouts = data.workouts.filter((workout) => workout.date === day);
  const runs = data.runs.filter((run) => run.date === day);
  const { coming, toLog } = plannedRaces(data, today);
  const asked = day === today ? [...coming.filter((race) => race.date === today), ...toLog].slice(0, 2) : [];
  const next = day === today ? coming.find((race) => race.date > today) : undefined;
  const started = data.workouts.length > 0 || data.runs.length > 0;
  return (
    <section
      className={`${styles.card} ${styles.wideCard}`}
      data-metric="lifting"
      data-done={trainingDone(workouts, runs) || undefined}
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
          {asked.map((race) => (
            <RaceToLog key={race.id} race={race} today={today} />
          ))}
          {workouts.length || runs.length ? (
            <ul className={styles.rows}>
              {workouts.map((workout) => (
                <li key={workout.id}>
                  <button type="button" className={styles.row} onClick={() => openPanel(`workout:${workout.id}`)}>
                    <span className={styles.rowIcon} aria-hidden="true">
                      <DumbbellIcon />
                    </span>
                    <span className={styles.rowText}>
                      <span className={styles.rowTitle}>{workout.name}</span>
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
                        <span className={styles.rowTitle}>{runTitle(run)}</span>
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
            <p className={styles.empty}>
              {day === today ? "No workout or run yet today." : "No workout or run on this day."}
            </p>
          )}
          {unfinished && <RestBar />}
          <div className={styles.cardActions}>
            {unfinished && (
              <Button variant="primary" onClick={() => openPanel(`workout:${unfinished.id}`)}>
                <PlayIcon />
                Continue workout
              </Button>
            )}
            <Button variant={unfinished ? undefined : "primary"} onClick={() => openPanel(`start:${day}`)}>
              <DumbbellIcon />
              {unfinished ? "Start another" : day === today ? "Start workout" : "Add workout"}
            </Button>
            <Button onClick={() => openPanel(`new-run:${day}`)}>
              <ShoeIcon />
              Log a run
            </Button>
          </div>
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
