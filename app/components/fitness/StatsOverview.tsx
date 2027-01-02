"use client";
import { useId, type ReactNode } from "react";
import {
  CalendarIcon,
  ChevronRightIcon,
  CutleryIcon,
  DropIcon,
  DumbbellIcon,
  PillIcon,
  ScaleIcon,
  ShoeIcon,
  StepsIcon,
  TargetIcon,
} from "@/components/common/icons";
import ui from "@/components/common/ui.module.css";
import { kcalAverage } from "@/lib/fitness-diet";
import {
  comparedLabel,
  comparedWith,
  countChange,
  elapsed,
  paceChange,
  percentChange,
  periodStats,
  rangeLabel,
  type Change,
  type Range,
} from "@/lib/fitness-stats";
import { countOf, formatDuration, formatKg, formatNumber } from "@/lib/fitness-types";
import { useAppView } from "@/hooks/useAppView";
import { milestonesIn, streakIn } from "./habits";
import { DayCalendar } from "./StatsCalendar";
import { Milestones } from "./StatsMilestones";
import { Records } from "./StatsRecords";
import type { StatsScope, Section } from "./StatsView";
import { CardHeader, GoalBar, type Metric } from "./parts";
import { remember } from "./stats-cache";
import { hasRecap } from "./RecapDialog";
import styles from "./Fitness.module.css";
import own from "./Stats.module.css";

/** How a number changed: "+12%", with what that is on for screen readers (a line over the numbers says it once). */
type Said = { text: string; rest?: string };
function said(change: Change | null, than: string): Said | null {
  if (!change) return null;
  const words = change.text.split(" ");
  return { text: words.slice(0, -1).join(" "), rest: `${words.at(-1)} ${than}` };
}

/** One number: what it is, the number and its unit, and how it changed. */
function Stat({
  label,
  icon,
  metric,
  value,
  unit,
  change,
}: {
  label: string;
  icon?: ReactNode;
  metric?: Metric;
  /** Null: nothing to say in this time. */
  value: string | null;
  unit?: string;
  change?: Said | null;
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
        {value !== null && change && (
          <span className={own.change}>
            {change.text}
            {change.rest && <span className={ui.srOnly}> {change.rest}</span>}
          </span>
        )}
      </dd>
    </div>
  );
}

