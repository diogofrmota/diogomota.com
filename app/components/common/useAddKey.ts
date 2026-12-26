"use client";
import { useEffect, useEffectEvent } from "react";

/**
 * N adds one (an event, a task, a recipe), with the focus in the page (Skip to content
 * puts it there, and so does a click). Not from anywhere, nor while typing or in a
 * dialog: said out loud to a computer that takes dictation, or typed, an n is only an n
 * (WCAG 2.1.4).
 */
export function useAddKey(add: () => void) {
  const onAdd = useEffectEvent(add);
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key.toLowerCase() !== "n" || event.repeat || event.defaultPrevented) return;
      if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
      const target = event.target as Element;
      const typing = "input:not([type=checkbox]), select, textarea, [contenteditable], dialog";
      if (!target.closest("main") || target.closest(typing)) return;
      if (document.querySelector("dialog[open]")) return;
      event.preventDefault();
      onAdd();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);
}
