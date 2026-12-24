"use client";
import { useSyncExternalStore } from "react";
import { DumbbellIcon, ShoeIcon } from "@/components/common/icons";
import ui from "@/components/common/ui.module.css";
import { useFitness } from "./fitness-data";
import { LiftingSection } from "./LiftingSection";
import { Segments } from "./LiftSegments";
import { ChangeError, LoadError, Skeleton } from "./parts";
import { RunningSection } from "./RunningSection";
import styles from "./Fitness.module.css";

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

/** Workouts: what is lifted or what is run, picked at the top; each with its week, its goals and its history. */
export function WorkoutsView() {
  const { data, loadError } = useFitness();
  const side = useSyncExternalStore<Side>(subscribe, readSide, () => "lifting");
  return (
    <div className={styles.view}>
      {/* The tab shows which view this is. */}
      <h1 className={ui.srOnly}>Workouts</h1>
      <Segments label="Show" layoutId="workouts-side" options={sides} value={side} onChange={keepSide} />
      <ChangeError />
      <LoadError />
      {data ? side === "running" ? <RunningSection /> : <LiftingSection /> : !loadError && <Skeleton count={3} />}
    </div>
  );
}
