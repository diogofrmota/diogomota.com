"use client";
import { useEffect, useLayoutEffect, useRef } from "react";
import { beforeLeaving } from "@/lib/before-leaving";

/**
 * Saves what is typed in a field that otherwise saves once it's left (on blur),
 * when that never comes: its dialog closed with Back or Escape, the page left,
 * loaded again, or put away (a phone may end it there). `commit` does nothing
 * when nothing changed.
 */
export function useCommitOnLeave(commit: () => void) {
  const latest = useRef(commit);
  useLayoutEffect(() => {
    latest.current = commit;
  });
  useLayoutEffect(() => () => latest.current(), []);
  useEffect(() => {
    const leave = () => latest.current();
    const hide = () => document.visibilityState === "hidden" && leave();
    beforeLeaving.add(leave);
    document.addEventListener("visibilitychange", hide);
    return () => {
      beforeLeaving.delete(leave);
      document.removeEventListener("visibilitychange", hide);
    };
  }, []);
}
