"use client";
import { useId, useMemo, type ReactNode } from "react";
import {
  CalendarIcon,
  DropIcon,
  DumbbellIcon,
  PillIcon,
  ScaleIcon,
  ShoeIcon,
  StepsIcon,
  TargetIcon,
} from "@/components/common/icons";
import { Button } from "@/components/common/ui";
import { streakOf } from "@/lib/fitness-goals";
import {
  comparedLabel,
  comparedWith,
  countChange,
  elapsed,
  milestones,
  paceChange,
  percentChange,
  periodStats,
  type Change,
} from "@/lib/fitness-stats";
import { countOf, formatDuration, formatKg, formatNumber } from "@/lib/fitness-types";
import { DayCalendar } from "./ProgressCalendar";
import { Milestones } from "./ProgressMilestones";
import { Records } from "./ProgressRecords";
import type { ProgressScope, Section } from "./ProgressView";
import { CardHeader, GoalBar, type Metric } from "./parts";
import styles from "./Fitness.module.css";
import own from "./Progress.module.css";

/** One number: what it is, the number and its unit, how it changed, and what it is of. */
function Stat({
  label,
  icon,
  metric,
  value,
  unit,
  change,
  note,
}: {
  label: string;
  icon?: ReactNode;
  metric?: Metric;
  /** Null: nothing to say in this time. */
  value: string | null;
  unit?: string;
  change?: string | null;
  note?: string | null;
}) {
  return (
    <div className={own.stat} data-metric={metric}>
      <dt>
        {icon}
        {label}
      </dt>
      <dd>
        <span className={own.value}>
          {value ?? "–"}
          {value !== null && unit && <span className={own.unit}> {unit}</span>}
        </span>
        {change && <span className={own.change}>{change}</span>}
        {note && <span className={own.note}>{note}</span>}
      </dd>
    </div>
  );
}

/** The heading of a card of numbers, with the way to its charts. */
function Header({ id, icon, title, onCharts }: { id: string; icon: ReactNode; title: string; onCharts: () => void }) {
  return (
    <CardHeader
      id={id}
      icon={icon}
      title={title}
      action={
        <Button variant="quiet" className={styles.cardAction} aria-label={`${title} charts`} onClick={onCharts}>
          Charts
        </Button>
      }
    />
  );
}

/** "3:05 h", "42 min": time spent, where the seconds say nothing. */
function hours(seconds: number): { value: string; unit: string } {
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return { value: String(minutes), unit: "min" };
  return { value: `${formatNumber(Math.floor(minutes / 60))}:${String(minutes % 60).padStart(2, "0")}`, unit: "h" };
}

/** Kilograms, or tonnes once they are many. */
const volume = (kg: number) =>
  kg >= 100_000
    ? { value: formatNumber(Math.round(kg / 100) / 10), unit: "t" }
    : { value: formatNumber(kg), unit: "kg" };

