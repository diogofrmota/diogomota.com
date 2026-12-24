"use client";
import { useEffect } from "react";
import { Sheet as StyledSheet, type SheetProps } from "@/components/common/Sheet";
import styles from "./Fitness.module.css";

/** How soon, in ms, and how near, in px, a second press is the end of a double tap rather than a new one. */
const again = { ms: 350, px: 12 };
let last: { x: number; y: number; at: number } | null = null;
let closedAt = -Infinity;
let listening = false;

/**
 * The second tap of a double tap on Save or Done lands on what was under the
 * dialog, and opened it. Such a tap, at the same place right after one that
 * closed a dialog, is left out; any other goes through.
 */
function ignoreSecondTaps() {
  if (listening) return;
  listening = true;
  document.addEventListener(
    "click",
    (event) => {
      // From the keyboard (no place), or a script.
      if (!event.isTrusted || (event.clientX === 0 && event.clientY === 0)) return;
      const press = { x: event.clientX, y: event.clientY, at: event.timeStamp };
      const second =
        !!last &&
        closedAt >= last.at &&
        press.at - last.at < again.ms &&
        Math.hypot(press.x - last.x, press.y - last.y) < again.px;
      last = press;
      if (!second) return;
      event.preventDefault();
      event.stopPropagation();
    },
    { capture: true },
  );
}

export function Sheet(props: SheetProps) {
  useEffect(() => {
    ignoreSecondTaps();
    return () => {
      closedAt = performance.now();
    };
  }, []);
  return <StyledSheet {...props} styles={styles} />;
}
