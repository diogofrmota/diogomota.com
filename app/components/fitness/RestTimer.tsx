"use client";
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore, type KeyboardEvent } from "react";
import { ClockIcon } from "@/components/common/icons";
import { Button, SrOnly } from "@/components/common/ui";
import { useAppView } from "@/hooks/useAppView";
import { formatDuration, type Workout } from "@/lib/fitness-types";
import { workoutOfSet } from "@/lib/fitness-workout";
import { exerciseUndoId, useFitness } from "./fitness-data";
import styles from "./Fitness.module.css";
import lifting from "./Lifting.module.css";

// The rest between sets, timed from ticking one off. What is kept is when it
// ends, in this browser, so it goes on through a reload or the phone closing the
// page. RestAlarm (always there) says when it is over, and ends it with its set;
// RestBar shows it in its workout, RestPill wherever else the user is.

type Rest = {
  /** When it ends, in ms since 1970. */
  endsAt: number;
  /** How long it is, in all. */
  seconds: number;
  /** The set that started it (unticked, it ends). */
  set: string;
  /** Said to be over already, by this tab or another. */
  rung?: boolean;
};

/** With the prefix of what the apps keep here, so logging out clears it too (lib/offline-journals.ts). */
const key = "diogomota-cache:rest";
/** How long "Rest over" stays, in ms. */
const lingerMs = 30_000;

/** Where localStorage can't be used: until the page goes. */
let here: string | null = null;
const listeners = new Set<() => void>();

function read(): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return here;
  }
}

function write(rest: Rest | null) {
  here = rest && JSON.stringify(rest);
  try {
    if (here) localStorage.setItem(key, here);
    else localStorage.removeItem(key);
  } catch {
    // Kept in `here`.
  }
  for (const listener of listeners) listener();
}

function parse(raw: string | null): Rest | null {
  try {
    const rest = JSON.parse(raw ?? "null");
    return Number.isFinite(rest?.endsAt) && Number.isFinite(rest?.seconds) ? rest : null;
  } catch {
    return null;
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

function useRest(): Rest | null {
  const raw = useSyncExternalStore(subscribe, read, () => null);
  return useMemo(() => parse(raw), [raw]);
}

/** The set the rest going on is after, when it is one of this workout's. */
export function useRestIn(workout: Pick<Workout, "id" | "exercises">): string | null {
  const rest = useRest();
  return rest && workoutOfSet(rest.set, [workout]) ? rest.set : null;
}

/** What is left of a rest, in seconds, four times a second. */
function useLeft(rest: Rest | null) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!rest) return;
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, [rest]);
  if (!rest) return { left: 0, over: true };
  const left = Math.min(rest.seconds, Math.max(0, Math.ceil((rest.endsAt - now) / 1000)));
  return { left, over: rest.rung || left === 0 };
}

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

/** Starts a rest, from the tap on a set's tick. */
export function startRest(seconds: number, set: string, sound: boolean) {
  if (sound) readySound();
  write({ endsAt: Date.now() + seconds * 1000, seconds, set });
}

/** Ends the rest, or only the one `set` started. */
export function stopRest(set?: string) {
  const rest = parse(read());
  if (rest && (set === undefined || rest.set === set)) write(null);
}

function moveRest(seconds: number) {
  const rest = parse(read());
  if (!rest) return;
  const endsAt = Math.max(rest.endsAt, Date.now()) + seconds * 1000;
  if (endsAt <= Date.now()) write(null);
  else write({ ...rest, endsAt, seconds: Math.max(1, rest.seconds + seconds), rung: false });
}

/** Two short beeps, and a buzz: whichever of them the device has. */
function ring() {
  try {
    navigator.vibrate?.([200, 100, 200]);
    if (audio?.state !== "running") return;
    for (const after of [0, 0.3]) {
      const at = audio.currentTime + after;
      const tone = audio.createOscillator();
      const volume = audio.createGain();
      tone.frequency.value = 880;
      // Faded in and out, so it doesn't click.
      volume.gain.setValueAtTime(0, at);
      volume.gain.linearRampToValueAtTime(0.25, at + 0.02);
      volume.gain.linearRampToValueAtTime(0, at + 0.2);
      tone.connect(volume).connect(audio.destination);
      tone.start(at);
      tone.stop(at + 0.2);
    }
  } catch {
    // Not allowed to: the bar says it.
  }
}

/** Whether something waits for its Undo: its rest is over with it. */
function useGone() {
  const { hidden } = useFitness();
  return useCallback(
    (exerciseId: string, workoutId: string) => hidden.has(exerciseUndoId(exerciseId)) || hidden.has(workoutId),
    [hidden],
  );
}

