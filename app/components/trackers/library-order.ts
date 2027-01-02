"use client";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { useAppView } from "@/hooks/useAppView";

// The order of a library's titles and books: which one the user chose, kept on
// this device, and standing still while they are using it.

const listeners = new Set<() => void>();
/** Where localStorage can't be used: until the page goes. */
const here = new Map<string, string>();

function subscribe(onChange: () => void) {
  listeners.add(onChange);
  window.addEventListener("storage", onChange);
  return () => {
    listeners.delete(onChange);
    window.removeEventListener("storage", onChange);
  };
}

/**
 * How the library `of` (its name in localStorage) is sorted, as last chosen on
 * this device; the first of `sorts` without a choice, and on the server, which can't know.
 */
export function useKeptSort<Sort extends string>(
  of: string,
  sorts: readonly { id: Sort }[],
): [Sort, (sort: Sort) => void] {
  const key = `trackers-sort-${of}`;
  const kept = useSyncExternalStore(
    subscribe,
    () => {
      try {
        return localStorage.getItem(key) ?? here.get(key) ?? null;
      } catch {
        return here.get(key) ?? null;
      }
    },
    () => null,
  );
  const choose = useCallback(
    (sort: Sort) => {
      here.set(key, sort);
      try {
        localStorage.setItem(key, sort);
      } catch {}
      for (const listener of listeners) listener();
    },
    [key],
  );
  return [(sorts.find((option) => option.id === kept) ?? sorts[0]).id, choose];
}

/**
 * `items` in the order they were in when the user first pressed something in
 * the view: a tick makes its show the last one changed, and if that moved it to
 * the top, the next tap in the same place would tick another show. From then on
 * each keeps its place in its section; one that comes into a section goes
 * first, and one put back (Undo) goes where it was. The order is a new one once
 * they come back to the view: from another, from a panel over it (a title's
 * page, its quick actions), or to the page itself; or once they sort another way.
 *
 * `idOf` names an item in its section ("watching/tv:12"). Spread `hold` on the
 * view's element. `items` is null while loading.
 */
export function useSteadyOrder<Item>(items: readonly Item[] | null, idOf: (item: Item) => string, sort: string) {
  const { panels } = useAppView();
  const [held, setHeld] = useState<{ sort: string; ids: readonly string[] } | null>(null);
  useEffect(() => {
    const letGo = () => setHeld(null);
    // Another app or tab, or the phone put away: what is ticked tonight is first tomorrow.
    document.addEventListener("visibilitychange", letGo);
    return () => {
      document.removeEventListener("visibilitychange", letGo);
      // Away from the view: AppShell keeps it, hidden, its effects ended.
      letGo();
    };
  }, []);
  // Once a panel closes, not as it opens: its card stays where it was pressed until then.
  const [open, setOpen] = useState(panels.length);
  if (open !== panels.length) setOpen(panels.length);

  let ordered = items;
  if (held && (held.sort !== sort || panels.length < open)) setHeld(null);
  else if (held && items) {
    const known = new Set(held.ids);
    const joined = items.map(idOf).filter((id) => !known.has(id));
    const ids = joined.length ? [...joined, ...held.ids] : held.ids;
    if (joined.length) setHeld({ sort, ids });
    const place = new Map(ids.map((id, i) => [id, i]));
    ordered = [...items].sort((a, b) => place.get(idOf(a))! - place.get(idOf(b))!);
  }

  const take = () => {
    if (!held && items) setHeld({ sort, ids: items.map(idOf) });
  };
  // Before the press does anything. A click too: a screen reader's comes without the rest.
  return { ordered, hold: { onPointerDownCapture: take, onKeyDownCapture: take, onClickCapture: take } };
}
