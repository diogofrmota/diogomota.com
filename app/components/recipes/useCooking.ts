"use client";
import { useCallback, useMemo, useSyncExternalStore } from "react";
import { lineKeys, readCooking, type Cooking } from "@/lib/recipe-cooking";
import type { Recipe } from "@/lib/recipe-types";

// How far cooking a recipe has got, kept in this browser (lib/recipe-cooking.ts):
// the servings chosen and the ingredients ticked off are there after closing it,
// a reload, or the phone locking itself. On this device only: two people cooking
// different things from one recipe don't tick each other's.

const listeners = new Set<() => void>();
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
    if (value.servings === undefined && !value.done.length) localStorage.removeItem(key);
    else localStorage.setItem(key, text);
  } catch {
    unstored.set(key, text);
  }
  for (const listener of listeners) listener();
}

export function useCooking(userId: string, recipe: Pick<Recipe, "id" | "servings" | "ingredients">) {
  const key = `diogomota-cache:${userId}:recipe-cooking:${recipe.id}`;
  const text = useSyncExternalStore(
    subscribe,
    () => read(key),
    () => null,
  );
  const { servings: written, ingredients } = recipe;
  const cooking = useMemo(() => readCooking(text, written), [text, written]);
  const keys = useMemo(() => lineKeys(ingredients), [ingredients]);
  const done = useMemo(() => new Set(cooking.done), [cooking]);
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
  };
}
