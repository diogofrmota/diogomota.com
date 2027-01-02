"use client";
import { useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { ChevronDownIcon, ChevronUpIcon } from "@/components/common/icons";
import { FailedState } from "@/components/common/States";
import { Alert } from "@/components/common/ui";
import { useFitness } from "./fitness-data";
import styles from "./Fitness.module.css";

export { CardHeader, DraftNote, FormFooter, Segments, selectOnFocus } from "@/components/common/parts";

/** What a card or a number is about, which gives it its color (data-metric, Fitness.module.css). */
export type Metric = "kcal" | "steps" | "water" | "supplements" | "weight" | "lifting" | "running";

/** The last refused change, with a button to dismiss it. */
export function ChangeError() {
  const { error, dismissError } = useFitness();
  if (!error) return null;
  return (
    <Alert className={styles.viewError} onDismiss={dismissError}>
      {error}
    </Alert>
  );
}

/** The load failed: why, with Retry; a line over what was kept from before, or in the place of a view with nothing to show. */
export function LoadError() {
  const { data, loadError, reload } = useFitness();
  if (!loadError) return null;
  return data ? <Alert onRetry={reload}>{loadError}</Alert> : <FailedState message={loadError} onRetry={reload} />;
}

/**
 * A card of the day done for the day (the weight logged, every supplement taken)
 * folds to a line: open shows all of it until it is folded again (Show less)
 * or done again (a weight saved, the last supplement ticked). The day's change
 * starts it folded again (DietView keys the card by the day). Focus follows
 * the button that folds and opens it, which takes its place.
 */
export function useFold(done: boolean) {
  const [open, setOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  // The focus moves once the other button is on the page, however long that takes to draw: a count, as
  // folding a card that wasn't open changes nothing else here. And only then: not when Diet is shown again.
  const [moves, setMoves] = useState(0);
  const moved = useRef(false);
  useLayoutEffect(() => {
    if (!moved.current) return;
    moved.current = false;
    toggle.current?.focus();
  }, [moves]);
  const set = (next: boolean) => {
    moved.current = true;
    setOpen(next);
    setMoves((n) => n + 1);
  };
  return { folded: done && !open, open: open && done, toggle, unfold: () => set(true), fold: () => set(false) };
}

/** A card folded to one line, done for the day: its icon, its title and what it says; the whole line opens it. */
export function FoldedCard({
  id,
  icon,
  title,
  toggle,
  onOpen,
  children,
}: {
  id: string;
  icon: ReactNode;
  title: string;
  toggle: RefObject<HTMLButtonElement | null>;
  onOpen: () => void;
  children?: ReactNode;
}) {
  return (
    <section className={`${styles.card} ${styles.folded}`} data-done aria-labelledby={id}>
      <h3 className={styles.foldedHeading}>
        <button ref={toggle} type="button" className={styles.foldedButton} aria-expanded={false} onClick={onOpen}>
          <span className={styles.cardIcon} data-card-icon="" aria-hidden="true">
            {icon}
          </span>
          <span id={id} className={styles.foldedTitle}>
            {title}
          </span>
          {children && <span className={styles.foldedValue}>{children}</span>}
          <ChevronDownIcon />
        </button>
      </h3>
    </section>
  );
}

/** Show less: folds an opened card done for the day back to its line (FoldedCard). */
export function FoldButton({ toggle, onFold }: { toggle: RefObject<HTMLButtonElement | null>; onFold: () => void }) {
  return (
    <button
      ref={toggle}
      type="button"
      className={styles.iconButton}
      aria-label="Show less"
      aria-expanded={true}
      onClick={onFold}
    >
      <ChevronUpIcon />
    </button>
  );
}

/** How far along a goal: a bar, filled in the accent, and in green once it's met. Its numbers are in the text by it. */
export function GoalBar({ value, goal }: { value: number; goal: number }) {
  const share = goal > 0 ? Math.min(1, value / goal) : 0;
  return (
    <span className={styles.bar} data-met={value >= goal || undefined} aria-hidden="true">
      <span className={styles.barFill} style={{ inlineSize: `${share * 100}%` }} />
    </span>
  );
}

/**
 * A ring filling up toward a goal in its metric's color (data-metric, here or
 * around it), with what is in its middle. Decorative: what it shows is in the
 * text in it or by it.
 */
export function Ring({
  share,
  metric,
  size = 96,
  width = 10,
  children,
}: {
  /** 0 to 1. */
  share: number;
  metric?: Metric;
  size?: number;
  /** How thick the ring is. */
  width?: number;
  children?: ReactNode;
}) {
  const radius = (size - width) / 2;
  const length = 2 * Math.PI * radius;
  const shown = Math.max(0, Math.min(1, share));
  return (
    <span className={styles.ring} data-metric={metric} style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle className={styles.ringTrack} cx={size / 2} cy={size / 2} r={radius} strokeWidth={width} />
        {shown > 0 && (
          <circle
            className={styles.ringFill}
            cx={size / 2}
            cy={size / 2}
            r={radius}
            strokeWidth={width}
            strokeDasharray={length}
            strokeDashoffset={length * (1 - shown)}
          />
        )}
      </svg>
      {children !== undefined && <span className={styles.ringBody}>{children}</span>}
    </span>
  );
}
