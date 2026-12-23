"use client";
import { useId, useRef, useState, type FormEvent } from "react";
import { ChevronDownIcon, PillIcon, PlusIcon, TrashIcon } from "@/components/common/icons";
import { Alert, Button } from "@/components/common/ui";
import ui from "@/components/common/ui.module.css";
import { useAppView } from "@/hooks/useAppView";
import {
  cardLabels,
  fitnessLimits,
  formatNumber,
  formatSeconds,
  parseCount,
  restChoices,
  tidy,
  todayCards,
} from "@/lib/fitness-types";
import { supplementUndoId, useFitness } from "./fitness-data";
import { selectOnFocus } from "./parts";
import { stopRest } from "./RestTimer";
import { Sheet } from "./Sheet";
import styles from "./Fitness.module.css";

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

/** Daily goal (panel goals): the water Today measures each day against. */
export function GoalsDialog() {
  const { data, updateGoals } = useFitness();
  const { closePanel } = useAppView();
  const [errors, setErrors] = useState<{ water?: string }>({});
  const form = useRef<HTMLFormElement>(null);
  const id = useId();
  const goals = data?.goals;

  function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    const water = parseCount(String(formData.get("water") ?? ""));
    const found: typeof errors = {};
    if (water === null || water < fitnessLimits.waterGoalMin || water > fitnessLimits.waterGoalMax)
      found.water = `Enter from ${formatNumber(fitnessLimits.waterGoalMin)} to ${formatNumber(fitnessLimits.waterGoalMax)} ml.`;
    setErrors(found);
    if (found.water) {
      requestAnimationFrame(() => form.current?.querySelector<HTMLElement>("[aria-invalid='true']")?.focus());
      return;
    }
    if (water !== goals?.waterMl) updateGoals({ waterMl: water! });
    closePanel();
  }

  return (
    <Sheet title="Daily goal" onClose={closePanel} keepTyped>
      {/* Keyed by the goals, so the field starts with them once they have loaded. */}
      <form key={goals ? "loaded" : "loading"} ref={form} className={styles.form} onSubmit={save} noValidate>
        {errors.water && <Alert>Check the field marked below.</Alert>}
        <label className={styles.field}>
          Water
          <span className={styles.entryField}>
            <input
              name="water"
              inputMode="numeric"
              autoComplete="off"
              defaultValue={goals?.waterMl}
              data-autofocus
              onFocus={selectOnFocus}
              aria-label="Water in ml"
              aria-invalid={!!errors.water || undefined}
              aria-describedby={errors.water ? `${id}-water` : undefined}
            />
            <span className={styles.entryUnit} aria-hidden="true">
              ml
            </span>
          </span>
          {errors.water && (
            <p id={`${id}-water`} className={styles.fieldError}>
              {errors.water}
            </p>
          )}
        </label>
        <div className={ui.actions}>
          <Button variant="primary" type="submit" disabled={!goals}>
            Save
          </Button>
        </div>
      </form>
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
