"use client";
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import ui from "@/components/common/ui.module.css";
import { dateLabel } from "@/lib/calendar";
import { niceScale, tickLabels } from "@/lib/fitness-types";
import type { Bucket } from "@/lib/fitness-stats";
import styles from "./Fitness.module.css";
import own from "./Progress.module.css";

// The Progress view's charts, drawn as SVG at the width they're given: one
// series each, in its metric's color (data-metric; the title says what it is).
// A goal, an average or races marked are named in a key over the chart. A line of 2px with a wash under it and its last value at its end,
// or columns at most 24px wide, 2px apart, rounded at the top; hairline
// gridlines, ticks on round numbers. Hover, a tap or the arrow keys (once the
// chart is focused) show a value and its day; Show as a table has them all.

const height = 200;
const margin = { top: 22, right: 14, bottom: 26, left: 44 };

/** "4 Nov". */
const dayMonth = (date: string) => dateLabel(date, { day: "numeric", month: "short" });

/** "4 Nov", with its year on a chart that goes over more than one: "4 Nov 2026". */
const endLabels = (first: string, last: string) =>
  first.slice(0, 4) === last.slice(0, 4)
    ? dayMonth
    : (date: string) => dateLabel(date, { day: "numeric", month: "short", year: "numeric" });

const fullDate = (date: string) =>
  dateLabel(date, { weekday: "short", day: "numeric", month: "short", year: "numeric" }).replace(",", "");

/** What the marks that aren't the chart's own series are: each named by its own shape. */
function Key({ items }: { items: { mark: "goal" | "line" | "point" | "race"; label: string }[] }) {
  return (
    <ul className={own.key}>
      {items.map(({ mark, label }) => (
        <li key={mark}>
          <span className={own.keyMark} data-mark={mark} aria-hidden="true" />
          {label}
        </li>
      ))}
    </ul>
  );
}

/** The chart's width, as laid out (0 until it is). */
export function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

/** Which point is shown: moved with the arrow keys, Home and End, once the chart is focused. */
function keyMove(event: KeyboardEvent, active: number | null, count: number): number | null {
  const at = active ?? count - 1;
  const next =
    event.key === "ArrowLeft"
      ? at - 1
      : event.key === "ArrowRight"
        ? at + 1
        : event.key === "Home"
          ? 0
          : event.key === "End"
            ? count - 1
            : null;
  if (next === null) return null;
  event.preventDefault();
  return Math.max(0, Math.min(count - 1, next));
}

/** A value and its day over the chart, and the same for screen readers. */
function Tooltip({
  x,
  y,
  width,
  value,
  date,
  extra,
}: {
  x: number;
  y: number;
  width: number;
  value: string;
  date: string;
  /** What else there is to say of the point: the average, a race's name. */
  extra?: string;
}) {
  // Kept inside the chart at either end.
  const left = Math.max(64, Math.min(width - 64, x));
  return (
    <>
      <span className={styles.tooltip} style={{ left, top: y }} aria-hidden="true">
        <strong>{value}</strong>
        <span>{date}</span>
        {extra && <span className={own.tooltipExtra}>{extra}</span>}
      </span>
      <span className={ui.srOnly} aria-live="polite">
        {[value, date, extra].filter(Boolean).join(", ")}
      </span>
    </>
  );
}

