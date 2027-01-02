"use client";
import { useId, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { CutleryIcon, PencilIcon, PlusIcon } from "@/components/common/icons";
import { Button, SrOnly } from "@/components/common/ui";
import ui from "@/components/common/ui.module.css";
import { useAppView } from "@/hooks/useAppView";
import { againstMaintenance, kcalOf, maintenanceOn, mealLine, mealsOn, suggestMeals } from "@/lib/fitness-diet";
import {
  fitnessLimits,
  formatKcal,
  formatNumber,
  parseCount,
  tidy,
  type FitnessData,
  type Meal,
  type MealFields,
} from "@/lib/fitness-types";
import { useFitness } from "./fitness-data";
import { InlineUndo } from "./InlineUndo";
import { CardHeader, selectOnFocus } from "./parts";
import styles from "./Fitness.module.css";
import look from "./Day.module.css";

/** Kcal as typed ("450", "1,200", "450 kcal"); null when they aren't any. */
function readKcal(text: string): number | null {
  const kcal = parseCount(text.replace(/\s*kcal\s*$/i, ""));
  return kcal !== null && kcal <= fitnessLimits.mealKcal ? kcal : null;
}

/**
 * A meal on one line: what it was and its kcal, and the button that keeps it. As it is
 * typed, the meals like it eaten before are under it, each filling in both with a tap.
 * Kept, it is empty again for the next one, from its first field.
 */
function MealForm({
  meal,
  earlier,
  button,
  onSave,
  children,
}: {
  /** The one being changed; none for a new one. */
  meal?: Meal;
  /** Every meal kept, for those to suggest. */
  earlier: readonly Meal[];
  button: ReactNode;
  onSave: (fields: MealFields) => void;
  children?: ReactNode;
}) {
  const [title, setTitle] = useState(meal?.title ?? "");
  const [kcal, setKcal] = useState(meal ? String(meal.kcal) : "");
  const [errors, setErrors] = useState<{ title?: string; kcal?: string }>({});
  const titleField = useRef<HTMLInputElement>(null);
  const kcalField = useRef<HTMLInputElement>(null);
  const saved = useRef(-Infinity);
  const id = useId();
  const changing = !!meal;
  useLayoutEffect(() => {
    if (changing) titleField.current?.focus();
  }, [changing]);
  const suggested =
    meal && title === meal.title
      ? []
      : suggestMeals(earlier, title).filter((one) => one.title !== tidy(title) || one.kcal !== readKcal(kcal));

  function save(e: FormEvent) {
    e.preventDefault();
    const name = tidy(title);
    // The second tap of a double tap on Add: the first one emptied the fields.
    if (!name && !kcal.trim() && e.timeStamp - saved.current < 500) return;
    // Enter after what it was: on to its kcal.
    if (name && !kcal.trim() && document.activeElement === titleField.current) {
      kcalField.current?.focus();
      return;
    }
    const amount = readKcal(kcal);
    if (!name || amount === null) {
      setErrors({
        title: name ? undefined : "Enter what you ate, like Porridge.",
        kcal:
          amount === null
            ? `Enter its kcal as a whole number up to ${formatNumber(fitnessLimits.mealKcal)}, like 450.`
            : undefined,
      });
      (name ? kcalField : titleField).current?.focus();
      return;
    }
    saved.current = e.timeStamp;
    setErrors({});
    onSave({ title: name, kcal: amount });
    if (meal) return;
    setTitle("");
    setKcal("");
    titleField.current?.focus();
  }

  const field = (name: "title" | "kcal") => ({
    autoComplete: "off",
    "aria-invalid": !!errors[name] || undefined,
    "aria-describedby": errors[name] ? `${id}-${name}` : undefined,
  });
  return (
    <form
      className={look.mealForm}
      onSubmit={save}
      noValidate
      aria-label={meal ? `Change ${meal.title}` : "Add a meal"}
    >
      <span className={styles.entryField}>
        <input
          ref={titleField}
          aria-label="Meal"
          value={title}
          placeholder="What you ate"
          maxLength={fitnessLimits.mealTitle}
          enterKeyHint="next"
          {...field("title")}
          onChange={(e) => {
            setTitle(e.target.value);
            setErrors({});
          }}
        />
      </span>
      <span className={`${styles.entryField} ${look.mealKcal}`}>
        <input
          ref={kcalField}
          aria-label="Kcal"
          value={kcal}
          placeholder="kcal"
          inputMode="numeric"
          enterKeyHint="done"
          onFocus={selectOnFocus}
          {...field("kcal")}
          onChange={(e) => {
            setKcal(e.target.value);
            setErrors({});
          }}
        />
      </span>
      {button}
      {(["title", "kcal"] as const).map(
        (name) =>
          errors[name] && (
            <p key={name} id={`${id}-${name}`} className={styles.fieldError}>
              {errors[name]}
            </p>
          ),
      )}
      {suggested.length > 0 && (
        <ul className={look.suggested} aria-label="Meals from before">
          {suggested.map((one) => (
            <li key={one.title}>
              <button
                type="button"
                aria-label={mealLine(one)}
                onClick={() => {
                  setTitle(one.title);
                  setKcal(String(one.kcal));
                  setErrors({});
                  // Enter keeps it, or other kcal are typed over them.
                  kcalField.current?.focus();
                }}
              >
                <span>{one.title}</span> <span>{formatNumber(one.kcal)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {children}
    </form>
  );
}

/**
 * Meals: what was eaten on the day, each by its name and kcal only, and what they come to.
 * With the kcal calculator filled in (MaintenanceDialog), that is next to the daily
 * maintenance: only to know, so it is never green nor red, and counts for nothing else.
 * Each can be changed in its place, and deleted with its Undo there.
 */
export function Meals({ day, data }: { day: string; data: FitnessData }) {
  const { data: all, hidden, createMeal, updateMeal, removeMeal, undo } = useFitness();
  const { openPanel } = useAppView();
  const id = useId();
  const [editing, setEditing] = useState<string | null>(null);
  const [said, setSaid] = useState("");
  const list = useRef<HTMLUListElement>(null);
  /** The one just changed: the focus goes back to it once its form has gone. */
  const back = useRef<string | null>(null);
  useLayoutEffect(() => {
    if (editing || !back.current) return;
    list.current?.querySelector<HTMLElement>(`[data-meal="${back.current}"]`)?.focus();
    back.current = null;
  }, [editing]);
  const close = (meal: Meal) => {
    back.current = meal.id;
    setEditing(null);
  };

  const meals = mealsOn(data.meals, day);
  const kcal = kcalOf(meals);
  const maintenance = maintenanceOn(data, day);
  const full = meals.length >= fitnessLimits.meals;
  const add = (fields: MealFields) => {
    const at = new Date().toISOString();
    createMeal({ id: crypto.randomUUID(), date: day, ...fields, createdAt: at, updatedAt: at });
    setSaid(`${fields.title} added. ${formatKcal(kcal + fields.kcal)} in all.`);
  };
  return (
    <section className={`${styles.card} ${look.card}`} data-metric="kcal" aria-labelledby={id}>
      <CardHeader
        id={id}
        icon={<CutleryIcon />}
        title="Meals"
        action={
          maintenance !== null && (
            <Button
              variant="quiet"
              className={styles.cardAction}
              aria-label="Change your maintenance"
              onClick={() => openPanel("maintenance")}
            >
              Maintenance
            </Button>
          )
        }
      />
      <div className={look.amountRow}>
        <p className={look.amount}>
          <data className={look.number} value={kcal}>
            {formatNumber(kcal)}
          </data>{" "}
          <span className={styles.of}>{maintenance === null ? "kcal" : `of ${formatKcal(maintenance)}`}</span>
        </p>
        {maintenance !== null && meals.length > 0 && (
          <span className={look.left}>{againstMaintenance(kcal, maintenance)}</span>
        )}
      </div>
      {maintenance !== null && (
        <span className={styles.bar} aria-hidden="true">
          <span className={styles.barFill} style={{ inlineSize: `${Math.min(1, kcal / maintenance) * 100}%` }} />
        </span>
      )}
      {full ? (
        <p className={styles.cardNote}>You can keep up to {fitnessLimits.meals} meals a day.</p>
      ) : (
        <MealForm
          earlier={data.meals}
          onSave={add}
          button={
            <Button type="submit" className={`${styles.soft} ${look.addMeal}`} aria-label="Add meal">
              <PlusIcon />
              <span>Add</span>
            </Button>
          }
        />
      )}
      <p role="status" className={ui.srOnly}>
        {said}
      </p>
      {(all ? mealsOn(all.meals, day) : []).length > 0 && (
        // Focused once one is deleted, its form gone with it: Tab goes on from here.
        <ul ref={list} tabIndex={-1} className={`${styles.rows} ${look.meals}`} aria-label="Meals of the day">
          {mealsOn(all!.meals, day).map((meal) =>
            hidden.has(meal.id) ? (
              undo.pending?.id === meal.id && (
                <li key={meal.id} className={look.removedRow}>
                  <InlineUndo id={meal.id}>{meal.title} deleted.</InlineUndo>
                </li>
              )
            ) : editing === meal.id ? (
              <li key={meal.id} className={look.mealEdit}>
                <MealForm
                  meal={meal}
                  earlier={data.meals}
                  onSave={(fields) => {
                    if (fields.title !== meal.title || fields.kcal !== meal.kcal) updateMeal(meal.id, fields);
                    close(meal);
                  }}
                  button={
                    <Button type="submit" className={styles.soft}>
                      Save
                    </Button>
                  }
                >
                  <div className={look.mealMore}>
                    <Button variant="quiet" onClick={() => close(meal)}>
                      Cancel
                    </Button>
                    <Button
                      variant="remove"
                      aria-label={`Delete ${meal.title}`}
                      onClick={() => {
                        setEditing(null);
                        undo.schedule({
                          id: meal.id,
                          label: `Deleted “${meal.title}”`,
                          commit: () => removeMeal(meal.id),
                        });
                        list.current?.focus({ preventScroll: true });
                      }}
                    >
                      Delete
                    </Button>
                  </div>
                </MealForm>
              </li>
            ) : (
              <li key={meal.id}>
                <button type="button" className={styles.row} data-meal={meal.id} onClick={() => setEditing(meal.id)}>
                  <span className={styles.rowText}>
                    <span className={look.rowName}>
                      <SrOnly>Change </SrOnly>
                      {meal.title}
                    </span>
                  </span>
                  <span className={look.mealAmount}>{formatKcal(meal.kcal)}</span>
                  <PencilIcon />
                </button>
              </li>
            ),
          )}
        </ul>
      )}
      {maintenance === null && (
        <div className={styles.cardActions}>
          <Button className={styles.soft} onClick={() => openPanel("maintenance")}>
            Work out your daily maintenance
          </Button>
        </div>
      )}
    </section>
  );
}
