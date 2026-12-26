"use client";
import { useState, type ComponentProps } from "react";
import { ChevronDownIcon } from "@/components/common/icons";
import {
  everyMax,
  repeats,
  repeatText,
  weekdayName,
  weekFromMonday,
  workdays,
  type Repeat,
  type RepeatRule,
} from "@/lib/task-types";
import styles from "./RepeatField.module.css";

/** How a task repeats: one of the four, or more than one of them says (lib/task-types.ts). */
export type RepeatValue = { repeat: Repeat | null; repeatRule: RepeatRule | null };

const fortnight: RepeatRule = { every: 2, weekdays: [] };
const onWorkdays: RepeatRule = { every: 1, weekdays: workdays };
// The ones a tap away, in the order offered; any other is Custom.
const options: { id: string; value: RepeatValue }[] = [
  { id: "", value: { repeat: null, repeatRule: null } },
  { id: "daily", value: { repeat: "daily", repeatRule: null } },
  { id: "weekdays", value: { repeat: "weekly", repeatRule: onWorkdays } },
  { id: "weekly", value: { repeat: "weekly", repeatRule: null } },
  { id: "fortnightly", value: { repeat: "weekly", repeatRule: fortnight } },
  { id: "monthly", value: { repeat: "monthly", repeatRule: null } },
  { id: "yearly", value: { repeat: "yearly", repeatRule: null } },
];
const custom = "custom";
const optionOf = ({ repeat, repeatRule }: RepeatValue) =>
  options.find(
    ({ value }) => value.repeat === repeat && JSON.stringify(value.repeatRule) === JSON.stringify(repeatRule ?? null),
  )?.id ?? custom;
const unitNames: Record<Repeat, string> = { daily: "days", weekly: "weeks", monthly: "months", yearly: "years" };

/** A choice of a few, as wide as its words, its arrow after them. */
export function Select({ className = "", ...props }: ComponentProps<"select">) {
  return (
    <span className={`${styles.select} ${className}`}>
      <select {...props} />
      <ChevronDownIcon />
    </span>
  );
}

/**
 * Repeat?: how often a task comes back. Custom asks every how many days, weeks,
 * months or years, and for weeks on which days.
 */
export function RepeatField({ value, onChange }: { value: RepeatValue; onChange: (value: RepeatValue) => void }) {
  // Custom stays open while what it says is one of the others too.
  const [customised, setCustomised] = useState(false);
  const option = customised ? custom : optionOf(value);
  const repeat = value.repeat ?? "weekly";
  const { every, weekdays } = value.repeatRule ?? { every: 1, weekdays: [] };
  // While the number is being typed it can be empty.
  const [typed, setTyped] = useState<string | null>(null);
  const change = (next: { repeat?: Repeat; every?: number; weekdays?: number[] }) => {
    const to = next.repeat ?? repeat;
    const rule = { every: next.every ?? every, weekdays: to === "weekly" ? (next.weekdays ?? weekdays) : [] };
    onChange({ repeat: to, repeatRule: rule.every > 1 || rule.weekdays.length ? rule : null });
  };
  return (
    <>
      <Select
        aria-label="Repeat?"
        value={option}
        onChange={(e) => {
          const picked = options.find(({ id }) => id === e.target.value);
          setCustomised(!picked);
          setTyped(null);
          if (picked) onChange(picked.value);
          else change({});
        }}
      >
        {options.map(({ id, value: { repeat, repeatRule } }) => (
          <option key={id} value={id}>
            {repeat ? repeatText(repeat, repeatRule) : "Doesn’t repeat"}
          </option>
        ))}
        <option value={custom}>Custom…</option>
      </Select>
      {option === custom && (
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
              value={typed ?? every}
              onChange={(e) => {
                setTyped(e.target.value);
                const count = e.target.valueAsNumber;
                if (Number.isInteger(count) && count >= 1 && count <= everyMax) change({ every: count });
              }}
            />
            <Select
              aria-label="Days, weeks, months or years"
              value={repeat}
              onChange={(e) => change({ repeat: e.target.value as Repeat })}
            >
              {repeats.map((unit) => (
                <option key={unit} value={unit}>
                  {unitNames[unit]}
                </option>
              ))}
            </Select>
          </div>
          {repeat === "weekly" && (
            <div className={styles.weekdays} role="group" aria-label="On which days">
              {weekFromMonday.map((day) => (
                <button
                  key={day}
                  type="button"
                  aria-label={weekdayName(day)}
                  aria-pressed={weekdays.includes(day)}
                  onClick={() =>
                    change({
                      weekdays: weekFromMonday.filter((each) => (each === day) !== weekdays.includes(each)),
                    })
                  }
                >
                  {weekdayName(day).slice(0, 2)}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </>
  );
}