/** A card of numbers; anywhere on it goes to its charts. */
function Summary({
  icon,
  title,
  metric,
  none,
  onCharts,
  children,
}: {
  icon: ReactNode;
  title: string;
  metric?: Metric;
  /** Said in the numbers' place, with nothing logged in this time. */
  none: string | null;
  onCharts: () => void;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section className={`${styles.card} ${own.summary}`} data-metric={metric} aria-labelledby={id}>
      <CardHeader
        id={id}
        icon={icon}
        title={title}
        action={
          <button type="button" className={own.open} aria-label={`${title} charts`} onClick={onCharts}>
            Charts
            <ChevronRightIcon />
          </button>
        }
      />
      {none ? <p className={styles.empty}>{none}</p> : <dl className={own.stats}>{children}</dl>}
    </section>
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
  kg >= 10_000
    ? { value: formatNumber(Math.round(kg / 100) / 10), unit: "t" }
    : { value: formatNumber(kg), unit: "kg" };

/** How a share changed, in points: from 90% to 100% is "+10 points", not +11%. */
function sharePoints(now: number, then: number, than: string): Said {
  const more = Math.round(now * 100) - Math.round(then * 100);
  if (!more) return { text: "Same", rest: `as ${than}` };
  return { text: `${more > 0 ? "+" : "−"}${countOf(Math.abs(more), "point")}`, rest: `on ${than}` };
}

/** The period in numbers, each with how it changed on the one before; the days that counted, the records and the milestones. */
export function Overview({ scope, onSection }: { scope: StatsScope; onSection: (section: Section) => void }) {
  const { data, scores, period, today, first, show } = scope;
  const { openPanel } = useAppView();
  const id = useId();
  const statsOf = (range: Range) =>
    remember(data, `stats:${today}:${range.from}:${range.to}`, () => periodStats(data, scores, range, today));
  const stats = statsOf(period);
  const range = comparedWith(period, today);
  const before = range && range.to >= first ? statsOf(range) : null;
  const kcal = kcalAverage(data.meals, period);
  const streak = streakIn(data, today);
  const families = milestonesIn(data, today).filter((family) => family.id !== "streak" || show.days);
  const than = comparedLabel(period, today);
  const count = (now: number, then = 0) => said(countChange(now, then), than);
  const percent = (now: number | null, then: number | null = null) => said(percentChange(now, then), than);
  const { goals } = data;
  const weekly = period.kind === "week";
  const lifted = volume(stats.volumeKg);
  const counted = before && before.days > 0 ? countChange(stats.counted, before.counted) : null;
  const inTime = period.kind === "all" ? "in all" : period.to >= today ? `this ${period.kind}` : `that ${period.kind}`;

  return (
    <div className={own.content}>
      {show.days && (
        <section className={`${styles.card} ${own.hero}`} aria-labelledby={`${id}-days`}>
          <CardHeader
            id={`${id}-days`}
            icon={<CalendarIcon />}
            title="Days that counted"
            action={
              hasRecap(data, period.kind, period.from, today) && (
                <button
                  type="button"
                  className={own.open}
                  aria-label={`Look back on ${inTime}`}
                  onClick={() =>
                    openPanel(period.kind === "week" ? `week:${period.from}` : `year:${period.from.slice(0, 4)}`)
                  }
                >
                  Look back
                  <ChevronRightIcon />
                </button>
              )
            }
          />
          {stats.days || stats.counted ? (
            <div className={own.heroTop}>
              <p className={styles.amount}>
                <span className={styles.big}>{stats.counted}</span>
                <span className={styles.of}>of {countOf(stats.days, "day")}</span>
              </p>
              <dl className={own.streaks}>
                <div>
                  <dt>In a row</dt>
                  <dd>{countOf(streak.current, "day")}</dd>
                </div>
                <div>
                  <dt>Best</dt>
                  <dd>{countOf(streak.best, "day")}</dd>
                </div>
              </dl>
              <div className={own.heroBar}>
                <GoalBar value={stats.counted} goal={stats.days} />
                {counted && (
                  <p className={styles.cardNote}>
                    {counted.text} {than}
                  </p>
                )}
              </div>
            </div>
          ) : (
            <p className={styles.empty}>None yet. Meet half of a day&rsquo;s goals, or train, and it shows here.</p>
          )}
          {scores.size > 0 && (
            <DayCalendar
              scores={scores}
              rested={streak.rested}
              first={first}
              end={elapsed(period, today).to}
              today={today}
            />
          )}
        </section>
      )}
      <div className={own.compared}>
        {before && range && (
          <p className={own.against}>Compared with {rangeLabel(range, range.from.slice(0, 4) !== today.slice(0, 4))}</p>
        )}
        <div className={own.summaries}>
          {show.habits && (
            <Summary
              icon={<TargetIcon />}
              title="Habits"
              onCharts={() => onSection("habits")}
              none={
                kcal || stats.stepsDays || stats.waterDays || stats.supplements !== null || stats.weight
                  ? null
                  : "None logged in this time."
              }
            >
              {show.kcal && (
                <Stat
                  label="Kcal a day"
                  icon={<CutleryIcon />}
                  metric="kcal"
                  value={kcal && formatNumber(kcal.kcal)}
                  change={kcal && { text: `Over ${countOf(kcal.days, "day")}` }}
                />
              )}
              {show.steps && (
                <Stat
                  label="Steps a day"
                  icon={<StepsIcon />}
                  metric="steps"
                  value={stats.steps === null ? null : formatNumber(Math.round(stats.steps))}
                  change={percent(stats.steps, before?.steps)}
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
                />
              )}
              {show.supplements && (
                <Stat
                  label="Supplements"
                  icon={<PillIcon />}
                  metric="supplements"
                  value={stats.supplements === null ? null : `${Math.round(stats.supplements * 100)}%`}
                  unit="taken"
                  change={
                    stats.supplements !== null && before && before.supplements !== null
                      ? sharePoints(stats.supplements, before.supplements, than)
                      : null
                  }
                />
              )}
              {show.weight && (
                <Stat
                  label="Body weight"
                  icon={<ScaleIcon />}
                  metric="weight"
                  value={stats.weight && formatNumber(stats.weight.to)}
                  unit="kg"
                  change={
                    stats.weight && {
                      text: stats.weight.changeKg
                        ? `${stats.weight.changeKg > 0 ? "+" : "−"}${formatKg(Math.abs(stats.weight.changeKg))} ${inTime}`
                        : `Same ${inTime}`,
                    }
                  }
                />
              )}
            </Summary>
          )}
          {/* What was never done isn't shown as missing. */}
          {data.workouts.length > 0 && (
            <Summary
              icon={<DumbbellIcon />}
              title="Lifting"
              metric="lifting"
              onCharts={() => onSection("lifting")}
              none={stats.workouts ? null : "No workouts in this time."}
            >
              <Stat
                label="Workouts"
                value={formatNumber(stats.workouts)}
                unit={weekly ? `of ${goals.workoutsWeek}` : undefined}
                change={count(stats.workouts, before?.workouts)}
              />
              <Stat label="Sets" value={formatNumber(stats.sets)} change={percent(stats.sets, before?.sets)} />
              {stats.volumeKg > 0 && (
                <Stat
                  label="Volume"
                  value={lifted.value}
                  unit={lifted.unit}
                  change={percent(stats.volumeKg, before?.volumeKg)}
                />
              )}
            </Summary>
          )}
          {data.runs.length > 0 && (
            <Summary
              icon={<ShoeIcon />}
              title="Running"
              metric="running"
              onCharts={() => onSection("running")}
              none={stats.runs ? null : "No runs in this time."}
            >
              <Stat
                label="Distance"
                value={formatNumber(Math.round(stats.distanceM / 100) / 10)}
                unit={weekly && goals.runWeekM ? `of ${formatNumber(goals.runWeekM / 1000)} km` : "km"}
                change={percent(stats.distanceM, before?.distanceM)}
              />
              <Stat label="Runs" value={formatNumber(stats.runs)} change={count(stats.runs, before?.runs)} />
              <Stat
                label="Average pace"
                value={stats.paceS === null ? null : formatDuration(stats.paceS)}
                unit="/km"
                change={said(paceChange(stats.paceS, before?.paceS ?? null), than)}
              />
              <Stat
                label="Time"
                value={hours(stats.durationS).value}
                unit={hours(stats.durationS).unit}
                change={percent(stats.durationS, before?.durationS)}
              />
            </Summary>
          )}
        </div>
      </div>
      {(data.workouts.length > 0 || data.runs.length > 0) && <Records data={data} today={today} />}
      <Milestones families={families} today={today} />
    </div>
  );
}
