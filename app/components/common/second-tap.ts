"use client";

// The second tap of a double tap, on Save or on a card, lands on what the first one
// left there: the popup that has just opened (Delete recipe, where Save was), or
// what was under the one that has just closed. Such a tap, at the same place right
// after one that opened or closed a popup, is left out; any other goes through.

/**
 * How soon, in ms, and how near, in px, a second press is the end of a double tap rather than a new one:
 * a little over a phone's 300 ms, and less than it takes to see what opened and tap that.
 */
const again = { ms: 400, px: 12 };
type Press = { x: number; y: number; at: number };
let last: Press | null = null;
let changedAt = -Infinity;
/** The control of a label just clicked: the browser clicks it too, at once and at the same place. */
let labelled: Element | null = null;

/** A popup has just opened or closed (Dialog.tsx, openPopup and releasePage). */
export function popupChanged() {
  changedAt = performance.now();
}

/** Whether `press` is the second of a double tap whose first one opened or closed a popup (at `changed`). */
export const isSecondTap = (press: Press, before: Press | null, changed: number) =>
  !!before &&
  changed >= before.at &&
  press.at - before.at < again.ms &&
  Math.hypot(press.x - before.x, press.y - before.y) < again.px;

const controlOf = (target: Element) => {
  const control = target.closest("label")?.control ?? null;
  return control?.contains(target) ? null : control;
};

if (typeof window !== "undefined") {
  // On the window, so before anything of the page's (React listens on the document).
  window.addEventListener(
    "click",
    (event) => {
      // From the keyboard (no place), or a script.
      if (!event.isTrusted || (event.clientX === 0 && event.clientY === 0)) return;
      if (event.target === labelled) {
        labelled = null;
        return;
      }
      const press = { x: event.clientX, y: event.clientY, at: event.timeStamp };
      const second = isSecondTap(press, last, changedAt);
      last = press;
      if (!second) {
        labelled = event.target instanceof Element ? controlOf(event.target) : null;
        if (labelled) setTimeout(() => (labelled = null));
        return;
      }
      event.preventDefault();
      event.stopPropagation();
    },
    { capture: true },
  );
  // A key in between (Escape) ends it: the next press is a new one.
  window.addEventListener("keydown", () => (last = null), { capture: true });
}
