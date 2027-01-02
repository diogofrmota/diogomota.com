"use client";
import { useId, useMemo, useState, type ReactNode } from "react";
import {
  ChartIcon,
  ChevronDownIcon,
  CutleryIcon,
  DropIcon,
  DumbbellIcon,
  PillIcon,
  ScaleIcon,
  ShoeIcon,
  StepsIcon,
} from "@/components/common/icons";
import { Button, SrOnly } from "@/components/common/ui";
import ui from "@/components/common/ui.module.css";
import { useAppView } from "@/hooks/useAppView";
import { kcalAverage, kcalDays, maintenanceOn } from "@/lib/fitness-diet";
import { muscleLabels, muscles, muscleWeek } from "@/lib/fitness-exercises";
import { liftGoalProgress, trained } from "@/lib/fitness-goals";
import {
  adherenceDays,
  adherenceSeries,
  bucketOf,
  chartRange,
  dailySeries,
  elapsed,
  goalOnChart,
  raceDays,
  rangeLabel,
  weeklySeries,
  weightTrend,
  type Range,
  type Series,
} from "@/lib/fitness-stats";
import {
  average,
  countOf,
  exerciseProgress,
  foldName,
  formatDuration,
  formatKcal,
  formatKg,
  formatKm,
  formatMl,
  formatNumber,
  formatPace,
  formatSeconds,
  liftRecords,
  measuresOf,
  runBrackets,
  runPaces,
  shortDate,
  weightSeries,
  workoutSummary,
  type Day,
  type LiftGoal,
  type Measure,
  type Workout,
} from "@/lib/fitness-types";
import { BarChart, LineChart } from "./Charts";
import { Records } from "./StatsRecords";
import type { StatsScope } from "./StatsView";
import { CardHeader, type Metric } from "./parts";
import { remember } from "./stats-cache";
import styles from "./Fitness.module.css";
import own from "./Stats.module.css";

const inRange = (range: Range) => (item: { date: string }) => item.date >= range.from && item.date <= range.to;

/** The number that sums a chart up, and what that is. */
function Lead({ value, note }: { value?: string | null; note?: ReactNode }) {
  if (!value && !note) return null;
  return (
    <div className={own.lead}>
      {value && <p className={own.leadValue}>{value}</p>}
      {note && <p className={styles.cardNote}>{note}</p>}
    </div>
  );
}

/** A chart's card: the number that sums it up, and what that is, over it. */
function ChartCard({
  metric,
  icon,
  title,
  action,
  value,
  note,
  wide = false,
  children,
}: {
  metric: Metric;
  icon: ReactNode;
  title: string;
  action?: ReactNode;
  value?: string | null;
  note?: ReactNode;
  /** Across both columns, where there are two. */
  wide?: boolean;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section className={`${styles.card} ${wide ? styles.wideCard : ""}`} data-metric={metric} aria-labelledby={id}>
      <CardHeader id={id} icon={icon} title={title} action={action} />
      <Lead value={value} note={note} />
      {children}
    </section>
  );
}

/** A button of a chart's card that opens the goals. */
function GoalsButton({ title }: { title: string }) {
  const { openPanel } = useAppView();
  return (
    <Button
      variant="quiet"
      className={styles.cardAction}
      aria-label={`Goals, ${title}`}
      onClick={() => openPanel("goals")}
    >
      Goals
    </Button>
  );
}

const perBucket = { day: "each day", week: "each week, a day on average", month: "each month, a day on average" };
/** In a chart's place, as tall as one: the cards under it stay where they are from one time to the next. */
const NoChart = ({ children }: { children: ReactNode }) => <p className={own.noChart}>{children}</p>;
const nothing = <NoChart>Nothing logged in this time. Choose another, or a longer one.</NoChart>;

/** What a chart of 12 weeks says it goes over, when the period is shorter than that. */
const weeksNote = (scope: StatsScope, range: Range) =>
  scope.period.kind === "week" || scope.period.kind === "month" ? `12 weeks, ${rangeLabel(range, true)}` : scope.title;

// --- Habits -----------------------------------------------------------------------

const steps = (day: Day) => day.steps;
const water = (day: Day) => day.waterMl || null;

