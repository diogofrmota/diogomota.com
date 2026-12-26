"use client";
import { useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { InlineUndo } from "@/components/common/InlineUndo";
import { ClockIcon } from "@/components/common/icons";
import { SrOnly } from "@/components/common/ui";
import { useUndo } from "@/components/common/Undo";
import { useAppView } from "@/hooks/useAppView";
import { markOf } from "@/lib/recipe-cooking";
import { clock, shortTime, timesIn } from "@/lib/recipe-times";
import type { Recipe } from "@/lib/recipe-types";
import { useRecipes } from "./recipes-data";
import styles from "./Cook.module.css";

// Timers started from the times in a recipe's steps. As Fitness's rest timer
// (components/fitness/RestTimer.tsx), what is kept is when each ends, in this
// browser, so it goes on through a reload or the phone closing the page. Several
// can run at once, of several recipes. TimerAlarm (always there) says when one is
// over, and goes on saying it for a little; Timers shows them in a recipe and in cook
// mode, and TimerPill on the list. A page can't ring with the phone locked or
// the browser closed, and says so.

export type RecipeTimer = {
  id: string;
  recipeId: string;
  /** The recipe's title, for when it isn't the one that is open. */
  title: string;
  /** Which of the times in which step started it (placeOf), and that step's number as it was then. */
  place: string;
  step: number;
  /** How long it was, in seconds, with what was added since. */
  seconds: number;
  /** When it ends, in ms since 1970. */
  endsAt: number;
  /** Said to be over already, by this tab or another. */
  rung?: boolean;
};

/** One that ended this long ago, in ms, is from another time. */
const staleMs = 3 * 60 * 60_000;
/** How often it rings once over, in ms, and how many times. */
const [againMs, rings] = [4000, 6];

/** Under the account's other data, so logging out clears it (lib/offline-journals.ts). */
const keyOf = (userId: string) => `diogomota-cache:${userId}:recipe-timers`;
/** Where localStorage can't be used: until the page goes. */
const here = new Map<string, string>();
const listeners = new Set<() => void>();

function read(userId: string): string | null {
  try {
    return localStorage.getItem(keyOf(userId)) ?? here.get(userId) ?? null;
  } catch {
    return here.get(userId) ?? null;
  }
}

const isTimer = (timer: Partial<RecipeTimer> | null): timer is RecipeTimer =>
  !!timer &&
  [timer.id, timer.recipeId, timer.title, timer.place].every((text) => typeof text === "string") &&
  [timer.step, timer.seconds, timer.endsAt].every(Number.isFinite);

/** The timers kept, the ones that end first first. */
function parse(raw: string | null, now = Date.now()): RecipeTimer[] {
  try {
    const kept: unknown = JSON.parse(raw ?? "[]");
    if (!Array.isArray(kept)) return [];
    return kept
      .filter(isTimer)
      .filter((timer) => now - timer.endsAt < staleMs)
      .sort((a, b) => a.endsAt - b.endsAt);
  } catch {
    return [];
  }
}

/** Over what is kept now, not what a render saw: another tab may have changed it. */
function change(userId: string, next: (timers: RecipeTimer[]) => RecipeTimer[]) {
  const timers = next(parse(read(userId)));
  here.delete(userId);
  try {
    if (timers.length) localStorage.setItem(keyOf(userId), JSON.stringify(timers));
    else localStorage.removeItem(keyOf(userId));
  } catch {
    here.set(userId, JSON.stringify(timers));
  }
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

/** The timers going on, or over and not yet seen to; the ones that end first first. */
export function useTimers(): RecipeTimer[] {
  const { userId } = useRecipes();
  const raw = useSyncExternalStore(
    subscribe,
    () => read(userId),
    () => null,
  );
  return useMemo(() => parse(raw), [raw]);
}

/** The time now, four times a second while `running`. */
export function useNow(running: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, [running]);
  return now;
}

/** What is left of one, in seconds; 0 once over. A clock put back meanwhile never makes it longer than it is. */
export const leftOf = (timer: RecipeTimer, now: number) =>
  timer.rung ? 0 : Math.min(timer.seconds, Math.max(0, Math.ceil((timer.endsAt - now) / 1000)));

/** "Time’s up", and for how long it has been, from a minute on. */
function overText(timer: RecipeTimer, now: number): string {
  const ago = Math.floor((now - timer.endsAt) / 60_000);
  return ago < 1 ? "Time’s up" : `Time’s up ${ago < 60 ? `${ago} min` : "over an hour"} ago`;
}

// --- The sound -------------------------------------------------------------------

let audio: AudioContext | null = null;

/** Makes the sound ready, in a tap or a key pressed: browsers let a page make one only then. */
function readySound() {
  try {
    audio ??= new AudioContext();
    void audio.resume().catch(() => {});
  } catch {
    // No sound here.
  }
}

/** Three rising notes, and a buzz: whichever of them the device has. */
async function ring() {
  try {
    navigator.vibrate?.([250, 120, 250, 120, 250]);
    if (!audio) return;
    // A phone lets go of it when the page has been away.
    if (audio.state !== "running") await audio.resume();
    [784, 988, 1175].forEach((pitch, i) => {
      const at = audio!.currentTime + i * 0.2;
      const tone = audio!.createOscillator();
      const volume = audio!.createGain();
      // Softer than a square, and heard over a hob better than a sine.
      tone.type = "triangle";
      tone.frequency.value = pitch;
      // In and out gently, so it doesn't click.
      volume.gain.setValueAtTime(0, at);
      volume.gain.linearRampToValueAtTime(0.5, at + 0.02);
      volume.gain.linearRampToValueAtTime(0, at + 0.32);
      tone.connect(volume).connect(audio!.destination);
      tone.start(at);
      tone.stop(at + 0.34);
    });
  } catch {
    // Not allowed to: it is on the screen.
  }
}

/** Rings now, and again a few times, until it is stopped or given another minute. */
function ringUntilSeen(userId: string, id: string) {
  let left = rings;
  const again = () => {
    if (left-- <= 0 || !parse(read(userId)).some((timer) => timer.id === id && timer.rung)) return;
    void ring();
    setTimeout(again, againMs);
  };
  again();
}

/** Says when a timer is over, whatever of Recipes is open. For screen readers, and with a sound; nothing to see. */
export function TimerAlarm() {
  const { userId } = useRecipes();
  const timers = useTimers();
  const next = timers.find((timer) => !timer.rung);
  const over = timers.filter((timer) => timer.rung);
  // Loaded again meanwhile, the page can't make a sound until it is touched: ready from the next touch on.
  useEffect(() => {
    if (!next || audio?.state === "running") return;
    document.addEventListener("click", readySound, { capture: true, once: true });
    document.addEventListener("keydown", readySound, { capture: true, once: true });
    return () => {
      document.removeEventListener("click", readySound, { capture: true });
      document.removeEventListener("keydown", readySound, { capture: true });
    };
  }, [next]);
  useEffect(() => {
    if (!next) return;
    const timer = setTimeout(
      () => {
        // Another tab may have said it first.
        const now = parse(read(userId)).find(({ id }) => id === next.id);
        if (!now || now.rung || now.endsAt !== next.endsAt) return;
        change(userId, (all) => all.map((one) => (one.id === next.id ? { ...one, rung: true } : one)));
        ringUntilSeen(userId, next.id);
      },
      Math.max(0, next.endsAt - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [next, userId]);
  return (
    <span role="status">
      {over.map((timer) => (
        <SrOnly key={timer.id}>
          {`Time’s up: ${shortTime(timer.seconds)}, step ${timer.step + 1} of ${timer.title}. `}
        </SrOnly>
      ))}
    </span>
  );
}

// --- In the steps ---------------------------------------------------------------

/** What tells a time in a recipe from the others: its step's words, wherever they go, and which of the times in it. */
const placeOf = (text: string, nth: number) => `${markOf(text)}:${nth}`;

/**
 * A step's text, each time in it a button that starts a timer for it. Pressed
 * again while that runs, it does nothing: wet hands press twice.
 */
export function StepText({ recipe, step }: { recipe: Pick<Recipe, "id" | "title" | "steps">; step: number }) {
  const { userId } = useRecipes();
  const timers = useTimers();
  const text = recipe.steps[step];
  const times = useMemo(() => timesIn(text), [text]);
  const parts: ReactNode[] = [];
  let from = 0;
  times.forEach(({ start, end, seconds }, nth) => {
    const place = placeOf(text, nth);
    const running = timers.some((timer) => timer.recipeId === recipe.id && timer.place === place);
    parts.push(
      text.slice(from, start),
      <button
        key={start}
        type="button"
        className={styles.time}
        data-running={running || undefined}
        aria-label={`${text.slice(start, end)}: ${running ? "timer started" : "start a timer"}`}
        title={running ? undefined : `Start a timer: ${shortTime(seconds)}`}
        onClick={() => {
          readySound();
          if (running) return;
          const id = crypto.randomUUID();
          change(userId, (all) =>
            all.some((timer) => timer.recipeId === recipe.id && timer.place === place)
              ? all
              : [
                  ...all,
                  {
                    id,
                    recipeId: recipe.id,
                    title: recipe.title,
                    place,
                    step,
                    seconds,
                    endsAt: Date.now() + seconds * 1000,
                  },
                ],
          );
        }}
      >
        <ClockIcon />
        {text.slice(start, end)}
      </button>,
    );
    from = end;
  });
  return (
    <>
      {parts}
      {text.slice(from)}
    </>
  );
}

// --- Where they show --------------------------------------------------------------

/**
 * The timers, one a line, with a minute more, and Stop, which has its Undo.
 * `recipeId`: the recipe that is open, whose own say only their step. `overOnly`: over
 * a form or the bin, only one that is over, to be seen to there.
 */
export function Timers({ recipeId, overOnly = false }: { recipeId?: string; overOnly?: boolean }) {
  const { userId } = useRecipes();
  const all = useTimers();
  const undo = useUndo();
  const timers = overOnly ? all.filter((timer) => timer.rung) : all;
  const now = useNow(timers.length > 0);
  const stopped = undo.pending?.id;
  if (!timers.length && !stopped) return null;

  function stop(timer: RecipeTimer) {
    change(userId, (kept) => kept.filter(({ id }) => id !== timer.id));
    // Seen to: nothing to undo.
    if (timer.rung) return;
    undo.schedule({
      id: `timer:${timer.id}`,
      label: `Stopped the ${shortTime(timer.seconds)} timer`,
      commit: () => {},
      onUndo: () => change(userId, (kept) => [...kept, timer]),
    });
  }
  /** Another minute: from now, for one that is over. */
  const more = (timer: RecipeTimer) => {
    readySound();
    change(userId, (kept) =>
      kept.map((one) =>
        one.id !== timer.id
          ? one
          : {
              ...one,
              rung: undefined,
              endsAt: Math.max(one.endsAt, Date.now()) + 60_000,
              seconds: one.seconds + 60,
            },
      ),
    );
  };
  return (
    <div className={styles.timers}>
      {timers.length > 0 && (
        <ul aria-label="Timers">
          {timers.map((timer) => {
            const left = leftOf(timer, now);
            const over = left === 0;
            const what =
              timer.recipeId === recipeId ? `Step ${timer.step + 1} · ${shortTime(timer.seconds)}` : timer.title;
            return (
              <li key={timer.id} className={styles.timer} data-over={over || undefined}>
                <ClockIcon />
                <span className={styles.timerText}>
                  {over ? (
                    <span className={styles.timerLeft}>{overText(timer, now)}</span>
                  ) : (
                    <span className={styles.timerLeft} role="timer" aria-label={`Time left, ${what}`}>
                      {clock(left)}
                    </span>
                  )}
                  <span className={styles.timerOf}>{what}</span>
                </span>
                <button type="button" aria-label={`+1 min, ${what}`} onClick={() => more(timer)}>
                  +1 min
                </button>
                <button type="button" aria-label={`${over ? "OK" : "Stop"}, ${what}`} onClick={() => stop(timer)}>
                  {over ? "OK" : "Stop"}
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {stopped && (
        <InlineUndo undo={undo} id={stopped}>
          {undo.pending!.label}.
        </InlineUndo>
      )}
      {timers.some((timer) => !timer.rung) && <p className={styles.timersNote}>Keep this open to hear it.</p>}
    </div>
  );
}

/** The timer that ends first, over the tab bar, while the list is what is open: a tap goes to its step. `raised`: over the Undo message. */
export function TimerPill({ raised }: { raised: boolean }) {
  const timers = useTimers();
  const { openPanel } = useAppView();
  const now = useNow(timers.length > 0);
  const [first] = timers;
  if (!first) return null;
  const left = leftOf(first, now);
  return (
    <div className={styles.pillPlace} data-raised={raised || undefined}>
      <button
        type="button"
        className={styles.pill}
        data-over={left === 0 || undefined}
        onClick={() => openPanel(`cook:${first.recipeId}`)}
      >
        <ClockIcon />
        <span className={styles.pillLeft}>{left ? clock(left) : overText(first, now)}</span>
        <span className={styles.pillName}>
          <SrOnly>, back to </SrOnly>
          {first.title}
        </span>
        {timers.length > 1 && <span className={styles.pillMore}>+{timers.length - 1}</span>}
      </button>
    </div>
  );
}
