"use client";
import { useId, useRef, useState, type FormEvent } from "react";
import { FlagIcon, TargetIcon, TrashIcon } from "@/components/common/icons";
import { Spinner } from "@/components/common/Spinner";
import { Alert, Button } from "@/components/common/ui";
import ui from "@/components/common/ui.module.css";
import { MaskedField } from "@/components/planner/MaskedField";
import { useAppView } from "@/hooks/useAppView";
import { paceGap, paceGapText, runGoalPaceOf } from "@/lib/fitness-goals";
import {
  fitnessLimits,
  formatDuration,
  isDay,
  paceOf,
  runKindLabels,
  runKinds,
  tidy,
  type Race,
  type Run,
  type RunFields,
  type RunKind,
} from "@/lib/fitness-types";
import { useFitness } from "./fitness-data";
import { selectOnFocus } from "./parts";
import {
  DistanceChips,
  GoalMet,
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

type Field = "name" | "date" | "distance" | "time" | "goal";

const kindOptions = runKinds.map((id) => ({ id, label: runKindLabels[id] }));

function RunFormBody({ run, date, race: asked }: { run?: Run; date: string; race: Race | null }) {
  const { data, today, hidden, createRun, updateRun, removeRun, undo } = useFitness();
  const { closePanel } = useAppView();
  const id = useId();
  const form = useRef<HTMLFormElement>(null);
  // As it was when the form opened: only what is changed from it is saved, not what another device changed since.
  const [base] = useState(run);
  // The race it is the result of; kept too, as once saved that race has its result.
  const [race] = useState(asked);
  const [kind, setKind] = useState<RunKind>(run?.kind ?? race?.kind ?? "training");
  const [name, setName] = useState(run?.name ?? race?.name ?? "");
  const [day, setDay] = useState(run?.date ?? date);
  const [distance, setDistance] = useState(() => {
    const metres = run?.distanceM ?? race?.distanceM;
    return metres ? String(metres / 1000) : "";
  });
  const [time, setTime] = useState(() => typedTime(run?.durationS ?? null));
  // What a new run aims for until something is typed: training's pace, or the race's.
  const goalFor = (what: RunKind) =>
    what === "training" ? (data?.goals.runPaceS ?? null) : race && runGoalPaceOf(race);
  const [goal, setGoal] = useState(() => paceText(run ? run.goalPaceS : goalFor(race?.kind ?? "training")));
  const [goalTyped, setGoalTyped] = useState(!!run);
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  // The planned race this may be the result of, asked about on Save.
  const [asking, setAsking] = useState<string | null>(null);

  const isRace = kind !== "training";
  const metres = readDistance(distance);
  const seconds = readTime(time);
  const goalPaceS = readPace(goal);
  const done = metres && seconds ? { distanceM: metres, durationS: seconds, goalPaceS } : null;
  const gap = done && paceGap(done);

  // A race planned for that day, of the same kind and about as long, without a result.
  const matches =
    run || race || !isRace || metres === null
      ? []
      : (data?.races ?? []).filter(
          (planned) =>
            planned.date === day &&
            planned.kind === kind &&
            Math.abs(planned.distanceM - metres) <= planned.distanceM * 0.05 &&
            !hidden.has(planned.id) &&
            !data?.runs.some((other) => other.raceId === planned.id && !hidden.has(other.id)),
        );
  const match = matches.length === 1 ? matches[0] : null;
  const question = match && asking === match.id ? match : null;
  const linked = race ?? data?.races.find((planned) => planned.id === run?.raceId) ?? null;

  /** Checks the fields and saves; `answer` is the race it was said to be the result of, null for none. */
  function save(answer?: Race | null) {
    const element = form.current!;
    const notes = String(new FormData(element).get("notes") ?? "").trim();
    const found: Partial<Record<Field, string>> = {};
    // Linked to a planned race, it can take its name.
    const title = tidy(name) || (answer?.name ?? "");
    if (kind === "official" && !title && !match) found.name = "Enter the race's name.";
    // The day's field holds its last whole date while one is being typed: it says when it isn't one.
    const dayInput = element.querySelector<HTMLInputElement>("input[aria-label='Day']");
    if (!isDay(day) || (dayInput && !dayInput.validity.valid)) found.date = "Enter the day as dd/mm/yyyy.";
    else if (day > today) found.date = "Enter a day up to today.";
    if (metres === null) found.distance = "Enter the distance in km, like 5.2.";
    if (seconds === null) found.time = "Enter the time, like 28 minutes 30 seconds, or 1:15:30.";
    if (goal && goalPaceS === null) found.goal = "Enter a pace from 2:00 to 30:00, like 5:30.";
    if (!Object.keys(found).length && match && answer === undefined) {
      setErrors({});
      setAsking(match.id);
      return;
    }
    if (kind === "official" && !title) found.name = "Enter the race's name.";
    setErrors(found);
    if (Object.keys(found).length) {
      setAsking(null);
      requestAnimationFrame(() => form.current?.querySelector<HTMLElement>("[aria-invalid='true']")?.focus());
      return;
    }
    const fields: RunFields = {
      date: day,
      distanceM: metres!,
      durationS: seconds!,
      notes,
      kind,
      name: isRace ? title : "",
      goalPaceS: goalPaceS ?? (answer ? runGoalPaceOf(answer) : null),
      raceId: isRace ? (run?.raceId ?? race?.id ?? answer?.id ?? null) : null,
    };
    if (run && base) {
      const changed = Object.fromEntries(
        Object.entries(fields).filter(([key, value]) => base[key as keyof RunFields] !== value),
      ) as Partial<RunFields>;
      if (Object.keys(changed).length) updateRun(run.id, changed);
    } else {
      const now = new Date().toISOString();
      createRun({ id: crypto.randomUUID(), ...fields, createdAt: now, updatedAt: now });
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
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        save();
      }}
      noValidate
    >
      {Object.keys(errors).length > 0 && <Alert>Check the fields marked below.</Alert>}
      <Segments
        label="What it was"
        options={kindOptions}
        value={kind}
        onChange={(next) => {
          setKind(next);
          if (!goalTyped) setGoal(paceText(goalFor(next)));
        }}
      />
      {isRace && linked && (
        <p className={own.linked}>
          <FlagIcon />
          <span>
            Result of <strong>{linked.name}</strong>
          </span>
        </p>
      )}
      {isRace && (
        <label className={styles.field}>
          {kind === "official" ? "Race name" : "Race name (optional)"}
          <input
            aria-label="Race name"
            value={name}
            maxLength={fitnessLimits.name}
            autoComplete="off"
            placeholder={kind === "official" ? "Lisbon Half Marathon" : "Saturday 5K with friends"}
            {...invalid("name")}
            onChange={(e) => setName(e.target.value)}
          />
          {error("name")}
        </label>
      )}
      <label className={`${styles.field} ${styles.dateField}`}>
        Day
        <MaskedField kind="date" label="Day" value={day} onChange={setDay} />
        {error("date")}
      </label>
      {isRace && <DistanceChips metres={metres} onPick={setDistance} />}
      <div className={styles.runFields}>
        <label className={styles.field}>
          Distance
          <span className={styles.entryField}>
            <input
              value={distance}
              inputMode="decimal"
              autoComplete="off"
              placeholder="5.0"
              data-autofocus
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
        <TimeFields legend="Time" value={time} onChange={setTime} invalid={invalid("time")}>
          {error("time")}
        </TimeFields>
      </div>
      <div className={own.live} data-met={(gap !== null && gap <= 0) || undefined}>
        <div className={own.livePace} aria-live="polite">
          <span className={own.label}>Pace</span>
          <output className={own.liveValue}>
            {done ? (
              <>
                {formatDuration(paceOf(done))} <small>/km</small>
              </>
            ) : (
              "–"
            )}
          </output>
          <span className={own.gap}>
            {gap === null ? (
              goalPaceS === null ? (
                "Add a goal pace to compare"
              ) : (
                `Your goal is ${paceText(goalPaceS)} /km`
              )
            ) : gap <= 0 ? (
              <GoalMet>{paceGapText(gap)}</GoalMet>
            ) : (
              paceGapText(gap)
            )}
          </span>
        </div>
        <PaceField
          value={goal}
          invalid={invalid("goal")}
          onChange={(value) => {
            setGoal(value);
            setGoalTyped(true);
          }}
        >
          {error("goal")}
        </PaceField>
      </div>
      <label className={styles.field}>
        Notes
        <textarea
          name="notes"
          rows={2}
          maxLength={fitnessLimits.notes}
          defaultValue={run?.notes}
          placeholder="Where, how it felt"
        />
      </label>
      {question ? (
        <div className={own.question} role="group" aria-labelledby={`${id}-question`}>
          <p id={`${id}-question`} tabIndex={-1} ref={focusOnce}>
            <TargetIcon />
            <span>
              Is this the result of <strong>{question.name}</strong>, planned for this day?
            </span>
          </p>
          <div className={ui.actions}>
            <Button variant="primary" onClick={() => save(question)}>
              Yes, save it as the result
            </Button>
            <Button onClick={() => save(null)}>No, save it apart</Button>
          </div>
        </div>
      ) : (
        <div className={ui.actions}>
          <Button variant="primary" type="submit">
            Save
          </Button>
        </div>
      )}
      {run && (
        <div className={styles.deleteRow}>
          <Button
            variant="remove"
            onClick={() => {
              closePanel();
              undo.schedule({ label: "Deleted the run", id: run.id, commit: () => removeRun(run.id) });
            }}
          >
            <TrashIcon />
            Delete run
          </Button>
        </div>
      )}
    </form>
  );
}

