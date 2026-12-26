"use client";
import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { FlagIcon, TargetIcon, TrashIcon } from "@/components/common/icons";
import { Alert, Button } from "@/components/common/ui";
import ui from "@/components/common/ui.module.css";
import { DateField } from "@/components/planner/DateField";
import { useAppView } from "@/hooks/useAppView";
import { paceGap, paceGapText, runGoalPaceOf } from "@/lib/fitness-goals";
import {
  fitnessLimits,
  formatDuration,
  isDay,
  longDate,
  paceOf,
  runKindLabels,
  runKinds,
  shortDate,
  tidy,
  type Race,
  type Run,
  type RunFields,
  type RunKind,
} from "@/lib/fitness-types";
import { useFitness } from "./fitness-data";
import { useFormDraft, useOnce } from "./form-guards";
import { DraftNote, FormFooter, Segments, selectOnFocus } from "./parts";
import {
  DistanceChips,
  FormLoading,
  GoalMet,
  isBlankTime,
  isTypedTime,
  PaceField,
  paceText,
  readDistance,
  readPace,
  readTime,
  setSavedRun,
  TimeFields,
  typedTime,
  type TypedTime,
} from "./RunParts";
import { Sheet } from "./Sheet";
import styles from "./Fitness.module.css";
import own from "./Running.module.css";

type Field = "name" | "date" | "distance" | "time" | "goal";

const kindOptions = runKinds.map((id) => ({ id, label: runKindLabels[id] }));

/** What is typed in the form, as it is kept until it is saved (useFormDraft). */
type RunDraft = {
  kind: RunKind;
  name: string;
  /** Of a new run, "" while nothing was typed: the day the form was opened for. */
  day: string;
  distance: string;
  time: TypedTime;
  goal: string;
  notes: string;
};

function isRunDraft(value: unknown): value is RunDraft {
  const draft = value as RunDraft | null;
  return (
    typeof draft === "object" &&
    draft !== null &&
    runKinds.includes(draft.kind) &&
    [draft.name, draft.day, draft.distance, draft.goal, draft.notes].every((text) => typeof text === "string") &&
    (draft.day === "" || isDay(draft.day)) &&
    isTypedTime(draft.time)
  );
}

