"use client";
import { useState, type KeyboardEvent } from "react";

/** Where a key goes from a day of a grid with a week to a row, by its place in it; null: it isn't one of the grid's. */
export function dayAfterKey(key: string, at: number, count: number): number | null {
  const column = at % 7;
  const steps: Record<string, number> = {
    ArrowLeft: -1,
    ArrowRight: 1,
    ArrowUp: -7,
    ArrowDown: 7,
    Home: -column,
    End: 6 - column,
  };
  if (!Object.hasOwn(steps, key)) return null;
  const next = at + steps[key];
  return next >= 0 && next < count ? next : at;
}

/**
 * A month's days as one stop for Tab (the ARIA grid pattern): the arrow keys go
 * from day to day, Home and End to the ends of the week. `preferred` is the day
 * Tab comes in on until one has had the focus. `grid` goes on the element with
 * role="grid", and `day` on each day's button.
 */
export function useDayGrid(days: readonly string[], preferred: string) {
  const [last, setLast] = useState<string | null>(null);
  const stop = last && days.includes(last) ? last : days.includes(preferred) ? preferred : days[0];
  return {
    grid: {
      role: "grid",
      onKeyDown(event: KeyboardEvent<HTMLElement>) {
        // From a day only: an event among them has keys of its own.
        const from = (event.target as HTMLElement).dataset.day;
        if (!from || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
        const next = dayAfterKey(event.key, days.indexOf(from), days.length);
        if (next === null) return;
        event.preventDefault();
        event.currentTarget.querySelector<HTMLElement>(`button[data-day="${days[next]}"]`)?.focus();
      },
    },
    day: (day: string) => ({
      "data-day": day,
      tabIndex: day === stop ? 0 : -1,
      onFocus: () => setLast(day),
    }),
  } as const;
}
