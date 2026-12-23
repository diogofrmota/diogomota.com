"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { beforeLeaving } from "@/lib/before-leaving";
import { exitMs, motion } from "@/lib/motion";
import { usePresence } from "./motion";
import ui from "./ui.module.css";

export const undoSeconds = 10;

/** Something done, but only sent once its Undo has gone: a delete, leaving a group. */
export type Undoable = {
  /** What the message says: "Deleted “Groceries”". */
  label: string;
  /** Does it for real: when the Undo goes, another takes its place, or the page or view is left. */
  commit: () => void;
  /** Puts it back, when it is already done (`commit` has nothing left to do) rather than waiting for the Undo to go. */
  onUndo?: () => void;
  /** Optional: the id of what it is about, e.g. a task's, so the view can hide it meanwhile (several: a space between them). */
  id?: string;
};

/** Every Undo offered on the page, the newest last: Ctrl+Z is for that one. */
const offered: Undoable[] = [];

/** Whether a key pressed here is for what is being typed: its own Ctrl+Z undoes the typing. */
const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable ||
    target.matches("textarea, select, input:not([type=checkbox], [type=radio], [type=button], [type=submit])"));

/**
 * Undo instead of "are you sure?": `schedule` shows what was done, with Undo for
 * 10 seconds (paused while the pointer or focus is on the message: `hold`), and
 * only then commits it. Ctrl+Z (Cmd+Z) undoes it too, but in a field. A new one
 * commits the one before; leaving the view (unmounting) or the page commits it at
 * once, so nothing is lost. So does putting the page away (another app, the screen
 * locked), as a phone may never run it again: back in it, that Undo is gone. The
 * Undo of something already done stays, and its time starts again then.
 */
export function useUndo() {
  const [pending, setPending] = useState<Undoable | null>(null);
  const current = useRef<Undoable | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const holding = useRef(new Set<"pointer" | "focus">());

  /** Takes it off the screen, and returns it. */
  const take = useCallback(() => {
    clearTimeout(timer.current);
    holding.current.clear();
    const taken = current.current;
    current.current = null;
    setPending(null);
    return taken;
  }, []);
  const commit = useCallback(() => take()?.commit(), [take]);
  const undo = useCallback(() => take()?.onUndo?.(), [take]);
  const start = useCallback(() => {
    clearTimeout(timer.current);
    if (current.current && !holding.current.size) timer.current = setTimeout(commit, undoSeconds * 1000);
  }, [commit]);
  /** Its time starts again, whatever was holding it (gone from the screen with the pointer on it, say). */
  const resume = useCallback(() => {
    holding.current.clear();
    start();
  }, [start]);
  const schedule = useCallback(
    (next: Undoable) => {
      commit();
      current.current = next;
      setPending(next);
      start();
    },
    [commit, start],
  );
  const holdBy = useCallback(
    (what: "pointer" | "focus", held: boolean) => {
      if (held) holding.current.add(what);
      else holding.current.delete(what);
      start();
    },
    [start],
  );
  const hold = useMemo(
    () => ({
      onPointerEnter: () => holdBy("pointer", true),
      onPointerLeave: () => holdBy("pointer", false),
      onFocus: () => holdBy("focus", true),
      onBlur: () => holdBy("focus", false),
    }),
    [holdBy],
  );

  useEffect(() => {
    const visibility = () => {
      if (document.visibilityState !== "hidden") start();
      else if (current.current?.onUndo) clearTimeout(timer.current);
      else commit();
    };
    // Before the journal closes, so what it does is kept there if it can't be sent.
    beforeLeaving.add(commit);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      beforeLeaving.delete(commit);
      document.removeEventListener("visibilitychange", visibility);
      commit();
    };
  }, [commit, start]);

  useEffect(() => {
    if (!pending) return;
    offered.push(pending);
    const key = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== "z" || !(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey)
        return;
      if (event.defaultPrevented || offered.at(-1) !== pending || isTyping(event.target)) return;
      event.preventDefault();
      undo();
    };
    document.addEventListener("keydown", key);
    return () => {
      offered.splice(offered.indexOf(pending), 1);
      document.removeEventListener("keydown", key);
    };
  }, [pending, undo]);

  return useMemo(
    () => ({
      /** What waits for its Undo now, if anything. */
      pending,
      schedule,
      undo,
      commit,
      resume,
      /** For the element with the Undo button: {...undo.hold} pauses it while the pointer or focus is there. */
      hold,
    }),
    [pending, schedule, undo, commit, resume, hold],
  );
}

/**
 * For the button that undoes: what was deleted often took the focus with it, so
 * the next Tab then goes to Undo, rather than to the top of the page.
 */
export function useTabToUndo(offering: boolean) {
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!offering) return;
    const tab = (event: KeyboardEvent) => {
      if (event.key !== "Tab" || event.shiftKey || (document.activeElement ?? document.body) !== document.body) return;
      button.current?.focus();
      // Not when it can't be reached, behind a dialog.
      if (document.activeElement === button.current) event.preventDefault();
    };
    document.addEventListener("keydown", tab);
    return () => document.removeEventListener("keydown", tab);
  }, [offering]);
  return button;
}

/**
 * The message with Undo, at the bottom of the screen (over the tab bar on a
 * phone). Once it's done with, it sinks away (20% quicker than it rose),
 * taking no taps meanwhile. Its place is always on the page, so screen readers
 * say what comes in it.
 */
export function UndoToast({ undo }: { undo: ReturnType<typeof useUndo> }) {
  const { shown, leaving } = usePresence(undo.pending, exitMs(motion.base));
  const button = useTabToUndo(!!undo.pending);
  return (
    <div className={ui.toastPlace} role="status">
      {shown && (
        <div className={ui.toast} data-leaving={leaving || undefined} inert={leaving} {...undo.hold}>
          <span>{shown.label}</span>
          <button
            ref={button}
            type="button"
            className={ui.toastUndo}
            aria-keyshortcuts="Control+Z Meta+Z"
            title={/Mac/.test(navigator.platform) ? "⌘Z" : "Ctrl+Z"}
            onClick={undo.undo}
          >
            Undo
          </button>
        </div>
      )}
    </div>
  );
}
