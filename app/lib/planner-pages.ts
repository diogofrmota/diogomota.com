// Planner's pages kept on this device to open offline (public/sw.js) show one
// group. When another is opened, or this one is left, they go, so a slow or
// missing connection never brings the other one back.

const plannerPage = /^\/(calendar|tasks|recipes|planner)(\/|$)/;

export async function forgetPlannerPages(): Promise<void> {
  if (typeof caches === "undefined") return;
  try {
    for (const name of (await caches.keys()).filter((name) => name.startsWith("diogomota-offline-"))) {
      const cache = await caches.open(name);
      for (const request of await cache.keys())
        if (plannerPage.test(new URL(request.url).pathname)) await cache.delete(request);
    }
  } catch {
    // No storage here: nothing is kept in it either.
  }
}

/** Loads a page of Planner afresh, on the group that is open now. */
export async function loadPlanner(path: string): Promise<void> {
  await forgetPlannerPages();
  window.location.assign(path);
}
