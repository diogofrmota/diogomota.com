import { clearKeptViews } from "./offline-journals";
import { clearOfflineQueryCache, hasOfflineQueries } from "./offline-query-cache";

// Clearing what the apps keep on this device to open offline, when a login on it
// ends or starts. No React here: the logged-out pages load it only when needed.

/** Changes in localStorage when a login on this device ends or starts, so its other tabs stop (QueryProvider). */
export const transitionKey = "diogomota-session-transition";
/** Stops each open app writing to this device. */
export const stopWriters = new Set<() => void>();

/** In localStorage while a logged-in page may have left something here (OfflineSupport). */
const usedKey = "diogomota-signed-in";
export function markDeviceUsed() {
  try {
    localStorage.setItem(usedKey, "1");
  } catch {
    // No storage in this browser: nothing is kept in it either.
  }
}

/**
 * Await successful local session transitions before navigating away. Changes not
 * sent yet stay for their user's next login here, but for `forget`'s (a user's id).
 */
export async function clearOfflineData(forget: string | null = null) {
  for (const stop of stopWriters) stop();
  localStorage.setItem(transitionKey, crypto.randomUUID());
  clearKeptViews(localStorage, forget);
  await clearOfflineQueryCache();
  if ("serviceWorker" in navigator) {
    // The worker acknowledges once its pending cache writes are done and its caches are gone (public/sw.js).
    const worker = (await navigator.serviceWorker.getRegistration())?.active;
    if (worker)
      await new Promise<void>((resolve, reject) => {
        const channel = new MessageChannel();
        const timeout = setTimeout(() => {
          channel.port1.close();
          reject(new Error("Worker cleanup timed out"));
        }, 10000);
        channel.port1.onmessage = () => {
          clearTimeout(timeout);
          channel.port1.close();
          resolve();
        };
        worker.postMessage({ type: "CLEAR_ACCOUNT" }, [channel.port2]);
      });
  }
  if (typeof caches !== "undefined")
    await Promise.all(
      (await caches.keys()).filter((key) => key.startsWith("diogomota-")).map((key) => caches.delete(key)),
    );
  localStorage.removeItem(usedKey);
  // The number of tasks due, off the site's icon (components/common/app-badge.ts). Here and not in the
  // worker, which a browser without such icons can end for it, before it has cleared anything.
  await navigator.clearAppBadge?.().catch(() => {});
}

/**
 * On a logged-out page: clears what a login that ended elsewhere (logged out from
 * another device, a password change, expired) left on this one. The page itself
 * may be an old copy, so the server is asked first.
 */
export async function clearAfterRemoteLogout() {
  if (localStorage.getItem(usedKey) === null && !(await hasOfflineQueries())) return;
  const response = await fetch("/api/auth/get-session", { cache: "no-store" });
  if (response.ok && (await response.json()) === null) await clearOfflineData();
}
