"use client";

// An iPhone brings its keyboard up only for a field focused in the tap itself. A
// field that comes later (in a panel that is still opening) gets the focus with
// no keyboard, and needs a second tap.

/** `from`: what had the focus before the field took it. */
let held: { field: HTMLInputElement; from: HTMLElement | null; release: () => void } | null = null;

/**
 * Call it in the tap that opens something to type in, before opening it: an
 * unseen field takes the focus, and the keyboard is up by the time the real field
 * is there and focused (a Dialog does that for its data-autofocus field). Goes by
 * itself once another field has the focus, or after `ms`. Nothing with a mouse.
 *
 *   onClick={() => { holdKeyboard(); openPanel("quick-event:…"); }}
 */
export function holdKeyboard(ms = 1500): void {
  if (window.matchMedia("(pointer: fine)").matches) return;
  held?.release();
  const from = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const field = document.createElement("input");
  field.setAttribute("aria-hidden", "true");
  field.tabIndex = -1;
  // 16px, so iOS doesn't zoom in on it.
  field.style.cssText =
    "position:fixed;top:0;left:0;width:1px;height:1px;padding:0;border:0;opacity:0;font-size:16px;pointer-events:none;";
  const release = () => {
    clearTimeout(timer);
    document.removeEventListener("focusin", moved);
    if (held?.field === field) held = null;
    // Nothing came to type in: the focus goes back, rather than to the top of the page.
    if (document.activeElement === field) from?.focus({ preventScroll: true });
    field.remove();
  };
  const moved = (event: FocusEvent) => {
    // A moment later: in development, React opens a dialog, closes it and opens it again.
    if (event.target instanceof HTMLElement && event.target !== field && event.target.matches("input, textarea"))
      setTimeout(release);
  };
  const timer = setTimeout(release, ms);
  document.addEventListener("focusin", moved);
  held = { field, from, release };
  document.body.append(field);
  field.focus({ preventScroll: true });
}

/** Whether the keyboard is being kept up for a field about to come. */
export const keyboardHeld = () => held !== null;

/** What has the focus, or had it before holdKeyboard: what opened a panel gets it back as it closes, not the unseen field. */
export const focusedBefore = (): HTMLElement | null =>
  held && document.activeElement === held.field ? held.from : (document.activeElement as HTMLElement | null);
