import { bookListParams, bookLists } from "./book-discovery";
import { testHooksEnabled } from "./test-hooks";

const waitMs = 15_000;

/**
 * Loads Trackers' Discover lists (TMDB's, then Open Library's) into the
 * server's memory (lib/server-cache.ts) shortly after it starts, as each deploy
 * empties it, so the first person to open Discover doesn't wait for them. One
 * request at a time, behind everything else; at the first failure it leaves the
 * rest of that service's for when they are asked for. Only on the site itself:
 * not in development, a build or the tests.
 */
export function startWarmUp() {
  if (
    process.env.NODE_ENV !== "production" ||
    process.env.NEXT_PHASE === "phase-production-build" ||
    process.env.E2E_TEST_HOOKS ||
    testHooksEnabled()
  )
    return;
  setTimeout(() => void warmUp(), waitMs).unref();
}

export async function warmUp() {
  await quietly("TMDB", async () => {
    if (!process.env.TMDB_READ_TOKEN) return;
    const { warmDiscover } = await import("./shows");
    await warmDiscover();
  });
  await quietly("Open Library", async () => {
    const { fetchCatalogBooks } = await import("./book-catalog");
    for (const list of bookLists) await fetchCatalogBooks(bookListParams(list), { list: true });
  });
}

async function quietly(service: string, load: () => Promise<void>) {
  try {
    await load();
  } catch (error) {
    const why = String((error as Error)?.message ?? error)
      .replace(/\s+/g, " ")
      .slice(0, 200);
    console.warn(`Loading Discover's lists from ${service} ahead failed: ${why}`);
  }
}
