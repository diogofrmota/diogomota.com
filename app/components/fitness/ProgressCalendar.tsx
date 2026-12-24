"use client";
import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from "react";
import ui from "@/components/common/ui.module.css";
import { dateLabel, datePlus } from "@/lib/calendar";
import type { DayScore } from "@/lib/fitness-goals";
import { calendarWeeks, scoreLevel } from "@/lib/fitness-stats";
import { shortDate } from "@/lib/fitness-types";
import { TableView, useWidth } from "./Charts";
import styles from "./Progress.module.css";

const gap = 3;
const smallest = 14;
const top = 18;
const left = 18;

const levelLabels = ["Nothing met", "A start", "Counts", "Every goal"];

/** "2 of 4 goals met, counts for the streak". */
const scoreText = (score: DayScore | undefined) =>
  !score || !score.total
    ? "nothing logged"
    : `${score.done} of ${score.total} goals met${score.counts ? ", counts for the streak" : ""}`;

/**
 * A year of days, a column a week from Monday, each as full as its goals were
 * met: as wide as there is room for, or scrolled to its end on a phone. Hover, a
 * tap or the arrow keys say a day's in the line under it; the table has them all.
 */
export function DayCalendar({
  scores,
  end,
  today,
}: {
  scores: ReadonlyMap<string, DayScore>;
  /** The last day to show: its week is the last column. */
  end: string;
  today: string;
}) {
  const [box, width] = useWidth();
  const scroller = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState<string | null>(null);
  const weeks = calendarWeeks(end);
  const size = Math.max(smallest, Math.min(22, Math.floor((width - left) / weeks.length) - gap));
  const step = size + gap;
  const lastDay = end < datePlus(weeks.at(-1)!, 6) ? end : datePlus(weeks.at(-1)!, 6);
  const drawn = left + weeks.length * step - gap;

  // The latest days first in view, on a screen too narrow for all of them.
  useEffect(() => {
    if (scroller.current) scroller.current.scrollLeft = scroller.current.scrollWidth;
  }, [end, width]);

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

  const months = weeks
    .map((monday, i) => ({ i, month: datePlus(monday, 6).slice(0, 7), date: datePlus(monday, 6) }))
    .filter(({ month }, i, all) => i > 0 && all[i - 1].month !== month)
    // The last week's own name wouldn't fit.
    .filter(({ i }) => i < weeks.length - 1);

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
                <text key={month} className={styles.calendarText} x={left + i * step} y={10}>
                  {dateLabel(date, { month: "short" })}
                </text>
              ))}
              {weeks.map((monday, week) =>
                Array.from({ length: 7 }, (_, day) => {
                  const date = datePlus(monday, day);
                  return date > lastDay ? null : (
                    <rect
                      key={date}
                      className={styles.day}
                      data-level={scoreLevel(scores.get(date))}
                      data-active={active === date || undefined}
                      data-today={date === today || undefined}
                      x={left + week * step}
                      y={top + day * step}
                      width={size}
                      height={size}
                      rx={4}
                    />
                  );
                }),
              )}
            </svg>
          )}
        </div>
      </div>
      <div className={styles.calendarFoot}>
        <p>
          {active ? (
            <>
              <strong>{shortDate(active, today)}</strong>: {scoreText(scores.get(active))}
            </>
          ) : (
            "A day counts when at least half its goals are met."
          )}
        </p>
        <span className={ui.srOnly} aria-live="polite">
          {active && `${shortDate(active, today)}: ${scoreText(scores.get(active))}`}
        </span>
        <ul className={styles.levels}>
          {levelLabels.map((label, level) => (
            <li key={label}>
              <span className={styles.level} data-level={level} aria-hidden="true" />
              {label}
            </li>
          ))}
        </ul>
      </div>
      <TableView
        header="Goals met"
        rows={[...scores]
          .filter(([date]) => date >= weeks[0] && date <= lastDay)
          .map(([date, score]) => ({
            date,
            value: `${score.done} of ${score.total}${score.counts ? ", counts" : ""}`,
          }))}
      />
    </div>
  );
}
