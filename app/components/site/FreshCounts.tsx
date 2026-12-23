"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** How old home's counts may be before coming back to it loads them again. */
const freshFor = 30_000;

/**
 * On /, logged in: what is waiting in each app (AppGrid's counts) is as the
 * page was rendered, and the installed app can be left on it for days. Coming
 * back to it renders it again, with what is typed or open in it kept.
 */
export function FreshCounts() {
  const router = useRouter();
  useEffect(() => {
    let loadedAt = Date.now();
    const show = () => {
      if (document.visibilityState !== "visible" || !navigator.onLine || Date.now() - loadedAt < freshFor) return;
      loadedAt = Date.now();
      router.refresh();
    };
    document.addEventListener("visibilitychange", show);
    return () => document.removeEventListener("visibilitychange", show);
  }, [router]);
  return null;
}
