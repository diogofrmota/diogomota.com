"use client";
import { useId, useRef, useState } from "react";
import { FlagIcon, TrashIcon } from "@/components/common/icons";
import { Spinner } from "@/components/common/Spinner";
import { Alert, Button } from "@/components/common/ui";
import ui from "@/components/common/ui.module.css";
import { DateField } from "@/components/planner/DateField";
import { useAppView } from "@/hooks/useAppView";
import { goalPaceOf, raceForecast } from "@/lib/fitness-goals";
import {
  fitnessLimits,
  formatDuration,
  formatKm,
  formatPace,
  isDay,
  paceOf,
  runLine,
  tidy,
  type Race,
  type RaceFields,
} from "@/lib/fitness-types";
import { useFitness } from "./fitness-data";
import { selectOnFocus } from "./parts";
import {
  DistanceChips,
  forecastText,
  isBlankTime,
  PaceField,
  paceText,
  readDistance,
  readPace,
  readTime,
  Segments,
  TimeFields,
  typedTime,
} from "./RunParts";
import { Sheet } from "./Sheet";
import styles from "./Fitness.module.css";
import own from "./Running.module.css";

type Field = "name" | "date" | "distance" | "time" | "pace";

const kinds = [
  { id: "official", label: "Official" },
  { id: "casual", label: "Casual" },
] as const;

/** The time a pace takes over a distance, in whole seconds. */
const timeAt = (paceS: number, metres: number) => Math.round((paceS * metres) / 1000);