/** Steps or water: each day against its goal, or the average day of each week or month. */
function Daily({
  scope,
  metric,
  icon,
  title,
  pick,
  goal,
  format,
}: {
  scope: StatsScope;
  metric: Metric;
  icon: ReactNode;
  title: string;
  pick: (day: Day) => number | null;
  goal: number;
  format: (value: number) => string;
}) {
  const { data, period, today } = scope;
  const { by, bars } = useMemo(() => dailySeries(data.days, period, pick), [data.days, period, pick]);
  const logged = useMemo(
    () =>
      data.days
        .filter(inRange(period))
        .map(pick)
        .filter((value) => value !== null),
    [data.days, period, pick],
  );
  const mean = average(logged);
  const met = logged.filter((value) => value >= goal).length;
  return (
    <ChartCard
      metric={metric}
      icon={icon}
      title={title}
      action={<GoalsButton title={title} />}
      value={mean === null ? null : `${format(Math.round(mean / 10) * 10)} a day`}
      note={mean !== null && `Goal met on ${met} of ${countOf(logged.length, "day")} logged`}
    >
      {mean === null ? (
        nothing
      ) : (
        <BarChart
          key={`${by}:${period.from}`}
          bars={bars}
          goal={goal}
          label={`${title} ${perBucket[by]}, ${scope.title}`}
          header={title}
          format={format}
          today={bucketOf(by, today)}
          by={by}
        />
      )}
    </ChartCard>
  );
}

const kcalOfDay = (day: { kcal: number }) => day.kcal;

/** Kcal: what each day's meals came to, with the daily maintenance as a line to read them by: neither over nor under it is a goal met. */
function Kcal({ scope }: { scope: StatsScope }) {
  const { data, period, today } = scope;
  const { openPanel } = useAppView();
  const days = useMemo(() => kcalDays(data.meals), [data.meals]);
  const { by, bars } = useMemo(() => dailySeries(days, period, kcalOfDay), [days, period]);
  const mean = kcalAverage(data.meals, period);
  // As it was at the end of the time shown, with the weight of then.
  const maintenance = maintenanceOn(data, period.to < today ? period.to : today);
  return (
    <ChartCard
      metric="kcal"
      icon={<CutleryIcon />}
      title="Kcal"
      action={
        <Button
          variant="quiet"
          className={styles.cardAction}
          aria-label="Maintenance, Kcal"
          onClick={() => openPanel("maintenance")}
        >
          Maintenance
        </Button>
      }
      value={mean && `${formatKcal(mean.kcal)} a day`}
      note={mean && `On average, over the ${countOf(mean.days, "day")} with meals`}
    >
      {!mean ? (
        nothing
      ) : (
        <BarChart
          key={`${by}:${period.from}`}
          bars={bars}
          line={
            maintenance === null ? undefined : { value: maintenance, label: `Maintenance ${formatKcal(maintenance)}` }
          }
          label={`Kcal ${perBucket[by]}, ${scope.title}`}
          header="Kcal"
          format={formatKcal}
          today={bucketOf(by, today)}
          by={by}
        />
      )}
    </ChartCard>
  );
}

/** Supplements taken of those due, in percent. */
function Supplements({ scope }: { scope: StatsScope }) {
  const { data, period, today } = scope;
  const { by, bars } = remember(data, `adherence:${today}:${period.from}:${period.to}`, () =>
    adherenceSeries(data, period, today),
  );
  const days = remember(data, `due:${today}:${period.from}:${period.to}`, () => adherenceDays(data, period, today));
  const taken = days.reduce((sum, day) => sum + day.taken, 0);
  const due = days.reduce((sum, day) => sum + day.due, 0);
  const full = days.filter((day) => day.taken === day.due).length;
  return (
    <ChartCard
      metric="supplements"
      icon={<PillIcon />}
      title="Supplements"
      value={due ? `${Math.round((taken / due) * 100)}% taken` : null}
      note={due > 0 && `All of them on ${full} of ${countOf(days.length, "day")}`}
    >
      {!due ? (
        nothing
      ) : (
        <BarChart
          key={`${by}:${period.from}`}
          bars={bars}
          goal={100}
          label={`Supplements taken each ${by}, of those due, ${scope.title}`}
          header="Taken"
          format={(value) => `${value}%`}
          today={bucketOf(by, today)}
          by={by}
        />
      )}
    </ChartCard>
  );
}

