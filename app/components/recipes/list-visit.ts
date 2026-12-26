"use client";
import { useCallback, useMemo, useSyncExternalStore } from "react";
import type { RecipeSort } from "@/lib/recipe-types";

// What the list is searched and sorted by, kept for the visit: in this tab, so
// a reload, or coming back from Tasks, finds it as it was, and tomorrow it starts afresh.

export type ListVisit = { search: string; tag: string | null; sort: RecipeSort };
const fresh: ListVisit = { search: "", tag: null, sort: "newest" };

/** Under the account's other data, in the tab's storage. */
const keyOf = (userId: string) => `diogomota-cache:${userId}:recipes-list`;
/** Where sessionStorage can't be used: until the page goes. */
const here = new Map<string, string>();
const listeners = new Set<() => void>();

function read(userId: string): string | null {
  try {
    return sessionStorage.getItem(keyOf(userId)) ?? here.get(userId) ?? null;
  } catch {
    return here.get(userId) ?? null;
  }
}

function parse(raw: string | null): ListVisit {
  try {
    const kept = JSON.parse(raw ?? "null") as Partial<ListVisit> | null;
    return {
      search: typeof kept?.search === "string" ? kept.search : fresh.search,
      tag: typeof kept?.tag === "string" ? kept.tag : fresh.tag,
      sort: kept?.sort === "az" ? "az" : fresh.sort,
    };
  } catch {
    return fresh;
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export function useListVisit(userId: string): [ListVisit, (change: Partial<ListVisit>) => void] {
  const raw = useSyncExternalStore(
    subscribe,
    () => read(userId),
    () => null,
  );
  const visit = useMemo(() => parse(raw), [raw]);
  const change = useCallback(
    (next: Partial<ListVisit>) => {
      const text = JSON.stringify({ ...parse(read(userId)), ...next });
      here.set(userId, text);
      try {
        sessionStorage.setItem(keyOf(userId), text);
      } catch {
        // Kept in `here`.
      }
      for (const listener of listeners) listener();
    },
    [userId],
  );
  return [visit, change];
}
