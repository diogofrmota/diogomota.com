"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { markDeviceUsed } from "@/lib/clear-offline-data";

/**
 * Registers the service worker (public/sw.js) that lets the apps open without a
 * connection, and tells it which page is showing: one opened by tapping a link,
 * or a tab, never loads as a page, so the worker fetches it to keep. Only in a
 * production build: with `next dev` (and the e2e tests' server) its cache would
 * keep files the dev server rebuilds.
 */
export function OfflineSupport() {
  const pathname = usePathname();
  // So a logged-out page knows there is something to clear (LoggedOut).
  useEffect(markDeviceUsed, []);
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch((error) => {
      console.warn("The offline support couldn't start", error);
    });
  }, []);
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    let showing = true;
    // Never resolves where the worker couldn't start.
    void navigator.serviceWorker.ready.then(({ active }) => {
      if (showing && navigator.onLine) active?.postMessage({ type: "KEEP_PAGE", path: pathname });
    });
    return () => {
      showing = false;
    };
  }, [pathname]);
  return null;
}
