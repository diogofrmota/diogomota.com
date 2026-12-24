"use client";
import { useId, useRef, useState } from "react";
import { TrophyIcon } from "@/components/common/icons";
import { Button } from "@/components/common/ui";
import { useAppView } from "@/hooks/useAppView";
import { raceBests } from "@/lib/fitness-stats";
import {
  bestOf,
  foldName,
  formatDuration,
  formatKg,
  formatKm,
  formatNumber,
  formatPace,
  liftRecords,
  paceOf,
  runRecords,
  shortDate,
  type FitnessData,
  type LiftRecord,
  type Run,
} from "@/lib/fitness-types";
import { CardHeader } from "./parts";
import { remember } from "./progress-cache";
import styles from "./Fitness.module.css";
import own from "./Progress.module.css";

/** The button under a list cut short: all of it, or back to its first ones, itself kept in view as the list folds. */
export function ShowAll({
  open,
  onToggle,
  more,
  less,
  phoneOnly = false,
}: {
  open: boolean;
  onToggle: (open: boolean) => void;
  more: string;
  less: string;
  /** Everything fits where there is more room. */
  phoneOnly?: boolean;
}) {
  const button = useRef<HTMLDivElement>(null);
  return (
    <div ref={button} className={own.showAll} data-phone={phoneOnly || undefined}>
      <Button
        className={styles.soft}
        aria-expanded={open}
        onClick={() => {
          onToggle(!open);
          if (open) requestAnimationFrame(() => button.current?.scrollIntoView({ block: "center" }));
        }}
      >
        {open ? less : more}
      </Button>
    </div>
  );
}

/** An exercise's records: its best, as it is counted, and the best estimated one-rep max. */
function LiftRow({ record, today, short }: { record: LiftRecord; today: string; short: boolean }) {
  const { openPanel } = useAppView();
  const { value, at: best } = bestOf(record);
  const added = record.kind === "bodyweight" && record.mostReps ? record.heaviest : null;
  return (
    <li>
      <button type="button" className={styles.record} onClick={() => openPanel(`workout:${best.workoutId}`)}>
        <span className={`${styles.recordName} ${own.twoLines}`}>{record.name}</span>
        <span className={styles.recordValue}>{value}</span>
        <span className={styles.recordMeta}>
          {shortDate(best.date, today)}
          {added && ` · +${formatKg(added.weightKg!)} × ${added.reps}`}
          {!short &&
            record.kind === "weight" &&
            record.oneRepMax &&
            ` · 1-rep max about ${formatKg(record.oneRepMax.kg)}`}
          {!short && ` · ${record.sessions === 1 ? "once" : `${formatNumber(record.sessions)}\u00a0times`}`}
        </span>
      </button>
    </li>
  );
}

/** One of the records that is a run: what, how much and when; it opens the run. */
function RunRow({ name, value, meta, run }: { name: string; value: string; meta: string; run: Run }) {
  const { openPanel } = useAppView();
  return (
    <li>
      <button type="button" className={styles.record} onClick={() => openPanel(`run:${run.id}`)}>
        <span className={`${styles.recordName} ${own.twoLines}`}>{name}</span>
        <span className={styles.recordValue}>{value}</span>
        <span className={styles.recordMeta}>{meta}</span>
      </button>
    </li>
  );
}

/**
 * Personal records, of all time whatever the period: each lift's best, the
 * longest run and the fastest pace of each distance, and the best race times.
 * On the overview the first few of each, the lifts bettered last first; in a
 * section (`show`) its own, in full.
 */
export function Records({ data, today, show }: { data: FitnessData; today: string; show?: "lifting" | "running" }) {
  const id = useId();
  const [all, setAll] = useState(false);
  const short = !show;
  const known = show === "running" ? [] : remember(data.workouts, "lifts", () => liftRecords(data.workouts));
  const lifts = short ? [...known].sort((a, b) => bestOf(b).at.date.localeCompare(bestOf(a).at.date)) : known;
  const runs = remember(data.runs, "records", () => runRecords(data.runs));
  const races = remember(data.runs, "races", () => raceBests(data.runs));
  const runRows =
    show === "lifting" || !runs.longest
      ? []
      : [
          {
            key: "longest",
            name: "Longest run",
            value: formatKm(runs.longest.distanceM),
            meta: shortDate(runs.longest.date, today),
            run: runs.longest,
          },
          ...runs.fastest.map(({ bracket, run }) => ({
            key: bracket.id as string,
            name: `Fastest, ${bracket.label.toLowerCase()}`,
            value: formatPace(paceOf(run)),
            meta: `${shortDate(run.date, today)} · ${formatKm(run.distanceM)}`,
            run,
          })),
        ];
  const raceRows =
    show === "lifting"
      ? []
      : races.flatMap(({ label, official, casual }) =>
          [official, casual]
            .filter((run) => run !== null)
            .map((run) => ({
              key: run.id,
              name: `${label}, ${run.kind}`,
              value: formatDuration(run.durationS),
              meta: [shortDate(run.date, today), run.name, formatPace(paceOf(run)).replace(" ", "\u00a0")]
                .filter(Boolean)
                .join(" · "),
              run,
            })),
        );
  const limit = short ? 3 : 8;
  const total = lifts.length + runRows.length + raceRows.length;
  const cut = [lifts, runRows, raceRows].some((rows) => rows.length > limit);
  const few = <T,>(rows: T[]) => (all ? rows : rows.slice(0, limit));
  return (
    <section className={`${styles.card} ${own.across}`} data-metric={show} aria-labelledby={id}>
      <CardHeader id={id} icon={<TrophyIcon />} title="Personal records" />
      {!total ? (
        <p className={styles.empty}>
          Your records show here once you&rsquo;ve ticked off the sets of a workout, or logged a run.
        </p>
      ) : (
        <div className={own.records} data-one={show === "lifting" || undefined} data-short={short || undefined}>
          {lifts.length > 0 && (
            <div data-metric="lifting">
              <h4 className={own.group}>Lifts</h4>
              <ul className={styles.records} aria-label="Lifts">
                {few(lifts).map((record) => (
                  <LiftRow key={foldName(record.name)} record={record} today={today} short={short} />
                ))}
              </ul>
            </div>
          )}
          {runRows.length > 0 && (
            <div data-metric="running">
              <h4 className={own.group}>Runs</h4>
              <ul className={styles.records} aria-label="Runs">
                {few(runRows).map(({ key, ...row }) => (
                  <RunRow key={key} {...row} />
                ))}
              </ul>
            </div>
          )}
          {raceRows.length > 0 && (
            <div data-metric="running">
              <h4 className={own.group}>Races</h4>
              <ul className={styles.records} aria-label="Races">
                {few(raceRows).map(({ key, ...row }) => (
                  <RunRow key={key} {...row} />
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
      {cut && <ShowAll open={all} onToggle={setAll} more={`Show all ${total} records`} less="Show fewer records" />}
    </section>
  );
}
