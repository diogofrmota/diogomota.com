"use client";
import Link from "next/link";
import { useId, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/common/ui";
import ui from "@/components/common/ui.module.css";
import { useAppView } from "@/hooks/useAppView";
import { activities, isAdultsYear, maintenanceKcal, weightOn } from "@/lib/fitness-diet";
import {
  activityLevels,
  fitnessLimits,
  formatKcal,
  parseCount,
  parseDecimal,
  shortDate,
  type ActivityLevel,
  type FitnessData,
  type Maintenance,
} from "@/lib/fitness-types";
import { useDay } from "./day";
import { goalStartsAt, readWeight } from "./DayCards";
import { useFitness } from "./fitness-data";
import { FormFooter, selectOnFocus } from "./parts";
import { FormLoading } from "./RunParts";
import { Sheet } from "./Sheet";
import styles from "./Fitness.module.css";
import look from "./Day.module.css";

const limits = fitnessLimits;
const sexLabels: Record<Maintenance["sex"], string> = { female: "Female", male: "Male" };

/** A height as typed, in cm, or in metres ("1.78"); null when it isn't one. */
function readHeight(text: string): number | null {
  const typed = parseDecimal(text);
  if (typed === null) return null;
  const cm = Math.round(typed < 3 ? typed * 100 : typed);
  return cm >= limits.heightMinCm && cm <= limits.heightMaxCm ? cm : null;
}

type Errors = Partial<Record<"sex" | "birthYear" | "height" | "weight" | "activity", string>>;

/** In the calculator's place until health data may be kept: what it asks says something about their health. */
function Ask() {
  const { setHealthConsent } = useFitness();
  return (
    <>
      <p className={styles.sheetLead}>
        The calculator needs your sex, the year you were born, your height, your weight and how active you are. They say
        something about your health, so they are kept only if you allow it, with your body weight and supplements. Only
        you see them, and stopping deletes them. <Link href="/privacy">Privacy</Link>
      </p>
      <div className={ui.actions}>
        <Button
          variant="primary"
          className={styles.go}
          onClick={(event) => {
            const sheet = event.currentTarget.closest("dialog");
            setHealthConsent(true);
            // The calculator takes its place: on to its first question.
            requestAnimationFrame(() => sheet?.querySelector<HTMLElement>("form button")?.focus());
          }}
        >
          Allow
        </Button>
      </div>
    </>
  );
}

function Calculator({ data }: { data: FitnessData }) {
  const { today, setMaintenance, updateDay, updateGoals, undo } = useFitness();
  const { closePanel } = useAppView();
  const { day, isToday } = useDay();
  const id = useId();
  const form = useRef<HTMLFormElement>(null);
  // As it was when the form opened. Not a draft to keep on the device: it is health data.
  const [before] = useState(data.maintenance);
  const [lastKg] = useState(() => weightOn(data.days, day));
  const [sex, setSex] = useState<Maintenance["sex"] | null>(before?.sex ?? null);
  const [year, setYear] = useState(before ? String(before.birthYear) : "");
  const [height, setHeight] = useState(before ? String(before.heightCm) : "");
  const [weight, setWeight] = useState(lastKg === null ? "" : String(lastKg));
  const [activity, setActivity] = useState<ActivityLevel | null>(before?.activity ?? null);
  const [errors, setErrors] = useState<Errors>({});

  const birthYear = parseCount(year);
  const heightCm = readHeight(height);
  const kg = readWeight(weight);
  const filled: Maintenance | null =
    sex && isAdultsYear(birthYear, today) && heightCm !== null && activity
      ? { sex, birthYear, heightCm, activity }
      : null;
  const weighed = kg !== null && kg !== lastKg;

  function save(e: FormEvent) {
    e.preventDefault();
    if (!filled || kg === null) {
      const old = birthYear !== null && birthYear >= limits.birthYearMin && birthYear <= Number(today.slice(0, 4));
      setErrors({
        sex: sex ? undefined : "Choose one: the formula has only these two.",
        birthYear: isAdultsYear(birthYear, today)
          ? undefined
          : old
            ? `The calculator is for adults, from ${limits.adultAge}.`
            : "Enter the year you were born, like 1990.",
        height:
          heightCm === null ? `Enter from ${limits.heightMinCm} to ${limits.heightMaxCm} cm, like 178.` : undefined,
        weight:
          kg === null ? `Enter from ${limits.bodyWeightMin} to ${limits.bodyWeightMax} kg, like 78.4.` : undefined,
        activity: activity ? undefined : "Choose the one most like your week.",
      });
      requestAnimationFrame(() =>
        form.current?.querySelector<HTMLElement>("[aria-invalid='true'], [data-invalid] :is(button, input)")?.focus(),
      );
      return;
    }
    if (JSON.stringify(filled) !== JSON.stringify(before)) setMaintenance(filled);
    if (weighed) {
      // A weigh-in as any other (DayCards.tsx, BodyWeight).
      if (goalStartsAt(data, day, kg)) updateGoals({ weightStartKg: kg });
      updateDay(day, () => ({ weightKg: kg }));
    }
    closePanel();
  }

  const number = (
    name: "birthYear" | "height" | "weight",
    label: string,
    unit: string,
    value: string,
    set: (text: string) => void,
    placeholder: string,
  ) => (
    <label className={styles.field}>
      {label}
      <span className={styles.entryField}>
        <input
          aria-label={unit ? `${label} in ${unit}` : label}
          value={value}
          placeholder={placeholder}
          inputMode={name === "birthYear" ? "numeric" : "decimal"}
          autoComplete="off"
          data-autofocus={(name === "birthYear" && !before) || undefined}
          onFocus={selectOnFocus}
          aria-invalid={!!errors[name] || undefined}
          aria-describedby={errors[name] ? `${id}-${name}` : undefined}
          onChange={(e) => {
            set(e.target.value);
            setErrors((found) => ({ ...found, [name]: undefined }));
          }}
        />
        {unit && (
          <span className={styles.entryUnit} aria-hidden="true">
            {unit}
          </span>
        )}
      </span>
      {errors[name] && (
        <span id={`${id}-${name}`} className={styles.fieldError}>
          {errors[name]}
        </span>
      )}
    </label>
  );

  return (
    <form ref={form} className={styles.form} data-metric="kcal" onSubmit={save} noValidate>
      <fieldset className={styles.fieldset} data-invalid={errors.sex ? "" : undefined}>
        <legend>Sex, in the formula</legend>
        <div className={styles.chips}>
          {(["female", "male"] as const).map((one) => (
            <button
              key={one}
              type="button"
              aria-pressed={sex === one}
              onClick={() => {
                setSex(one);
                setErrors((found) => ({ ...found, sex: undefined }));
              }}
            >
              {sexLabels[one]}
            </button>
          ))}
        </div>
        {errors.sex && <p className={styles.fieldError}>{errors.sex}</p>}
      </fieldset>
      <div className={look.goalGroup}>
        {number("birthYear", "Year you were born", "", year, setYear, "1990")}
        {number("height", "Height", "cm", height, setHeight, "178")}
        {number("weight", "Body weight", "kg", weight, setWeight, "78.4")}
      </div>
      {weighed && (
        <p className={styles.cardNote}>
          It is logged as {isToday ? "today’s weight" : `your weight on ${shortDate(day, today)}`} too.
        </p>
      )}
      <fieldset className={styles.fieldset} data-invalid={errors.activity ? "" : undefined}>
        <legend>How active you are</legend>
        <div className={look.activities}>
          {activityLevels.map((level) => (
            <label key={level} className={look.tick}>
              <input
                type="radio"
                name={`${id}-activity`}
                value={level}
                checked={activity === level}
                onChange={() => {
                  setActivity(level);
                  setErrors((found) => ({ ...found, activity: undefined }));
                }}
              />
              <span>
                {activities[level].label}
                <small>{activities[level].note}</small>
              </span>
            </label>
          ))}
        </div>
        {errors.activity && <p className={styles.fieldError}>{errors.activity}</p>}
      </fieldset>
      <output className={look.maintenance}>
        {filled && kg !== null ? (
          <>
            <strong>{formatKcal(maintenanceKcal(filled, kg, day))}</strong> a day keeps your weight about as it is.
          </>
        ) : (
          "Fill in all of it to see your daily maintenance."
        )}
      </output>
      <p className={styles.sheetNote}>
        An estimate, for adults (the Mifflin-St Jeor formula): people differ by a few hundred kcal. It follows the
        weight you log.
      </p>
      <FormFooter>
        {before && (
          <Button
            variant="remove"
            onClick={() => {
              setMaintenance(null);
              undo.schedule({
                id: "maintenance",
                label: "Deleted your maintenance",
                commit: () => {},
                onUndo: () => setMaintenance(before),
              });
              closePanel();
            }}
          >
            Delete it
          </Button>
        )}
      </FormFooter>
    </form>
  );
}

/**
 * The kcal calculator (panel maintenance): how many keep the weight as it is, worked out
 * as it is filled in. What it asks is health data, so it is there once that may be kept.
 */
export function MaintenanceDialog() {
  const { data } = useFitness();
  const { closePanel } = useAppView();
  return (
    <Sheet title="Your daily maintenance" onClose={closePanel} keepTyped>
      {!data ? (
        <FormLoading label="Loading your maintenance…" />
      ) : data.healthConsent ? (
        <Calculator data={data} />
      ) : (
        <Ask />
      )}
    </Sheet>
  );
}