/** Body weight: the weigh-ins, the 7-day average through them, and the goal. */
function Weight({ scope }: { scope: StatsScope }) {
  const { data, period, today } = scope;
  const range = chartRange(period, today);
  // Averaged over all of them first: the first ones in view have days before them.
  const all = useMemo(() => {
    const points = weightSeries(data.days);
    const trend = weightTrend(points);
    return points.map((point, i) => ({ ...point, mean: trend[i].value }));
  }, [data.days]);
  const points = all.filter(inRange(range));
  const change = points.length > 1 ? Math.round((points.at(-1)!.value - points[0].value) * 10) / 10 : null;
  const goal = data.goals.weightKg;
  return (
    <ChartCard
      metric="weight"
      icon={<ScaleIcon />}
      title="Body weight"
      action={<GoalsButton title="Body weight" />}
      value={points.length ? formatKg(points.at(-1)!.value) : null}
      note={
        points.length > 0 && (
          <>
            {shortDate(points.at(-1)!.date, today)}
            {change !== null &&
              (change === 0
                ? `, the same as on ${shortDate(points[0].date, today)}`
                : `, ${change > 0 ? "+" : "−"}${formatKg(Math.abs(change))} since ${shortDate(points[0].date, today)}`)}
          </>
        )
      }
    >
      {!all.length ? (
        <NoChart>Log your weight in Diet, and how it changes shows here.</NoChart>
      ) : !points.length ? (
        <NoChart>No weigh-ins in this time. Choose a longer one.</NoChart>
      ) : (
        <LineChart
          key={range.from}
          points={points}
          label={`Body weight, in kg, ${weeksNote(scope, range)}`}
          header="Body weight"
          format={formatKg}
          trend={
            points.length > 2
              ? { values: points.map((point) => point.mean), label: "7-day average", points: "Weigh-ins" }
              : undefined
          }
          goal={goal === null ? null : { value: goal, label: `Goal ${formatKg(goal)}` }}
        />
      )}
    </ChartCard>
  );
}

export function Habits({ scope }: { scope: StatsScope }) {
  const { data, show } = scope;
  return (
    <div className={`${own.content} ${own.charts}`}>
      {show.kcal && <Kcal scope={scope} />}
      {show.steps && (
        <Daily
          scope={scope}
          metric="steps"
          icon={<StepsIcon />}
          title="Steps"
          pick={steps}
          goal={data.goals.steps}
          format={formatNumber}
        />
      )}
      {show.water && (
        <Daily
          scope={scope}
          metric="water"
          icon={<DropIcon />}
          title="Water"
          pick={water}
          goal={data.goals.waterMl}
          format={formatMl}
        />
      )}
      {show.weight && <Weight scope={scope} />}
      {show.supplements && <Supplements scope={scope} />}
    </div>
  );
}

// --- Lifting ----------------------------------------------------------------------

const measures: Record<Measure, { chip: string; note: string; header: string; format: (value: number) => string }> = {
  oneRepMax: {
    chip: "1-rep max",
    note: "Estimated one-rep max: it goes up with the weight, and with more reps at the same weight",
    header: "1-rep max",
    format: formatKg,
  },
  weight: { chip: "Heaviest set", note: "Heaviest set each day", header: "Heaviest set", format: formatKg },
  reps: {
    chip: "Most reps",
    note: "Most reps in a set each day",
    header: "Most reps",
    format: (reps) => countOf(reps, "rep"),
  },
  seconds: { chip: "Longest", note: "Longest set each day", header: "Longest set", format: formatSeconds },
};

/** "Goal 80 kg × 5", "Goal 15 reps", "Goal 2:00". */
const goalText = (goal: LiftGoal) =>
  `Goal ${
    goal.measure === "weight"
      ? `${formatKg(goal.target)} × ${goal.reps}`
      : goal.measure === "reps"
        ? countOf(goal.target, "rep")
        : formatSeconds(goal.target)
  }`;

