"use client";
import { useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import ui from "@/components/common/ui.module.css";
import { dateLabel } from "@/lib/calendar";
import { niceScale, tickLabels } from "@/lib/fitness-types";
import type { Bucket } from "@/lib/fitness-stats";
import styles from "./Fitness.module.css";
import own from "./Stats.module.css";

// The Stats view's charts, drawn as SVG at the width they're given: one
// series each, in its metric's color (data-metric; the title says what it is).
// What isn't the series itself (a goal, an average, a race, a week not over) is
// named in a key over the chart, each by its shape, not only its color. A line
// of 2px with a wash under it and a dot at its end, or thin columns
// rounded at the top; hairline gridlines, ticks on round numbers. All of it
// grows with the text size. Hover, a tap or the arrow keys (once the chart is
// focused) show a value and its day; Show as a table has them all.

/** The chart's height and margins, with the text at `rem` times its usual size. */
const heightOf = (rem: number) => 150 + 50 * rem; // .plot in Stats.module.css
const marginOf = (rem: number, labels: readonly string[]) => ({
  top: 14 + 8 * rem,
  right: 8,
  bottom: 24 * rem,
  left: Math.ceil(textWidth(labels, rem)) + 8,
});
/** About how wide the longest of these is, as an axis label (12px). */
const textWidth = (labels: readonly string[], rem: number) =>
  Math.max(0, ...labels.map((label) => label.length)) * 7 * rem;

/** "4 Nov". */
const dayMonth = (date: string) => dateLabel(date, { day: "numeric", month: "short" });

/** "4 Nov", with its year on a chart that goes over more than one: "4 Nov 2026". */
const endLabels = (first: string, last: string) =>
  first.slice(0, 4) === last.slice(0, 4)
    ? dayMonth
    : (date: string) => dateLabel(date, { day: "numeric", month: "short", year: "numeric" });

const fullDate = (date: string) =>
  dateLabel(date, { weekday: "short", day: "numeric", month: "short", year: "numeric" }).replace(",", "");

type Mark = "goal" | "line" | "point" | "race" | "met" | "short" | "partial";

/** What the marks are, where they aren't only the chart's own series: each named by its own shape. */
function Key({ items }: { items: { mark: Mark; label: string }[] }) {
  if (!items.length) return null;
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

/** The chart's width as laid out (0 until it is), and how much larger than usual the text is. */
export function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, rem: 1 });
  // Before it is painted: a chart that comes in another's place isn't blank first.
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const measure = () => {
      const width = Math.floor(element.clientWidth);
      const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) / 16 || 1;
      setSize((known) => (known.width === width && known.rem === rem ? known : { width, rem }));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return [ref, size.width, size.rem] as const;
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
  rem,
  value,
  date,
  extra,
}: {
  x: number;
  y: number;
  width: number;
  rem: number;
  value: string;
  date: string;
  /** What else there is to say of the point: the average, a race's name. */
  extra?: string;
}) {
  // Kept inside the chart at either end.
  const half = Math.min(width / 2, 64 * rem);
  const left = Math.max(half, Math.min(width - half, x));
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
  labels,
  y,
  left,
  right,
}: {
  ticks: number[];
  labels: string[];
  y: (value: number) => number;
  left: number;
  right: number;
}) {
  return (
    <g>
      {ticks.map((tick, i) => (
        <g key={tick}>
          <line className={styles.gridline} x1={left} x2={right} y1={y(tick)} y2={y(tick)} />
          <text className={own.axisText} x={left - 8} y={y(tick)} dy="0.32em" textAnchor="end">
            {labels[i]}
          </text>
        </g>
      ))}
    </g>
  );
}

const dayMs = 86_400_000;

/** From how long without anything a line is broken: three times the usual time between two, and at least two weeks. */
function longGap(times: readonly number[]): number {
  const gaps = times.slice(1).map((time, i) => time - times[i]);
  const usual = [...gaps].sort((a, b) => a - b)[Math.floor(gaps.length / 2)] ?? 0;
  return Math.max(14 * dayMs, 3 * usual);
}

