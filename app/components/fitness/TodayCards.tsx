"use client";
import { useId, useState, type FormEvent } from "react";
import { DropIcon, MinusIcon, PillIcon, PlusIcon, ScaleIcon, StepsIcon } from "@/components/common/icons";
import { successPulse } from "@/components/common/motion";
import { Button } from "@/components/common/ui";
import ui from "@/components/common/ui.module.css";
import { useAppView } from "@/hooks/useAppView";
import { shareOf, weightProgress } from "@/lib/fitness-goals";
import {
  dayOf,
  fitnessLimits,
  formatKg,
  formatMl,
  formatNumber,
  parseCount,
  parseDecimal,
  previousWeight,
  roundTo,
  shortDate,
  waterAmounts,
  type FitnessData,
} from "@/lib/fitness-types";
import { useFitness } from "./fitness-data";
import { CardHeader, FoldButton, FoldedCard, GoalBar, selectOnFocus, useFold } from "./parts";
import styles from "./Fitness.module.css";
import look from "./Today.module.css";

/** Steps added with a tap: a short walk, a longer one. */
const stepAmounts = [1000, 2500] as const;

/** A goal just met: its card pulses once, folded or not by then (`id` is its heading's). */
function celebrate(id: string) {
  requestAnimationFrame(() => successPulse(document.getElementById(id)?.closest("section")));
}

/** The goal, a tap away from the card it is for. */
function GoalButton({ children }: { children: React.ReactNode }) {
  const { openPanel } = useAppView();
  return (
    <Button variant="quiet" className={styles.cardAction} onClick={() => openPanel("goals")}>
      {children}
    </Button>
  );
}

/** What is left of a goal, or that it is met. */
const toGo = (left: number, format: (value: number) => string) =>
  left > 0 ? `${format(left)} to go` : left < 0 ? `Goal met, and ${format(-left)} more` : "Goal met";

/** Steps: the day's total against the goal, typed as the phone or watch says it, or added to with a tap. */
export function Steps({ day, data }: { day: string; data: FitnessData }) {
  const { updateDay } = useFitness();
  const id = useId();
  const logged = dayOf(data.days, day).steps;
  const steps = logged ?? 0;
  const goal = data.goals.steps;
  const [text, setText] = useState(logged === null ? "" : String(logged));
  const [error, setError] = useState("");
  // What is logged changed (a chip, another device): the field follows.
  const [shown, setShown] = useState(logged);
  if (shown !== logged) {
    setShown(logged);
    setText(logged === null ? "" : String(logged));
    setError("");
  }
  const celebrateIf = (next: number) => {
    if (steps < goal && next >= goal) celebrate(id);
  };
  function save(e: FormEvent) {
    e.preventDefault();
    const typed = text.trim() ? parseCount(text) : null;
    if (text.trim() && (typed === null || typed > fitnessLimits.steps)) {
      setError(`Enter a whole number up to ${formatNumber(fitnessLimits.steps)}, like 8,500.`);
      return;
    }
    setError("");
    setText(typed === null ? "" : String(typed));
    updateDay(day, () => ({ steps: typed }));
    celebrateIf(typed ?? 0);
  }
  return (
    <section className={styles.card} data-metric="steps" data-done={steps >= goal || undefined} aria-labelledby={id}>
      <CardHeader
        id={id}
        icon={<StepsIcon />}
        title="Steps"
        action={<GoalButton>Goal {formatNumber(goal)}</GoalButton>}
      />
      <p className={styles.amount}>
        <data className={styles.big} value={steps}>
          {formatNumber(steps)}
        </data>{" "}
        <span className={styles.of}>of {formatNumber(goal)}</span>
      </p>
      <GoalBar value={steps} goal={goal} />
      <p className={styles.cardNote}>
        {logged === null ? "Copy the total from your phone or watch." : toGo(goal - steps, formatNumber)}
      </p>
      <form className={styles.entry} onSubmit={save} noValidate>
        <span className={styles.entryField}>
          <input
            aria-label="Steps"
            aria-invalid={!!error || undefined}
            aria-describedby={error ? `${id}-error` : undefined}
            value={text}
            placeholder="The day's total"
            inputMode="numeric"
            autoComplete="off"
            enterKeyHint="done"
            onFocus={selectOnFocus}
            onChange={(e) => setText(e.target.value)}
          />
        </span>
        <Button type="submit" disabled={text.trim() === (logged === null ? "" : String(logged))}>
          Save
        </Button>
        {error && (
          <p id={`${id}-error`} className={styles.fieldError}>
            {error}
          </p>
        )}
      </form>
      <div className={look.quickRow}>
        {stepAmounts.map((more) => (
          <button
            key={more}
            type="button"
            className={look.quick}
            aria-label={`Add ${formatNumber(more)} steps`}
            disabled={steps + more > fitnessLimits.steps}
            onClick={() => {
              updateDay(day, (d) => ({ steps: Math.min(fitnessLimits.steps, (d.steps ?? 0) + more) }));
              celebrateIf(steps + more);
            }}
          >
            <PlusIcon />
            {formatNumber(more)}
          </button>
        ))}
      </div>
    </section>
  );
}

