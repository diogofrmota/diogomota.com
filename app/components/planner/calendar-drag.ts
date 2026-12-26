"use client";
import { useEffect, useRef, useState, type PointerEvent as Press } from "react";
import type { CalendarEvent } from "@/lib/calendar";
import type { Shift } from "./calendar-move";

// Dragging an event to another day or time, with a mouse or a pen. A finger scrolls
// the calendar, and has Move on the event's page instead (as the keyboard does).
// Escape puts it back.

/** How far the pointer goes, in px, before a press is a drag and not a click. */
const slack = 5;

export type Drag = {
  event: CalendarEvent;
  /** Its lower edge: longer or shorter, not elsewhere. */
  resize: boolean;
  shift: Shift;
  /** Where the pointer is. */
  x: number;
  y: number;
};

/** The click that a drag ends with isn't one on what is under it. */
function dropClick() {
  const stop = (event: MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
  };
  window.addEventListener("click", stop, { capture: true });
  const release = () => setTimeout(() => window.removeEventListener("click", stop, { capture: true }));
  return release;
}

/**
 * `start` on an event's pointerdown; `drag` is what is being dragged now, and by how much
 * (`read`, from where the pointer is and where it was pressed; null keeps the last).
 */
export function useCalendarDrag(onDrop: (event: CalendarEvent, shift: Shift) => void) {
  const [drag, setDrag] = useState<Drag | null>(null);
  const stop = useRef<(() => void) | null>(null);
  useEffect(() => () => stop.current?.(), []);

  function start(
    press: Press,
    event: CalendarEvent,
    read: (at: { x: number; y: number }, from: { x: number; y: number }) => Shift | null,
    resize = false,
  ) {
    if (press.button !== 0 || press.pointerType === "touch" || stop.current) return;
    const from = { x: press.clientX, y: press.clientY };
    let shift: Shift | null = null;
    const move = (e: PointerEvent) => {
      const at = { x: e.clientX, y: e.clientY };
      if (!shift && Math.hypot(at.x - from.x, at.y - from.y) < slack) return;
      e.preventDefault();
      shift = read(at, from) ?? shift ?? { days: 0 };
      setDrag({ event, resize, shift, ...at });
    };
    const end = (drop: boolean) => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
      window.removeEventListener("blur", cancel);
      window.removeEventListener("keydown", key, { capture: true });
      document.body.style.removeProperty("user-select");
      stop.current = null;
      setDrag(null);
      if (drop && shift && (shift.days || shift.minutes)) onDrop(event, shift);
    };
    const up = () => {
      if (shift) dropClick()();
      end(true);
    };
    const cancel = () => end(false);
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || !shift) return;
      e.preventDefault();
      e.stopPropagation();
      // The button is still down: letting go of it isn't a click either.
      const release = dropClick();
      window.addEventListener("pointerup", release, { once: true });
      end(false);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
    window.addEventListener("blur", cancel);
    window.addEventListener("keydown", key, { capture: true });
    document.body.style.setProperty("user-select", "none");
    stop.current = cancel;
  }
  return { drag, start };
}
