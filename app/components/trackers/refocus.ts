"use client";
import { useEffect, type RefObject } from "react";

/**
 * What had the focus in a panel can go as it does its work: Add to Library, Mark
 * as completed, an Undo. Then the focus goes to the status (or shelf) pressed in
 * `group`, which is what changed, rather than to the top of the page. Looked at
 * when `group` appears and when one of `changed` does change, and never taken
 * from where the user has moved it.
 */
export function useRefocus(group: RefObject<HTMLElement | null>, ...changed: (string | undefined)[]) {
  const key = changed.join();
  useEffect(() => {
    const at = document.activeElement;
    // Not yet open: the dialog focuses what it starts on itself.
    if ((at && at !== document.body) || !group.current?.closest("dialog")?.open) return;
    group.current.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus();
  }, [group, key]);
}
