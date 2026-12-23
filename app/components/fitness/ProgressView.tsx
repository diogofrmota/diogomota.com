"use client";
import { useId, useState } from "react";
import { ChevronDownIcon, DropIcon, DumbbellIcon, ScaleIcon, ShoeIcon, TrophyIcon } from "@/components/common/icons";
import { Button } from "@/components/common/ui";
import ui from "@/components/common/ui.module.css";
import { useAppView } from "@/hooks/useAppView";
import { datePlus } from "@/lib/calendar";
import {
  average,
  bestOf,
  countOf,
  exerciseProgress,
  foldName,
  formatDuration,
  formatKg,
  formatKm,
  formatMl,
  formatNumber,
  formatPace,
  formatSeconds,
  lastDays,
  liftRecords,
  measuresOf,
  mondayOf,
  paceOf,
  runBrackets,
  runPaces,
  runRecords,
  runWeeks,
  shortDate,
  weekStats,
  weightSeries,
  type FitnessData,
  type LiftRecord,
  type Measure,
} from "@/lib/fitness-types";
import { BarChart, LineChart } from "./Charts";
import { useFitness } from "./fitness-data";
import { CardHeader, ChangeError, LoadError, Skeleton } from "./parts";
import styles from "./Fitness.module.css";

/** The last 7 days, in four numbers: workouts, runs, their distance and water a day. */
function Week({ data }: { data: FitnessData }) {
  const { today } = useFitness();
  const id = useId();
  const week = weekStats(data, today);
  const tiles = [
    { label: "Workouts", value: formatNumber(week.workouts) },
    { label: "Runs", value: formatNumber(week.runs) },
    { label: "Distance run", value: formatKm(week.distanceM) },
    { label: "Water a day", value: week.waterMl === null ? "–" : formatMl(Math.round(week.waterMl / 10) * 10) },
  ];
  return (
    <section className={styles.section} aria-labelledby={id}>
      <h2 id={id} className={styles.sectionTitle}>
        Last 7 days
      </h2>
      <dl className={styles.stats}>
        {tiles.map((tile) => (
          <div key={tile.label} className={styles.stat}>
            <dt>{tile.label}</dt>
            <dd>{tile.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

const shownRecords = 6;

/** An exercise's records: its best, as it is counted, and the best estimated one-rep max. */
function LiftRow({ record, today }: { record: LiftRecord; today: string }) {
  const { openPanel } = useAppView();
  const { value, at: best } = bestOf(record);
  const added = record.kind === "bodyweight" && record.mostReps ? record.heaviest : null;
  return (
    <li>
      <button type="button" className={styles.record} onClick={() => openPanel(`workout:${best.workoutId}`)}>
        <span className={styles.recordName}>{record.name}</span>
        <span className={styles.recordValue}>{value}</span>
        <span className={styles.recordMeta}>
          {shortDate(best.date, today)}
          {added && ` · +${formatKg(added.weightKg!)} × ${added.reps}`}
          {record.kind === "weight" && record.oneRepMax && ` · 1-rep max about ${formatKg(record.oneRepMax.kg)}`}
          {` · ${record.sessions === 1 ? "once" : `${formatNumber(record.sessions)} times`}`}
        </span>
      </button>
    </li>
  );
}

/** Personal records: each lift's best, then the longest run and the fastest pace of each distance. */
function Records({ data }: { data: FitnessData }) {
  const { today } = useFitness();
  const { openPanel } = useAppView();
  const id = useId();
  const [all, setAll] = useState(false);
  const lifts = liftRecords(data.workouts);
  const runs = runRecords(data.runs);
  const shown = all ? lifts : lifts.slice(0, shownRecords);
  return (
    <section className={`${styles.card} ${styles.wideCard}`} aria-labelledby={id}>
      <CardHeader id={id} icon={<TrophyIcon />} title="Personal records" />
      {!lifts.length && !runs.longest ? (
        <p className={styles.empty}>
          Your records show here once you&rsquo;ve ticked off the sets of a workout, or logged a run.
        </p>
      ) : (
        <>
          {lifts.length > 0 && (
            <ul className={styles.records} aria-label="Lifts">
              {shown.map((record) => (
                <LiftRow key={foldName(record.name)} record={record} today={today} />
              ))}
            </ul>
          )}
          {lifts.length > shownRecords && (
            <div>
              <Button variant="quiet" onClick={() => setAll((on) => !on)}>
                {all ? "Show fewer" : `Show all ${lifts.length}`}
              </Button>
            </div>
          )}
          {runs.longest && (
            <ul className={styles.records} aria-label="Runs">
              <li>
                <button type="button" className={styles.record} onClick={() => openPanel(`run:${runs.longest!.id}`)}>
                  <span className={styles.recordName}>Longest run</span>
                  <span className={styles.recordValue}>{formatKm(runs.longest.distanceM)}</span>
                  <span className={styles.recordMeta}>{shortDate(runs.longest.date, today)}</span>
                </button>
              </li>
              {runs.fastest.map(({ bracket, run }) => (
                <li key={bracket.id}>
                  <button type="button" className={styles.record} onClick={() => openPanel(`run:${run.id}`)}>
                    <span className={styles.recordName}>Fastest, {bracket.label.toLowerCase()}</span>
                    <span className={styles.recordValue}>{formatPace(paceOf(run))}</span>
                    <span className={styles.recordMeta}>
                      {shortDate(run.date, today)} · {formatKm(run.distanceM)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}

const measures: Record<Measure, { chip: string; note: string; header: string; format: (value: number) => string }> = {
  oneRepMax: {
    chip: "1-rep max",
    note: "Estimated one-rep max each day, in kg: it goes up with the weight, and with more reps at the same weight",
    header: "1-rep max",
    format: formatKg,
  },
  weight: { chip: "Heaviest set", note: "Heaviest set each day, in kg", header: "Heaviest set", format: formatKg },
  reps: {
    chip: "Most reps",
    note: "Most reps in a set each day",
    header: "Most reps",
    format: (reps) => countOf(reps, "rep"),
  },
  seconds: { chip: "Longest", note: "Longest set each day", header: "Longest set", format: formatSeconds },
};

/** Strength: an exercise (the one done most often to start with), and its best each day it was done, as it is counted. */
function Strength({ data }: { data: FitnessData }) {
  const id = useId();
  const { openPanel } = useAppView();
  const lifts = liftRecords(data.workouts);
  const [picked, setPicked] = useState<string | null>(null);
  const [wanted, setWanted] = useState<Measure | null>(null);
  const often = [...lifts].sort((a, b) => b.sessions - a.sessions)[0];
  const exercise = lifts.find((record) => foldName(record.name) === picked) ?? often;
  const offered = exercise ? measuresOf(exercise) : [];
  const measure = offered.find((m) => m === wanted) ?? offered[0];
  const points = measure ? exerciseProgress(data.workouts, exercise.name, measure) : [];
  const { note, header, format } = measures[measure ?? "weight"];
  return (
    <section className={styles.card} aria-labelledby={id}>
      <CardHeader
        id={id}
        icon={<DumbbellIcon />}
        title="Strength"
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
      />
      {!points.length ? (
        <p className={styles.empty}>Tick off the sets of a workout, and each exercise&rsquo;s best shows here.</p>
      ) : (
        <>
          <label className={styles.select}>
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
          <p className={styles.cardNote}>{note}</p>
          <LineChart
            key={`${foldName(exercise.name)}:${measure}`}
            points={points}
            label={`${exercise.name}, ${header.toLowerCase()} each day`}
            header={header}
            format={format}
            formatTick={measure === "seconds" ? (tick) => formatSeconds(Math.round(tick)) : undefined}
          />
        </>
      )}
    </section>
  );
}

const weeksShown = 12;

/** Running: the distance of each of the last 12 weeks, and the pace of the runs about as long as each other. */
function Running({ data }: { data: FitnessData }) {
  const { today } = useFitness();
  const id = useId();
  const [picked, setPicked] = useState<string | null>(null);
  const weeks = runWeeks(data.runs, today, weeksShown);
  const total = weeks.reduce((sum, week) => sum + week.value, 0);
  const brackets = runBrackets
    .map((bracket) => ({ bracket, points: runPaces(data.runs, bracket) }))
    .filter(({ points }) => points.length);
  const often = [...brackets].sort((a, b) => b.points.length - a.points.length)[0];
  const shown = brackets.find(({ bracket }) => bracket.id === picked) ?? often;
  return (
    <>
      <section className={styles.card} aria-labelledby={`${id}-distance`}>
        <CardHeader id={`${id}-distance`} icon={<ShoeIcon />} title="Distance run" />
        <p className={styles.cardNote}>
          Last {weeksShown} weeks: {formatKm((total * 1000) / weeksShown)} a week on average
        </p>
        <BarChart
          bars={weeks}
          label={`Distance run each week, the last ${weeksShown} weeks, in km`}
          header="Distance"
          format={(km) => formatKm(km * 1000)}
          today={mondayOf(today)}
          weekly
        />
      </section>
      {shown && (
        <section className={styles.card} aria-labelledby={`${id}-pace`}>
          <CardHeader id={`${id}-pace`} icon={<ShoeIcon />} title="Running pace" />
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
          <p className={styles.cardNote}>Time for each km. Lower is faster.</p>
          <LineChart
            key={shown.bracket.id}
            points={shown.points}
            label={`Pace of runs of ${shown.bracket.label}, time for each km`}
            header="Pace"
            format={formatPace}
            formatTick={formatDuration}
          />
        </section>
      )}
    </>
  );
}

const ranges = [
  { id: "30", label: "30 days", days: 30 },
  { id: "90", label: "90 days", days: 90 },
  { id: "365", label: "Year", days: 365 },
  { id: "all", label: "All", days: null },
] as const;

/** Body weight over 30 days, 90, a year or all of it, and the change over that time. */
function Weight({ data }: { data: FitnessData }) {
  const { today } = useFitness();
  const id = useId();
  const [range, setRange] = useState<(typeof ranges)[number]["id"]>("90");
  const days = ranges.find((r) => r.id === range)!.days;
  const points = weightSeries(data.days, days === null ? undefined : datePlus(today, -(days - 1)));
  const change = points.length > 1 ? Math.round((points.at(-1)!.value - points[0].value) * 10) / 10 : null;
  return (
    <section className={styles.card} aria-labelledby={id}>
      <CardHeader id={id} icon={<ScaleIcon />} title="Body weight" />
      {weightSeries(data.days).length === 0 ? (
        <p className={styles.empty}>Log your weight on Today, and how it changes shows here.</p>
      ) : (
        <>
          <div className={styles.chips} role="group" aria-label="Over">
            {ranges.map((r) => (
              <button key={r.id} type="button" aria-pressed={range === r.id} onClick={() => setRange(r.id)}>
                {r.label}
              </button>
            ))}
          </div>
          {points.length ? (
            <>
              <p className={styles.cardNote}>
                {formatKg(points.at(-1)!.value)} on {shortDate(points.at(-1)!.date, today)}
                {change !== null &&
                  (change === 0
                    ? `, the same as on ${shortDate(points[0].date, today)}`
                    : `, ${change > 0 ? "+" : "−"}${formatKg(Math.abs(change))} since ${shortDate(points[0].date, today)}`)}
              </p>
              <LineChart
                key={range}
                points={points}
                label="Body weight, in kg"
                header="Body weight"
                format={formatKg}
              />
            </>
          ) : (
            <p className={styles.empty}>No weigh-ins in this time. Choose a longer one.</p>
          )}
        </>
      )}
    </section>
  );
}

/** Water, the last 14 days, against the daily goal, with the average of the days logged. */
function Water({ data }: { data: FitnessData }) {
  const { today } = useFitness();
  const id = useId();
  const bars = lastDays(data.days, today, 14, (day) => day.waterMl || null);
  const mean = average(bars.map((bar) => bar.value));
  return (
    <section className={styles.card} aria-labelledby={id}>
      <CardHeader id={id} icon={<DropIcon />} title="Water" />
      <p className={styles.cardNote}>
        {mean === null
          ? "Nothing logged in the last 14 days."
          : `Last 14 days: ${formatMl(Math.round(mean / 10) * 10)} a day on average`}
      </p>
      <BarChart
        bars={bars}
        goal={data.goals.waterMl}
        label="Water each day, the last 14 days, in ml"
        header="Water"
        format={formatMl}
        today={today}
      />
    </section>
  );
}

/**
 * Progress: the last 7 days, personal records, and charts of strength, running,
 * body weight and water (those of a card hidden on Today only with something in them).
 */
export function ProgressView() {
  const { data, loadError } = useFitness();
  // A day may have only steps, which aren't shown any more.
  const water = !!data?.days.some((day) => day.waterMl);
  const weight = !!data?.healthConsent && data.days.some((day) => day.weightKg !== null);
  const nothing = data && !data.workouts.length && !data.runs.length && !water && !weight;
  const hidden = data?.settings.hiddenCards ?? [];
  return (
    <div className={styles.view}>
      {/* The tab shows which view this is. */}
      <h1 className={ui.srOnly}>Progress</h1>
      <ChangeError />
      <LoadError />
      {!data ? (
        !loadError && <Skeleton count={4} />
      ) : nothing ? (
        <div className={styles.welcome}>
          <h2>Your progress, over time</h2>
          <p>
            Log workouts, runs, water and your weight, and this is where you see them add up: your personal records, how
            much you lift, and how your weeks compare.
          </p>
        </div>
      ) : (
        <>
          <Week data={data} />
          <div className={styles.cards}>
            <Records data={data} />
            <Strength data={data} />
            {data.runs.length > 0 && <Running data={data} />}
            {data.healthConsent && (weight || !hidden.includes("weight")) && <Weight data={data} />}
            {(water || !hidden.includes("water")) && <Water data={data} />}
          </div>
        </>
      )}
    </div>
  );
}
