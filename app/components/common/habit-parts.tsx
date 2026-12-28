"use client";
import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { CheckIcon, FlameIcon, MoonIcon } from "@/components/common/icons";
import { dateLabel } from "@/lib/calendar";
import type { StreakDay } from "@/lib/day-streak";
import styles from "./Habits.module.css";

// What the streaks, the goals, the badges and the recaps are drawn with, in Trackers
// (components/trackers) and in Planner (components/planner/HabitStrip.tsx, StreakSheet.tsx).

/** How far along something is, 0 to 1: a ring that fills from the top, with a tick in it once full (not with `plain`: around something else). Decorative: its numbers are beside it. */
export function Ring({ share, plain = false }: { share: number; plain?: boolean }) {
  return (
    <span className={styles.ring} data-full={share >= 1 || undefined} aria-hidden="true">
      <svg viewBox="0 0 32 32">
        <circle cx="16" cy="16" r="13" />
        {share > 0 && (
          <circle
            cx="16"
            cy="16"
            r="13"
            pathLength="1"
            className={styles.ringFill}
            strokeDasharray={`${Math.min(1, share)} 2`}
          />
        )}
      </svg>
      {share >= 1 && !plain && <CheckIcon />}
    </span>
  );
}

/** The same as a line, where several are under each other. */
export function Meter({ share }: { share: number }) {
  return (
    <span className={styles.meter} data-full={share >= 1 || undefined} aria-hidden="true">
      <span style={{ "--share": Math.min(1, share) } as React.CSSProperties} />
    </span>
  );
}

const weekdayLetters = ["M", "T", "W", "T", "F", "S", "S"];
const longDay = (date: string) => dateLabel(date, { weekday: "long", day: "numeric", month: "long" });

/**
 * Some weeks, a row each from Monday (null: a day that isn't in what is shown): a flame on
 * each day that counts and a moon on a day off. A day that counts can be pressed, and what
 * was done on it is said under them: the last one's to begin with.
 */
export function DayGrid({
  label,
  counts,
  shown,
  textOf,
  today,
}: {
  /** What days they are: "The last 4 weeks". */
  label: string;
  /** What a day that counts has, after how many there are: "with something watched or read". */
  counts: string;
  shown: readonly (StreakDay | null)[];
  /** What was done on a day that counts: "2 episodes, 1 movie". */
  textOf: (date: string) => string;
  today: string;
}) {
  const id = useId();
  const grid = useRef<HTMLDivElement>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const done = shown.flatMap((day) => (day?.state === "done" ? [day.date] : []));
  const on = picked && done.includes(picked) ? picked : (done.at(-1) ?? null);
  // The arrows go from one to the next: Tab goes past all of them.
  function move(event: KeyboardEvent) {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
    const next = step && on ? done[done.indexOf(on) + step] : undefined;
    if (!next) return;
    event.preventDefault();
    setPicked(next);
    grid.current?.querySelector<HTMLElement>(`[data-date="${next}"]`)?.focus();
  }
  return (
    <div className={styles.calendar}>
      <div
        ref={grid}
        className={styles.days}
        role="group"
        aria-label={`${label}: ${done.length} ${done.length === 1 ? "day" : "days"} ${counts}`}
      >
        {weekdayLetters.map((letter, i) => (
          <span key={i} className={styles.weekday} aria-hidden="true">
            {letter}
          </span>
        ))}
        {shown.map((day, i) =>
          day?.state === "done" ? (
            <button
              key={i}
              type="button"
              className={styles.day}
              data-date={day.date}
              data-state="done"
              data-today={day.date === today || undefined}
              aria-label={longDay(day.date)}
              aria-pressed={day.date === on}
              aria-describedby={day.date === on ? id : undefined}
              tabIndex={day.date === on ? 0 : -1}
              onClick={() => setPicked(day.date)}
              onKeyDown={move}
            >
              <FlameIcon />
            </button>
          ) : (
            <span
              key={i}
              className={day ? styles.day : undefined}
              data-state={day?.state}
              data-today={day?.date === today || undefined}
              aria-hidden="true"
            >
              {day?.state === "off" && <MoonIcon />}
            </span>
          ),
        )}
      </div>
      {on && (
        <p id={id} className={styles.dayText} aria-live="polite">
          <strong>{on === today ? "Today" : longDay(on)}</strong>
          <span>{textOf(on)}</span>
        </p>
      )}
    </div>
  );
}

/** One of the things that make it up: a picture of it, its name, how much of it, and what it does. */
export function Fact({
  figure,
  title,
  value,
  children,
}: {
  figure: ReactNode;
  title: string;
  value: string;
  children: ReactNode;
}) {
  return (
    <section className={styles.fact}>
      <span className={styles.figure} aria-hidden="true">
        {figure}
      </span>
      <div className={styles.factText}>
        <div className={styles.factHead}>
          <h3>{title}</h3>
          <span>{value}</span>
        </div>
        {children}
      </div>
    </section>
  );
}
