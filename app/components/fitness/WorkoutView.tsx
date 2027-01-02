"use client";
import { useRef, useSyncExternalStore } from "react";
import { DumbbellIcon, ShoeIcon } from "@/components/common/icons";
import type { DayCard } from "@/lib/fitness-types";
import { useDay } from "./day";
import { Steps } from "./DayCards";
import { WeekChallenge } from "./DayHero";
import { DayView } from "./DayPicker";
import { useFitness } from "./fitness-data";
import { DayFooter } from "./HealthConsent";
import { LiftingSection } from "./LiftingSection";
import { Segments } from "./parts";
import { SavedRun, RunningSection } from "./RunningSection";
import { setSavedRun, useSavedRun } from "./RunParts";
import { Leads, Training } from "./Training";
import styles from "./Fitness.module.css";
import look from "./Day.module.css";

const sides = [
  { id: "lifting", label: "Lifting", icon: <DumbbellIcon /> },
  { id: "running", label: "Running", icon: <ShoeIcon /> },
] as const;
type Side = (typeof sides)[number]["id"];

// The side showing, kept in this tab: through a reload, and while another view is open.
const key = "diogomota-cache:workouts-side";
/** Where sessionStorage can't be used: until the page goes. */
let here: string | null = null;
const listeners = new Set<() => void>();

function readSide(): Side {
  let kept = here;
  try {
    kept = sessionStorage.getItem(key) ?? here;
  } catch {
    // Kept in `here`.
  }
  return kept === "running" ? "running" : "lifting";
}

function keepSide(side: Side) {
  here = side;
  try {
    sessionStorage.setItem(key, side);
  } catch {
    // Kept in `here`.
  }
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** While it loads for the first time: grey shapes where the day's training and steps will be. */
function DaySkeleton() {
  return (
    <div className={look.columns} aria-hidden="true">
      {["13rem", "11rem"].map((minHeight) => (
        <div key={minHeight} className={styles.card} style={{ minHeight }}>
          <span className={`${styles.skeleton} ${look.greyLine}`} />
          <span className={`${styles.skeleton} ${look.greyButtons}`} />
        </div>
      ))}
    </div>
  );
}

/**
 * Workout: a day of training (today to start with, or one before it, the same as Diet's).
 * What is going on comes first (Leads: a workout in progress, a race waiting for its
 * result), then the day's workouts, runs and steps, and, today, the week's challenge.
 * Under them, what is lifted or what is run, each with its week, its goals, its routines
 * or races and its history.
 */
export function WorkoutView() {
  const { counted: data, today, loadError } = useFitness();
  const { day, isToday } = useDay();
  const side = useSyncExternalStore<Side>(subscribe, readSide, () => "lifting");
  const savedId = useSavedRun();
  const view = useRef<HTMLDivElement>(null);
  const shows = (card: DayCard) => !data?.settings.hiddenCards.includes(card);
  const saved = data?.runs.find((run) => run.id === savedId);
  return (
    <DayView name="Workout">
      {data ? (
        <div ref={view} className={look.stack}>
          {saved && (
            <SavedRun
              key={saved.id}
              run={saved}
              runs={data.runs}
              today={today}
              onClose={() => {
                setSavedRun(null);
                view.current?.querySelector<HTMLElement>("[data-log-run]")?.focus({ preventScroll: true });
              }}
            />
          )}
          {isToday && <Leads data={data} />}
          <div className={look.columns}>
            <div className={look.column}>
              <Training day={day} data={data} />
            </div>
            {(shows("steps") || (isToday && shows("challenge"))) && (
              <div className={look.column}>
                {shows("steps") && <Steps key={`steps:${day}`} day={day} data={data} />}
                {isToday && shows("challenge") && <WeekChallenge data={data} today={today} />}
              </div>
            )}
          </div>
        </div>
      ) : (
        !loadError && <DaySkeleton />
      )}
      {/* Each has its own look while it loads. */}
      {(data || !loadError) && (
        <>
          <Segments label="Show" layoutId="workouts-side" options={sides} value={side} onChange={keepSide} />
          {side === "running" ? <RunningSection /> : <LiftingSection />}
        </>
      )}
      {data && <DayFooter />}
    </DayView>
  );
}
