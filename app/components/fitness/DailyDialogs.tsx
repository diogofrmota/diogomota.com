"use client";
import { useId, useRef, useState, type FormEvent } from "react";
import {
  ChevronDownIcon,
  ClockIcon,
  DropIcon,
  DumbbellIcon,
  PillIcon,
  PlusIcon,
  ScaleIcon,
  ShoeIcon,
  StepsIcon,
  TrashIcon,
} from "@/components/common/icons";
import { Alert, Button, SrOnly } from "@/components/common/ui";
import ui from "@/components/common/ui.module.css";
import { useAppView } from "@/hooks/useAppView";
import {
  cardLabels,
  fitnessLimits,
  formatDuration,
  formatNumber,
  formatSeconds,
  parseCount,
  parseDecimal,
  parsePace,
  restChoices,
  roundTo,
  tidy,
  dayCards,
  defaultGoals,
  type Goals,
} from "@/lib/fitness-types";
import { supplementUndoId, useFitness } from "./fitness-data";
import { useFormDraft } from "./form-guards";
import { InlineUndo } from "./InlineUndo";
import { DraftNote, FormFooter, selectOnFocus, type Metric } from "./parts";
import { stopRest } from "./RestTimer";
import { Sheet } from "./Sheet";
import styles from "./Fitness.module.css";
import look from "./Day.module.css";

/**
 * Supplements (panel supplements): the ones taken each day, ticked off in
 * Diet, each with a bin (at once, with Undo in its place); Add one, by its name.
 */
export function SupplementsDialog() {
  const { data, hidden, createSupplement, removeSupplement, undo } = useFitness();
  const { closePanel } = useAppView();
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const id = useId();
  const nameField = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const added = useRef(-Infinity);
  const all = data?.supplements ?? [];
  const supplements = all.filter((s) => !hidden.has(supplementUndoId(s.id)));
  const full = supplements.length >= fitnessLimits.supplements;

  function add(e: FormEvent) {
    e.preventDefault();
    const tidied = tidy(name);
    if (!tidied) {
      // The second tap of a double tap on Add: the first one emptied the field.
      if (e.timeStamp - added.current < 500) return;
      setError("Enter the supplement's name, like Creatine.");
      nameField.current?.focus();
      return;
    }
    if (full) return;
    setError("");
    added.current = e.timeStamp;
    createSupplement({
      id: crypto.randomUUID(),
      name: tidied.slice(0, fitnessLimits.supplementName),
      createdAt: new Date().toISOString(),
    });
    setName("");
    nameField.current?.focus();
  }

  // Opened by its address: once it has loaded, so it doesn't grow. Before supplements were allowed to be kept, Diet asks.
  if (!data?.healthConsent) return null;
  return (
    <Sheet title="Supplements" onClose={closePanel}>
      <p className={styles.sheetLead}>What you take each day, to tick off in Diet.</p>
      {all.length > 0 && (
        // Focused once one is removed, its bin gone with it: Tab goes on from here.
        <ul ref={list} tabIndex={-1} className={styles.supplementList} aria-label="Your supplements">
          {all.map((supplement) =>
            hidden.has(supplementUndoId(supplement.id)) ? (
              <li key={supplement.id} className={look.removedRow}>
                <InlineUndo id={supplementUndoId(supplement.id)}>{supplement.name} removed.</InlineUndo>
              </li>
            ) : (
              <li key={supplement.id}>
                <span className={styles.rowIcon} aria-hidden="true">
                  <PillIcon />
                </span>
                <span className={styles.rowText}>
                  <span className={look.rowName}>{supplement.name}</span>
                </span>
                <button
                  type="button"
                  className={styles.iconButton}
                  aria-label={`Remove ${supplement.name}`}
                  onClick={() => {
                    undo.schedule({
                      label: `Removed “${supplement.name}”`,
                      id: supplementUndoId(supplement.id),
                      commit: () => removeSupplement(supplement.id),
                    });
                    list.current?.focus({ preventScroll: true });
                  }}
                >
                  <TrashIcon />
                </button>
              </li>
            ),
          )}
        </ul>
      )}
      <form className={styles.addSupplement} data-metric="supplements" onSubmit={add} noValidate>
        <label className={styles.field}>
          Name
          <input
            ref={nameField}
            value={name}
            placeholder="Creatine"
            maxLength={fitnessLimits.supplementName}
            autoComplete="off"
            disabled={full}
            enterKeyHint="done"
            data-autofocus
            aria-invalid={!!error || undefined}
            aria-describedby={error ? `${id}-error` : undefined}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <Button type="submit" className={styles.soft} disabled={full}>
          <PlusIcon />
          Add
        </Button>
        {error && (
          <p id={`${id}-error`} className={styles.fieldError}>
            {error}
          </p>
        )}
        {full && <p className={ui.muted}>You can keep up to {fitnessLimits.supplements} supplements.</p>}
      </form>
    </Sheet>
  );
}