/** Strength: an exercise (the one done most often to start with, one with a goal first), its best each day it was done, as it is counted, and its goal. */
function Strength({ scope }: { scope: StatsScope }) {
  const { data, period, today } = scope;
  const { openPanel } = useAppView();
  const range = chartRange(period, today);
  const lifts = remember(data.workouts, "lifts", () => liftRecords(data.workouts));
  const [picked, setPicked] = useState<string | null>(null);
  const [wanted, setWanted] = useState<Measure | null>(null);
  const aimed = new Set(data.liftGoals.map((goal) => foldName(goal.exercise)));
  const hasGoal = (name: string) => Number(aimed.has(foldName(name)));
  const often = [...lifts].sort((a, b) => b.sessions - a.sessions || hasGoal(b.name) - hasGoal(a.name))[0];
  const exercise = lifts.find((record) => foldName(record.name) === picked) ?? often;
  const offered = exercise ? measuresOf(exercise) : [];
  const measure = offered.find((m) => m === wanted) ?? offered[0];
  const every = measure
    ? remember(data.workouts, `best:${measure}:${foldName(exercise.name)}`, () =>
        exerciseProgress(data.workouts, exercise.name, measure),
      )
    : [];
  const points = every.filter(inRange(range));
  // The goal still to reach, or else the last one reached.
  const goals = data.liftGoals.filter(
    (goal) => exercise && foldName(goal.exercise) === foldName(exercise.name) && goalOnChart(goal, measure) !== null,
  );
  const goal =
    goals.find((g) => !remember(data, `reached:${g.id}`, () => liftGoalProgress(g, data.workouts)).reachedOn) ??
    goals.at(-1);
  const { note, header, format } = measures[measure ?? "weight"];
  return (
    <ChartCard
      metric="lifting"
      icon={<DumbbellIcon />}
      title="Strength"
      wide
      action={
        exercise && (
          <Button
            variant="quiet"
            className={styles.cardAction}
            aria-label={`Edit ${exercise.name}`}
            onClick={() => openPanel(`exercise:${exercise.name}`)}
          >
            Edit
          </Button>
        )
      }
    >
      {!exercise || !every.length ? (
        <p className={styles.empty}>Tick off the sets of a workout, and each exercise&rsquo;s best shows here.</p>
      ) : (
        <>
          <div className={own.picks}>
            <label className={`${styles.select} ${own.exercise}`}>
              <span className={ui.srOnly}>Exercise</span>
              <select value={foldName(exercise.name)} onChange={(e) => setPicked(e.target.value)}>
                {[...lifts]
                  .sort((a, b) => a.name.localeCompare(b.name))
                  .map((record) => (
                    <option key={foldName(record.name)} value={foldName(record.name)}>
                      {record.name}
                    </option>
                  ))}
              </select>
              <ChevronDownIcon />
            </label>
            {offered.length > 1 && (
              <div className={styles.chips} role="group" aria-label="Chart">
                {offered.map((m) => (
                  <button key={m} type="button" aria-pressed={m === measure} onClick={() => setWanted(m)}>
                    {measures[m].chip}
                  </button>
                ))}
              </div>
            )}
          </div>
          <Lead
            value={points.length ? format(points.at(-1)!.value) : null}
            note={points.length ? `${shortDate(points.at(-1)!.date, today)}. ${note}.` : `${note}.`}
          />
          {points.length ? (
            <LineChart
              key={`${foldName(exercise.name)}:${measure}:${range.from}`}
              points={points}
              label={`${exercise.name}, ${header.toLowerCase()} each day`}
              header={header}
              format={format}
              formatTick={measure === "seconds" ? (tick) => formatSeconds(Math.round(tick)) : undefined}
              goal={goal && { value: goalOnChart(goal, measure)!, label: goalText(goal) }}
            />
          ) : (
            <NoChart>Not done in this time. Choose a longer one.</NoChart>
          )}
        </>
      )}
    </ChartCard>
  );
}

