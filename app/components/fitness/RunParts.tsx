"use client";
import { useSyncExternalStore, type ReactNode } from "react";
import { CheckIcon, TrophyIcon } from "@/components/common/icons";
import { raceDistances } from "@/lib/fitness-goals";
import {
  durationOf,
  durationParts,
  fitnessLimits,
  formatDuration,
  formatKm,
  paceOf,
  parseDecimal,
  parsePace,
  type Race,
  type Run,
} from "@/lib/fitness-types";
import { selectOnFocus } from "./parts";
import ui from "@/components/common/ui.module.css";
import styles from "./Fitness.module.css";
import own from "./Running.module.css";

// What a run's form, a race's form and the Running side share: the fields for a
// distance, a time and a pace, a race's marks, and the run just saved.

// --- Reading what is typed --------------------------------------------------------

/** A distance as typed, in metres (21.097 is a half marathon, to the metre); null when it isn't one from 0.01 to 500 km. */
export function readDistance(text: string): number | null {
  const km = parseDecimal(text);
  if (km === null) return null;
  const metres = Math.round(km * 1000);
  return metres >= fitnessLimits.distanceMinM && metres <= fitnessLimits.distanceMaxM ? metres : null;
}

/** A pace as it is typed: digits alone get their colon ("530" is 5:30), as a phone's number keys have none. */
function maskPace(text: string): string {
  const digits = text.replace(/\D/g, "").slice(0, 4);
  return digits.length > 2 ? `${digits.slice(0, -2)}:${digits.slice(-2)}` : digits;
}

/** A pace typed, in seconds a km: whole minutes are enough ("6" is 6:00). */
export const readPace = (text: string) => parsePace(/^\d{1,2}$/.test(text) ? `${text}:00` : text);

/** A pace as its field holds it: "5:30". */
export const paceText = (secondsPerKm: number | null) => (secondsPerKm === null ? "" : formatDuration(secondsPerKm));

const timeParts = ["hours", "minutes", "seconds"] as const;
type TimePart = (typeof timeParts)[number];

/** A time being typed: its three fields, and which were typed in since they were filled in. */
export type TypedTime = Record<TimePart, string> & { typed: readonly TimePart[] };

export const typedTime = (seconds: number | null): TypedTime => ({
  ...(seconds === null ? { hours: "", minutes: "", seconds: "" } : durationParts(seconds)),
  typed: [],
});

/** Whether a value is a TypedTime: a form's draft, read back from the browser. */
export function isTypedTime(value: unknown): value is TypedTime {
  const time = value as TypedTime | null;
  return (
    typeof time === "object" &&
    time !== null &&
    timeParts.every((part) => typeof time[part] === "string") &&
    Array.isArray(time.typed)
  );
}

export const isBlankTime = (time: TypedTime) => timeParts.every((part) => !time[part].trim());

/** The seconds typed; a whole time typed in one field ("75:30") takes the place of what the form had in the others. */
export function readTime(time: TypedTime): number | null {
  const whole = timeParts.find((part) => time[part].includes(":"));
  const [h, m, s] = timeParts.map((part) => (!whole || part === whole || time.typed.includes(part) ? time[part] : ""));
  return durationOf(h, m, s);
}

// --- Fields -------------------------------------------------------------------------

type Invalid = { "aria-invalid"?: true; "aria-describedby"?: string };

/** Hours, minutes and seconds, with their legend. */
export function TimeFields({
  legend,
  value,
  onChange,
  invalid,
  large = false,
  children,
}: {
  legend: string;
  value: TypedTime;
  onChange: (value: TypedTime) => void;
  invalid?: Invalid;
  /** What the form is mostly for: in bigger numbers. */
  large?: boolean;
  /** What is wrong with it. */
  children?: ReactNode;
}) {
  const field = (part: TimePart, label: string, unit: string) => (
    <label className={styles.timePart}>
      <input
        aria-label={label}
        value={value[part]}
        inputMode="numeric"
        enterKeyHint={large && part !== "seconds" ? "next" : undefined}
        // Room for a whole time in one field: "75:30", "1:15:30".
        maxLength={8}
        autoComplete="off"
        placeholder="0"
        onFocus={selectOnFocus}
        {...invalid}
        onChange={(e) =>
          onChange({
            ...value,
            [part]: e.target.value.replace(/[^\d:]/g, ""),
            typed: value.typed.includes(part) ? value.typed : [...value.typed, part],
          })
        }
        // Written whole in one field, it goes to the three it is for.
        onBlur={() => {
          const seconds = readTime(value);
          if (value[part].includes(":") && seconds !== null) onChange(typedTime(seconds));
        }}
      />
      <span aria-hidden="true">{unit}</span>
    </label>
  );
  return (
    <fieldset className={`${styles.fieldset} ${own.time} ${large ? own.large : ""}`}>
      <legend>{legend}</legend>
      <span className={styles.timeParts}>
        {field("hours", "Hours", "h")}
        {field("minutes", "Minutes", "min")}
        {field("seconds", "Seconds", "s")}
      </span>
      {children}
    </fieldset>
  );
}