function RunFormBody({
  run,
  date,
  race: asked,
  startedOver,
  onStartOver,
}: {
  run?: Run;
  date: string;
  race: Race | null;
  startedOver: boolean;
  onStartOver: () => void;
}) {
  const { data, today, hidden, createRun, updateRun, removeRun, undo } = useFitness();
  const { closePanel } = useAppView();
  const id = useId();
  const form = useRef<HTMLFormElement>(null);
  const once = useOnce();
  // As it was when the form opened: only what is changed from it is saved, not what another device changed since.
  const [base] = useState(run);
  // The race it is the result of; kept too, as once saved that race has its result.
  const [race] = useState(asked);
  // What a new run aims for until something is typed: training's pace, or the race's.
  const goalFor = (what: RunKind) =>
    what === "training" ? (data?.goals.runPaceS ?? null) : race && runGoalPaceOf(race);
  const [blank] = useState((): RunDraft => {
    const metres = run?.distanceM ?? race?.distanceM;
    return {
      kind: run?.kind ?? race?.kind ?? "training",
      name: run?.name ?? race?.name ?? "",
      day: run?.date ?? "",
      distance: metres ? String(metres / 1000) : "",
      time: typedTime(run?.durationS ?? null),
      goal: paceText(run ? run.goalPaceS : goalFor(race?.kind ?? "training")),
      notes: run?.notes ?? "",
    };
  });
  const [draftId] = useState(() => run?.id ?? (race ? `race:${race.id}` : "new"));
  const draft = useFormDraft("run", draftId, blank, isRunDraft);
  const [openedFor] = useState(run?.date ?? date);
  const [kind, setKind] = useState<RunKind>(draft.start.kind);
  const [name, setName] = useState(draft.start.name);
  const [day, setDay] = useState(draft.start.day || openedFor);
  const [distance, setDistance] = useState(draft.start.distance);
  const [time, setTime] = useState(draft.start.time);
  const [goal, setGoal] = useState(draft.start.goal);
  const [goalTyped, setGoalTyped] = useState(!!run || draft.start.goal !== blank.goal);
  const [notes, setNotes] = useState(draft.start.notes);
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

  useEffect(() => {
    const typed: RunDraft = { kind, name, day: run ? day : "", distance, time, goal, notes };
    // A new run's day is kept with whatever else was typed, changed or not: tomorrow it is still that day's run.
    const untouched = day === openedFor && JSON.stringify(typed) === JSON.stringify(blank);
    draft.keep(run || untouched ? typed : { ...typed, day });
  });
  // Start over took its button, which had the focus, away.
  useEffect(() => {
    if (startedOver) form.current?.querySelector<HTMLElement>("[data-autofocus]")?.focus();
  }, [startedOver]);

  /** Enter in the distance or a part of the time goes to the next one while it is empty; then, as elsewhere, it saves. */
  function onKeyDown(event: KeyboardEvent) {
    const field = event.target;
    if (event.key !== "Enter" || event.nativeEvent.isComposing || !(field instanceof HTMLInputElement)) return;
    const from = field.getAttribute("aria-label");
    const next =
      from === "Distance in km" && metres !== null && isBlankTime(time)
        ? "Minutes"
        : from === "Hours" && time.hours && !time.hours.includes(":") && !time.minutes
          ? "Minutes"
          : from === "Minutes" && time.minutes && !time.minutes.includes(":") && !time.seconds
            ? "Seconds"
            : null;
    if (!next) return;
    event.preventDefault();
    form.current?.querySelector<HTMLElement>(`input[aria-label="${next}"]`)?.focus();
  }

  /** Checks the fields and saves; `answer` is the race it was said to be the result of, null for none. */
  function save(answer?: Race | null) {
    const element = form.current!;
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
      notes: notes.trim(),
      kind,
      name: isRace ? title : "",
      goalPaceS: goalPaceS ?? (answer ? runGoalPaceOf(answer) : null),
      raceId: isRace ? (run?.raceId ?? race?.id ?? answer?.id ?? null) : null,
    };
    once(() => {
      write(fields);
      draft.drop();
      closePanel();
    });
  }

  function write(fields: RunFields) {
    if (run && base) {
      const changed = Object.fromEntries(
        Object.entries(fields).filter(([key, value]) => base[key as keyof RunFields] !== value),
      ) as Partial<RunFields>;
      if (Object.keys(changed).length) updateRun(run.id, changed);
    } else {
      const now = new Date().toISOString();
      const newId = crypto.randomUUID();
      createRun({ id: newId, ...fields, createdAt: now, updatedAt: now });
      setSavedRun(newId);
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
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        save();
      }}
      onKeyDown={onKeyDown}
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
      {draft.restored && !run && day !== openedFor && (
        <p className={own.otherDay}>
          <span>
            For <strong>{longDate(day)}</strong>
          </span>
          <Button variant="quiet" onClick={() => setDay(openedFor)}>
            {openedFor === today ? "Use today" : `Use ${shortDate(openedFor, today)}`}
          </Button>
        </p>
      )}
      {Object.keys(errors).length > 0 && <Alert>Check the fields marked below.</Alert>}
      <div className={own.main}>
        <label className={`${styles.field} ${own.large}`}>
          Distance
          <span className={styles.entryField}>
            <input
              value={distance}
              inputMode="decimal"
              enterKeyHint="next"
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
        <TimeFields legend="Time" value={time} onChange={setTime} invalid={invalid("time")} large>
          {error("time")}
        </TimeFields>
      </div>
      <div className={own.live} data-met={(gap !== null && gap <= 0) || undefined} aria-live="polite">
        <div>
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
        </div>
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
      <Segments
        label="What it was"
        layoutId={`${id}-kind`}
        options={kindOptions}
        value={kind}
        onChange={(next) => {
          setKind(next);
          if (!goalTyped) setGoal(paceText(goalFor(next)));
        }}
        small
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
      {/* Under the choice, so making it moves nothing above it. */}
      {isRace && !linked && <DistanceChips metres={metres} onPick={setDistance} />}
      <div className={own.dayAndGoal}>
        <div className={styles.field}>
          <span aria-hidden="true">Day</span>
          <DateField label="Day" value={day} onChange={setDay} className={own.raceDay} />
          {error("date")}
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
          rows={2}
          maxLength={fitnessLimits.notes}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Where, how it felt"
        />
      </label>
      {question ? (
        <div
          className={`${styles.formFooter} ${own.question}`}
          data-form-footer=""
          role="group"
          aria-labelledby={`${id}-question`}
        >
          <p id={`${id}-question`} tabIndex={-1} ref={focusOnce}>
            <TargetIcon />
            <span>
              Is this the result of <strong>{question.name}</strong>, planned for this day?
            </span>
          </p>
          <Button variant="primary" className={styles.go} onClick={() => save(question)}>
            Yes, save it as the result
          </Button>
          <Button className={styles.soft} onClick={() => save(null)}>
            No, save it apart
          </Button>
        </div>
      ) : (
        <FormFooter>
          {run && (
            <Button
              variant="remove"
              onClick={() =>
                once(() => {
                  draft.drop();
                  closePanel();
                  undo.schedule({ label: "Deleted the run", id: run.id, commit: () => removeRun(run.id) });
                })
              }
            >
              <TrashIcon />
              Delete run
            </Button>
          )}
        </FormFooter>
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
 * result) or a run (run:<id>). First what is read off a watch at the end of one:
 * its distance in km and time (hours, minutes, seconds), with the pace worked out
 * as they're typed against the one aimed for; then what it was (training, a casual
 * or an official race, with its name), its day, the pace aimed for and notes. What
 * is typed is kept until it's saved (useFormDraft). Save checks it and closes;
 * Delete run closes it with Undo.
 */
export function RunForm({ id, date = "", raceId = null }: { id?: string; date?: string; raceId?: string | null }) {
  const { data, loadError, hidden, today } = useFitness();
  const { closePanel } = useAppView();
  const [round, setRound] = useState(0);
  const run = id && !hidden.has(id) ? data?.runs.find((r) => r.id === id) : undefined;
  if (id && !run)
    return (
      <Sheet title={data || loadError ? "Run not found" : "Run"} onClose={closePanel}>
        {data || loadError ? (
          <p className={ui.muted}>{loadError || "It may have been deleted, on this device or another."}</p>
        ) : (
          <FormLoading label="Loading the run…" />
        )}
      </Sheet>
    );
  // A new run is filled in from the goals and the race, so it waits for them.
  if (!data && !loadError)
    return (
      <Sheet title="Log a run" onClose={closePanel}>
        <FormLoading label="Loading your goals…" />
      </Sheet>
    );
  // A race that has its result already gets a run of its own.
  const race =
    !run && raceId && !hidden.has(raceId) && !data?.runs.some((r) => r.raceId === raceId && !hidden.has(r.id))
      ? (data?.races.find((r) => r.id === raceId) ?? null)
      : null;
  return (
    <Sheet title={run ? "Run" : "Log a run"} onClose={closePanel} keepTyped>
      <RunFormBody
        key={round}
        run={run}
        race={race}
        date={isDay(date) && date <= today ? date : today}
        startedOver={round > 0}
        onStartOver={() => setRound((n) => n + 1)}
      />
    </Sheet>
  );
}
