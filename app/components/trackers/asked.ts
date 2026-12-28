"use client";
import { useEffect, useSyncExternalStore } from "react";

// What was just finished from its card, so its section asks how it was where the card was
// (shows/HowWasIt.tsx): until it is answered and closed, or the view is left. Finished in a
// panel or a menu, which have the same tiles, or in the guide, it isn't asked again there.

let asked: readonly string[] = [];
const none: readonly string[] = [];
const listeners = new Set<() => void>();
function set(next: readonly string[]) {
  asked = next;
  for (const listener of listeners) listener();
}

/** The sections there are to ask in. */
let places = 0;
export function askAbout(key: string) {
  if (places && !asked.includes(key) && !document.querySelector("dialog[open]")) set([...asked, key]);
}
export const stopAsking = (key?: string) => {
  if (asked.some((other) => !key || other === key)) set(key ? asked.filter((other) => other !== key) : none);
};

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}
/** What is asked about, for the sections that ask, while they show (`on`). */
export function useAsked(on: boolean) {
  useEffect(() => {
    if (!on) return;
    places++;
    return () => {
      places--;
      stopAsking();
    };
  }, [on]);
  return useSyncExternalStore(
    subscribe,
    () => asked,
    () => none,
  );
}