/** The period in numbers, each with the one before's, the days that counted, the milestones and the records. */
export function Overview({ scope, onSection }: { scope: ProgressScope; onSection: (section: Section) => void }) {
  const { data, scores, period, today, show } = scope;
  const id = useId();
  const stats = useMemo(() => periodStats(data, scores, period, today), [data, scores, period, today]);
  const before = useMemo(() => {
    const range = comparedWith(period, today);
    return range && periodStats(data, scores, range, today);
  }, [data, scores, period, today]);
  const streak = useMemo(() => streakOf(data, today), [data, today]);
  const families = useMemo(
    () => milestones(data, scores, today).filter((family) => family.id !== "streak" || show.days),
    [data, scores, today, show.days],
  );
  const than = comparedLabel(period, today);
  const said = (change: Change | null) => change && `${change.text} ${than}`;
  const count = (now: number, then?: number) => said(countChange(now, then ?? 0));
  const percent = (now: number | null, then: number | null | undefined) => said(percentChange(now, then ?? null));
  const logged = (days: number) => (days ? `Average of ${countOf(days, "day")} logged` : "Nothing logged");
  const { goals } = data;
  const weekly = period.kind === "week";

  return (
    <>
      {show.days && (
        <section className={`${styles.card} ${own.hero}`} aria-labelledby={`${id}-days`}>
          <CardHeader id={`${id}-days`} icon={<CalendarIcon />} title="Days that counted" />
          <div className={own.heroTop}>
            <div className={own.heroNumber}>
              <p className={styles.amount}>
                <span className={own.huge}>{stats.days ? stats.counted : "–"}</span>
                {stats.days > 0 && <span className={styles.of}>of {countOf(stats.days, "day")}</span>}
              </p>
              {stats.days > 0 && <GoalBar value={stats.counted} goal={stats.days} />}
              {stats.days > 0 && before && before.days > 0 && (
                <p className={styles.cardNote}>{count(stats.counted, before.counted)}</p>
              )}
            </div>
            <dl className={own.streaks}>
              <div>
                <dt>In a row now</dt>
                <dd>{countOf(streak.current, "day")}</dd>
              </div>
              <div>
                <dt>Best</dt>
                <dd>{countOf(streak.best, "day")}</dd>
              </div>
            </dl>
          </div>
          <DayCalendar scores={scores} end={elapsed(period, today).to} today={today} />
        </section>
      )}
      <div className={own.summaries}>
        {show.habits && (
          <section className={`${styles.card} ${own.summary}`} aria-labelledby={`${id}-habits`}>
            <Header id={`${id}-habits`} icon={<TargetIcon />} title="Habits" onCharts={() => onSection("habits")} />
            <dl className={own.stats}>
              {show.steps && (
                <Stat
                  label="Steps a day"
                  icon={<StepsIcon />}
                  metric="steps"
                  value={stats.steps === null ? null : formatNumber(Math.round(stats.steps))}
                  change={percent(stats.steps, before?.steps)}
                  note={logged(stats.stepsDays)}
                />
              )}
              {show.water && (
                <Stat
                  label="Water a day"
                  icon={<DropIcon />}
                  metric="water"
                  value={stats.waterMl === null ? null : formatNumber(Math.round(stats.waterMl / 10) * 10)}
                  unit="ml"
                  change={percent(stats.waterMl, before?.waterMl)}
                  note={logged(stats.waterDays)}
                />
              )}
              {show.supplements && (
                <Stat
                  label="Supplements"
                  icon={<PillIcon />}
                  metric="supplements"
                  value={stats.supplements === null ? null : `${Math.round(stats.supplements * 100)}%`}
                  change={
                    stats.supplements !== null && before && before.supplements !== null
                      ? `${Math.round(before.supplements * 100)}% ${than}`
                      : null
                  }
                  note={stats.supplements === null ? "None due" : "Taken, of those due"}
                />
              )}
              {show.weight && (
                <Stat
                  label="Body weight"
                  icon={<ScaleIcon />}
                  metric="weight"
                  value={
                    stats.weight &&
                    (stats.weight.changeKg
                      ? `${stats.weight.changeKg > 0 ? "+" : "−"}${formatNumber(Math.abs(stats.weight.changeKg))}`
                      : "0")
                  }
                  unit="kg"
                  note={
                    stats.weight
                      ? `${formatNumber(stats.weight.from)} to ${formatKg(stats.weight.to)}`
                      : "Needs two weigh-ins"
                  }
                />
              )}
            </dl>
          </section>
        )}
        <section className={`${styles.card} ${own.summary}`} data-metric="lifting" aria-labelledby={`${id}-lifting`}>
          <Header id={`${id}-lifting`} icon={<DumbbellIcon />} title="Lifting" onCharts={() => onSection("lifting")} />
          <dl className={own.stats}>
            <Stat
              label="Workouts"
              value={stats.workouts ? formatNumber(stats.workouts) : null}
              unit={weekly ? `of ${goals.workoutsWeek}` : undefined}
              change={count(stats.workouts, before?.workouts)}
              note={stats.workouts ? null : "None in this time"}
            />
            <Stat
              label="Sets"
              value={stats.sets ? formatNumber(stats.sets) : null}
              change={percent(stats.sets, before?.sets)}
            />
            <Stat
              label="Volume lifted"
              value={stats.volumeKg ? volume(stats.volumeKg).value : null}
              unit={volume(stats.volumeKg).unit}
              change={percent(stats.volumeKg, before?.volumeKg)}
              note={stats.volumeKg ? "Weight times reps" : null}
            />
          </dl>
        </section>
        <section className={`${styles.card} ${own.summary}`} data-metric="running" aria-labelledby={`${id}-running`}>
          <Header id={`${id}-running`} icon={<ShoeIcon />} title="Running" onCharts={() => onSection("running")} />
          <dl className={own.stats}>
            <Stat
              label="Distance run"
              value={stats.runs ? formatNumber(Math.round(stats.distanceM / 100) / 10) : null}
              unit={weekly && goals.runWeekM ? `of ${formatNumber(goals.runWeekM / 1000)} km` : "km"}
              change={percent(stats.distanceM, before?.distanceM)}
              note={stats.runs ? null : "None in this time"}
            />
            <Stat
              label="Runs"
              value={stats.runs ? formatNumber(stats.runs) : null}
              change={count(stats.runs, before?.runs)}
            />
            <Stat
              label="Average pace"
              value={stats.paceS === null ? null : formatDuration(stats.paceS)}
              unit="/km"
              change={said(paceChange(stats.paceS, before?.paceS ?? null))}
            />
            <Stat
              label="Time"
              value={stats.runs ? hours(stats.durationS).value : null}
              unit={hours(stats.durationS).unit}
              change={percent(stats.durationS, before?.durationS)}
            />
          </dl>
        </section>
      </div>
      <Milestones families={families} today={today} />
      <Records data={data} today={today} />
    </>
  );
}