/** Something added up by the week: its average week, and each week's (or each month's average week) against its goal. */
function Weekly({
  scope,
  metric,
  icon,
  title,
  label,
  header,
  series,
  range,
  goal,
  format,
  action,
}: {
  scope: StatsScope;
  metric: Metric;
  icon: ReactNode;
  title: string;
  /** What each bar is, for screen readers: "Distance run". */
  label: string;
  header: string;
  series: Series;
  range: Range;
  goal?: number | null;
  format: (value: number) => string;
  action?: ReactNode;
}) {
  const now = bucketOf(series.by, scope.today);
  // This week isn't over: it would only pull the average down.
  const over = series.bars.filter((bar) => bar.date < now && bar.date >= bucketOf(series.by, scope.first));
  const mean = average(over.map((bar) => bar.value));
  return (
    <ChartCard
      metric={metric}
      icon={icon}
      title={title}
      action={action}
      value={mean === null ? null : `${format(mean)} a week`}
      note={mean === null ? weeksNote(scope, range) : `On average · ${weeksNote(scope, range)}`}
    >
      <BarChart
        key={range.from}
        bars={series.bars}
        goal={goal ?? undefined}
        label={`${label} each week${series.by === "month" ? ", each month's average" : ""}, ${weeksNote(scope, range)}`}
        header={header}
        format={format}
        today={now}
        by={series.by}
      />
    </ChartCard>
  );
}

/** Sets, in halves while they are few: a set counts half for the muscles that help. */
const formatSets = (sets: number) => formatNumber(sets < 10 ? Math.round(sets * 2) / 2 : Math.round(sets));

/** "Sled push, Zercher hold and 2 more". */
const someOf = (names: readonly string[], most = 3) =>
  names.length > most
    ? `${names.slice(0, most - 1).join(", ")} and ${names.length - most + 1} more`
    : names.join(", ").replace(/, ([^,]*)$/, " and $1");

/**
 * The sets each muscle got: a week's, so what is still to train this week is
 * seen, or an average week's of a longer time. Its numbers are written by its
 * bars, which are as long as they are beside the most trained.
 */
function Muscles({ scope, done }: { scope: StatsScope; done: Workout[] }) {
  const { period, title, today } = scope;
  const { sets, unknown, total, average } = remember(done, `muscles:${today}:${period.from}:${period.to}`, () =>
    muscleWeek(done, elapsed(period, today)),
  );
  const most = Math.max(...muscles.map((muscle) => sets[muscle]));
  return (
    <ChartCard
      metric="lifting"
      icon={<DumbbellIcon />}
      title="Muscles trained"
      wide
      value={
        total ? `${formatSets(total)} ${Math.round(total) === 1 ? "set" : "sets"}${average ? " a week" : ""}` : null
      }
      note={total ? (average ? `On average · ${title}` : title) : null}
    >
      {!total ? (
        nothing
      ) : (
        <>
          <ul className={own.muscles}>
            {muscles.map((muscle) => (
              <li key={muscle}>
                <span>{muscleLabels[muscle]}</span>
                <span className={own.muscleBar} aria-hidden="true">
                  {sets[muscle] > 0 && <span style={{ inlineSize: `${(sets[muscle] / most) * 100}%` }} />}
                </span>
                <span className={own.muscleSets}>
                  {formatSets(sets[muscle])}
                  <SrOnly> sets</SrOnly>
                </span>
              </li>
            ))}
          </ul>
          <p className={styles.cardNote}>
            A set counts once for the muscles it is for, and half for those that help.
            {unknown.length > 0 && ` Not counted, as their muscles aren’t known here: ${someOf(unknown)}.`}
          </p>
        </>
      )}
    </ChartCard>
  );
}

export function Lifting({ scope }: { scope: StatsScope }) {
  const { data, period, today } = scope;
  const range = useMemo(() => chartRange(period, today), [period, today]);
  const done = remember(data.workouts, "trained", () => data.workouts.filter(trained));
  const workouts = useMemo(() => weeklySeries(done, range, () => 1), [done, range]);
  const volume = useMemo(
    () =>
      weeklySeries(
        remember(done, "volumes", () => done.map((w) => ({ date: w.date, kg: workoutSummary(w).volumeKg }))),
        range,
        ({ kg }) => kg,
      ),
    [done, range],
  );
  return (
    <div className={`${own.content} ${own.charts}`}>
      <Strength scope={scope} />
      {done.length > 0 && (
        <>
          <Weekly
            scope={scope}
            metric="lifting"
            icon={<DumbbellIcon />}
            title="Workouts a week"
            label="Workouts"
            header="Workouts"
            series={workouts}
            range={range}
            goal={data.goals.workoutsWeek}
            format={(value) => formatNumber(Math.round(value * 10) / 10)}
            action={<GoalsButton title="Workouts a week" />}
          />
          <Weekly
            scope={scope}
            metric="lifting"
            icon={<ChartIcon />}
            title="Volume lifted"
            label="Volume lifted"
            header="Volume"
            series={volume}
            range={range}
            format={(value) => formatKg(Math.round(value))}
          />
          <Muscles scope={scope} done={done} />
        </>
      )}
      <Records data={data} today={today} show="lifting" />
    </div>
  );
}