/** The question takes the place of the button pressed, and its focus. */
const focusOnce = (element: HTMLElement | null) => {
  element?.focus({ preventScroll: true });
  // With its answers, which are under it.
  element?.parentElement?.scrollIntoView({ block: "nearest" });
};

/**
 * Log a run (new-run:<date>, or new-run:<date>:<race> for a planned race's
 * result) or a run (run:<id>): what it was (training, a casual or an official
 * race, with its name), its day, distance in km and time (hours, minutes,
 * seconds), the pace worked out as it's typed against the one aimed for, and
 * notes. Save checks them and closes; Delete run closes it with Undo.
 */
export function RunForm({ id, date = "", raceId = null }: { id?: string; date?: string; raceId?: string | null }) {
  const { data, loadError, hidden, today } = useFitness();
  const { closePanel } = useAppView();
  const run = id && !hidden.has(id) ? data?.runs.find((r) => r.id === id) : undefined;
  if (id && !run)
    return (
      <Sheet title={data || loadError ? "Run not found" : "Run"} onClose={closePanel}>
        {data || loadError ? (
          <p className={ui.muted}>{loadError || "It may have been deleted, on this device or another."}</p>
        ) : (
          <Spinner label="Loading the run…" />
        )}
      </Sheet>
    );
  // A new run is filled in from the goals and the race, so it waits for them.
  if (!data && !loadError)
    return (
      <Sheet title="Log a run" onClose={closePanel}>
        <Spinner label="Loading your goals…" />
      </Sheet>
    );
  // A race that has its result already gets a run of its own.
  const race =
    !run && raceId && !hidden.has(raceId) && !data?.runs.some((r) => r.raceId === raceId && !hidden.has(r.id))
      ? (data?.races.find((r) => r.id === raceId) ?? null)
      : null;
  return (
    <Sheet title={run ? "Run" : "Log a run"} onClose={closePanel} keepTyped>
      <RunFormBody run={run} race={race} date={isDay(date) && date <= today ? date : today} />
    </Sheet>
  );
}