/** A glass, filled as far as the day's water is along its goal; it ripples for a moment as it changes. */
function Glass({ water, goal }: { water: number; goal: number }) {
  const level = shareOf(water, goal);
  return (
    <span className={look.glass} aria-hidden="true">
      <span
        className={look.water}
        data-empty={water <= 0 || undefined}
        style={{ "--level": level } as React.CSSProperties}
      >
        {/* Keyed by the amount, so each glass more starts the ripple again. */}
        <svg key={water} className={look.wave} viewBox="0 0 200 10" preserveAspectRatio="none">
          <path d="M0 5 Q12.5 0 25 5 T50 5 T75 5 T100 5 T125 5 T150 5 T175 5 T200 5 V10 H0Z" />
        </svg>
      </span>
      <span className={look.marks} />
    </span>
  );
}

/** Water: the day's, against the goal, with a glass or a bottle more (or less) a tap away. */
export function Water({ day, data }: { day: string; data: FitnessData }) {
  const { updateDay } = useFitness();
  const id = useId();
  const water = dayOf(data.days, day).waterMl;
  const goal = data.goals.waterMl;
  const [glass] = waterAmounts;
  return (
    <section className={styles.card} data-metric="water" data-done={water >= goal || undefined} aria-labelledby={id}>
      <CardHeader id={id} icon={<DropIcon />} title="Water" action={<GoalButton>Goal {formatMl(goal)}</GoalButton>} />
      <div className={look.waterBody}>
        <div className={look.waterText}>
          <p className={styles.amount}>
            <data className={styles.big} value={water}>
              {formatNumber(water)}
            </data>{" "}
            <span className={styles.of}>of {formatMl(goal)}</span>
          </p>
          <p className={styles.cardNote}>{toGo(goal - water, formatMl)}</p>
        </div>
        <Glass water={water} goal={goal} />
      </div>
      <div className={look.quickRow}>
        <button
          type="button"
          className={`${look.quick} ${look.less}`}
          aria-label={`${glass} ml less`}
          disabled={water <= 0}
          onClick={() => updateDay(day, (d) => ({ waterMl: Math.max(0, d.waterMl - glass) }))}
        >
          <MinusIcon />
        </button>
        {waterAmounts.map((ml) => (
          <button
            key={ml}
            type="button"
            className={look.quick}
            disabled={water + ml > fitnessLimits.waterMl}
            onClick={() => {
              if (water < goal && water + ml >= goal) celebrate(id);
              updateDay(day, (d) => ({ waterMl: Math.min(fitnessLimits.waterMl, d.waterMl + ml) }));
            }}
          >
            <PlusIcon />
            {formatMl(ml)}
          </button>
        ))}
      </div>
    </section>
  );
}

const readWeight = (text: string) => {
  const kg = parseDecimal(text);
  return kg !== null && kg >= fitnessLimits.bodyWeightMin && kg <= fitnessLimits.bodyWeightMax
    ? roundTo(kg, 0.1)
    : null;
};

/**
 * The day's weight: it starts at what is logged, or at the last weigh-in, a tenth
 * more or less a tap away. Emptied, Save clears what was logged. Keyed by the
 * day and the value, so it starts again when either changes.
 */
