"use client";

import { onlineManager } from "@tanstack/react-query";
import { useSyncExternalStore, type CSSProperties, type ReactNode } from "react";
import { dateLabel, localParts } from "@/lib/calendar";
import { OfflineIcon, ProblemIcon } from "./icons";
import styles from "./States.module.css";
import { Button } from "./ui";
import ui from "./ui.module.css";

// What a view says when it isn't showing what it is for. Loading: grey shapes in
// the place of what comes (Loading, Skeleton, SkeletonRows). Nothing there: one line
// (EmptyNote), a block (EmptyState), or the whole app's start (Welcome). It didn't
// load: FailedState (or LoadFailed), with nothing kept to show, else an Alert over
// what is kept. No connection: OfflineState with nothing kept, else OfflineLine.
// Never say that something is empty unless it was loaded.

/** A section, or a search, with nothing in it: an icon, one line and the way on (a link or a button in it is in the accent). */
export function EmptyNote({ icon, role, children }: { icon: ReactNode; role?: "status"; children: ReactNode }) {
  return (
    <p className={`${styles.note} ${styles.withIcon}`} role={role}>
      {icon}
      <span>{children}</span>
    </p>
  );
}

/** An app with nothing in it yet: what goes there, and its first step (then any other way in). */
export function Welcome({
  icon,
  heading,
  actions,
  children,
}: {
  icon: ReactNode;
  heading: string;
  actions: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className={styles.welcome}>
      <span className={styles.welcomeIcon}>{icon}</span>
      <h2>{heading}</h2>
      <p>{children}</p>
      <div className={styles.actions}>{actions}</div>
    </div>
  );
}

/**
 * Nothing here (yet): an icon, one line, what to do about it. With `status`,
 * the line is said by screen readers as it comes (a search that found nothing).
 */
export function EmptyState({
  icon,
  text,
  hint,
  status = false,
  children,
}: {
  icon: ReactNode;
  text: string;
  hint?: string;
  status?: boolean;
  /** One action. */
  children?: ReactNode;
}) {
  return (
    <div className={styles.empty}>
      <span className={styles.emptyIcon} aria-hidden="true">
        {icon}
      </span>
      <p className={styles.emptyText} role={status ? "status" : undefined}>
        {text}
      </p>
      {hint && <p className={styles.emptyHint}>{hint}</p>}
      {children}
    </div>
  );
}

/** A library that couldn't be loaded, with nothing of it kept on this device: why, and Retry. */
export function LoadFailed({ icon, message, onRetry }: { icon: ReactNode; message: string; onRetry: () => void }) {
  return (
    <div className={styles.loadFailed} role="alert">
      {icon}
      <p>{message}</p>
      <Button onClick={onRetry}>Retry</Button>
    </div>
  );
}

/**
 * No connection, and nothing kept to show instead. What waits for it loads by itself
 * (TanStack Query): `what` says so, as one thing: "Your calendar loads".
 */
export function OfflineState({ what }: { what: string }) {
  return (
    <EmptyState
      status
      icon={<OfflineIcon />}
      text="You’re offline."
      hint={`${what} by itself once you’re connected again.`}
    />
  );
}

/** Nothing could be loaded: why, and Retry. */
export function FailedState({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div role="alert">
      <EmptyState icon={<ProblemIcon />} text={message}>
        <Button
          className={styles.retry}
          onClick={() => {
            onRetry();
            // The button goes as it loads again: the focus stays in the page.
            document.querySelector("main")?.focus({ preventScroll: true });
          }}
        >
          Retry
        </Button>
      </EmptyState>
    </div>
  );
}

/** Whether the browser has a connection; the server can't know, so yes there. */
export const useOnline = () =>
  useSyncExternalStore(
    (changed) => onlineManager.subscribe(changed),
    () => onlineManager.isOnline(),
    () => true,
  );

/** "18:05", or "23 Dec, 18:05" when that wasn't today. */
function timeOf(asOf: number) {
  const { date, time } = localParts(new Date(asOf));
  return date === localParts(new Date()).date
    ? time
    : `${dateLabel(date, { day: "numeric", month: "short" })}, ${time}`;
}

/**
 * Offline, with what is kept on this device showing: one quiet line, in the room
 * between the top bar and the page, over the page once that is scrolled, so
 * nothing moves as it comes or goes. Once in a view, anywhere in it. `asOf` is when
 * what shows was loaded (a query's dataUpdatedAt), where that is known.
 */
export function OfflineLine({ asOf }: { asOf?: number | null }) {
  const online = useOnline();
  return (
    <div className={styles.offlinePlace} role="status">
      {!online && (
        <p className={styles.offline}>
          <OfflineIcon />
          {asOf ? `Offline: as of ${timeOf(asOf)}` : "Offline: what’s kept on this device"}
        </p>
      )}
    </div>
  );
}

/**
 * Around the grey shapes of what is loading: says so to screen readers (`label`:
 * "Loading your lists…"), and hides the shapes from them. They come in after a
 * moment, their room kept from the start, so a quick load shows no grey at all.
 */
export function Loading({
  label,
  className = "",
  children,
}: {
  label: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={`${styles.loading} ${className}`}>
      <span className={ui.srOnly} role="status">
        {label}
      </span>
      <div className={styles.shapes} aria-hidden="true">
        {children}
      </div>
    </div>
  );
}

/** One grey shape, shimmering: as wide and as tall as what comes in its place (any CSS size), or `round`. */
export function Skeleton({
  width = "100%",
  height = "1em",
  round = false,
  radius,
  className = "",
  style,
}: {
  width?: string;
  height?: string;
  /** A circle (a picture, a checkbox), or fully round ends (a chip). */
  round?: boolean;
  /** Its corners: a token, "var(--card-radius)". */
  radius?: string;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <span
      aria-hidden="true"
      className={`${styles.shape} ${styles.skeleton} ${className}`}
      style={{ width, height, borderRadius: round ? "var(--radius-full)" : radius, ...style }}
    />
  );
}

/** Rows of a list on their way, each the height and the shape of a Row (planner/parts): a round control, a title, and a second line. */
export function SkeletonRows({ rows = 5, lines = 2, lead = true }: { rows?: number; lines?: 1 | 2; lead?: boolean }) {
  return Array.from({ length: rows }, (_, i) => (
    <div key={i} className={styles.row}>
      {lead && <Skeleton width="1.5rem" height="1.5rem" round />}
      <span className={styles.rowLines}>
        <Skeleton width={`${70 - ((i * 17) % 35)}%`} height="1rem" />
        {lines === 2 && <Skeleton width={`${40 - ((i * 7) % 15)}%`} height="0.75rem" />}
      </span>
    </div>
  ));
}
