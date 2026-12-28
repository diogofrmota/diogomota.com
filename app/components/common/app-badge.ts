"use client";
import { useEffect } from "react";

/**
 * The number on the site's icon on a Home Screen or in a dock: the tasks due, as Tasks counts
 * them. Only where the browser can (iPhones and iPads with notifications allowed, computers);
 * the morning's notification sets it too (public/sw.js), and logging out takes it off
 * (lib/clear-offline-data.ts). Null leaves it as it is: a page kept from another day, or one
 * that only knows some of them.
 */
export function useAppBadge(count: number | null) {
  useEffect(() => {
    if (count === null) return;
    // Refused where notifications aren't allowed: then there is none.
    const set = count ? navigator.setAppBadge?.(count) : navigator.clearAppBadge?.();
    set?.catch(() => {});
  }, [count]);
}