/** The chart's values as a table, folded away under Show as a table (made once it is opened: years are long). */
export function TableView({
  rows,
  header,
  extra,
  dates = "Day",
  dateText = fullDate,
}: {
  rows: { date: string; value: string; extra?: string; note?: string }[];
  header: string;
  /** A second column of values: the average. */
  extra?: string;
  dates?: string;
  dateText?: (date: string) => string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <details className={styles.tableView} onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>Show as a table</summary>
      {open && (
        <div className={own.tableScroll} role="region" aria-label={`${header}, as a table`} tabIndex={0}>
          <table>
            <thead>
              <tr>
                <th scope="col">{dates}</th>
                {extra && <th scope="col">{extra}</th>}
                <th scope="col">{header}</th>
              </tr>
            </thead>
            <tbody>
              {[...rows].reverse().map((row) => (
                <tr key={row.date}>
                  <td>
                    {dateText(row.date)}
                    {row.note && ` · ${row.note}`}
                  </td>
                  {extra && <td>{row.extra}</td>}
                  <td>{row.value}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </details>
  );
}

/** The gridlines and their ticks, on the left. */
function YAxis({
  ticks,
  y,
  width,
  format,
}: {
  ticks: number[];
  y: (value: number) => number;
  width: number;
  /** Ticks that aren't plain numbers: a pace. */
  format?: (tick: number) => string;
}) {
  const labels = format ? ticks.map(format) : tickLabels(ticks);
  return (
    <g>
      {ticks.map((tick, i) => (
        <g key={tick}>
          <line className={styles.gridline} x1={margin.left} x2={width - margin.right} y1={y(tick)} y2={y(tick)} />
          <text className={styles.axisText} x={margin.left - 8} y={y(tick)} dy="0.32em" textAnchor="end">
            {labels[i]}
          </text>
        </g>
      ))}
    </g>
  );
}

/**
 * A line over time (body weight, an exercise's best set, a pace): the days are
 * placed by date, so gaps between weigh-ins show as such. With a `trend` (a
 * 7-day average), that is the line, and the values are points around it.
 */
export function LineChart({
  points,
  label,
  header,
  format,
  formatTick,
  goal,
  trend,
  races,
}: {
  points: readonly { date: string; value: number }[];
  /** What it shows, for screen readers: "Body weight, in kg". */
  label: string;
  /** The values' column in the table. */
  header: string;
  format: (value: number) => string;
  formatTick?: (tick: number) => string;
  /** What it aims for, a line across, and its name in the key: "Goal 76 kg". */
  goal?: { value: number; label: string } | null;
  /** The line to draw through the points, a value for each, and its name. */
  trend?: { values: readonly number[]; label: string; points: string };
  /** The days with a race, marked, and its name. */
  races?: ReadonlyMap<string, string>;
}) {
  const [ref, width] = useWidth();
  const [active, setActive] = useState<number | null>(null);
  const shown = active !== null && active < points.length ? active : null;
  const plotWidth = Math.max(0, width - margin.left - margin.right);
  const plotHeight = height - margin.top - margin.bottom;
  const values = points.map((point) => point.value);
  const all = [...values, ...(goal ? [goal.value] : [])];
  const low = Math.min(...all);
  const high = Math.max(...all);
  const pad = (high - low) * 0.1 || Math.abs(high) * 0.02 || 1;
  const scale = niceScale(low - pad, high + pad, 4);
  const times = points.map((point) => Date.parse(`${point.date}T12:00:00Z`));
  const [first, last] = [times[0], times.at(-1)!];
  const x = (i: number) =>
    margin.left + (last === first ? plotWidth / 2 : ((times[i] - first) / (last - first)) * plotWidth);
  const y = (value: number) => margin.top + (1 - (value - scale.min) / (scale.max - scale.min)) * plotHeight;
  const baseline = margin.top + plotHeight;
  const line = (trend?.values ?? values).map((value, i) => `${i ? "L" : "M"}${x(i)},${y(value)}`).join("");
  const end = points.length - 1;
  const text = endLabels(points[0].date, points[end].date);
  const raced = races ? points.flatMap((point, i) => (races.has(point.date) ? [i] : [])) : [];
  const key = [
    ...(trend
      ? [
          { mark: "point" as const, label: trend.points },
          { mark: "line" as const, label: trend.label },
        ]
      : []),
    ...(goal ? [{ mark: "goal" as const, label: goal.label }] : []),
    ...(raced.length ? [{ mark: "race" as const, label: "Race" }] : []),
  ];
  const note = shown === null ? undefined : races?.get(points[shown].date);

  function pick(event: PointerEvent<SVGSVGElement>) {
    const left = event.clientX - event.currentTarget.getBoundingClientRect().left;
    let nearest = 0;
    for (let i = 1; i < points.length; i++) if (Math.abs(x(i) - left) < Math.abs(x(nearest) - left)) nearest = i;
    setActive(nearest);
  }

  return (
    <div className={styles.chartBox}>
      {key.length > 0 && <Key items={key} />}
      <div
        ref={ref}
        className={styles.chart}
        role="group"
        aria-label={`${label}: the arrow keys go from day to day`}
        tabIndex={0}
        onKeyDown={(event) => {
          const next = keyMove(event, shown, points.length);
          if (next !== null) setActive(next);
        }}
        onFocus={() => setActive((current) => current ?? end)}
        onBlur={() => setActive(null)}
      >
        {width > 0 && (
          <svg
            width={width}
            height={height}
            aria-hidden="true"
            onPointerMove={pick}
            onPointerDown={pick}
            onPointerLeave={(event) => event.pointerType === "mouse" && setActive(null)}
          >
            <YAxis ticks={scale.ticks} y={y} width={width} format={formatTick} />
            <path className={styles.area} d={`${line}L${x(end)},${baseline}L${x(0)},${baseline}Z`} />
            {goal && (
              <line
                className={own.goalLine}
                x1={margin.left}
                x2={width - margin.right}
                y1={y(goal.value)}
                y2={y(goal.value)}
              />
            )}
            {trend &&
              points.map((point, i) => (
                <circle key={point.date} className={own.point} cx={x(i)} cy={y(point.value)} r={2.5} />
              ))}
            <path className={styles.line} d={line} />
            {raced.map((i) => (
              <path
                key={points[i].date}
                className={own.race}
                d={`M${x(i)},${y(points[i].value) - 6}l6,6l-6,6l-6,-6Z`}
              />
            ))}
            {shown !== null && (
              <line className={styles.crosshair} x1={x(shown)} x2={x(shown)} y1={margin.top} y2={baseline} />
            )}
            {/* The last value, at the end of the line, and the point shown. */}
            {!raced.includes(end) && <circle className={styles.dot} cx={x(end)} cy={y(points[end].value)} r={4} />}
            {shown !== null && shown !== end && (
              <circle className={styles.dot} cx={x(shown)} cy={y(points[shown].value)} r={4} />
            )}
            {/* With an average, the line is under it: the card says the last value. */}
            {!trend && (
              <text
                className={styles.endLabel}
                x={Math.min(x(end), width - margin.right)}
                y={y(points[end].value) - 10}
                textAnchor={points.length > 1 ? "end" : "middle"}
              >
                {format(points[end].value)}
              </text>
            )}
            <text
              className={styles.axisText}
              x={x(0)}
              y={height - 6}
              textAnchor={points.length > 1 ? "start" : "middle"}
            >
              {text(points[0].date)}
            </text>
            {points.length > 1 && (
              <text className={styles.axisText} x={x(end)} y={height - 6} textAnchor="end">
                {text(points[end].date)}
              </text>
            )}
          </svg>
        )}
        {shown !== null && width > 0 && (
          <Tooltip
            x={x(shown)}
            y={y(points[shown].value) - 12}
            width={width}
            value={format(points[shown].value)}
            date={fullDate(points[shown].date)}
            extra={trend ? `Average ${format(trend.values[shown])}` : note}
          />
        )}
      </div>
      <TableView
        header={header}
        extra={trend?.label}
        rows={points.map((point, i) => ({
          date: point.date,
          value: format(point.value),
          extra: trend && format(trend.values[i]),
          note: races?.get(point.date),
        }))}
      />
    </div>
  );
}

/** A column's path: square at the baseline, its top corners rounded. */
function column(left: number, top: number, barWidth: number, bottom: number): string {
  const r = Math.min(4, barWidth / 2, bottom - top);
  return `M${left},${bottom}V${top + r}A${r},${r} 0 0 1 ${left + r},${top}H${left + barWidth - r}A${r},${r} 0 0 1 ${left + barWidth},${top + r}V${bottom}Z`;
}

const bucketWords: Record<Bucket, { now: string; dates: string; keys: string }> = {
  day: { now: "Today", dates: "Day", keys: "day to day" },
  week: { now: "This week", dates: "Week of", keys: "week to week" },
  month: { now: "This month", dates: "Month", keys: "month to month" },
};

/**
 * A column a day (water), the days without one empty, and the goal across them;
 * or a column a week by its Monday, or a month by its 1st. Those short of the
 * goal are paler. Those still to come have their place, empty.
 */
export function BarChart({
  bars,
  goal,
  label,
  header,
  format,
  today,
  by = "day",
}: {
  bars: readonly { date: string; value: number | null }[];
  goal?: number;
  label: string;
  header: string;
  format: (value: number) => string;
  /** Today, or its week's Monday or month's 1st: "Today", "This week", "This month". */
  today: string;
  by?: Bucket;
}) {
  const words = bucketWords[by];
  // Where the arrow keys start: now, or the end of a time that is over.
  const latest = Math.max(
    0,
    bars.findLastIndex((bar) => bar.date <= today),
  );
  const short = (date: string) =>
    date === today ? words.now : by === "month" ? dateLabel(date, { month: "short", year: "numeric" }) : dayMonth(date);
  const full = (date: string) =>
    by === "month" ? dateLabel(date, { month: "long", year: "numeric" }) : fullDate(date);
  const [ref, width] = useWidth();
  const [active, setActive] = useState<number | null>(null);
  const shown = active !== null && active < bars.length ? active : null;
  const plotWidth = Math.max(0, width - margin.left - margin.right);
  const plotHeight = height - margin.top - margin.bottom;
  const scale = niceScale(0, Math.max(goal ?? 0, ...bars.map((bar) => bar.value ?? 0)), 4);
  const band = plotWidth / bars.length;
  const barWidth = Math.max(2, Math.min(24, band - 2));
  const x = (i: number) => margin.left + band * i + (band - barWidth) / 2;
  const y = (value: number) => margin.top + (1 - value / scale.max) * plotHeight;
  const baseline = margin.top + plotHeight;
  const labelled = [...new Set([0, Math.floor(bars.length / 2), bars.length - 1])];

  return (
    <div className={styles.chartBox}>
      {goal !== undefined && <Key items={[{ mark: "goal", label: `Goal ${format(goal)}` }]} />}
      <div
        ref={ref}
        className={styles.chart}
        role="group"
        aria-label={`${label}: the arrow keys go from ${words.keys}`}
        tabIndex={0}
        onKeyDown={(event) => {
          const next = keyMove(event, shown ?? latest, bars.length);
          if (next !== null) setActive(next);
        }}
        onFocus={() => setActive((current) => current ?? latest)}
        onBlur={() => setActive(null)}
      >
        {width > 0 && (
          <svg
            width={width}
            height={height}
            aria-hidden="true"
            onPointerLeave={(event) => event.pointerType === "mouse" && setActive(null)}
          >
            <YAxis ticks={scale.ticks} y={y} width={width} />
            {bars.map((bar, i) =>
              bar.value ? (
                <path
                  key={bar.date}
                  className={`${styles.column} ${own.column}`}
                  data-active={shown === i || undefined}
                  data-short={(goal !== undefined && bar.value < goal) || undefined}
                  d={column(x(i), y(bar.value), barWidth, baseline)}
                />
              ) : null,
            )}
            {goal !== undefined && (
              <line className={own.goalLine} x1={margin.left} x2={width - margin.right} y1={y(goal)} y2={y(goal)} />
            )}
            {labelled.map((i) => (
              <text
                key={i}
                className={styles.axisText}
                x={x(i) + barWidth / 2}
                y={height - 6}
                textAnchor={i === 0 ? "start" : i === bars.length - 1 ? "end" : "middle"}
              >
                {short(bars[i].date)}
              </text>
            ))}
            {/* Each one's whole column is its target, not only the bar. */}
            {bars.map((bar, i) => (
              <rect
                key={bar.date}
                className={styles.hit}
                x={margin.left + band * i}
                y={margin.top}
                width={band}
                height={plotHeight}
                onPointerEnter={() => setActive(i)}
                onPointerDown={() => setActive(i)}
              />
            ))}
          </svg>
        )}
        {shown !== null && width > 0 && (
          <Tooltip
            x={x(shown) + barWidth / 2}
            y={y(bars[shown].value ?? 0) - 10}
            width={width}
            value={
              bars[shown].date > today
                ? "Still to come"
                : bars[shown].value === null
                  ? "Not logged"
                  : format(bars[shown].value!)
            }
            date={bars[shown].date === today ? words.now : (by === "week" ? "Week of " : "") + full(bars[shown].date)}
          />
        )}
      </div>
      <TableView
        header={header}
        dates={words.dates}
        dateText={full}
        rows={bars
          .slice(0, latest + 1)
          .map((bar) => ({ date: bar.date, value: bar.value === null ? "–" : format(bar.value) }))}
      />
    </div>
  );
}
