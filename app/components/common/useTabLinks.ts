"use client";

import { useRouter } from "next/navigation";
import { useEffect, useOptimistic, useState, useTransition } from "react";
import { turnTo } from "./arrival";

/** Long enough that a page that comes at once shows no spinner. */
const spinnerAfter = 250;

/** True once `on` has been for `ms`. */
function useLasting(on: boolean, ms: number) {
  const [lasting, setLasting] = useState(false);
  useEffect(() => {
    if (!on) return;
    const timer = setTimeout(() => setLasting(true), ms);
    return () => {
      clearTimeout(timer);
      setLasting(false);
    };
  }, [on, ms]);
  return on && lasting;
}

/**
 * Tabs that are pages (Planner's, Trackers' parts), which answer the tap as an
 * app's own views do: the tab pressed is the one `shown` from the tap, not from
 * when its page is there, so the thumb slides to it at once. The page then comes
 * in from the tab's side (arrival.ts). `loading` is the tab whose page is taking a
 * moment. If the page doesn't open, the thumb goes back.
 *
 * Give `go` to the Link's onNavigate: only what opens in this page gets there (not
 * a click with Ctrl). aria-current stays with `current`, the page that is open.
 */
export function useTabLinks(current: string, ids: readonly string[]) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [shown, setShown] = useOptimistic(current);
  const lasting = useLasting(pending, spinnerAfter);
  function go(event: { preventDefault: () => void }, id: string, href: string) {
    event.preventDefault();
    if (id === shown) return;
    turnTo(ids.indexOf(id) > ids.indexOf(shown) ? "forward" : "back");
    start(() => {
      setShown(id);
      router.push(href);
    });
  }
  return { shown, loading: lasting ? shown : null, go };
}
