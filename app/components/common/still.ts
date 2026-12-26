"use client";

// What others change, and what moves by itself, waits while a finger is on the page or
// has just been: a row that moves as it is about to be tapped is the wrong row ticked.
// Pressed on one row and let go on another, a click is on neither.

/** How long after the last touch the page counts as still. */
const stillMs = 800;
/** Let go, how long until its click has come, if there is one. */
const clickMs = 60;
let down = false;
let touchedAt = 0;
let letGo: ReturnType<typeof setTimeout> | undefined;
const waiting = new Set<() => void>();

/** What waited for the finger to be up shows now: it is, or what it did is to be seen at once. */
export function showNow() {
  clearTimeout(letGo);
  down = false;
  const runs = [...waiting];
  waiting.clear();
  for (const run of runs) run();
}
/** What is on its way out of a list (TaskItem.module.css) stops where it is, or goes on. */
function pauseLeaving(isPaused: boolean) {
  for (const row of document.querySelectorAll("[data-leaving]"))
    for (const animation of row.getAnimations({ subtree: true }))
      if (isPaused) animation.pause();
      else if (animation.playState === "paused") animation.play();
}
if (typeof document !== "undefined") {
  const on = (names: string[], run: (event: Event) => void) => {
    for (const name of names) document.addEventListener(name, run, { capture: true, passive: true });
  };
  on(["pointerdown"], () => {
    clearTimeout(letGo);
    down = true;
    touchedAt = Date.now();
    pauseLeaving(true);
  });
  const up = () => {
    if (!down) return;
    touchedAt = Date.now();
    clearTimeout(letGo);
    letGo = setTimeout(released, clickMs);
  };
  const released = () => {
    if (!down) return;
    pauseLeaving(false);
    showNow();
  };
  on(["pointerup", "pointercancel"], up);
  // Its end was somewhere else: a menu, another window.
  on(["pointermove"], (event) => (event as PointerEvent).buttons === 0 && up());
  window.addEventListener("blur", up);
  on(["click"], released);
}

/** Runs it now, or as soon as nothing is pressed. Returns what calls it off. */
export function whenUp(run: () => void): () => void {
  if (down) waiting.add(run);
  else run();
  return () => void waiting.delete(run);
}

/** One moved by the keyboard: another row coming in above it would put it one place further than it was moved. */
const isHeldByKeys = () => !!document.querySelector("[data-drag-handle][aria-pressed=true]");

/** Runs it now, or once the page has been left alone for a moment. Returns what calls it off. */
export function whenStill(run: () => void): () => void {
  let timer: ReturnType<typeof setTimeout>;
  const look = () => {
    const wait = touchedAt + stillMs - Date.now();
    if (down || wait > 0 || isHeldByKeys()) timer = setTimeout(look, Math.max(wait, 100));
    else run();
  };
  look();
  return () => clearTimeout(timer);
}
