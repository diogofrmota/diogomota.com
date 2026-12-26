"use client";
import { useEffect, useId, useRef, useState, type MouseEvent, type PointerEvent } from "react";
import { elastic } from "@/lib/motion";

/**
 * Swipe a row left with a finger (or pen) to delete; a mouse uses the delete button.
 * Swipe right, where the row has actions behind it (`tray`, their width), and let go
 * past half of them: they stay showing, until a tap elsewhere or a swipe back. The row
 * has touch-action: pan-y, so vertical moves still scroll the page. It follows the
 * finger (no transition while held); taken past where it can go, it rubber-bands; let
 * go, it eases to where it stays. `lifted`: it was held, and is being dragged instead.
 */
export function useSwipe(onSwipe: () => void, tray: number, lifted: boolean) {
  const [held, setHeld] = useState<number | null>(null);
  const [open, setOpen] = useState(false);
  const start = useRef<{ x: number; y: number; pointer: number; swiping: boolean; from: number } | null>(null);
  const swiped = useRef(false);
  // A tap anywhere but on this row (its actions included) puts them away.
  const id = useId();
  useEffect(() => {
    if (!open) return;
    function away(e: Event) {
      if (!(e.target as Element).closest?.(`[data-swipe-open="${id}"]`)) setOpen(false);
    }
    document.addEventListener("pointerdown", away, true);
    return () => document.removeEventListener("pointerdown", away, true);
  }, [open, id]);
  function cancel() {
    start.current = null;
    setHeld(null);
  }
  return {
    /** Where the row is: under the finger, or open, or 0. */
    offset: held ?? (open && tray ? tray : 0),
    held: held !== null,
    open: open && tray > 0 ? id : undefined,
    close: () => setOpen(false),
    handlers: {
      onPointerDown(e: PointerEvent<HTMLElement>) {
        swiped.current = false;
        if (e.pointerType === "mouse" || (e.target as Element).closest("[data-drag-handle]")) return;
        start.current = { x: e.clientX, y: e.clientY, pointer: e.pointerId, swiping: false, from: open ? tray : 0 };
      },
      onPointerMove(e: PointerEvent<HTMLElement>) {
        const s = start.current;
        if (!s || e.pointerId !== s.pointer) return;
        if (lifted && !s.swiping) {
          start.current = null;
          return;
        }
        const dx = e.clientX - s.x,
          dy = e.clientY - s.y;
        if (!s.swiping) {
          if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
          // A scroll, or a swipe to the right with nothing behind: not ours.
          if (Math.abs(dy) >= Math.abs(dx) || (dx > 0 && !tray)) {
            start.current = null;
            return;
          }
          s.swiping = true;
          e.currentTarget.setPointerCapture(e.pointerId);
        }
        const x = s.from + dx,
          width = e.currentTarget.offsetWidth;
        // Open, it only closes; closed, left is free (to delete) and right goes as far as the actions.
        setHeld(s.from ? elastic(x, 0, tray, width) : x <= 0 ? x : elastic(x, 0, tray, width));
      },
      onPointerUp(e: PointerEvent<HTMLElement>) {
        const s = start.current;
        if (!s?.swiping) {
          start.current = null;
          return;
        }
        swiped.current = true;
        const x = s.from + e.clientX - s.x;
        cancel();
        if (!s.from && -x > Math.min(120, e.currentTarget.offsetWidth * 0.35)) onSwipe();
        else setOpen(tray > 0 && x > tray / 2);
      },
      onPointerCancel: cancel,
      // A swipe that ends on a button isn't a tap on it; with the actions out, a tap puts them away.
      onClickCapture(e: MouseEvent) {
        if (swiped.current || (open && tray)) {
          swiped.current = false;
          setOpen(false);
          e.preventDefault();
          e.stopPropagation();
        }
      },
    },
  };
}