function RaceFormBody({ race }: { race?: Race }) {
  const { data, today, hidden, createRace, updateRace, removeRace, undo } = useFitness();
  const { closePanel, replacePanel } = useAppView();
  const id = useId();
  const form = useRef<HTMLFormElement>(null);
  // As it was when the form opened: only what is changed from it is saved.
  const [base] = useState(race);
  const [name, setName] = useState(race?.name ?? "");
  const [kind, setKind] = useState<Race["kind"]>(race?.kind ?? "official");
  const [day, setDay] = useState(race?.date ?? "");
  const [distance, setDistance] = useState(race ? String(race.distanceM / 1000) : "");
  // The goal is what was typed last, a time or a pace; the other field follows it, and the distance.
  const [by, setBy] = useState<"time" | "pace">("time");
  const [typed, setTyped] = useState(() => typedTime(race?.goalS ?? null));
  const [typedPace, setTypedPace] = useState("");
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});

  const metres = readDistance(distance);
  const paceS = by === "pace" ? readPace(typedPace) : null;
  const goalS = by === "time" ? readTime(typed) : paceS !== null && metres ? timeAt(paceS, metres) : null;
  const time = by === "time" ? typed : typedTime(goalS);
  const pace = by === "pace" ? typedPace : goalS && metres ? paceText(goalPaceOf({ goalS, distanceM: metres })) : "";

  const runs = data?.runs.filter((run) => !hidden.has(run.id)) ?? [];
  const result = race && runs.find((run) => run.raceId === race.id);
  const forecast = metres && !result ? raceForecast(runs, metres, today) : null;

  function save() {
    const element = form.current!;
    const notes = String(new FormData(element).get("notes") ?? "").trim();
    const found: Partial<Record<Field, string>> = {};
    if (!tidy(name)) found.name = "Enter the race's name.";
    const dayInput = element.querySelector<HTMLInputElement>("input[aria-label='Day']");
    if (!isDay(day) || (dayInput && !dayInput.validity.valid)) found.date = "Enter the day as dd/mm/yyyy.";
    if (metres === null) found.distance = "Enter the distance in km, like 10.";
    if (by === "time" && !isBlankTime(typed)) {
      const asked = goalS && metres ? Math.round(paceOf({ distanceM: metres, durationS: goalS })) : null;
      if (goalS === null) found.time = "Enter the time, like 50 minutes, or 1:45:00.";
      else if (asked !== null && (asked < fitnessLimits.paceMinS || asked > fitnessLimits.paceMaxS))
        found.time = `That is ${formatPace(asked)}: enter a time for a pace from 2:00 to 30:00.`;
    }
    if (by === "pace" && typedPace) {
      if (paceS === null) found.pace = "Enter a pace from 2:00 to 30:00, like 5:30.";
      else if (goalS !== null && goalS > fitnessLimits.durationMaxS) found.pace = "That is over 99 hours.";
    }
    setErrors(found);
    if (Object.keys(found).length) {
      requestAnimationFrame(() => form.current?.querySelector<HTMLElement>("[aria-invalid='true']")?.focus());
      return;
    }
    const fields: RaceFields = { name: tidy(name), kind, date: day, distanceM: metres!, goalS, notes };
    if (race && base) {
      const changed = Object.fromEntries(
        Object.entries(fields).filter(([key, value]) => base[key as keyof RaceFields] !== value),
      ) as Partial<RaceFields>;
      if (Object.keys(changed).length) updateRace(race.id, changed);
    } else {
      const now = new Date().toISOString();
      createRace({ id: crypto.randomUUID(), ...fields, createdAt: now, updatedAt: now });
    }
    closePanel();
  }

  const invalid = (field: Field) => ({
    "aria-invalid": errors[field] ? (true as const) : undefined,
    "aria-describedby": errors[field] ? `${id}-${field}` : undefined,
  });
  const error = (field: Field) =>
    errors[field] && (
      <p id={`${id}-${field}`} className={styles.fieldError}>
        {errors[field]}
      </p>
    );

  return (
    <form
      ref={form}
      className={styles.form}
      data-metric="running"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
      noValidate
    >
      {Object.keys(errors).length > 0 && <Alert>Check the fields marked below.</Alert>}
      {race && result && (
        <div className={own.panelAction}>
          <p>
            <strong>{formatDuration(result.durationS)}</strong>
            <span>{runLine(result)}</span>
          </p>
          <Button className={own.soft} onClick={() => replacePanel(`run:${result.id}`)}>
            Open the result
          </Button>
        </div>
      )}
      {race && !result && race.date <= today && (
        <div className={own.panelAction}>
          <p>
            <strong>{race.date === today ? "Race day" : "How did it go?"}</strong>
            <span>See your time against your goal.</span>
          </p>
          <Button variant="primary" className={own.go} onClick={() => replacePanel(`new-run:${race.date}:${race.id}`)}>
            <FlagIcon />
            Log the result
          </Button>
        </div>
      )}
      <label className={styles.field}>
        Race name
        <input
          aria-label="Race name"
          value={name}
          maxLength={fitnessLimits.name}
          autoComplete="off"
          placeholder="Lisbon Half Marathon"
          data-autofocus={race ? undefined : ""}
          {...invalid("name")}
          onChange={(e) => setName(e.target.value)}
        />
        {error("name")}
      </label>
      <Segments label="Kind of race" options={kinds} value={kind} onChange={setKind} />
      <div className={styles.field} data-invalid={!!errors.date || undefined}>
        <span aria-hidden="true">Day</span>
        <DateField label="Day" value={day} onChange={setDay} className={own.raceDay} />
        {error("date")}
      </div>
      <div className={own.distance}>
        <label className={styles.field}>
          Distance
          <span className={styles.entryField}>
            <input
              value={distance}
              inputMode="decimal"
              autoComplete="off"
              placeholder="10"
              onFocus={selectOnFocus}
              aria-label="Distance in km"
              {...invalid("distance")}
              onChange={(e) => setDistance(e.target.value)}
            />
            <span className={styles.entryUnit} aria-hidden="true">
              km
            </span>
          </span>
          {error("distance")}
        </label>
        <DistanceChips metres={metres} onPick={setDistance} />
      </div>
      <div className={own.goal} role="group" aria-labelledby={`${id}-goal`}>
        <p className={own.goalTitle}>
          <strong id={`${id}-goal`}>Your goal</strong>
          <span>Optional. Enter a time or a pace.</span>
        </p>
        <div className={own.goalFields}>
          <TimeFields
            legend="Goal time"
            value={time}
            invalid={invalid("time")}
            onChange={(next) => {
              setBy("time");
              setTyped(next);
            }}
          >
            {error("time")}
          </TimeFields>
          <PaceField
            value={pace}
            invalid={invalid("pace")}
            onChange={(next) => {
              setBy("pace");
              setTypedPace(next);
            }}
          >
            {error("pace")}
          </PaceField>
        </div>
        {metres !== null && !result && (
          <div className={own.forecastHelp} aria-live="polite">
            {forecast ? (
              <>
                <p>
                  On form for <strong>{formatDuration(forecast)}</strong>,{" "}
                  {formatPace(paceOf({ distanceM: metres, durationS: forecast }))}
                  <small>
                    {goalS !== null && `${forecastText(forecast, goalS)}. `}Estimated from your runs of the last 90
                    days.
                  </small>
                </p>
                {goalS !== forecast && (
                  <Button
                    className={own.soft}
                    onClick={() => {
                      setBy("time");
                      setTyped(typedTime(forecast));
                    }}
                  >
                    Aim for this
                  </Button>
                )}
              </>
            ) : (
              <p>Log a run of {formatKm(Math.max(1000, metres / 4))} or more to see what you are on form for.</p>
            )}
          </div>
        )}
      </div>
      <label className={styles.field}>
        Notes
        <textarea
          name="notes"
          rows={2}
          maxLength={fitnessLimits.notes}
          defaultValue={race?.notes}
          placeholder="Start time, course, bib"
        />
      </label>
      <div className={ui.actions}>
        <Button variant="primary" type="submit">
          Save
        </Button>
      </div>
      {race && (
        <div className={styles.deleteRow}>
          <Button
            variant="remove"
            onClick={() => {
              closePanel();
              undo.schedule({ label: "Deleted the race", id: race.id, commit: () => removeRace(race.id) });
            }}
          >
            <TrashIcon />
            Delete race
          </Button>
        </div>
      )}
    </form>
  );
}

/**
 * Plan a race (new-race) or a race's form (race:<id>): its name, official or
 * casual, its day, its distance, and the goal as a time or a pace, each worked
 * out from the other, with what recent runs say it would take. Once its day has
 * come, Log the result; Delete race closes it with Undo (its result stays, as a run).
 */
export function RaceForm({ id }: { id?: string }) {
  const { data, loadError, hidden } = useFitness();
  const { closePanel } = useAppView();
  const race = id && !hidden.has(id) ? data?.races.find((r) => r.id === id) : undefined;
  if (id && !race)
    return (
      <Sheet title={data || loadError ? "Race not found" : "Race"} onClose={closePanel}>
        {data || loadError ? (
          <p className={ui.muted}>{loadError || "It may have been deleted, on this device or another."}</p>
        ) : (
          <Spinner label="Loading the race…" />
        )}
      </Sheet>
    );
  return (
    <Sheet title={race ? "Race" : "Plan a race"} onClose={closePanel} keepTyped>
      <RaceFormBody race={race} />
    </Sheet>
  );
}
