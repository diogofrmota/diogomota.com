"use client";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { ClockIcon } from "@/components/common/icons";
import { Button, SrOnly } from "@/components/common/ui";
import { formatDuration } from "@/lib/fitness-types";
import { useFitness } from "./fitness-data";
import styles from "./Fitness.module.css";
import lifting from "./Lifting.module.css";

// The rest between sets, timed from ticking one off. What is kept is when it
// ends, in this browser, so it goes on through a reload or the phone closing the
// page. RestAlarm (always there) says when it is over; RestBar shows it.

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

let audio: AudioContext | null = null;

/** Starts a rest, from the tap on a set's tick: browsers let a page make a sound only once it was tapped. */
export function startRest(seconds: number, set: string, sound: boolean) {
  if (sound) {
    try {
      audio ??= new AudioContext();
      void audio.resume().catch(() => {});
    } catch {
      // No sound here.
    }
  }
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

/** Says when the rest is over, whichever view is open. Shows nothing. */
export function RestAlarm() {
  const rest = useRest();
  const { data } = useFitness();
  const sound = data?.settings.restSound ?? false;
  useEffect(() => {
    if (!rest) return;
    const gone = rest.endsAt + lingerMs - Date.now();
    if (rest.rung || gone <= 0) {
      const timer = setTimeout(() => write(null), Math.max(0, gone));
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

/** The rest going on: what is left of it, 15 seconds less or more, and Skip; "Rest over" for a while once it is. */
export function RestBar() {
  const rest = useRest();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!rest) return;
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, [rest]);
  if (!rest) return null;
  const left = Math.min(rest.seconds, Math.max(0, Math.ceil((rest.endsAt - now) / 1000)));
  const over = rest.rung || left === 0;
  return (
    <div
      className={`${styles.rest} ${lifting.rest}`}
      role="group"
      aria-label="Rest timer"
      data-over={over || undefined}
    >
      <span className={styles.restIcon} aria-hidden="true">
        <ClockIcon />
      </span>
      {over ? (
        <span className={styles.restLeft}>Rest over</span>
      ) : (
        <span className={styles.restLeft} role="timer" aria-label="Rest left">
          {formatDuration(left)}
        </span>
      )}
      <span role="status">{over && <SrOnly>Rest over, on to the next set.</SrOnly>}</span>
      <span className={styles.restButtons}>
        {!over && (
          <Button aria-label="15 seconds less" onClick={() => moveRest(-15)}>
            −15
          </Button>
        )}
        <Button aria-label="15 seconds more" onClick={() => moveRest(15)}>
          +15
        </Button>
        <Button onClick={() => stopRest()}>{over ? "OK" : "Skip"}</Button>
      </span>
      <span className={styles.restTrack} aria-hidden="true">
        <span style={{ inlineSize: `${over ? 100 : (1 - left / rest.seconds) * 100}%` }} />
      </span>
    </div>
  );
}
