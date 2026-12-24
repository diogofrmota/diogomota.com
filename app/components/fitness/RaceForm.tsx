"use client";
import { useEffect, useId, useRef, useState } from "react";
import { FlagIcon, TrashIcon } from "@/components/common/icons";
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
import { useFormDraft, useOnce } from "./form-guards";
import { DraftNote, FormFooter, Segments, selectOnFocus } from "./parts";
import {
  DistanceChips,
  forecastText,
  FormLoading,
  isBlankTime,
  isTypedTime,
  PaceField,
  paceText,
  readDistance,
  readPace,
  readTime,
  TimeFields,
  typedTime,
  type TypedTime,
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

/** What is typed in the form, as it is kept until it is saved (useFormDraft). */
type RaceDraft = {
  name: string;
  kind: Race["kind"];
  day: string;
  distance: string;
  /** The goal is what was typed last, a time or a pace; the other field follows it, and the distance. */
  by: "time" | "pace";
  time: TypedTime;
  pace: string;
  notes: string;
};

function isRaceDraft(value: unknown): value is RaceDraft {
  const draft = value as RaceDraft | null;
  return (
    typeof draft === "object" &&
    draft !== null &&
    kinds.some(({ id }) => id === draft.kind) &&
    (draft.by === "time" || draft.by === "pace") &&
    [draft.name, draft.day, draft.distance, draft.pace, draft.notes].every((text) => typeof text === "string") &&
    (draft.day === "" || isDay(draft.day)) &&
    isTypedTime(draft.time)
  );
}

function RaceFormBody({
  race,
  startedOver,
  onStartOver,
}: {
  race?: Race;
  startedOver: boolean;
  onStartOver: () => void;
}) {
  const { data, today, hidden, createRace, updateRace, removeRace, undo } = useFitness();
  const { closePanel, replacePanel } = useAppView();
  const id = useId();
  const form = useRef<HTMLFormElement>(null);
  const once = useOnce();
  // As it was when the form opened: only what is changed from it is saved.
  const [base] = useState(race);
  const draft = useFormDraft<RaceDraft>(
    "race",
    race?.id ?? "new",
    {
      name: race?.name ?? "",
      kind: race?.kind ?? "official",
      day: race?.date ?? "",
      distance: race ? String(race.distanceM / 1000) : "",
      by: "time",
      time: typedTime(race?.goalS ?? null),
      pace: "",
      notes: race?.notes ?? "",
    },
    isRaceDraft,
  );
  const [name, setName] = useState(draft.start.name);
  const [kind, setKind] = useState(draft.start.kind);
  const [day, setDay] = useState(draft.start.day);
  const [distance, setDistance] = useState(draft.start.distance);
  const [by, setBy] = useState(draft.start.by);
  const [typed, setTyped] = useState(draft.start.time);
  const [typedPace, setTypedPace] = useState(draft.start.pace);
  const [notes, setNotes] = useState(draft.start.notes);
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});

  const metres = readDistance(distance);
  const paceS = by === "pace" ? readPace(typedPace) : null;
  const goalS = by === "time" ? readTime(typed) : paceS !== null && metres ? timeAt(paceS, metres) : null;
  const time = by === "time" ? typed : typedTime(goalS);
  const pace = by === "pace" ? typedPace : goalS && metres ? paceText(goalPaceOf({ goalS, distanceM: metres })) : "";

  const runs = data?.runs.filter((run) => !hidden.has(run.id)) ?? [];
  const result = race && runs.find((run) => run.raceId === race.id);
  const forecast = metres && !result ? raceForecast(runs, metres, today) : null;

  useEffect(() => draft.keep({ name, kind, day, distance, by, time: typed, pace: typedPace, notes }));
  // Start over took its button, which had the focus, away.
  useEffect(() => {
    if (startedOver) form.current?.querySelector<HTMLElement>("input")?.focus();
  }, [startedOver]);

  function save() {
    const element = form.current!;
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
    const fields: RaceFields = { name: tidy(name), kind, date: day, distanceM: metres!, goalS, notes: notes.trim() };
    once(() => {
      write(fields);
      draft.drop();
      closePanel();
    });
  }

  function write(fields: RaceFields) {
    if (race && base) {
      const changed = Object.fromEntries(
        Object.entries(fields).filter(([key, value]) => base[key as keyof RaceFields] !== value),
      ) as Partial<RaceFields>;
      if (Object.keys(changed).length) updateRace(race.id, changed);
    } else {
      const now = new Date().toISOString();
      createRace({ id: crypto.randomUUID(), ...fields, createdAt: now, updatedAt: now });
    }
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
      {draft.restored && (
        <DraftNote
          changedSince={draft.changedSince}
          onStartOver={() => {
            draft.drop();
            onStartOver();
          }}
        />
      )}
      {Object.keys(errors).length > 0 && <Alert>Check the fields marked below.</Alert>}
      {race && result && (
        <div className={own.panelAction}>
          <p>
            <strong>{formatDuration(result.durationS)}</strong>
            <span>{runLine(result)}</span>
          </p>
          <Button className={`${styles.soft} ${own.panelButton}`} onClick={() => replacePanel(`run:${result.id}`)}>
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
          <Button
            className={`${styles.soft} ${own.panelButton}`}
            onClick={() => replacePanel(`new-run:${race.date}:${race.id}`)}
          >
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
      <Segments label="Kind of race" layoutId={`${id}-kind`} options={kinds} value={kind} onChange={setKind} small />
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
                    className={`${styles.soft} ${own.panelButton}`}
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
          rows={2}
          maxLength={fitnessLimits.notes}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Start time, course, bib"
        />
      </label>
      <FormFooter>
        {race && (
          <Button
            variant="remove"
            onClick={() =>
              once(() => {
                draft.drop();
                closePanel();
                undo.schedule({ label: "Deleted the race", id: race.id, commit: () => removeRace(race.id) });
              })
            }
          >
            <TrashIcon />
            Delete race
          </Button>
        )}
      </FormFooter>
    </form>
  );
}

/**
 * Plan a race (new-race) or a race's form (race:<id>): its name, official or
 * casual, its day, its distance, and the goal as a time or a pace, each worked
 * out from the other, with what recent runs say it would take. What is typed is
 * kept until it's saved (useFormDraft). Once its day has come, Log the result; Delete race closes it with Undo (its result stays, as a run).
 */
export function RaceForm({ id }: { id?: string }) {
  const { data, loadError, hidden } = useFitness();
  const { closePanel } = useAppView();
  const [round, setRound] = useState(0);
  const race = id && !hidden.has(id) ? data?.races.find((r) => r.id === id) : undefined;
  if (id && !race)
    return (
      <Sheet title={data || loadError ? "Race not found" : "Race"} onClose={closePanel}>
        {data || loadError ? (
          <p className={ui.muted}>{loadError || "It may have been deleted, on this device or another."}</p>
        ) : (
          <FormLoading label="Loading the race…" />
        )}
      </Sheet>
    );
  // What was typed before is on this device only: read once the page is up, not in the server's first copy of it.
  if (!data && !loadError)
    return (
      <Sheet title="Plan a race" onClose={closePanel}>
        <FormLoading label="Loading…" />
      </Sheet>
    );
  return (
    <Sheet title={race ? "Race" : "Plan a race"} onClose={closePanel} keepTyped>
      <RaceFormBody key={round} race={race} startedOver={round > 0} onStartOver={() => setRound((n) => n + 1)} />
    </Sheet>
  );
}
