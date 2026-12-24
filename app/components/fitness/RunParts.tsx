"use client";
import { useId, type ReactNode } from "react";
import { CheckIcon, MedalIcon, TrophyIcon, UsersIcon } from "@/components/common/icons";
import { SegmentThumb } from "@/components/common/motion";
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
import styles from "./Fitness.module.css";
import own from "./Running.module.css";

// What a run's form, a race's form and the Running side share: the fields for a
// distance, a time and a pace, the choice of what a run was, and a race's marks.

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
  children,
}: {
  legend: string;
  value: TypedTime;
  onChange: (value: TypedTime) => void;
  invalid?: Invalid;
  /** What is wrong with it. */
  children?: ReactNode;
}) {
  const field = (part: TimePart, label: string, unit: string) => (
    <label className={styles.timePart}>
      <input
        aria-label={label}
        value={value[part]}
        inputMode="numeric"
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
    <fieldset className={styles.fieldset}>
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
  value,
  onChange,
  invalid,
  children,
}: {
  value: string;
  onChange: (value: string) => void;
  invalid?: Invalid;
  children?: ReactNode;
}) {
  return (
    <label className={styles.field}>
      Goal pace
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

/** One of a few, side by side, the one picked raised. */
export function Segments<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly { id: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  const layoutId = `segments:${useId()}`;
  return (
    <div className={own.segments} role="group" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.id}
          type="button"
          aria-pressed={option.id === value}
          onClick={() => option.id !== value && onChange(option.id)}
        >
          {option.label}
          {option.id === value && <SegmentThumb layoutId={layoutId} className={own.thumb} />}
        </button>
      ))}
    </div>
  );
}

// --- A race's marks -------------------------------------------------------------------

/** Official or Casual: its word and icon, not only its look. */
export function KindBadge({ kind }: { kind: Race["kind"] }) {
  return (
    <span className={own.badge} data-kind={kind}>
      {kind === "official" ? <MedalIcon /> : <UsersIcon />}
      {kind === "official" ? "Official" : "Casual"}
    </span>
  );
}

export function BestBadge() {
  return (
    <span className={own.badge} data-kind="best">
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

/** The ids of the runs that are the fastest at their distance, training included (the first, at the same pace). */
export function bestRuns(runs: readonly Run[]): ReadonlySet<string> {
  const best = new Map<string, Run>();
  // Newest first, as runs are: from the end, the first to run a pace keeps it.
  for (const run of [...runs].reverse()) {
    const name = distanceName(run.distanceM);
    const fastest = best.get(name);
    if (!fastest || paceOf(run) < paceOf(fastest)) best.set(name, run);
  }
  return new Set([...best.values()].map((run) => run.id));
}

/** "1:40 off your goal", "0:30 inside your goal": a time worked out, against the one aimed for. */
export const forecastText = (forecastS: number, goalS: number) =>
  forecastS === goalS
    ? "Right on your goal"
    : `${formatDuration(Math.abs(forecastS - goalS))} ${forecastS < goalS ? "inside" : "off"} your goal`;