/**
 * A line over time (body weight, an exercise's best set, a pace): the days are
 * placed by date, and a long time without any is only dotted across. With a `trend` (a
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
  const [ref, width, rem] = useWidth();
  const [active, setActive] = useState<number | null>(null);
  const shown = active !== null && active < points.length ? active : null;
  const values = points.map((point) => point.value);
  const all = [...values, ...(goal ? [goal.value] : [])];
  const low = Math.min(...all);
  const high = Math.max(...all);
  const pad = (high - low) * 0.1 || Math.abs(high) * 0.02 || 1;
  const scale = niceScale(low - pad, high + pad, 4);
  const ticks = formatTick ? scale.ticks.map(formatTick) : tickLabels(scale.ticks);
  const height = heightOf(rem);
  const margin = marginOf(rem, ticks);
  const right = width - margin.right;
  const plotWidth = Math.max(0, right - margin.left);
  const plotHeight = height - margin.top - margin.bottom;
  const times = points.map((point) => Date.parse(`${point.date}T12:00:00Z`));
  const [first, last] = [times[0], times.at(-1)!];
  const x = (i: number) =>
    margin.left + (last === first ? plotWidth / 2 : ((times[i] - first) / (last - first)) * plotWidth);
  const y = (value: number) => margin.top + (1 - (value - scale.min) / (scale.max - scale.min)) * plotHeight;
  const baseline = margin.top + plotHeight;
  const drawn = trend?.values ?? values;
  const at = (i: number) => `${x(i)},${y(drawn[i])}`;
  // The line in pieces, from a long gap to the next.
  const gap = longGap(times);
  const pieces: [from: number, to: number][] = [[0, 0]];
  for (let i = 1; i < points.length; i++)
    if (times[i] - times[i - 1] > gap) pieces.push([i, i]);
    else pieces.at(-1)![1] = i;
  const path = ([from, to]: [number, number]) =>
    `M${Array.from({ length: to - from + 1 }, (_, i) => at(from + i)).join("L")}`;
  const end = points.length - 1;
  const text = endLabels(points[0].date, points[end].date);
  const raced = races ? points.flatMap((point, i) => (races.has(point.date) ? [i] : [])) : [];
  const [startLabel, endLabel] = [text(points[0].date), text(points[end].date)];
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
      <Key items={key} />
      <div
        ref={ref}
        className={`${styles.chart} ${own.plot}`}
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
            <YAxis ticks={scale.ticks} labels={ticks} y={y} left={margin.left} right={right} />
            {pieces.map((piece) => (
              <path
                key={piece[0]}
                className={styles.area}
                d={`${path(piece)}L${x(piece[1])},${baseline}L${x(piece[0])},${baseline}Z`}
              />
            ))}
            {goal && (
              <line className={own.goalLine} x1={margin.left} x2={right} y1={y(goal.value)} y2={y(goal.value)} />
            )}
            {trend &&
              points.map((point, i) => (
                <circle key={point.date} className={own.point} cx={x(i)} cy={y(point.value)} r={2.5} />
              ))}
            {pieces.map((piece, i) => (
              <g key={piece[0]}>
                {i > 0 && <path className={own.gapLine} d={`M${at(piece[0] - 1)}L${at(piece[0])}`} />}
                <path className={styles.line} d={path(piece)} />
                {/* Alone between two gaps, or one of the first few: a line wouldn't show it. */}
                {!trend &&
                  (piece[0] === piece[1] || points.length < 4) &&
                  Array.from({ length: piece[1] - piece[0] + 1 }, (_, k) => (
                    <circle key={k} className={styles.dot} cx={x(piece[0] + k)} cy={y(drawn[piece[0] + k])} r={4} />
                  ))}
              </g>
            ))}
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
            {/* The last value (the card says it), and the point shown. */}
            {!raced.includes(end) && <circle className={styles.dot} cx={x(end)} cy={y(points[end].value)} r={4} />}
            {shown !== null && shown !== end && (
              <circle className={styles.dot} cx={x(shown)} cy={y(points[shown].value)} r={4} />
            )}
            <text
              className={own.axisText}
              x={x(0)}
              y={height - 6 * rem}
              textAnchor={points.length > 1 ? "start" : "middle"}
            >
              {startLabel}
            </text>
            {points.length > 1 && plotWidth > textWidth([startLabel, endLabel], rem) * 2 && (
              <text className={own.axisText} x={x(end)} y={height - 6 * rem} textAnchor="end">
                {endLabel}
              </text>
            )}
          </svg>
        )}
        {shown !== null && width > 0 && (
          <Tooltip
            x={x(shown)}
            y={y(points[shown].value) - 12}
            width={width}
            rem={rem}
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

/** The columns named under the chart: each of a week, one a week in a month, the quarters of a year, or the years. */
function barLabels(bars: readonly { date: string }[], by: Bucket, today: string): { i: number; text: string }[] {
  const every = bars.map(({ date }, i) => ({ i, date }));
  const last = bars.length - 1;
  if (by === "day")
    return bars.length <= 7
      ? every.map(({ i, date }) => ({ i, text: dateLabel(date, { weekday: "short" }) }))
      : every
          .filter(({ i }) => i % 7 === 0)
          .map(({ i, date }) => ({ i, text: i ? String(Number(date.slice(8))) : dayMonth(date) }));
  if (by === "week" && bars.length > 16)
    return every
      .filter(({ date }) => Number(date.slice(8)) <= 7 && Number(date.slice(5, 7)) % 3 === 1)
      .map(({ i, date }) => ({ i, text: dateLabel(date, { month: "short" }) }));
  const years = every.filter(({ date }) => date.slice(5, 7) === "01");
  if (by === "month" && years.length > 1) return years.map(({ i, date }) => ({ i, text: date.slice(0, 4) }));
  const name = (date: string) =>
    by === "month"
      ? dateLabel(date, { month: "short", year: "numeric" })
      : date === today
        ? bucketWords[by].now
        : dayMonth(date);
  return [...new Set([0, Math.floor(last / 2), last])].map((i) => ({ i, text: name(bars[i].date) }));
}

/**
 * A column a day (water), the days without one empty, and the goal across them;
 * or a column a week by its Monday, or a month by its 1st. Those that met the
 * goal are filled, the others an outline; the one still going on is dashed, as
 * it isn't over. Those still to come have their place, empty.
 */
export function BarChart({
  bars,
  goal,
  line,
  label,
  header,
  format,
  today,
  by = "day",
}: {
  bars: readonly { date: string; value: number | null }[];
  goal?: number;
  /** In place of a goal, a value to read the columns by: no side of it is better. */
  line?: { value: number; label: string };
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
  const full = (date: string) =>
    by === "month" ? dateLabel(date, { month: "long", year: "numeric" }) : fullDate(date);
  const [ref, width, rem] = useWidth();
  const [active, setActive] = useState<number | null>(null);
  const shown = active !== null && active < bars.length ? active : null;
  const scale = niceScale(0, Math.max(goal ?? line?.value ?? 0, ...bars.map((bar) => bar.value ?? 0)), 4);
  const ticks = tickLabels(scale.ticks);
  const height = heightOf(rem);
  const margin = marginOf(rem, ticks);
  const right = width - margin.right;
  const plotWidth = Math.max(0, right - margin.left);
  const plotHeight = height - margin.top - margin.bottom;
  const band = plotWidth / bars.length;
  const barWidth = Math.max(2, Math.min(20, band * 0.62));
  const x = (i: number) => margin.left + band * i + (band - barWidth) / 2;
  const y = (value: number) => margin.top + (1 - value / scale.max) * plotHeight;
  const baseline = margin.top + plotHeight;
  const stateOf = (bar: { date: string; value: number | null }) =>
    goal !== undefined && bar.value! >= goal
      ? "met"
      : bar.date === today
        ? "partial"
        : goal === undefined
          ? undefined
          : "short";
  const states = new Set(bars.filter((bar) => bar.value).map(stateOf));
  const key = [
    ...(goal !== undefined ? [{ mark: "goal" as const, label: `Goal ${format(goal)}` }] : []),
    ...(line ? [{ mark: "goal" as const, label: line.label }] : []),
    ...(states.has("met") ? [{ mark: "met" as const, label: "Met" }] : []),
    ...(states.has("short") ? [{ mark: "short" as const, label: "Under" }] : []),
    ...(states.has("partial") ? [{ mark: "partial" as const, label: `${words.now} so far` }] : []),
  ];
  // The names that fit, none over another: the first and the last, then those between.
  const names = useMemo(() => barLabels(bars, by, today), [bars, by, today]);
  const labelled = [...names.slice(0, 1), ...names.slice(1).slice(-1), ...names.slice(1, -1)].reduce<
    { i: number; text: string; center: number; half: number }[]
  >((placed, { i, text }) => {
    const half = (text.length * 6.5 * rem) / 2;
    const center = Math.max(margin.left + half - 4, Math.min(right + 4 - half, x(i) + barWidth / 2));
    const free = placed.every((other) => Math.abs(other.center - center) >= other.half + half + 6 * rem);
    return free ? [...placed, { i, text, center, half }] : placed;
  }, []);

  function pick(event: PointerEvent<SVGSVGElement>) {
    const left = event.clientX - event.currentTarget.getBoundingClientRect().left - margin.left;
    setActive(Math.max(0, Math.min(bars.length - 1, Math.floor(left / band))));
  }

  return (
    <div className={styles.chartBox}>
      <Key items={key} />
      <div
        ref={ref}
        className={`${styles.chart} ${own.plot}`}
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
            onPointerMove={pick}
            onPointerDown={pick}
            onPointerLeave={(event) => event.pointerType === "mouse" && setActive(null)}
          >
            <YAxis ticks={scale.ticks} labels={ticks} y={y} left={margin.left} right={right} />
            {/* Anywhere over a column finds it, not only the bar. */}
            <rect className={styles.hit} x={margin.left} y={0} width={plotWidth} height={height} />
            {shown !== null && (
              <rect
                className={own.band}
                x={margin.left + band * shown}
                y={margin.top}
                width={band}
                height={plotHeight}
              />
            )}
            {bars.map((bar, i) =>
              bar.value ? (
                <path
                  key={bar.date}
                  className={own.column}
                  data-state={stateOf(bar)}
                  d={column(x(i), y(bar.value), barWidth, baseline)}
                />
              ) : null,
            )}
            {(goal ?? line?.value) !== undefined && (
              <line
                className={own.goalLine}
                x1={margin.left}
                x2={right}
                y1={y((goal ?? line?.value)!)}
                y2={y((goal ?? line?.value)!)}
              />
            )}
            {labelled.map(({ i, text, center }) => (
              <text
                key={i}
                className={own.axisText}
                data-now={bars[i].date === today || undefined}
                x={center}
                y={height - 6 * rem}
                textAnchor="middle"
              >
                {text}
              </text>
            ))}
          </svg>
        )}
        {shown !== null && width > 0 && (
          <Tooltip
            x={x(shown) + barWidth / 2}
            y={y(bars[shown].value ?? 0) - 10}
            width={width}
            rem={rem}
            value={
              bars[shown].date > today
                ? "Still to come"
                : bars[shown].value === null
                  ? "Not logged"
                  : `${format(bars[shown].value!)}${bars[shown].date === today ? " so far" : ""}`
            }
            date={bars[shown].date === today ? words.now : (by === "week" ? "Week of " : "") + full(bars[shown].date)}
          />
        )}
      </div>
      <TableView
        header={header}
        dates={words.dates}
        dateText={full}
        rows={bars.slice(0, latest + 1).map((bar) => ({
          date: bar.date,
          value: bar.value === null ? "–" : format(bar.value),
          note: bar.date === today ? "so far" : undefined,
        }))}
      />
    </div>
  );
}
