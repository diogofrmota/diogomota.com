// The journals of changes not sent yet, as they are kept in this browser
// (lib/offline-storage.ts): one a user, app and tab,
// "diogomota-cache:<user>:<app>:v1[:tab:<id>]:pending". What ends a session
// reads them here, to say what is waiting and to know what it may delete.

const prefix = "diogomota-cache:";

/** How many changes something kept here holds: null when it can't be read (a newer format's, say), which isn't none. */
function changesIn(raw: string): number | null {
  try {
    const kept = JSON.parse(raw);
    const mutations = kept?.mutations ?? kept?.clientState?.mutations;
    return Array.isArray(mutations) ? mutations.length : null;
  } catch {
    return null;
  }
}

const userOf = (key: string) => key.slice(prefix.length).split(":")[0];
const appOf = (key: string) => key.slice(prefix.length).split(":")[1];

/** Whether it holds changes: one that can't be read does if it is a journal (anything else is only a kept view). */
const holdsChanges = (key: string, raw: string) => {
  const changes = changesIn(raw);
  return changes === null ? key.endsWith(":pending") : changes > 0;
};

/**
 * Deletes the views kept here and the journals with nothing in them. The changes
 * not sent yet stay, whoever's they are: they are sent when their user is next
 * logged in here. Only `forget`'s go too, who asked for that or has no account any more.
 */
export function clearKeptViews(storage: Storage, forget: string | null = null) {
  for (const key of Object.keys(storage)) {
    if (!key.startsWith(prefix)) continue;
    if (userOf(key) === forget || !holdsChanges(key, storage.getItem(key) ?? "")) storage.removeItem(key);
  }
}

const appLabels: Record<string, string> = {
  shared: "Planner",
  recipes: "Recipes",
  shows: "Trackers",
  books: "Trackers",
  fitness: "Fitness",
};

/** The user's changes waiting here to be sent: how many, in which apps, and in the journals of which (QueryProvider's `app`). */
export function unsentChanges(storage: Storage, userId: string): { count: number; apps: string[]; journals: string[] } {
  let count = 0;
  const apps = new Set<string>();
  const journals = new Set<string>();
  for (const key of Object.keys(storage)) {
    if (!key.startsWith(prefix) || userOf(key) !== userId) continue;
    const raw = storage.getItem(key) ?? "";
    if (!holdsChanges(key, raw)) continue;
    count += changesIn(raw) ?? 1;
    apps.add(appLabels[appOf(key)] ?? "the apps");
    journals.add(appOf(key));
  }
  return { count, apps: [...apps].sort(), journals: [...journals].sort() };
}
