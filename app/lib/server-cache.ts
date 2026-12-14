import "server-only";

// The server's memory of what it asked other services (TMDB, Open Library):
// pending and finished requests, so concurrent callers share one, and an
// answer is kept for a while rather than asked for again. Failures are
// dropped at once, so the next caller tries again. One store across dev hot
// reloads, like the pg pool in db.ts. It starts empty with each deploy.

type Cached = {
  /** Until then, the answer as it is. */
  freshUntil: number;
  /** Until then, past freshUntil, the answer at once while a new one loads behind it. */
  keepUntil: number;
  value: Promise<unknown>;
  /** Whether a new answer is loading behind this one. */
  refreshing?: boolean;
};

const globalForCache = globalThis as typeof globalThis & { serverCache?: Map<string, Cached> };
const cache = (globalForCache.serverCache ??= new Map());
const maxCached = 1000;

function makeRoom(now: number) {
  if (cache.size < maxCached) return;
  for (const [key, entry] of cache) if (entry.keepUntil <= now) cache.delete(key);
  // Still full: drop the oldest (a Map keeps insertion order).
  if (cache.size >= maxCached) cache.delete(cache.keys().next().value!);
}

function store<T>(key: string, value: Promise<T>, freshMs: number, keepMs: number, now = Date.now()) {
  cache.delete(key);
  cache.set(key, { freshUntil: now + freshMs, keepUntil: now + Math.max(keepMs, freshMs), value });
  value.catch(() => {
    if (cache.get(key)?.value === value) cache.delete(key);
  });
}

/**
 * `load()`, shared by every caller: for `freshMs` its answer as it is. With a
 * longer `keepMs` (stale-while-revalidate), from then until `keepMs` the old
 * answer still comes at once, and a new one loads behind it (once) to take
 * its place; if that fails, the old one stays. Nobody waits on a list that
 * only needed refreshing. A failure isn't kept.
 */
export function remember<T>(key: string, freshMs: number, load: () => Promise<T>, keepMs = freshMs): Promise<T> {
  const now = Date.now();
  const hit = cache.get(key);
  if (hit && hit.freshUntil > now) return hit.value as Promise<T>;
  if (hit && hit.keepUntil > now) {
    if (!hit.refreshing) {
      hit.refreshing = true;
      // The kept answer is one that worked (a failure leaves at once), or is still loading.
      const next = load();
      next.then(
        () => store(key, next, freshMs, keepMs),
        (error) => {
          hit.refreshing = false;
          console.warn(`Kept the old answer for ${key}: loading it again failed`, error);
        },
      );
    }
    return hit.value as Promise<T>;
  }
  makeRoom(now);
  const value = load();
  store(key, value, freshMs, keepMs, now);
  return value;
}
