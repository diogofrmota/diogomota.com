"use client";
import { useCallback, useMemo, useSyncExternalStore } from "react";
import {
  changedWhileCooking,
  findStep,
  lineKeys,
  readCooking,
  recipeMark,
  type Cooking,
  type CookingStep,
} from "@/lib/recipe-cooking";
import type { Recipe } from "@/lib/recipe-types";

// How far cooking a recipe has got, kept in this browser (lib/recipe-cooking.ts):
// the servings chosen, the ingredients ticked off and the step cook mode is on are
// there after closing it, a reload, or the phone locking itself. On this device only: two people cooking
// different things from one recipe don't tick each other's.

const listeners = new Set<() => void>();
const keyStart = (userId: string) => `diogomota-cache:${userId}:recipe-cooking:`;
/** What couldn't be stored (no storage, or no room), for as long as the page lasts. */
const unstored = new Map<string, string>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  // Another tab's.
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

function read(key: string): string | null {
  try {
    return unstored.get(key) ?? localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: Cooking) {
  const text = JSON.stringify(value);
  unstored.delete(key);
  try {
    if (value.servings === undefined && !value.done.length && !value.step) localStorage.removeItem(key);
    else localStorage.setItem(key, text);
  } catch {
    unstored.set(key, text);
  }
  for (const listener of listeners) listener();
}

/** Where cooking a recipe has got to, with nothing of it kept: Done, and the card's ×. The servings stay. Returns what puts it back. */
export function stopCooking(userId: string, recipe: Pick<Recipe, "id" | "servings">): () => void {
  const key = keyStart(userId) + recipe.id;
  const before = readCooking(read(key), recipe.servings);
  write(key, { ...before, step: undefined, done: [], written: recipe.servings });
  return () => {
    // Started again meanwhile: that stays.
    const now = readCooking(read(key), recipe.servings);
    if (!now.step && !now.done.length) write(key, { ...before, written: recipe.servings, at: Date.now() });
  };
}

/** Every recipe with a step kept, as one text that changes only when one of them does. */
function readSteps(userId: string): string {
  const start = keyStart(userId);
  const found: string[] = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i)!;
      if (!key.startsWith(start) || unstored.has(key)) continue;
      const text = localStorage.getItem(key);
      if (text?.includes('"step"')) found.push(`${key.slice(start.length)} ${text}`);
    }
  } catch {
    // No storage: what the page has.
  }
  for (const [key, text] of unstored) if (key.startsWith(start)) found.push(`${key.slice(start.length)} ${text}`);
  return found.sort().join("\n");
}

/** The steps kept, by their recipe's id, for the list's Cooking now. */
export function useStepsKept(userId: string): ReadonlyMap<string, { step: CookingStep; at: number }> {
  const text = useSyncExternalStore(
    subscribe,
    () => readSteps(userId),
    () => "",
  );
  return useMemo(() => {
    const kept = new Map<string, { step: CookingStep; at: number }>();
    for (const line of text ? text.split("\n") : []) {
      const { step, at } = readCooking(line.slice(line.indexOf(" ") + 1), 0);
      if (step) kept.set(line.slice(0, line.indexOf(" ")), { step, at });
    }
    return kept;
  }, [text]);
}

export function useCooking(userId: string, recipe: Pick<Recipe, "id" | "servings" | "ingredients" | "steps">) {
  const key = keyStart(userId) + recipe.id;
  const text = useSyncExternalStore(
    subscribe,
    () => read(key),
    () => null,
  );
  const { servings: written, ingredients, steps } = recipe;
  const cooking = useMemo(() => readCooking(text, written), [text, written]);
  const keys = useMemo(() => lineKeys(ingredients), [ingredients]);
  const done = useMemo(() => new Set(cooking.done), [cooking]);
  const { step } = cooking;
  /** Over what is kept now, not what this render saw: two quick taps both count. */
  const change = useCallback(
    (next: (now: Cooking) => Partial<Cooking>) => {
      const now = readCooking(read(key), written);
      write(key, { ...now, written, ...next(now), at: Date.now() });
    },
    [key, written],
  );
  return {
    servings: cooking.servings ?? written,
    setServings: useCallback(
      (servings: number) => change(() => ({ servings: servings === written ? undefined : servings })),
      [change, written],
    ),
    /** Whether the ingredient on this line is ticked off. */
    isDone: (line: number) => done.has(keys[line]),
    anyDone: keys.some((lineKey) => done.has(lineKey)),
    tick: (line: number, ticked: boolean) =>
      change((now) => ({
        done: ticked ? [...new Set([...now.done, keys[line]])] : now.done.filter((lineKey) => lineKey !== keys[line]),
      })),
    untickAll: () => change(() => ({ done: [] })),
    /** The step cook mode is on, among the steps as they are now; null before it is opened. */
    step: useMemo(() => (step && steps.length ? findStep(step, steps).n : null), [step, steps]),
    /** What someone has changed in the recipe since that step was got to. */
    changed: useMemo(
      () => (step ? changedWhileCooking(step, { steps, ingredients, servings: written }) : null),
      [step, steps, ingredients, written],
    ),
    goTo: useCallback(
      (n: number) =>
        change(() => ({
          step: { n, text: steps[n] ?? "", of: recipeMark({ steps, ingredients, servings: written }) },
        })),
      [change, steps, ingredients, written],
    ),
  };
}
