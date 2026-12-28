"use client";
import { useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent } from "react";
import { MoonIcon } from "@/components/common/icons";
import ui from "@/components/common/ui.module.css";
import { dateLabel, datePlus } from "@/lib/calendar";
import { daysUntil, type DayScore } from "@/lib/fitness-goals";
import { calendarWeeks, scoreLevel } from "@/lib/fitness-stats";
import { shortDate } from "@/lib/fitness-types";
import { TableView, useWidth } from "./Charts";
import styles from "./Progress.module.css";

const gap = 3;
const size = 14;
/** How far in from its box a day is drawn, by its level: a start is small, so its size says it as well as its color. */
const inset = [0, 0.25, 0, 0];

/** A square with rounded corners, as a path. */
const square = (x: number, y: number, side: number, r: number) => {
  const flat = side - 2 * r;
  const corner = (dx: number, dy: number) => `a${r},${r} 0 0 1 ${dx},${dy}`;
  return `M${x + r},${y}h${flat}${corner(r, r)}v${flat}${corner(-r, r)}h${-flat}${corner(-r, -r)}v${-flat}${corner(r, -r)}z`;
};

/** A crescent as wide as most of a day, on the 24 by 24 of MoonIcon. */
const moon = "M20 14.2A8.5 8.5 0 1 1 9.8 4a6.7 6.7 0 0 0 10.2 10.2Z";

/** "2 of 4 goals met, trained, counts for the streak", "A rest day": what was done on a day. */
const scoreText = (score: DayScore | undefined, rested: boolean) =>
  [
    score?.total && `${score.done} of ${score.total} goals met`,
    score?.trained && "trained",
    score?.counts && "counts for the streak",
    rested && "a rest day kept the streak",
  ]
    .filter(Boolean)
    .join(", ") || "nothing logged";

/**
 * The days up to a year back, a column a week from Monday, each as full as its
 * goals were met, scrolled to the latest. From the first one logged, or as many
 * as there is room for. Hover, a tap or the arrow keys say a day's in the line
 * under it; the table has them all.
 */
