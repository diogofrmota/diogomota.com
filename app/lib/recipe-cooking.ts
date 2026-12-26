import type { Recipe } from "./recipe-types";

// What is kept of a recipe being cooked (components/recipes/useCooking.ts).

export type Cooking = {
  /** The servings chosen; none: as it is written. */
  servings?: number;
  /** How many it was written for as they were chosen. */
  written?: number;
  /** The ingredients ticked off (lineKeys). */
  done: string[];
  /** The step cooking has got to (cook mode). An older release leaves it alone, and drops it with its next change. */
  step?: CookingStep;
  /** When it last changed. */
  at: number;
};

export type CookingStep = {
  /** Its place among the steps, from 0, and what it said: found again by that when the steps change (findStep). */
  n: number;
  text: string;
  /** The recipe as it was then (recipeMark): another by now, and cook mode says so. */
  of: string;
};

/** Ticks, and the step, this old are from the last time it was cooked: it starts again without them. The servings stay. */
const ticksLast = 36 * 60 * 60_000;

/**
 * What tells each ingredient from the others: its line, and which of them when it is
 * there twice. So a tick stays on its ingredient when another is added above it.
 */
export function lineKeys(lines: readonly string[]): string[] {
  const seen = new Map<string, number>();
  return lines.map((line) => {
    const n = (seen.get(line) ?? 0) + 1;
    seen.set(line, n);
    return n === 1 ? line : `${line}#${n}`;
  });
}

/** What was kept, for a recipe now `written` for so many: the servings chosen go when that has changed. */
export function readCooking(text: string | null, written: number, now = Date.now()): Cooking {
  const none: Cooking = { done: [], at: 0 };
  try {
    const kept = JSON.parse(text ?? "null") as Partial<Cooking> | null;
    if (!kept || typeof kept.at !== "number") return none;
    const { servings, done, step } = kept;
    const fresh = now - kept.at < ticksLast;
    return {
      ...(kept.written === written && Number.isInteger(servings) && servings! >= 1 && servings! <= 100 && { servings }),
      ...(fresh && isStep(step) && { step: { n: step.n, text: step.text, of: step.of } }),
      done: fresh && Array.isArray(done) ? done.filter((key) => typeof key === "string") : [],
      at: kept.at,
    };
  } catch {
    return none;
  }
}

const isStep = (step: unknown): step is CookingStep => {
  const { n, text, of } = (step ?? {}) as Partial<CookingStep>;
  return Number.isInteger(n) && n! >= 0 && typeof text === "string" && typeof of === "string";
};

/** A short mark of some text: the same for the same text, and another for nearly any other. */
export function markOf(text: string): string {
  let hash = 5381;
  for (let i = 0; i < text.length; i++) hash = (Math.imul(hash, 33) ^ text.charCodeAt(i)) >>> 0;
  return hash.toString(36);
}

/** What a recipe's method and its ingredients are now, as short marks: "<method>.<ingredients>". */
export const recipeMark = ({ steps, ingredients, servings }: Pick<Recipe, "steps" | "ingredients" | "servings">) =>
  `${markOf(steps.join("\n"))}.${markOf([servings, ...ingredients].join("\n"))}`;

/**
 * Where the step kept is among the recipe's steps now, which someone may have changed
 * meanwhile: the same words, wherever they went (the nearest, when they are there
 * twice), else the same place in the method, to look at again (`changed`).
 */
export function findStep(step: CookingStep, steps: readonly string[]): { n: number; changed: boolean } {
  if (steps[step.n] === step.text) return { n: step.n, changed: false };
  let nearest = -1;
  steps.forEach((text, i) => {
    if (text === step.text && (nearest < 0 || Math.abs(i - step.n) < Math.abs(nearest - step.n))) nearest = i;
  });
  if (nearest >= 0) return { n: nearest, changed: false };
  return { n: Math.max(0, Math.min(step.n, steps.length - 1)), changed: true };
}

/** What changed in the recipe since the step was got to, to say so in cook mode; null when nothing did. */
export function changedWhileCooking(
  step: CookingStep,
  recipe: Pick<Recipe, "steps" | "ingredients" | "servings">,
): string | null {
  const [method, ingredients] = recipeMark(recipe).split(".");
  const [wasMethod, wasIngredients] = step.of.split(".");
  const both = method !== wasMethod && ingredients !== wasIngredients;
  if (method === wasMethod && ingredients === wasIngredients) return null;
  if (method === wasMethod) return "The ingredients have been changed since you started this step.";
  const what = both ? "The method and the ingredients have" : "The method has";
  return findStep(step, recipe.steps).changed
    ? `${what} been changed, this step too: read it again before you go on.`
    : `${what} been changed. You are still on the same step.`;
}
