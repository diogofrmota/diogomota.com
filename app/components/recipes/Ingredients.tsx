"use client";
import { useId } from "react";
import { MinusIcon, PlusIcon } from "@/components/common/icons";
import { isHeading, recipeLimits, scaleIngredient, servingsFactor, type Recipe } from "@/lib/recipe-types";
import type { useCooking } from "./useCooking";
import styles from "./Recipes.module.css";

// A recipe's ingredients as they are cooked with, on its page and in cook mode:
// how many it is for, and each line to tick off as it goes in. Both are kept on
// this device (useCooking).

type Cooking = ReturnType<typeof useCooking>;

/** How many it is cooked for, with − and + (1 to 100): the ingredients are scaled to it. What it is written for is said once it isn't that. */
export function Servings({ recipe, cooking }: { recipe: Pick<Recipe, "servings">; cooking: Cooking }) {
  const id = useId();
  const { servings, setServings } = cooking;
  const { servings: written } = recipe;
  return (
    <div className={styles.servings} role="group" aria-label="Servings">
      <span id={id} className={styles.servingsWord}>
        Serves
      </span>
      <span className={styles.stepper}>
        <button
          type="button"
          aria-label="Fewer servings"
          disabled={servings <= 1}
          onClick={() => setServings(servings - 1)}
        >
          <MinusIcon />
        </button>
        <output aria-live="polite">{servings}</output>
        <button
          type="button"
          aria-label="More servings"
          disabled={servings >= recipeLimits.servings}
          onClick={() => setServings(servings + 1)}
        >
          <PlusIcon />
        </button>
      </span>
      {servings !== written && (
        <button type="button" className={styles.reset} onClick={() => setServings(written)}>
          Reset to {written}
        </button>
      )}
    </div>
  );
}

/** The ingredients, scaled, each to tick off; the headings among them ("For the sauce:") as headings. */
export function IngredientList({
  recipe,
  cooking,
}: {
  recipe: Pick<Recipe, "servings" | "ingredients">;
  cooking: Cooking;
}) {
  const factor = servingsFactor(recipe, cooking.servings);
  return (
    <ul className={styles.ingredientList}>
      {recipe.ingredients.map((line, i) =>
        isHeading(line) ? (
          <li key={i} className={styles.ingredientHeading}>
            {line.slice(0, -1)}
          </li>
        ) : (
          <li key={i}>
            <label className={styles.tickLine}>
              <input type="checkbox" checked={cooking.isDone(i)} onChange={(e) => cooking.tick(i, e.target.checked)} />
              <span>{scaleIngredient(line, factor)}</span>
            </label>
          </li>
        ),
      )}
    </ul>
  );
}