export function DayCalendar({
  scores,
  rested,
  first,
  end,
  today,
}: {
  scores: ReadonlyMap<string, DayScore>;
  /** The days a rest day was used for. */
  rested: ReadonlySet<string>;
  /** The first day with anything logged. */
  first: string;
  /** The last day to show: its week is the last column. */
  end: string;
  today: string;
}) {
  const [box, width, rem] = useWidth();
  const scroller = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState<string | null>(null);
  // Room for the days' and the months' names.
  const left = 6 + 12 * rem;
  const top = 6 + 12 * rem;
  const step = size + gap;
  const room = Math.floor((width - left) / step);
  const weeks = useMemo(() => {
    const year = calendarWeeks(end);
    const since = year.findLastIndex((monday) => monday <= first);
    return year.slice(-Math.min(year.length, Math.max(room, year.length - Math.max(0, since))));
  }, [end, first, room]);
  const lastDay = end < datePlus(weeks.at(-1)!, 6) ? end : datePlus(weeks.at(-1)!, 6);
  const drawn = left + weeks.length * step - gap;

  // The latest days first in view, on a screen too narrow for all of them.
  useLayoutEffect(() => {
    if (scroller.current) scroller.current.scrollLeft = scroller.current.scrollWidth;
  }, [end, width, drawn]);

  function dateAt(event: MouseEvent<SVGSVGElement>): string | null {
    const at = event.currentTarget.getBoundingClientRect();
    const week = Math.floor((event.clientX - at.left - left) / step);
    const day = Math.floor((event.clientY - at.top - top) / step);
    if (week < 0 || week >= weeks.length || day < 0 || day > 6) return null;
    const date = datePlus(weeks[week], day);
    return date <= lastDay ? date : null;
  }

  function onKeyDown(event: KeyboardEvent) {
    const from = active ?? lastDay;
    const by = { ArrowLeft: -7, ArrowRight: 7, ArrowUp: -1, ArrowDown: 1 }[event.key];
    const next =
      by !== undefined ? datePlus(from, by) : event.key === "Home" ? weeks[0] : event.key === "End" ? lastDay : null;
    if (next === null) return;
    event.preventDefault();
    if (next < weeks[0] || next > lastDay) return;
    setActive(next);
    const week = weeks.findLastIndex((monday) => monday <= next);
    const view = scroller.current;
    if (view) view.scrollLeft = Math.max(0, left + week * step - view.clientWidth / 2);
  }

  const months = useMemo(
    () =>
      weeks
        .map((monday, i) => ({ i, month: datePlus(monday, 6).slice(0, 7), date: datePlus(monday, 6) }))
        .filter(({ month }, i, all) => i > 0 && all[i - 1].month !== month)
        // The last week's own name wouldn't fit.
        .filter(({ i }) => i < weeks.length - 1),
    [weeks],
  );

  /** A day's cell; null for one not in it. */
  function place(date: string): { x: number; y: number } | null {
    if (date < weeks[0] || date > lastDay) return null;
    const week = weeks.findLastIndex((monday) => monday <= date);
    const day = daysUntil(date, weeks[week]);
    return { x: left + week * step, y: top + day * step };
  }

  // Every day's box, then those of each level: a path each, as hundreds of squares would be slow to draw.
  const cells = useMemo(() => {
    const paths: string[][] = [[], [], [], []];
    weeks.forEach((monday, week) => {
      for (let day = 0; day < 7; day++) {
        const date = datePlus(monday, day);
        if (date > lastDay) break;
        const [x, y] = [left + week * step, top + day * step];
        // A rest day has its moon alone, whatever else was done.
        const level = rested.has(date) ? 0 : scoreLevel(scores.get(date));
        const by = size * inset[level];
        paths[0].push(square(x, y, size, 4));
        if (level) paths[level].push(square(x + by, y + by, size - 2 * by, level === 1 ? 2 : 4));
      }
    });
    return paths.map((path) => path.join(""));
  }, [weeks, lastDay, scores, rested, left, top, step]);
  const rests = [...rested].filter((date) => date >= weeks[0] && date <= lastDay);
  const saidOf = (date: string) => scoreText(scores.get(date), rested.has(date));

  return (
    <div className={styles.calendar}>
      <div ref={box}>
        <div
          ref={scroller}
          className={styles.calendarScroll}
          role="group"
          aria-label="Days that counted, a year of them: the arrow keys go from day to day"
          tabIndex={0}
          onKeyDown={onKeyDown}
          onFocus={(event) => event.target.matches(":focus-visible") && setActive((current) => current ?? lastDay)}
          onBlur={() => setActive(null)}
        >
          {width > 0 && (
            <svg
              width={drawn}
              height={top + 7 * step}
              aria-hidden="true"
              onMouseMove={(event) => setActive(dateAt(event))}
              onMouseLeave={() => setActive(null)}
              onClick={(event) => setActive(dateAt(event))}
            >
              {["M", "", "W", "", "F", "", "S"].map((name, i) => (
                <text key={i} className={styles.calendarText} x={0} y={top + i * step + size / 2} dy="0.35em">
                  {name}
                </text>
              ))}
              {months.map(({ i, month, date }) => (
                <text key={month} className={styles.calendarText} x={left + i * step} y={10 * rem}>
                  {dateLabel(date, { month: "short" })}
                </text>
              ))}
              {cells.map((d, level) => (
                <path key={level} className={level ? styles.day : styles.dayBox} data-level={level} d={d} />
              ))}
              {rests.map((date) => {
                const { x, y } = place(date)!;
                return (
                  <path
                    key={date}
                    className={styles.dayRest}
                    transform={`translate(${x + 1.5} ${y + 1.5}) scale(${(size - 3) / 24})`}
                    d={moon}
                  />
                );
              })}
              {[today, active].map((date, i) => {
                const at = date && place(date);
                return at ? (
                  <path
                    key={i ? "active" : "today"}
                    className={i ? styles.dayActive : styles.dayToday}
                    d={square(at.x, at.y, size, 4)}
                  />
                ) : null;
              })}
            </svg>
          )}
        </div>
      </div>
      <p className={styles.calendarFoot}>
        {active ? (
          <>
            <strong>{shortDate(active, today)}</strong>: {saidOf(active)}
          </>
        ) : (
          "A day counts with half its goals met, a workout or a run."
        )}
      </p>
      <span className={ui.srOnly} aria-live="polite">
        {active && `${shortDate(active, today)}: ${saidOf(active)}`}
      </span>
      <div className={styles.calendarMore}>
        <TableView
          header="Goals met"
          rows={[...new Set([...scores.keys(), ...rests])]
            .filter((date) => date >= weeks[0] && date <= lastDay)
            .sort()
            .map((date) => {
              const score = scores.get(date);
              const said = [
                score?.total && `${score.done} of ${score.total}`,
                score?.trained && "trained",
                score?.counts && "counts",
                rested.has(date) && "rest day",
              ];
              return { date, value: said.filter(Boolean).join(", ") || "–" };
            })}
        />
        <p className={styles.levels} aria-hidden="true">
          {rests.length > 0 && (
            <span className={styles.restKey}>
              <MoonIcon /> Rest day
            </span>
          )}
          None
          {[0, 1, 2, 3].map((level) => (
            <span key={level} className={styles.level} data-level={level} />
          ))}
          All
        </p>
      </div>
    </div>
  );
}