/** The pace aimed for, in minutes a km. */
export function PaceField({
  label = "Goal pace",
  value,
  onChange,
  invalid,
  children,
}: {
  label?: string;
  value: string;
  onChange: (value: string) => void;
  invalid?: Invalid;
  children?: ReactNode;
}) {
  return (
    <label className={styles.field}>
      {label}
      <span className={`${styles.entryField} ${own.paceField}`}>
        <input
          aria-label="Goal pace per km"
          value={value}
          inputMode="numeric"
          autoComplete="off"
          placeholder="5:30"
          onFocus={selectOnFocus}
          {...invalid}
          onChange={(e) => onChange(maskPace(e.target.value))}
          onBlur={() => {
            const pace = readPace(value);
            if (pace !== null && paceText(pace) !== value) onChange(paceText(pace));
          }}
        />
        <span className={styles.entryUnit} aria-hidden="true">
          /km
        </span>
      </span>
      {children}
    </label>
  );
}

/** The usual race distances, to pick one rather than type it. */
export function DistanceChips({ metres, onPick }: { metres: number | null; onPick: (km: string) => void }) {
  return (
    <div className={own.quick} role="group" aria-label="Usual distances">
      {raceDistances.map(({ label, distanceM }) => (
        <button
          key={label}
          type="button"
          aria-pressed={metres === distanceM}
          onClick={() => onPick(String(distanceM / 1000))}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

/** A form still loading, about as tall as it will be, so the sheet doesn't jump when it comes. */
export function FormLoading({ label }: { label: string }) {
  return (
    <div className={own.formLoading}>
      <p role="status" className={ui.srOnly}>
        {label}
      </p>
      {Array.from({ length: 6 }, (_, i) => (
        <span key={i} className={styles.skeleton} aria-hidden="true" />
      ))}
    </div>
  );
}

// --- A race's marks -------------------------------------------------------------------

export const raceKinds: Record<Race["kind"], string> = { official: "Official", casual: "Casual" };

export function BestBadge() {
  return (
    <span className={own.badge}>
      <TrophyIcon />
      Personal best
    </span>
  );
}

/** The goal's pace was met: a tick and its words. */
export function GoalMet({ children }: { children: ReactNode }) {
  return (
    <span className={own.met}>
      <CheckIcon />
      {children}
    </span>
  );
}

/** "10K", "Half", or "8.2 km": within 1% of a usual distance, a run was of that distance. */
export function distanceName(metres: number): string {
  const usual = raceDistances.find(({ distanceM }) => Math.abs(metres - distanceM) <= distanceM * 0.01);
  return usual?.label ?? formatKm(Math.round(metres / 100) * 100);
}

/**
 * The ids of the runs that are the fastest at their distance, training included
 * (the first, at the same pace). Only of a distance run more than once: with
 * nothing to beat, every odd distance would be a best.
 */
export function bestRuns(runs: readonly Run[]): ReadonlySet<string> {
  const best = new Map<string, { run: Run; count: number }>();
  // Newest first, as runs are: from the end, the first to run a pace keeps it.
  for (const run of [...runs].reverse()) {
    const name = distanceName(run.distanceM);
    const so = best.get(name);
    best.set(name, {
      run: !so || paceOf(run) < paceOf(so.run) ? run : so.run,
      count: (so?.count ?? 0) + 1,
    });
  }
  return new Set([...best.values()].filter(({ count }) => count > 1).map(({ run }) => run.id));
}

/** "1:40 off your goal", "0:30 inside your goal": a time worked out, against the one aimed for. */
export const forecastText = (forecastS: number, goalS: number) =>
  forecastS === goalS
    ? "Right on your goal"
    : `${formatDuration(Math.abs(forecastS - goalS))} ${forecastS < goalS ? "inside" : "off"} your goal`;

// --- The run just saved ----------------------------------------------------------------

/** Its id, from the form's Save until Running is left or it is dismissed there. */
let saved: string | null = null;
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (!listeners.size) saved = null;
  };
}

/** Says a run was just logged, for Running to show what it came to. Nothing where Running isn't what is under the form. */
export function setSavedRun(id: string | null) {
  if (!listeners.size) return;
  saved = id;
  for (const listener of listeners) listener();
}

export const useSavedRun = () =>
  useSyncExternalStore(
    subscribe,
    () => saved,
    () => null,
  );
