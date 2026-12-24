"use client";
import { useEffect, useRef, useSyncExternalStore, type ReactNode } from "react";
import { Button } from "@/components/common/ui";
import { useFitness } from "./fitness-data";
import styles from "./Fitness.module.css";

// Undo beside what was changed (docs/decisions/0038), instead of at the bottom of
// the page. Each one shown says so here, and the page's message stays away for it.

/** The ids of what has its Undo in place now, and whether that is in a dialog. */
const shown = new Map<string, boolean>();
const listeners = new Set<() => void>();
const say = () => listeners.forEach((listener) => listener());

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** Whether what waits for its Undo has it in place, where it can be reached: not on the page behind a dialog. */
export function useUndoInPlace(id: string | undefined): boolean {
  return useSyncExternalStore(
    subscribe,
    () => id !== undefined && shown.has(id) && (shown.get(id)! || !document.querySelector("dialog[open]")),
    () => false,
  );
}

/**
 * What was just changed, in its place, with its Undo, while `undo.pending` has
 * this id; nothing otherwise. The time stops while the pointer or the focus is on
 * it. Put it where there is room for it, so nothing moves under the finger.
 */
export function InlineUndo({ id, children }: { id: string; children: ReactNode }) {
  const { undo } = useFitness();
  return undo.pending?.id === id ? <Offer id={id}>{children}</Offer> : null;
}

function Offer({ id, children }: { id: string; children: ReactNode }) {
  const { undo } = useFitness();
  const place = useRef<HTMLDivElement>(null);
  // Closed with the pointer on it, it never gets its leave: the page's message goes on from there.
  const { resume } = undo;
  useEffect(() => {
    shown.set(id, !!place.current?.closest("dialog"));
    say();
    return () => {
      shown.delete(id);
      say();
      resume();
    };
  }, [id, resume]);
  return (
    <div ref={place} role="status" className={styles.removed} {...undo.hold}>
      <span>{children}</span>
      <Button variant="quiet" onClick={undo.undo}>
        Undo
      </Button>
    </div>
  );
}