/** Says when the rest is over, whichever view is open, and ends it when its set is removed. Shows nothing. */
export function RestAlarm() {
  const rest = useRest();
  const { data } = useFitness();
  const gone = useGone();
  const sound = data?.settings.restSound ?? false;
  const going = !!rest && !rest.rung;
  const found = !!rest && !!data && !!workoutOfSet(rest.set, data.workouts, gone);
  // Only a set that was here and went: one just added in another tab isn't here yet.
  const [seen, setSeen] = useState<string | null>(null);
  if (found && seen !== rest.set) setSeen(rest.set);
  const orphan = !!rest && !!data && !found && seen === rest.set;
  useEffect(() => {
    if (orphan) stopRest();
  }, [orphan]);
  // Loaded again meanwhile, the page can't make a sound until it is touched: ready from the next touch on.
  useEffect(() => {
    if (!going || !sound || audio?.state === "running") return;
    document.addEventListener("click", readySound, { capture: true, once: true });
    document.addEventListener("keydown", readySound, { capture: true, once: true });
    return () => {
      document.removeEventListener("click", readySound, { capture: true });
      document.removeEventListener("keydown", readySound, { capture: true });
    };
  }, [going, sound]);
  useEffect(() => {
    if (!rest) return;
    const left = rest.endsAt + lingerMs - Date.now();
    if (rest.rung || left <= 0) {
      const timer = setTimeout(() => write(null), Math.max(0, left));
      return () => clearTimeout(timer);
    }
    const timer = setTimeout(
      () => {
        // Another tab may have said it first.
        const now = parse(read());
        if (!now || now.rung || now.endsAt !== rest.endsAt) return;
        write({ ...now, rung: true });
        if (sound) ring();
      },
      Math.max(0, rest.endsAt - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [rest, sound]);
  return null;
}

/**
 * The rest going on, at the foot of its workout: what is left of it, 15 seconds
 * less or more, and Skip; "Rest over" for a while once it is. Tab goes from the
 * tick that started it to here, and on to the set to do next (`onLeave`).
 */
export function RestBar({ onLeave }: { onLeave: (to: "tick" | "next") => void }) {
  const rest = useRest();
  const { left, over } = useLeft(rest);
  if (!rest) return null;
  function leave(e: KeyboardEvent<HTMLElement>) {
    if (e.key !== "Tab" || e.ctrlKey || e.altKey || e.metaKey) return;
    const buttons = e.currentTarget.querySelectorAll("button");
    if (document.activeElement !== buttons[e.shiftKey ? 0 : buttons.length - 1]) return;
    e.preventDefault();
    onLeave(e.shiftKey ? "tick" : "next");
  }
  return (
    <section
      className={lifting.restBar}
      role="group"
      aria-label="Rest timer"
      data-metric="lifting"
      data-place="rest"
      data-over={over || undefined}
      onKeyDown={leave}
    >
      <span className={lifting.restTrack} aria-hidden="true">
        <span style={{ scale: `${over ? 1 : 1 - left / rest.seconds} 1` }} />
      </span>
      <span className={lifting.restNow}>
        <ClockIcon />
        {over ? (
          <span className={lifting.restLeft}>Rest over</span>
        ) : (
          <span className={lifting.restLeft} role="timer" aria-label="Rest left">
            {formatDuration(left)}
          </span>
        )}
      </span>
      <span role="status">{over && <SrOnly>Rest over, on to the next set.</SrOnly>}</span>
      <span className={lifting.restButtons}>
        {!over && (
          <Button variant="quiet" aria-label="15 seconds less" onClick={() => moveRest(-15)}>
            −15
          </Button>
        )}
        <Button variant="quiet" aria-label="15 seconds more" onClick={() => moveRest(15)}>
          +15
        </Button>
        <Button className={styles.soft} onClick={() => stopRest()}>
          {over ? "OK" : "Skip"}
        </Button>
      </span>
    </section>
  );
}

/**
 * The rest going on, wherever its workout isn't open: what is left and which
 * workout, over the tab bar; a tap goes back to it. `raised`: over the Undo at
 * the bottom of the page.
 */
export function RestPill({ raised }: { raised: boolean }) {
  const rest = useRest();
  const { data } = useFitness();
  const { panels, openPanel } = useAppView();
  const gone = useGone();
  const workout = rest && data ? workoutOfSet(rest.set, data.workouts, gone) : undefined;
  const shown = workout && !panels.includes(`workout:${workout.id}`) ? rest : null;
  const { left, over } = useLeft(shown);
  if (!shown || !workout) return null;
  return (
    <div className={`${styles.view} ${lifting.pillPlace}`} data-raised={raised || undefined}>
      <button
        type="button"
        className={lifting.pill}
        data-metric="lifting"
        data-over={over || undefined}
        onClick={() => openPanel(`workout:${workout.id}`)}
      >
        <ClockIcon />
        <span className={lifting.pillLeft}>{over ? "Rest over" : formatDuration(left)}</span>
        <span className={lifting.pillName}>
          <SrOnly>{over ? ", back to " : " of rest left, back to "}</SrOnly>
          {workout.name}
        </span>
      </button>
      <span role="status">{over && <SrOnly>Rest over, on to the next set.</SrOnly>}</span>
    </div>
  );
}
