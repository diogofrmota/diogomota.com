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
import { Spinner } from "@/components/common/Spinner";
import { Alert, Button } from "@/components/common/ui";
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
  todayCards,
  type Goals,
} from "@/lib/fitness-types";
import { supplementUndoId, useFitness } from "./fitness-data";
import { selectOnFocus, type Metric } from "./parts";
import { stopRest } from "./RestTimer";
import { Sheet } from "./Sheet";
import styles from "./Fitness.module.css";
import look from "./Today.module.css";

/**
 * Supplements (panel supplements): the ones taken each day, ticked off on
 * Today, each with a bin (at once, with Undo here); Add one, by its name.
 */
export function SupplementsDialog() {
  const { data, hidden, createSupplement, removeSupplement, undo } = useFitness();
  const { closePanel } = useAppView();
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const id = useId();
  const nameField = useRef<HTMLInputElement>(null);
  const all = data?.supplements ?? [];
  const supplements = all.filter((s) => !hidden.has(supplementUndoId(s.id)));
  const removed = all.find((s) => undo.pending?.id === supplementUndoId(s.id));
  const full = supplements.length >= fitnessLimits.supplements;

  function add(e: FormEvent) {
    e.preventDefault();
    const tidied = tidy(name);
    if (!tidied) {
      setError("Enter the supplement's name, like Creatine.");
      nameField.current?.focus();
      return;
    }
    if (full) return;
    setError("");
    createSupplement({
      id: crypto.randomUUID(),
      name: tidied.slice(0, fitnessLimits.supplementName),
      createdAt: new Date().toISOString(),
    });
    setName("");
    nameField.current?.focus();
  }

  // A link to it before supplements were allowed to be kept: Today asks.
  if (data && !data.healthConsent) return null;
  return (
    <Sheet title="Supplements" onClose={closePanel}>
      <p className={styles.sheetLead}>What you take each day, to tick off on Today.</p>
      {supplements.length > 0 && (
        <ul className={styles.supplementList} aria-label="Your supplements">
          {supplements.map((supplement) => (
            <li key={supplement.id}>
              <span className={styles.rowIcon} aria-hidden="true">
                <PillIcon />
              </span>
              <span className={styles.rowText}>
                <span className={styles.rowTitle}>{supplement.name}</span>
              </span>
              <button
                type="button"
                className={styles.iconButton}
                aria-label={`Remove ${supplement.name}`}
                onClick={() =>
                  undo.schedule({
                    label: `Removed “${supplement.name}”`,
                    id: supplementUndoId(supplement.id),
                    commit: () => removeSupplement(supplement.id),
                  })
                }
              >
                <TrashIcon />
              </button>
            </li>
          ))}
        </ul>
      )}
      {removed && (
        // Its Undo waits while the pointer or focus is on it, as the page's does.
        <div role="status" className={styles.removed} {...undo.hold}>
          {removed.name} removed.
          <Button variant="quiet" onClick={undo.undo}>
            Undo
          </Button>
        </div>
      )}
      <form className={styles.addSupplement} onSubmit={add} noValidate>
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
        <Button type="submit" variant="primary" disabled={full}>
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

function GoalsForm({ goals, health, latestKg }: { goals: Goals; health: boolean; latestKg: number | null }) {
  const { updateGoals } = useFitness();
  const { closePanel } = useAppView();
  const [errors, setErrors] = useState<Partial<Record<GoalField, string>>>({});
  const form = useRef<HTMLFormElement>(null);
  const id = useId();
  // As they were when the form opened: only what is changed from them is saved, not what another device changed since.
  const [base] = useState(goals);
  const limits = fitnessLimits;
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
          text: typed(base.steps),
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
          text: typed(base.waterMl),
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
          text: typed(base.workoutsWeek),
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
          text: typed(base.runWeekM, 1000),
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
      note: "Leave one empty for no goal. Races and lifts have goals of their own, in Workouts and Progress.",
      fields: [
        {
          name: "runPaceS",
          label: "Training pace",
          says: "Training pace in minutes a km",
          unit: "/km",
          metric: "running",
          icon: <ClockIcon />,
          text: base.runPaceS === null ? "" : formatDuration(base.runPaceS),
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
    closePanel();
  }

  return (
    <form ref={form} className={styles.form} onSubmit={save} noValidate>
      {Object.keys(errors).length > 0 && <Alert>Check the fields marked below.</Alert>}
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
      <div className={ui.actions}>
        <Button variant="primary" type="submit">
          Save
        </Button>
      </div>
    </form>
  );
}

/**
 * Your goals (panel goals): steps and water a day, workouts and distance a
 * week, the pace of a training run, and, once it may be kept, the body weight.
 */
export function GoalsDialog() {
  const { data } = useFitness();
  const { closePanel } = useAppView();
  return (
    <Sheet title="Your goals" onClose={closePanel} keepTyped>
      {data ? (
        <GoalsForm
          goals={data.goals}
          health={data.healthConsent}
          latestKg={data.days.findLast((day) => day.weightKg !== null)?.weightKg ?? null}
        />
      ) : (
        <Spinner label="Loading your goals…" />
      )}
    </Sheet>
  );
}

/** Cards on Today (panel cards): which of them to show. What was logged in a hidden one is kept. */
export function CardsDialog() {
  const { data, updateSettings } = useFitness();
  const { closePanel } = useAppView();
  if (!data) return null;
  const hidden = data.settings.hiddenCards;
  return (
    <Sheet title="Cards on Today" onClose={closePanel}>
      <p className={styles.sheetLead}>Untick what you don&rsquo;t use. What you logged there is kept.</p>
      <ul className={styles.checklist}>
        {todayCards.map((card) => (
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
      <div className={ui.actions}>
        <Button variant="primary" onClick={closePanel}>
          Done
        </Button>
      </div>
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
      <div className={ui.actions}>
        <Button variant="primary" onClick={closePanel}>
          Done
        </Button>
      </div>
    </Sheet>
  );
}