// --- Running ----------------------------------------------------------------------

/** The pace of the runs about as long as each other, the pace aimed for and the races among them. */
function Pace({ scope }: { scope: StatsScope }) {
  const { data, period, today } = scope;
  const range = chartRange(period, today);
  const [picked, setPicked] = useState<string | null>(null);
  const brackets = useMemo(
    () =>
      runBrackets
        .map((bracket) => ({ bracket, points: runPaces(data.runs, bracket) }))
        .filter(({ points }) => points.length),
    [data.runs],
  );
  const often = [...brackets].sort((a, b) => b.points.length - a.points.length)[0];
  const shown = brackets.find(({ bracket }) => bracket.id === picked) ?? often;
  const races = useMemo(() => (shown ? raceDays(data.runs, shown.bracket) : undefined), [data.runs, shown]);
  if (!shown) return null;
  const points = shown.points.filter(inRange(range));
  const goal = data.goals.runPaceS;
  return (
    <ChartCard metric="running" icon={<ShoeIcon />} title="Running pace" action={<GoalsButton title="Running pace" />}>
      <div className={styles.chips} role="group" aria-label="Runs of">
        {brackets.map(({ bracket }) => (
          <button
            key={bracket.id}
            type="button"
            aria-pressed={bracket === shown.bracket}
            onClick={() => setPicked(bracket.id)}
          >
            {bracket.label}
          </button>
        ))}
      </div>
      <Lead
        value={points.length ? formatPace(points.at(-1)!.value) : null}
        note={`${points.length ? `${shortDate(points.at(-1)!.date, today)}. ` : ""}Time for each km: lower is faster.`}
      />
      {points.length ? (
        <LineChart
          key={`${shown.bracket.id}:${range.from}`}
          points={points}
          label={`Pace of runs of ${shown.bracket.label}, time for each km`}
          header="Pace"
          format={formatPace}
          formatTick={formatDuration}
          goal={goal === null ? null : { value: goal, label: `Goal ${formatPace(goal)}` }}
          races={races}
        />
      ) : (
        <NoChart>No runs of {shown.bracket.label} in this time. Choose a longer one.</NoChart>
      )}
    </ChartCard>
  );
}

export function Running({ scope }: { scope: StatsScope }) {
  const { data, period, today } = scope;
  const { openPanel } = useAppView();
  const range = useMemo(() => chartRange(period, today), [period, today]);
  const distance = useMemo(() => weeklySeries(data.runs, range, (run) => run.distanceM / 1000), [data.runs, range]);
  if (!data.runs.length)
    return (
      <section className={`${styles.welcome} ${own.welcome}`} data-metric="running">
        <h2>Your running, over time</h2>
        <p>Log a run, and its distance each week, your pace and your best race times show here.</p>
        <Button variant="primary" className={styles.go} onClick={() => openPanel(`new-run:${today}`)}>
          Log a run
        </Button>
      </section>
    );
  return (
    <div className={`${own.content} ${own.charts}`}>
      <Weekly
        scope={scope}
        metric="running"
        icon={<ShoeIcon />}
        title="Distance run"
        label="Distance run"
        header="Distance"
        series={distance}
        range={range}
        goal={data.goals.runWeekM === null ? null : data.goals.runWeekM / 1000}
        format={(km) => formatKm(Math.round(km * 10) * 100)}
        action={<GoalsButton title="Distance run" />}
      />
      <Pace scope={scope} />
      <Records data={data} today={today} show="running" />
    </div>
  );
}
