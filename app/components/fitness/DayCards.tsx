"use client";
import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { DropIcon, MinusIcon, PillIcon, PlusIcon, ScaleIcon, StepsIcon } from "@/components/common/icons";
import { sparkle } from "@/components/common/confetti";
import { successPulse } from "@/components/common/motion";
import { Button, SrOnly } from "@/components/common/ui";
import { useAppView } from "@/hooks/useAppView";
import { shareOf, targetsOn, weightProgress } from "@/lib/fitness-goals";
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
  type Day,
  type DayFields,
  type FitnessData,
} from "@/lib/fitness-types";
import { useDay } from "./day";
import { supplementUndoId, useFitness } from "./fitness-data";
import { InlineUndo } from "./InlineUndo";
import { CardHeader, FoldButton, FoldedCard, GoalBar, selectOnFocus, useFold } from "./parts";
import styles from "./Fitness.module.css";
import look from "./Day.module.css";

/** Steps added with a tap: a short walk, a longer one. */
const stepAmounts = [1000, 2500] as const;

/**
 * A goal just met today: its card pulses once, folded or not by then (`id` is its
 * heading's), and a few sparks fly out of its icon. Not for a day filled in later: it
 * wasn't met just now.
 */
function useCelebrate(id: string) {
  const { isToday } = useDay();
  return () => {
    if (!isToday) return;
    requestAnimationFrame(() => {
      const card = document.getElementById(id)?.closest("section");
      successPulse(card);
      sparkle(card?.querySelector("[data-card-icon]"));
    });
  };
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** What the last Undo offered puts back: taps in a row share one, back to before the first of them. */
let offered: { id: string; value: unknown; also?: () => void } | null = null;

/**
 * Changes one field of a day, at once, and offers its Undo in its card (`undo`,
 * to put where there is room for it). It puts back that field of that day only.
 * `heading` is the card's: once undone from the keyboard, the focus goes to the
 * card's control marked data-after-undo. `still` is what of a value can still be
 * put back.
 */
function useDayChange<Field extends keyof DayFields>(
  day: string,
  field: Field,
  heading: string,
  still: (value: Day[Field]) => Day[Field] = (value) => value,
) {
  const { updateDay, undo } = useFitness();
  const id = `day:${field}:${day}`;
  const pending = undo.pending?.id === id;
  const put = (value: Day[Field]) => updateDay(day, () => ({ [field]: value }) as DayFields);
  /** `also` is what else has to be put back. */
  function change(
    next: (day: Day) => Day[Field],
    label: (before: Day[Field], now: Day[Field]) => string,
    also?: () => void,
  ) {
    let was: { before: Day[Field]; now: Day[Field] } | undefined;
    updateDay(day, (d) => {
      was = { before: d[field], now: next(d) };
      return { [field]: was.now } as DayFields;
    });
    if (!was) return;
    const { now } = was;
    const first = pending && offered?.id === id ? offered : null;
    const before = still(first ? (first.value as Day[Field]) : was.before);
    const alsoBack = first?.also ?? also;
    // Tapped back to where it was: nothing to undo.
    if (same(before, now)) {
      if (pending) undo.commit();
      return;
    }
    offered = { id, value: before, also: alsoBack };
    undo.schedule({
      id,
      label: label(before, now),
      commit: () => {},
      onUndo: () => {
        put(before);
        alsoBack?.();
        requestAnimationFrame(() => {
          if (document.activeElement !== document.body) return;
          const card = document.getElementById(heading)?.closest("section");
          card?.querySelector<HTMLElement>("[data-after-undo]:not(:disabled)")?.focus({ preventScroll: true });
        });
      },
    });
  }
  return { change, pending, undo: <InlineUndo id={id}>{undo.pending?.label}.</InlineUndo> };
}

/** How long, in ms, a card just done stays as it is before it folds: the tick is seen, and a second tap lands on nothing. */
const settleMs = 400;

/** `settle` runs what it is given in a moment; `settling` until then. */
function useSettle() {
  const [settling, setSettling] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  return {
    settling,
    settle: (then: () => void) => {
      clearTimeout(timer.current);
      setSettling(true);
      timer.current = setTimeout(() => {
        setSettling(false);
        then();
      }, settleMs);
    },
  };
}

/** A folded card, with the Undo of what folded it over its end: the line keeps its height. */
function FoldedWithUndo({ undo, pending, children }: { undo: ReactNode; pending: boolean; children: ReactNode }) {
  return (
    <div className={look.foldBox} data-undo={pending || undefined}>
      {children}
      {pending && <div className={look.foldUndo}>{undo}</div>}
    </div>
  );
}

/** The goal, a tap away from the card it is for. */
function GoalButton({ children, ...props }: { children: ReactNode; "aria-label"?: string }) {
  const { openPanel } = useAppView();
  return (
    <Button variant="quiet" className={styles.cardAction} onClick={() => openPanel("goals")} {...props}>
      {children}
    </Button>
  );
}

/** What is left of a goal, or that it is met. */
const toGo = (left: number, format: (value: number) => string) => (left > 0 ? `${format(left)} to go` : "Goal met");

/**
 * Steps: the day's total against the goal. The big number is the field: typed as
 * the phone or watch says it, then Save, which is only there once it changed; or
 * added to with a tap.
 */
export function Steps({ day, data }: { day: string; data: FitnessData }) {
  const id = useId();
  const { change, pending, undo } = useDayChange(day, "steps", id);
  const celebrate = useCelebrate(id);
  const logged = dayOf(data.days, day).steps;
  const steps = logged ?? 0;
  const goal = targetsOn(data, day).steps;
  const written = logged === null ? "" : formatNumber(logged);
  const [text, setText] = useState(written);
  const [error, setError] = useState("");
  // What is logged changed (a chip, another device): the field follows.
  const [shown, setShown] = useState(logged);
  if (shown !== logged) {
    setShown(logged);
    setText(written);
    setError("");
  }
  const count = text.trim() ? parseCount(text) : null;
  const wrong = !!text.trim() && (count === null || count > fitnessLimits.steps);
  const changed = wrong || count !== logged;
  const log = (next: (steps: number) => number | null) => {
    change(
      (d) => next(d.steps ?? 0),
      (before, now) =>
        now === null
          ? "Cleared the steps"
          : now > (before ?? 0)
            ? `Added ${formatNumber(now - (before ?? 0))} steps`
            : `Steps set to ${formatNumber(now)}`,
    );
    if (steps < goal && (next(steps) ?? 0) >= goal) celebrate();
  };
  function save(e: FormEvent) {
    e.preventDefault();
    if (wrong) {
      setError(`Enter a whole number up to ${formatNumber(fitnessLimits.steps)}, like 8,500.`);
      return;
    }
    setError("");
    if (changed) log(() => count);
  }
  return (
    <section
      className={`${styles.card} ${look.card}`}
      data-metric="steps"
      data-done={steps >= goal || undefined}
      aria-labelledby={id}
    >
      <CardHeader
        id={id}
        icon={<StepsIcon />}
        title="Steps"
        action={<GoalButton>Goal {formatNumber(goal)}</GoalButton>}
      />
      <form className={look.amountRow} onSubmit={save} noValidate>
        <p className={look.amount}>
          <input
            className={look.number}
            aria-label="Steps"
            aria-invalid={!!error || undefined}
            aria-describedby={error ? `${id}-error` : undefined}
            value={text}
            placeholder="0"
            size={Math.max(3, text.length)}
            inputMode="numeric"
            autoComplete="off"
            enterKeyHint="done"
            onFocus={selectOnFocus}
            onBlur={() => !changed && setText(written)}
            onChange={(e) => {
              setText(e.target.value);
              setError("");
            }}
          />
          <span className={styles.of}>
            {/* The field has the number, which isn't read as text. */}
            <SrOnly>{formatNumber(steps)} </SrOnly>of {formatNumber(goal)}
          </span>
        </p>
        <div className={look.slot} data-saving={changed || undefined}>
          {undo}
          {changed ? (
            <Button type="submit" className={styles.soft}>
              Save
            </Button>
          ) : (
            !pending && <span className={look.left}>{toGo(goal - steps, formatNumber)}</span>
          )}
        </div>
        {error && (
          <p id={`${id}-error`} className={styles.fieldError}>
            {error}
          </p>
        )}
      </form>
      <GoalBar value={steps} goal={goal} />
      <div className={look.quickRow}>
        {stepAmounts.map((more, i) => (
          <button
            key={more}
            type="button"
            className={look.quick}
            aria-label={`Add ${formatNumber(more)} steps`}
            data-after-undo={i === 0 || undefined}
            disabled={steps + more > fitnessLimits.steps}
            // Over a number typed and not saved yet, it adds to that one.
            onClick={() => log((now) => Math.min(fitnessLimits.steps, (changed && !wrong ? (count ?? 0) : now) + more))}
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
  const id = useId();
  const { change, pending, undo } = useDayChange(day, "waterMl", id);
  const celebrate = useCelebrate(id);
  const water = dayOf(data.days, day).waterMl;
  const goal = targetsOn(data, day).waterMl;
  const [glass] = waterAmounts;
  const pour = (by: number) => {
    change(
      (d) => Math.max(0, Math.min(fitnessLimits.waterMl, d.waterMl + by)),
      (before, now) => (now > before ? `Added ${formatMl(now - before)}` : `Took off ${formatMl(before - now)}`),
    );
    if (water < goal && water + by >= goal) celebrate();
  };
  return (
    <section
      className={`${styles.card} ${look.card}`}
      data-metric="water"
      data-done={water >= goal || undefined}
      aria-labelledby={id}
    >
      <CardHeader
        id={id}
        icon={<DropIcon />}
        title="Water"
        action={<span className={look.end}>{pending ? undo : <GoalButton>Goal {formatMl(goal)}</GoalButton>}</span>}
      />
      <div className={look.amountRow}>
        <p className={look.amount}>
          <data className={look.number} value={water}>
            {formatNumber(water)}
          </data>{" "}
          <span className={styles.of}>of {formatMl(goal)}</span>
        </p>
        <span className={`${look.left} ${look.waterLeft}`}>{toGo(goal - water, formatMl)}</span>
        <Glass water={water} goal={goal} />
      </div>
      <div className={look.quickRow}>
        <button
          type="button"
          className={`${look.quick} ${look.less}`}
          aria-label={`${glass} ml less`}
          disabled={water <= 0}
          onClick={() => pour(-glass)}
        >
          <MinusIcon />
        </button>
        {waterAmounts.map((ml, i) => (
          <button
            key={ml}
            type="button"
            className={look.quick}
            data-after-undo={i === 0 || undefined}
            disabled={water + ml > fitnessLimits.waterMl}
            onClick={() => pour(ml)}
          >
            <PlusIcon />
            {formatMl(ml)}
          </button>
        ))}
      </div>
    </section>
  );
}

/** A body weight as typed, to the nearest 0.1 kg; null when it isn't one. */
export const readWeight = (text: string) => {
  const kg = parseDecimal(text);
  return kg !== null && kg >= fitnessLimits.bodyWeightMin && kg <= fitnessLimits.bodyWeightMax
    ? roundTo(kg, 0.1)
    : null;
};

/**
 * The day's weight: it starts at what is logged, or at the last weigh-in, a tenth
 * more or less a tap away. With none logged, one tap logs what the field says;
 * with one, Save takes the place of `note` once it changed (emptied, it clears
 * it). Keyed by the day and the value, so it starts again when either changes.
 */
function WeightEntry({
  weight,
  previous,
  note,
  onSave,
}: {
  weight: number | null;
  previous: number | null;
  note: ReactNode;
  onSave: (kg: number | null) => void;
}) {
  const [text, setText] = useState(String(weight ?? previous ?? ""));
  const [error, setError] = useState("");
  const id = useId();
  const empty = !text.trim();
  const kg = readWeight(text);
  const step = (by: number) => {
    const next = kg === null ? null : readWeight(String(roundTo(kg + by, 0.1)));
    if (next === null) return;
    setText(String(next));
    setError("");
  };
  function save(e: FormEvent) {
    e.preventDefault();
    if (kg === null && (!empty || weight === null)) {
      setError(`Enter a weight from ${fitnessLimits.bodyWeightMin} to ${fitnessLimits.bodyWeightMax} kg, like 78.4.`);
      return;
    }
    setError("");
    if (kg !== weight) onSave(kg);
  }
  return (
    <form className={look.weigh} onSubmit={save} noValidate>
      <button
        type="button"
        aria-label="0.1 kg less"
        data-after-undo=""
        disabled={kg === null}
        onClick={() => step(-0.1)}
      >
        <MinusIcon />
      </button>
      <span className={look.weighField}>
        <input
          className={look.number}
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
          onChange={(e) => {
            setText(e.target.value);
            setError("");
          }}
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
      <div className={look.weighEnd} data-log={weight === null || undefined}>
        {weight === null ? (
          <>
            {note}
            <Button type="submit" className={styles.soft}>
              {kg === null ? "Log weight" : `Log ${formatKg(kg)}`}
            </Button>
          </>
        ) : kg !== weight ? (
          <Button type="submit" className={styles.soft}>
            Save
          </Button>
        ) : (
          note
        )}
      </div>
    </form>
  );
}

/**
 * Whether a goal weight starts from this weigh-in: one set before the first of them. That
 * one corrected or cleared, while it is the only one: the start goes with it.
 */
export function goalStartsAt({ goals, days }: FitnessData, day: string, kg: number | null): boolean {
  const start = goals.weightStartKg;
  const only = !days.some((other) => other.date !== day && other.weightKg !== null);
  return goals.weightKg !== null && kg !== start && (start === null || (only && start === dayOf(days, day).weightKg));
}

/**
 * Body weight: the day's, the change since the last weigh-in, and how far it is
 * to the goal weight. Once logged, the card folds to a line. A change is in the
 * same color up or down: which of them is good is the user's to say.
 */
export function BodyWeight({ day, data }: { day: string; data: FitnessData }) {
  const { updateGoals, today } = useFitness();
  const id = useId();
  const log = useDayChange(day, "weightKg", id);
  const celebrate = useCelebrate(id);
  const { settling, settle } = useSettle();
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
  if (fold.folded && !settling)
    return (
      <FoldedWithUndo undo={log.undo} pending={log.pending}>
        <FoldedCard id={id} icon={<ScaleIcon />} title="Body weight" toggle={fold.toggle} onOpen={fold.unfold}>
          <span className={styles.foldedAmount}>{formatKg(weight!)}</span>
          {change !== null && (
            <span className={styles.change}>
              {signed}
              <SrOnly> since {shortDate(previous!.date, today)}</SrOnly>
            </span>
          )}
        </FoldedCard>
      </FoldedWithUndo>
    );
  function save(kg: number | null) {
    const start = data.goals.weightStartKg;
    const starts = goalStartsAt(data, day, kg);
    log.change(
      () => kg,
      (_, now) => (now === null ? "Cleared the weight" : `Logged ${formatKg(now)}`),
      starts ? () => updateGoals({ weightStartKg: start }) : undefined,
    );
    if (starts) updateGoals({ weightStartKg: kg });
    if (kg === null) return;
    settle(() => {
      fold.fold();
      if (weight === null) celebrate();
    });
  }
  const since =
    weight === null
      ? previous
        ? `Last: ${formatKg(previous.weightKg)} on ${shortDate(previous.date, today)}`
        : "Weigh yourself at the same time each day, for a steady line."
      : change === null
        ? "Your first weigh-in."
        : change === 0
          ? `The same as on ${shortDate(previous!.date, today)}`
          : `${signed} since ${shortDate(previous!.date, today)}`;
  return (
    <section
      className={`${styles.card} ${look.card}`}
      data-metric="weight"
      data-done={weight !== null || undefined}
      data-settling={settling || undefined}
      aria-labelledby={id}
    >
      <CardHeader
        id={id}
        icon={<ScaleIcon />}
        title="Body weight"
        action={
          <span className={look.end}>
            {log.undo}
            {!log.pending &&
              (data.goals.weightKg === null ? (
                <GoalButton aria-label="Set a goal weight">Set a goal</GoalButton>
              ) : (
                <GoalButton>Goal {formatKg(data.goals.weightKg)}</GoalButton>
              ))}
            {fold.open && <FoldButton toggle={fold.toggle} onFold={fold.fold} />}
          </span>
        }
      />
      <WeightEntry
        key={`${day}:${weight}`}
        weight={weight}
        previous={previous?.weightKg ?? null}
        onSave={save}
        note={
          <p className={styles.cardNote}>
            {since}
            {weight !== null && left && ` · ${left}`}
          </p>
        }
      />
      {weight !== null && progress && <GoalBar value={progress.share} goal={1} />}
    </section>
  );
}

/** The supplements, ticked off for the day, or all at once; Edit (or Add supplements) opens the list of them. */
export function Supplements({ day, data }: { day: string; data: FitnessData }) {
  const { data: all, hidden } = useFitness();
  const { openPanel } = useAppView();
  const id = useId();
  const { supplements } = data;
  const known = new Set(all?.supplements.map((s) => s.id));
  // A tick's Undo takes the place of that of a supplement just removed, which then goes for good, and its ticks with it.
  const stays = (t: string) => known.has(t) && !hidden.has(supplementUndoId(t));
  const { change, pending, undo } = useDayChange(day, "taken", id, (ids) => ids.filter(stays));
  const celebrate = useCelebrate(id);
  const { settling, settle } = useSettle();
  const taken = new Set(dayOf(data.days, day).taken);
  const count = supplements.filter((s) => taken.has(s.id)).length;
  const left = supplements.length - count;
  const allTaken = supplements.length > 0 && !left;
  const said = allTaken ? "All taken." : `${count} of ${supplements.length} taken`;
  const fold = useFold(allTaken);
  const tick = (ids: string[], on: boolean) => {
    change(
      (d) => [...d.taken.filter((t) => !ids.includes(t) && stays(t)), ...(on ? ids : [])],
      () => {
        const names = supplements.filter((s) => ids.includes(s.id)).map((s) => s.name);
        return `${on ? "Ticked" : "Unticked"} ${names.length === 1 ? names[0] : "all"}`;
      },
    );
    // The last one taken: the card folds to its line.
    if (on && supplements.every((s) => taken.has(s.id) || ids.includes(s.id)))
      settle(() => {
        fold.fold();
        celebrate();
      });
  };
  if (fold.folded && !settling)
    return (
      <FoldedWithUndo undo={undo} pending={pending}>
        <FoldedCard id={id} icon={<PillIcon />} title="Supplements" toggle={fold.toggle} onOpen={fold.unfold} />
      </FoldedWithUndo>
    );
  return (
    <section
      className={`${styles.card} ${look.card}`}
      data-metric="supplements"
      data-done={allTaken || undefined}
      data-settling={settling || undefined}
      aria-labelledby={id}
    >
      <CardHeader
        id={id}
        icon={<PillIcon />}
        title="Supplements"
        action={
          supplements.length > 0 && (
            <span className={look.end}>
              <span className={look.slot}>
                {undo}
                {!pending &&
                  (left > 1 ? (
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
                  ) : (
                    <span className={look.left} aria-hidden="true">
                      {said}
                    </span>
                  ))}
              </span>
              <SrOnly>{said}</SrOnly>
              <Button
                variant="quiet"
                className={styles.cardAction}
                aria-label="Edit supplements"
                onClick={() => openPanel("supplements")}
              >
                Edit
              </Button>
              {fold.open && <FoldButton toggle={fold.toggle} onFold={fold.fold} />}
            </span>
          )
        }
      />
      {supplements.length ? (
        <>
          <ul className={look.ticks}>
            {supplements.map((supplement, i) => (
              <li key={supplement.id}>
                <label className={look.tick}>
                  <input
                    type="checkbox"
                    checked={taken.has(supplement.id)}
                    data-after-undo={i === 0 || undefined}
                    onChange={(e) => tick([supplement.id], e.target.checked)}
                  />
                  <span>{supplement.name}</span>
                </label>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <>
          <p className={styles.empty}>Add what you take each day, like creatine or vitamin D, to tick it off here.</p>
          <div className={styles.cardActions}>
            <Button className={styles.soft} onClick={() => openPanel("supplements")}>
              <PlusIcon />
              Add supplements
            </Button>
          </div>
        </>
      )}
    </section>
  );
}
