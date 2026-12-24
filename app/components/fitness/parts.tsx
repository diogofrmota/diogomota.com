"use client";
import { useRef, useState, type FocusEvent, type ReactNode, type RefObject } from "react";
import { ChevronDownIcon, ChevronUpIcon } from "@/components/common/icons";
import { SegmentThumb } from "@/components/common/motion";
import { Alert, Button } from "@/components/common/ui";
import { FailedState } from "@/components/trackers/ViewStates";
import { useFitness } from "./fitness-data";
import styles from "./Fitness.module.css";

/** What a card or a number is about, which gives it its color (data-metric, Fitness.module.css). */
export type Metric = "steps" | "water" | "supplements" | "weight" | "lifting" | "running";

/**
 * For a field with a number: focused, what it holds is selected, so typing takes
 * its place. A moment later, as a tap puts the caret in the field after focusing
 * it; not if something was typed by then.
 */
export function selectOnFocus(event: FocusEvent<HTMLInputElement>) {
  const field = event.currentTarget;
  const { value } = field;
  requestAnimationFrame(() => {
    if (document.activeElement === field && field.value === value) field.select();
  });
}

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
 * A few options side by side, the one on raised on a thumb that slides to the
 * one picked. `small` for a second one under another (a period under a section).
 */
export function Segments<T extends string>({
  label,
  layoutId,
  options,
  value,
  onChange,
  small = false,
}: {
  label: string;
  /** This control's own (SegmentThumb). */
  layoutId: string;
  options: readonly { id: T; label: string; icon?: ReactNode }[];
  value: T;
  onChange: (id: T) => void;
  small?: boolean;
}) {
  return (
    <div className={styles.segments} role="group" aria-label={label} data-small={small || undefined}>
      {options.map((option) => (
        <button key={option.id} type="button" aria-pressed={value === option.id} onClick={() => onChange(option.id)}>
          {option.icon}
          <span>{option.label}</span>
          {value === option.id && <SegmentThumb layoutId={layoutId} className={styles.thumb} />}
        </button>
      ))}
    </div>
  );
}

/**
 * The end of a form: Save, across the sheet and always in reach of a thumb, and
 * under it what else can be done (Delete), quieter. In a data-metric, Save has its color.
 */
export function FormFooter({ save = "Save", children }: { save?: string; children?: ReactNode }) {
  return (
    <>
      <div className={styles.formFooter}>
        <Button type="submit" variant="primary" className={styles.go}>
          {save}
        </Button>
      </div>
      {children && <div className={styles.formMore}>{children}</div>}
    </>
  );
}

/**
 * Said over a form that has what was typed in it before (useFormDraft), with the way
 * to start again. `changedSince`: the thing itself was changed meanwhile.
 */
export function DraftNote({ changedSince, onStartOver }: { changedSince: boolean; onStartOver: () => void }) {
  return (
    <p className={styles.draftNote}>
      <span>
        Kept from before, not saved yet.
        {changedSince && " It was changed somewhere else since: check it before you save."}
      </span>
      <Button variant="quiet" onClick={onStartOver}>
        Start over
      </Button>
    </p>
  );
}

/** A card's heading: its icon, its title, and an action on the right (Edit, the goal, Show less). */
export function CardHeader({
  id,
  icon,
  title,
  action,
}: {
  id: string;
  icon: React.ReactNode;
  title: string;
  action?: React.ReactNode;
}) {
  return (
    <div className={styles.cardHeader}>
      <span className={styles.cardIcon} aria-hidden="true">
        {icon}
      </span>
      <h3 id={id}>{title}</h3>
      {action}
    </div>
  );
}

/**
 * A Today card done for the day (the weight logged, every supplement taken)
 * folds to a line: open shows all of it until it is folded again (Show less)
 * or done again (a weight saved, the last supplement ticked). The day's change
 * starts it folded again (TodayView keys the card by the day). Focus follows
 * the button that folds and opens it, which takes its place.
 */
export function useFold(done: boolean) {
  const [open, setOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const set = (next: boolean) => {
    setOpen(next);
    requestAnimationFrame(() => toggle.current?.focus());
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
          <span className={styles.cardIcon} aria-hidden="true">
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