type GoalField = "steps" | "waterMl" | "workoutsWeek" | "runWeekM" | "runPaceS" | "weightKg";
type GoalInput = {
  name: GoalField;
  label: string;
  /** All of it, for a screen reader. */
  says: string;
  unit?: string;
  metric: Metric;
  icon: React.ReactNode;
  /** How it is typed. */
  text: string;
  placeholder?: string;
  decimal?: boolean;
  /** A goal that can be left empty, for none. */
  optional?: boolean;
  /** What is typed as it is kept; null when it can't be. */
  read: (text: string) => number | null;
  invalid: string;
};

const within = (value: number | null, min: number, max: number) =>
  value !== null && value >= min && value <= max ? value : null;
const typed = (value: number | null, per = 1) => (value === null ? "" : String(value / per));

/** The goals typed that may wait in this browser: never the weight, which is health data. */
const draftedGoals = ["steps", "waterMl", "workoutsWeek", "runWeekM", "runPaceS"] as const;
type GoalsDraft = Record<(typeof draftedGoals)[number], string>;
const isGoalsDraft = (value: unknown): value is GoalsDraft =>
  !!value && draftedGoals.every((name) => typeof (value as Partial<GoalsDraft>)[name] === "string");

function GoalsForm({
  goals,
  health,
  latestKg,
  onStartOver,
}: {
  goals: Goals;
  health: boolean;
  latestKg: number | null;
  onStartOver: () => void;
}) {
  const { updateGoals } = useFitness();
  const { closePanel } = useAppView();
  const [errors, setErrors] = useState<Partial<Record<GoalField, string>>>({});
  const form = useRef<HTMLFormElement>(null);
  const id = useId();
  // As they were when the form opened: only what is changed from them is saved, not what another device changed since.
  const [base] = useState(goals);
  const draft = useFormDraft(
    "goals",
    "all",
    {
      steps: typed(base.steps),
      waterMl: typed(base.waterMl),
      workoutsWeek: typed(base.workoutsWeek),
      runWeekM: typed(base.runWeekM, 1000),
      runPaceS: base.runPaceS === null ? "" : formatDuration(base.runPaceS),
    },
    isGoalsDraft,
  );
  const limits = fitnessLimits;
  const untouched = Object.entries(defaultGoals).every(([name, value]) => base[name as keyof Goals] === value);
  const groups: { title: string; note?: string; fields: GoalInput[] }[] = [
    {
      title: "Each day",
      fields: [
        {
          name: "steps",
          label: "Steps",
          says: "Steps a day",
          metric: "steps",
          icon: <StepsIcon />,
          text: draft.start.steps,
          read: (text) => within(parseCount(text), limits.stepsGoalMin, limits.stepsGoalMax),
          invalid: `Enter from ${formatNumber(limits.stepsGoalMin)} to ${formatNumber(limits.stepsGoalMax)} steps.`,
        },
        {
          name: "waterMl",
          label: "Water",
          says: "Water in ml",
          unit: "ml",
          metric: "water",
          icon: <DropIcon />,
          text: draft.start.waterMl,
          read: (text) => within(parseCount(text), limits.waterGoalMin, limits.waterGoalMax),
          invalid: `Enter from ${formatNumber(limits.waterGoalMin)} to ${formatNumber(limits.waterGoalMax)} ml.`,
        },
      ],
    },
    {
      title: "Each week",
      fields: [
        {
          name: "workoutsWeek",
          label: "Workouts",
          says: "Workouts a week",
          metric: "lifting",
          icon: <DumbbellIcon />,
          text: draft.start.workoutsWeek,
          read: (text) => within(parseCount(text), 1, limits.workoutsWeekMax),
          invalid: `Enter from 1 to ${limits.workoutsWeekMax} workouts.`,
        },
        {
          name: "runWeekM",
          label: "Distance run",
          says: "Distance run in km a week",
          unit: "km",
          metric: "running",
          icon: <ShoeIcon />,
          text: draft.start.runWeekM,
          placeholder: "No goal",
          decimal: true,
          optional: true,
          read: (text) => {
            const km = parseDecimal(text);
            return within(km === null ? null : Math.round(km * 1000), limits.runWeekMinM, limits.runWeekMaxM);
          },
          invalid: `Enter from ${limits.runWeekMinM / 1000} to ${limits.runWeekMaxM / 1000} km.`,
        },
      ],
    },
    {
      title: "In the long run",
      note: `Distance${health ? ", pace and goal weight" : " and pace"} can stay empty. Don’t track steps or water? Untick them in Choose cards.`,
      fields: [
        {
          name: "runPaceS",
          label: "Training pace",
          says: "Training pace in minutes a km",
          unit: "/km",
          metric: "running",
          icon: <ClockIcon />,
          text: draft.start.runPaceS,
          placeholder: "5:30",
          optional: true,
          read: parsePace,
          invalid: `Enter from ${formatDuration(limits.paceMinS)} to ${formatDuration(limits.paceMaxS)} a km, like 5:30.`,
        },
        ...(health
          ? [
              {
                name: "weightKg",
                label: "Goal weight",
                says: "Goal weight in kg",
                unit: "kg",
                metric: "weight",
                icon: <ScaleIcon />,
                text: typed(base.weightKg),
                placeholder: "No goal",
                decimal: true,
                optional: true,
                read: (text) => {
                  const kg = within(parseDecimal(text), limits.bodyWeightMin, limits.bodyWeightMax);
                  return kg === null ? null : roundTo(kg, 0.1);
                },
                invalid: `Enter from ${limits.bodyWeightMin} to ${limits.bodyWeightMax} kg.`,
              } satisfies GoalInput,
            ]
          : []),
      ],
    },
  ];

  function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    const found: typeof errors = {};
    const changed: Partial<Goals> = {};
    for (const field of groups.flatMap((group) => group.fields)) {
      const text = String(formData.get(field.name) ?? "").trim();
      const value = text ? field.read(text) : null;
      if (value === null && (text || !field.optional)) found[field.name] = field.invalid;
      else if (value !== base[field.name]) Object.assign(changed, { [field.name]: value });
    }
    setErrors(found);
    if (Object.keys(found).length) {
      requestAnimationFrame(() => form.current?.querySelector<HTMLElement>("[aria-invalid='true']")?.focus());
      return;
    }
    // Where a new goal weight starts from: the last weigh-in.
    if (changed.weightKg !== undefined) changed.weightStartKg = changed.weightKg === null ? null : latestKg;
    if (Object.keys(changed).length) updateGoals(changed);
    draft.drop();
    closePanel();
  }

  return (
    <form
      ref={form}
      className={styles.form}
      onSubmit={save}
      onChange={(e) => {
        const now = new FormData(e.currentTarget);
        draft.keep(Object.fromEntries(draftedGoals.map((name) => [name, String(now.get(name) ?? "")])) as GoalsDraft);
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
      {untouched && <p className={styles.sheetLead}>These are only a start. Change them to suit you.</p>}
      {groups.map((group) => (
        <fieldset key={group.title} className={look.goalGroup}>
          <legend>{group.title}</legend>
          {group.fields.map((field) => (
            <label key={field.name} className={styles.field} data-metric={field.metric}>
              <span className={look.goalLabel}>
                {field.icon}
                {field.label}
              </span>
              <span className={styles.entryField}>
                <input
                  name={field.name}
                  // A pace needs its colon, which the number keyboards don't have.
                  inputMode={field.name === "runPaceS" ? "text" : field.decimal ? "decimal" : "numeric"}
                  autoComplete="off"
                  defaultValue={field.text}
                  placeholder={field.placeholder}
                  data-autofocus={field.name === "steps" || undefined}
                  onFocus={selectOnFocus}
                  aria-label={field.says}
                  aria-invalid={!!errors[field.name] || undefined}
                  aria-describedby={errors[field.name] ? `${id}-${field.name}` : undefined}
                />
                {field.unit && (
                  <span className={styles.entryUnit} aria-hidden="true">
                    {field.unit}
                  </span>
                )}
              </span>
              {errors[field.name] && (
                <span id={`${id}-${field.name}`} className={styles.fieldError}>
                  {errors[field.name]}
                </span>
              )}
            </label>
          ))}
          {group.note && <p className={styles.sheetNote}>{group.note}</p>}
        </fieldset>
      ))}
      <FormFooter />
    </form>
  );
}

/** While the goals load: the sheet as tall as it will be, so it doesn't jump. */
function GoalsSkeleton() {
  return (
    <div className={look.greyForm} role="status">
      <SrOnly>Loading your goals…</SrOnly>
      {Array.from({ length: 4 }, (_, i) => (
        <span key={i} className={`${styles.skeleton} ${look.greyField}`} />
      ))}
    </div>
  );
}

/**
 * Your goals (panel goals): steps and water a day, workouts and distance a
 * week, the pace of a training run, and, once it may be kept, the body weight.
 */
export function GoalsDialog() {
  const { data } = useFitness();
  const { closePanel } = useAppView();
  const [startedOver, setStartedOver] = useState(0);
  return (
    <Sheet title="Your goals" onClose={closePanel} keepTyped>
      {data ? (
        <GoalsForm
          key={startedOver}
          onStartOver={() => setStartedOver((n) => n + 1)}
          goals={data.goals}
          health={data.healthConsent}
          latestKg={data.days.findLast((day) => day.weightKg !== null)?.weightKg ?? null}
        />
      ) : (
        <GoalsSkeleton />
      )}
    </Sheet>
  );
}

/** Choose cards (panel cards): which of what is logged each day to show in Diet and Workout. What was logged in a hidden one is kept. */
export function CardsDialog() {
  const { data, updateSettings } = useFitness();
  const { closePanel } = useAppView();
  if (!data) return null;
  const hidden = data.settings.hiddenCards;
  return (
    <Sheet title="Choose cards" onClose={closePanel}>
      <p className={styles.sheetLead}>Untick what you don&rsquo;t use. Its goal goes too; what you logged is kept.</p>
      <ul className={styles.checklist}>
        {dayCards.map((card) => (
          <li key={card}>
            <label className={styles.check}>
              <input
                type="checkbox"
                checked={!hidden.includes(card)}
                onChange={(e) =>
                  updateSettings({
                    hiddenCards: e.target.checked ? hidden.filter((c) => c !== card) : [...hidden, card],
                  })
                }
              />
              <span>{cardLabels[card]}</span>
            </label>
          </li>
        ))}
      </ul>
      <FormFooter save="Done" onSave={closePanel} />
    </Sheet>
  );
}

/** Rest timer (panel rest): how long the rest between sets is, or none, and whether its end is heard. */
export function RestDialog() {
  const { data, updateSettings } = useFitness();
  const { closePanel } = useAppView();
  if (!data) return null;
  const { restSeconds, restSound } = data.settings;
  // One saved elsewhere that isn't among the choices is shown too.
  const choices = [...new Set([...restChoices, ...(restSeconds ? [restSeconds] : [])])].sort((a, b) => a - b);
  return (
    <Sheet title="Rest timer" onClose={closePanel}>
      <p className={styles.sheetLead}>Starts when you tick a set off in today&rsquo;s workout.</p>
      <label className={styles.field}>
        Rest between sets
        <span className={styles.select}>
          <select
            value={restSeconds}
            onChange={(e) => {
              const seconds = Number(e.target.value);
              if (!seconds) stopRest();
              updateSettings({ restSeconds: seconds });
            }}
          >
            <option value={0}>Off</option>
            {choices.map((seconds) => (
              <option key={seconds} value={seconds}>
                {seconds < 60 ? formatSeconds(seconds) : `${formatSeconds(seconds)} min`}
              </option>
            ))}
          </select>
          <ChevronDownIcon />
        </span>
      </label>
      <label className={styles.check}>
        <input
          type="checkbox"
          checked={restSound}
          disabled={!restSeconds}
          onChange={(e) => updateSettings({ restSound: e.target.checked })}
        />
        <span>Sound and vibration when it&rsquo;s over</span>
      </label>
      <p className={styles.sheetNote}>Where your device allows it. A locked phone stays silent.</p>
      <FormFooter save="Done" onSave={closePanel} />
    </Sheet>
  );
}
