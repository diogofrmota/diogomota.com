"use client";
import { useCallback, useMemo, useRef, useState, type ReactNode } from "react";
import { useOnline } from "@/components/common/States";
import ui from "@/components/common/ui.module.css";

/**
 * A part of the page that opens in the place of its button (a form, a question): what
 * opens takes the focus itself (`focusOnce`, autoFocus), and once it closes, its button
 * has it again rather than the top of the page. `button` is the button's ref.
 */
export function useOpenPart(startOpen = false) {
  const [open, setOpen] = useState(startOpen);
  const closed = useRef(false);
  const button = useCallback((element: HTMLButtonElement | null) => {
    if (!element || !closed.current) return;
    closed.current = false;
    element.focus();
  }, []);
  const show = useCallback(() => setOpen(true), []);
  const hide = useCallback(() => {
    closed.current = true;
    setOpen(false);
  }, []);
  return useMemo(() => ({ open, button, show, hide }), [open, button, show, hide]);
}

/** The heading of what has just opened: it takes the focus as it shows (`ref`), as its button has gone. */
export const focusOnce = (element: HTMLElement | null) => element?.focus();

/** What is still loading in a part (`children`, grey); offline, a line that says it can't yet. */
export function Waiting({ children }: { children: ReactNode }) {
  return useOnline() ? (
    children
  ) : (
    <p className={ui.muted}>You&rsquo;re offline. This loads by itself once you&rsquo;re connected.</p>
  );
}
