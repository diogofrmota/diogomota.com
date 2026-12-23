"use client";
import { useState } from "react";
import { ChevronDownIcon } from "@/components/common/icons";
import ui from "@/components/common/ui.module.css";
import { dateLabel, datePlus, type EventRepeat } from "@/lib/calendar";
import { firstOn, repeatOn, repeatText } from "@/lib/event-repeats";
import { DateField } from "./DateField";
import styles from "./EventDialog.module.css";

/** A select with its own arrow, clear of the field's right edge. */
export function Select({ children, ...props }: React.ComponentProps<"select">) {
  return (
    <span className={styles.select}>
      <select {...props}>{children}</select>
      <ChevronDownIcon />
    </span>
  );
}

const rule = (every: number, unit: EventRepeat["unit"], weekdays: number[] = []): EventRepeat => ({
  every,
  unit,
  weekdays,
  monthDay: null,
  until: null,
});
// The ones a tap away, in the order offered; any other is Custom.
const options: { id: string; label: string; rule: EventRepeat }[] = [
  { id: "day", label: "Every day", rule: rule(1, "day") },
  { id: "weekdays", label: "Every weekday", rule: rule(1, "week", [1, 2, 3, 4, 5]) },
  { id: "week", label: "Every week", rule: rule(1, "week") },
  { id: "fortnight", label: "Every 2 weeks", rule: rule(2, "week") },
  { id: "month", label: "Every month", rule: rule(1, "month") },
  { id: "year", label: "Every year", rule: rule(1, "year") },
];
const custom = "custom";
const everyMax = 99;
const units: EventRepeat["unit"][] = ["day", "week", "month", "year"];
const fromMonday = [1, 2, 3, 4, 5, 6, 0];
// 1 November 2026 is a Sunday.
const weekdayName = (day: number) => dateLabel(datePlus("2026-11-01", day), { weekday: "long" });

function optionOf(value: EventRepeat | null, date: string): string {
  if (!value) return "";
  const said = (each: EventRepeat) => {
    const { every, unit, weekdays } = repeatOn(each, date);
    return [every, unit, ...weekdays].join();
  };
  return options.find((option) => said(option.rule) === said(value))?.id ?? custom;
}

/**
 * How an event repeats, `date` being one of its days: one of a few, or Custom,
 * every how many days, weeks (on which days), months or years; for ever, or until
 * a date. What it comes to is said under it.
 */
export function EventRepeatField({
  value,
  date,
  first,
  onChange,
}: {
  value: EventRepeat | null;
  date: string;
  /** `date` is its first: when that isn't a day the rule has, it says which is. */
  first: boolean;
  onChange: (value: EventRepeat | null) => void;
}) {
  // Custom stays open while what it says is one of the others too.
  const [customised, setCustomised] = useState(false);
  // While the number is being typed it can be empty.
  const [typed, setTyped] = useState<string | null>(null);
  const now = value && repeatOn(value, date);
  const option = customised && now ? custom : optionOf(value, date);
  const change = (next: Partial<EventRepeat>) => now && onChange(repeatOn({ ...now, ...next }, date));
  const starts = now && first ? firstOn(now, date) : date;
  return (
    <>
      <label>
        Repeat?
        <Select
          value={option}
          onChange={(e) => {
            const picked = options.find(({ id }) => id === e.target.value);
            setCustomised(e.target.value === custom);
            setTyped(null);
            if (picked) onChange(repeatOn({ ...picked.rule, until: now?.until ?? null }, date));
            else onChange(e.target.value === custom ? (now ?? repeatOn(rule(1, "week"), date)) : null);
          }}
        >
          <option value="">Never</option>
          {options.map(({ id, label }) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
          <option value={custom}>Custom…</option>
        </Select>
      </label>
      {now && option === custom && (
        <div className={styles.customRepeat} role="group" aria-label="Custom repeat">
          <div className={styles.everySo}>
            <span aria-hidden="true">Every</span>
            <input
              type="number"
              inputMode="numeric"
              aria-label="Every how many"
              required
              min={1}
              max={everyMax}
              value={typed ?? now.every}
              onChange={(e) => {
                setTyped(e.target.value);
                const every = e.target.valueAsNumber;
                if (Number.isInteger(every) && every >= 1 && every <= everyMax) change({ every });
              }}
            />
            <Select
              aria-label="Days, weeks, months or years"
              value={now.unit}
              onChange={(e) => change({ unit: e.target.value as EventRepeat["unit"], weekdays: [] })}
            >
              {units.map((unit) => (
                <option key={unit} value={unit}>
                  {unit}s
                </option>
              ))}
            </Select>
          </div>
          {now.unit === "week" && (
            <div className={styles.weekdays} role="group" aria-label="On which days">
              {fromMonday.map((day) => (
                <button
                  key={day}
                  type="button"
                  aria-label={weekdayName(day)}
                  aria-pressed={now.weekdays.includes(day)}
                  onClick={() =>
                    change({ weekdays: fromMonday.filter((each) => (each === day) !== now.weekdays.includes(each)) })
                  }
                >
                  {weekdayName(day).slice(0, 2)}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      {now && (
        <>
          <label>
            Until
            <Select
              value={now.until ? "date" : ""}
              onChange={(e) =>
                change({ until: e.target.value ? datePlus(date, now.unit === "year" ? 3653 : 91) : null })
              }
            >
              <option value="">For ever</option>
              <option value="date">A date</option>
            </Select>
          </label>
          {now.until && <DateField label="Last date" value={now.until} onChange={(until) => change({ until })} />}
          <p className={ui.muted} aria-live="polite">
            {repeatText(now, date)}.
            {starts !== date &&
              ` The first is on ${dateLabel(starts, { weekday: "long", day: "numeric", month: "long" })}.`}
          </p>
        </>
      )}
    </>
  );
}
