"use client";

// Where the focus goes when what had it goes: after a delete, the next row, else the
// one before, else the list's heading; after its Undo, what came back. Rows say who
// they are with data-row (Row does), and what of them takes the focus is their
// [data-row-focus], else their first button or link:
//
//   <section>
//     <h2>Groceries</h2>
//     <ul>{tasks.map((task) => <li key={task.id} data-row={task.id}>…</li>)}</ul>
//   </section>
//   focusAfterDelete(task.id);      // as it is deleted, before it goes
//   focusAfterUndo(task.id);        // once it is back: in onUndo only when that is what puts it back (Undo.tsx)
//
// Both wait for the page to show the change, and for a panel over it to close. They
// never take the focus from where it has gone meanwhile.

const rowOf = (id: string) =>
  [...document.querySelectorAll<HTMLElement>(`[data-row="${CSS.escape(id)}"]`)].find(isShown) ?? null;
const isShown = (element: Element) => element.isConnected && element.getClientRects().length > 0;

/** Not behind a dialog, which would refuse it. */
function reachable(element: Element) {
  const open = [...document.querySelectorAll("dialog[open]")].filter((dialog) => dialog.matches(":modal"));
  return !open.length || open.at(-1)!.contains(element);
}

/** What of a row takes the focus. */
const targetOf = (row: HTMLElement) =>
  row.querySelector<HTMLElement>("[data-row-focus]") ??
  row.querySelector<HTMLElement>("button:enabled:not([tabindex='-1']), a[href]") ??
  row;

/** Whether nothing has the focus now: what had it has gone. */
const isLost = () => {
  const at = document.activeElement;
  return !at || at === document.body || !isShown(at);
};

function give(element: HTMLElement) {
  if (element.tabIndex < 0 && !element.hasAttribute("tabindex")) element.tabIndex = -1;
  element.focus();
}

let waiting = 0;
/** Gives the focus to what `find` answers, once it does and the focus is lost; for `ms` at most. */
function whenLost(find: () => HTMLElement | null, ms = 1500) {
  cancelAnimationFrame(waiting);
  const until = performance.now() + ms;
  const look = () => {
    const found = find();
    if (found && reachable(found) && isLost()) return give(found);
    if (performance.now() < until) waiting = requestAnimationFrame(look);
  };
  waiting = requestAnimationFrame(look);
}

/**
 * Call it as the row `id` is deleted (or moved away), before it goes: its neighbours
 * are looked up now. `heading` is what takes the focus when no row is left: without
 * it, the heading of the section the list is in, else the page.
 */
export function focusAfterDelete(id: string, heading?: HTMLElement | null) {
  const row = rowOf(id);
  const list = row?.closest("ul, ol, [data-rows]") ?? row?.parentElement;
  const rows = list ? [...list.querySelectorAll<HTMLElement>("[data-row]")] : [];
  const at = row ? rows.indexOf(row) : -1;
  // The next ones first, then the ones before, the nearest first.
  const next = [...rows.slice(at + 1), ...rows.slice(0, Math.max(at, 0)).reverse()].map((other) => other.dataset.row!);
  const section = row?.closest("section, [role=region], main, dialog");
  const last = heading ?? section?.querySelector<HTMLElement>("h1, h2, h3") ?? document.querySelector("main");
  whenLost(() => {
    if (rowOf(id)) return null;
    const other = next.map(rowOf).find((found) => found !== null);
    return other ? targetOf(other) : (last ?? null);
  });
}

/** Call it as `id` is put back: the focus goes to it once it is there. */
export function focusAfterUndo(id: string) {
  whenLost(() => {
    const row = rowOf(id);
    return row && targetOf(row);
  });
}
