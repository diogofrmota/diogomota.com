/**
 * What to save when the page is left or loaded again, before the offline
 * journal closes (lib/offline-client.ts, which imports this first). One listener,
 * added as this loads: a window's are called in the order they were added, and
 * `capture` doesn't put one ahead (seen in Chromium).
 */
export const beforeLeaving = new Set<() => void>();

if (typeof window !== "undefined")
  window.addEventListener("pagehide", () => {
    for (const save of [...beforeLeaving]) save();
  });