function WeightEntry({
  weight,
  previous,
  onSave,
}: {
  weight: number | null;
  previous: number | null;
  onSave: (kg: number | null) => void;
}) {
  const saved = weight === null ? "" : String(weight);
  const [text, setText] = useState(saved || (previous === null ? "" : String(previous)));
  const [error, setError] = useState("");
  const id = useId();
  const kg = readWeight(text);
  const step = (by: number) => {
    const next = kg === null ? null : readWeight(String(roundTo(kg + by, 0.1)));
    if (next === null) return;
    setText(String(next));
    setError("");
  };
  function save(e: FormEvent) {
    e.preventDefault();
    if (text.trim() && kg === null) {
      setError(`Enter a weight from ${fitnessLimits.bodyWeightMin} to ${fitnessLimits.bodyWeightMax} kg, like 78.4.`);
      return;
    }
    setError("");
    onSave(kg);
  }
  return (
    <form className={look.weigh} onSubmit={save} noValidate>
      <button type="button" aria-label="0.1 kg less" disabled={kg === null} onClick={() => step(-0.1)}>
        <MinusIcon />
      </button>
      <span className={look.weighField}>
        <input
          aria-label="Body weight in kg"
          aria-invalid={!!error || undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          value={text}
          placeholder="0.0"
          size={5}
          inputMode="decimal"
          autoComplete="off"
          enterKeyHint="done"
          onFocus={selectOnFocus}
          onChange={(e) => setText(e.target.value)}
        />
        <span aria-hidden="true">kg</span>
      </span>
      <button type="button" aria-label="0.1 kg more" disabled={kg === null} onClick={() => step(0.1)}>
        <PlusIcon />
      </button>
      {error && (
        <p id={`${id}-error`} className={styles.fieldError}>
          {error}
        </p>
      )}
      <Button type="submit" className={look.weighSave} disabled={text.trim() === saved}>
        Save
      </Button>
    </form>
  );
}

/**
 * Body weight: the day's, the change since the last weigh-in, and how far it is
 * to the goal weight. Once logged, the card folds to a line. A change is in the
 * same color up or down: which of them is good is the user's to say.
 */
export function BodyWeight({ day, data }: { day: string; data: FitnessData }) {
  const { updateDay, updateGoals, today } = useFitness();
  const { openPanel } = useAppView();
  const id = useId();
  const weight = dayOf(data.days, day).weightKg;
  const previous = previousWeight(data.days, day);
  const change = weight !== null && previous ? roundTo(weight - previous.weightKg, 0.1) : null;
  const signed = change === null ? "" : `${change > 0 ? "+" : change < 0 ? "−" : "±"}${formatKg(Math.abs(change))}`;
  // As it was on the day shown.
  const progress = weightProgress(
    data.days.filter((other) => other.date <= day),
    data.goals,
  );
  const left = progress && (progress.reached ? "Goal reached" : `${formatKg(progress.leftKg)} to go`);
  const fold = useFold(weight !== null);
  if (fold.folded)
    return (
      <FoldedCard id={id} icon={<ScaleIcon />} title="Body weight" toggle={fold.toggle} onOpen={fold.unfold}>
        <span className={styles.foldedAmount}>{formatKg(weight!)}</span>
        {change !== null && (
          <span className={styles.change}>
            {signed}
            <span className={ui.srOnly}> since {shortDate(previous!.date, today)}</span>
          </span>
        )}
      </FoldedCard>
    );
  return (
    <section className={styles.card} data-metric="weight" data-done={weight !== null || undefined} aria-labelledby={id}>
      <CardHeader
        id={id}
        icon={<ScaleIcon />}
        title="Body weight"
        action={
          fold.open && (
            <span className={look.end}>
              <FoldButton toggle={fold.toggle} onFold={fold.fold} />
            </span>
          )
        }
      />
      <WeightEntry
        key={`${day}:${weight}`}
        weight={weight}
        previous={previous?.weightKg ?? null}
        onSave={(kg) => {
          updateDay(day, () => ({ weightKg: kg }));
          if (kg === null) return;
          // A goal set before the first weigh-in: this is where it starts from.
          if (data.goals.weightKg !== null && data.goals.weightStartKg === null) updateGoals({ weightStartKg: kg });
          fold.fold();
          if (weight === null) celebrate(id);
        }}
      />
      <p className={`${styles.cardNote} ${look.weighNote}`}>
        {weight === null
          ? previous
            ? `Last: ${formatKg(previous.weightKg)} on ${shortDate(previous.date, today)}`
            : "Weigh yourself at the same time each day, for a steady line."
          : change === null
            ? "Your first weigh-in."
            : change === 0
              ? `The same as on ${shortDate(previous!.date, today)}`
              : `${signed} since ${shortDate(previous!.date, today)}`}
      </p>
      {progress && <GoalBar value={progress.share} goal={1} />}
      <div className={look.goalRow}>
        {left && <span>{left}</span>}
        <Button variant="quiet" onClick={() => openPanel("goals")}>
          {data.goals.weightKg === null ? "Set a goal weight" : `Goal ${formatKg(data.goals.weightKg)}`}
        </Button>
      </div>
    </section>
  );
}

/** The supplements, ticked off for the day, or all at once; Edit (or Add supplements) opens the list of them. */
export function Supplements({ day, data }: { day: string; data: FitnessData }) {
  const { data: all, updateDay } = useFitness();
  const { openPanel } = useAppView();
  const id = useId();
  const { supplements } = data;
  // One waiting for its Undo isn't shown, but its tick is kept, in case it comes back.
  const known = new Set(all?.supplements.map((s) => s.id));
  const taken = new Set(dayOf(data.days, day).taken);
  const count = supplements.filter((s) => taken.has(s.id)).length;
  const allTaken = supplements.length > 0 && count === supplements.length;
  const fold = useFold(allTaken);
  const tick = (ids: string[], on: boolean) => {
    updateDay(day, (d) => ({
      taken: [...d.taken.filter((t) => !ids.includes(t) && known.has(t)), ...(on ? ids : [])],
    }));
    // The last one taken: the card folds to its line.
    if (on && supplements.every((s) => taken.has(s.id) || ids.includes(s.id))) {
      fold.fold();
      celebrate(id);
    }
  };
  if (fold.folded)
    return <FoldedCard id={id} icon={<PillIcon />} title="Supplements" toggle={fold.toggle} onOpen={fold.unfold} />;
  return (
    <section className={styles.card} data-metric="supplements" data-done={allTaken || undefined} aria-labelledby={id}>
      <CardHeader
        id={id}
        icon={<PillIcon />}
        title="Supplements"
        action={
          supplements.length > 0 && (
            <>
              <Button
                variant="quiet"
                className={styles.cardAction}
                aria-label="Edit supplements"
                onClick={() => openPanel("supplements")}
              >
                Edit
              </Button>
              {fold.open && <FoldButton toggle={fold.toggle} onFold={fold.fold} />}
            </>
          )
        }
      />
      {supplements.length ? (
        <>
          <ul className={look.ticks}>
            {supplements.map((supplement) => (
              <li key={supplement.id}>
                <label className={look.tick}>
                  <input
                    type="checkbox"
                    checked={taken.has(supplement.id)}
                    onChange={(e) => tick([supplement.id], e.target.checked)}
                  />
                  <span>{supplement.name}</span>
                </label>
              </li>
            ))}
          </ul>
          <div className={look.goalRow}>
            <span aria-live="polite">{allTaken ? "All taken." : `${count} of ${supplements.length} taken`}</span>
            {supplements.length - count > 1 && (
              <Button
                variant="quiet"
                onClick={() =>
                  tick(
                    supplements.map((s) => s.id),
                    true,
                  )
                }
              >
                Tick all
              </Button>
            )}
          </div>
        </>
      ) : (
        <>
          <p className={styles.empty}>Add what you take each day, like creatine or vitamin D, to tick it off here.</p>
          <div className={styles.cardActions}>
            <Button onClick={() => openPanel("supplements")}>
              <PlusIcon />
              Add supplements
            </Button>
          </div>
        </>
      )}
    </section>
  );
}
