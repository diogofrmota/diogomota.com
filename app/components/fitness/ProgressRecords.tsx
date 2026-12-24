"use client";
import { useId, useMemo, useState } from "react";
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
import styles from "./Fitness.module.css";
import own from "./Progress.module.css";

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
          {` · ${record.sessions === 1 ? "once" : `${formatNumber(record.sessions)}\u00a0times`}`}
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
        <span className={styles.recordName}>{name}</span>
        <span className={styles.recordValue}>{value}</span>
        <span className={styles.recordMeta}>{meta}</span>
      </button>
    </li>
  );
}

/**
 * Personal records, of all time whatever the period: each lift's best, the
 * longest run and the fastest pace of each distance, and the best race times.
 */
export function Records({ data, today, show }: { data: FitnessData; today: string; show?: "lifting" | "running" }) {
  const id = useId();
  const [all, setAll] = useState(false);
  const lifts = useMemo(() => (show === "running" ? [] : liftRecords(data.workouts)), [data.workouts, show]);
  const runs = useMemo(() => runRecords(show === "lifting" ? [] : data.runs), [data.runs, show]);
  const races = useMemo(() => (show === "lifting" ? [] : raceBests(data.runs)), [data.runs, show]);
  const shown = all ? lifts : lifts.slice(0, shownRecords);
  return (
    <section className={`${styles.card} ${styles.wideCard}`} data-metric={show} aria-labelledby={id}>
      <CardHeader id={id} icon={<TrophyIcon />} title="Personal records" />
      {!lifts.length && !runs.longest ? (
        <p className={styles.empty}>
          Your records show here once you&rsquo;ve ticked off the sets of a workout, or logged a run.
        </p>
      ) : (
        <div className={own.records}>
          {lifts.length > 0 && (
            <div data-metric="lifting">
              <h4 className={own.group}>Lifts</h4>
              <ul className={styles.records} aria-label="Lifts">
                {shown.map((record) => (
                  <LiftRow key={foldName(record.name)} record={record} today={today} />
                ))}
              </ul>
              {lifts.length > shownRecords && (
                <Button variant="quiet" onClick={() => setAll((on) => !on)}>
                  {all ? "Show fewer" : `Show all ${lifts.length}`}
                </Button>
              )}
            </div>
          )}
          {runs.longest && (
            <div data-metric="running">
              <h4 className={own.group}>Runs</h4>
              <ul className={styles.records} aria-label="Runs">
                <RunRow
                  name="Longest run"
                  value={formatKm(runs.longest.distanceM)}
                  meta={shortDate(runs.longest.date, today)}
                  run={runs.longest}
                />
                {runs.fastest.map(({ bracket, run }) => (
                  <RunRow
                    key={bracket.id}
                    name={`Fastest, ${bracket.label.toLowerCase()}`}
                    value={formatPace(paceOf(run))}
                    meta={`${shortDate(run.date, today)} · ${formatKm(run.distanceM)}`}
                    run={run}
                  />
                ))}
              </ul>
            </div>
          )}
          {races.length > 0 && (
            <div data-metric="running">
              <h4 className={own.group}>Races</h4>
              <ul className={styles.records} aria-label="Races">
                {races.flatMap(({ label, official, casual }) =>
                  [official, casual].map(
                    (run) =>
                      run && (
                        <RunRow
                          key={run.id}
                          name={`${label}, ${run.kind}`}
                          value={formatDuration(run.durationS)}
                          meta={[shortDate(run.date, today), run.name, formatPace(paceOf(run)).replace(" ", "\u00a0")]
                            .filter(Boolean)
                            .join(" · ")}
                          run={run}
                        />
                      ),
                  ),
                )}
              </ul>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
