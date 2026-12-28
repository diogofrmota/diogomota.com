import type { MutationKey, QueryClient } from "@tanstack/react-query";
import { ApiError, sendAs } from "./api-request";

// What becomes of a queued change (lib/offline-client.ts) the server didn't
// answer for, rather than refuse: it waits and is sent again, as when offline.

/**
 * The queued changes that can be sent twice: a 502 may come after the server made
 * the change. Each was read for that; the second time,
 * - Tasks: what is created is there already, a change sets the same values, a
 *   repeating task's tick names the date it was for, a move puts it before the
 *   same task, and a delete finds nothing to do (lib/tasks.ts);
 * - Calendar: an event added is there already, a change sets what it is by then, a
 *   delete finds nothing to do (lib/events.ts), nor does no longer following a calendar, and an
 *   event is pinned to home or it isn't (lib/event-pins.ts);
 * - Shows: the title is there (409) or gone (404) already, or gets the same values;
 * - Recipes, Fitness and Books: a create is answered with what is there, a delete
 *   of what's gone counts as done, and the rest set values;
 * - Trackers' goals for a year: set (lib/trackers.ts).
 * Every kind of change is here (test/changes.test.ts): one that isn't would fail,
 * and be undone, without a connection.
 */
export const safeToRepeat: readonly MutationKey[] = [
  ["shared", "task-change"],
  ["shared", "event-change"],
  ["shared", "pin-change"],
  ["shows", "library-change"],
  ["shows", "library-add"],
  ["recipes", "change"],
  ["fitness", "change"],
  ["books", "change"],
  ["trackers", "goals"],
];

/**
 * Answers that say "not now": the proxy's while the app is down or restarting (a
 * deploy), and too many requests, as when a long time's changes go out at once.
 * Not a 500: that is the app's own, and may come every time.
 */
const notNow = [429, 502, 503, 504];
const statusOf = (error: unknown) => (error instanceof ApiError ? error.status : -1);

/** 1 s, then twice as long each time, up to half a minute; longer when the server says how long (Retry-After), up to an hour. */
const backoff = (count: number, error: unknown) =>
  Math.max(
    Math.min(1000 * 2 ** count, 30_000),
    Math.min(error instanceof ApiError ? (error.retryAfterMs ?? 0) : 0, 3_600_000),
  );
/** The longest a timer can be (24 days): until the page is loaded again. */
const untilReload = 2 ** 31 - 1;

/**
 * Makes `client`'s changes that are safe to repeat wait, instead of being
 * refused and undone, when the server can't be reached, the app is down or it has
 * had too many requests, and when the login has expired. The ones made after it wait
 * behind it, so they go out in the order they were made. They stay in their journal, which is the user's
 * own (its key has their id) and is kept when somebody logs in. After an expired
 * login nothing is sent again from this page (`onLoggedOut`), as whoever logs in
 * next may be someone else: the journal goes out once its user's page loads.
 *
 * `user` is whose changes they are, which each says; `active` is whether this page's session still holds; `waiting` whether the
 * change being sent is only waiting for its next try, and `release` stops those,
 * for the journal's next owner to send.
 */
export function keepTrying(
  client: QueryClient,
  { user, active, onLoggedOut }: { user: string; active: () => boolean; onLoggedOut: () => void },
) {
  let released = false;
  // One flag for all: each app's changes share a scope, so one is sent at a time.
  let waiting = false;
  for (const key of safeToRepeat) {
    const defaults = client.getMutationDefaults(key);
    const send = defaults.mutationFn;
    if (!send) continue;
    client.setMutationDefaults(key, {
      ...defaults,
      mutationFn: (variables, context) => {
        // Never settles: it is still pending in the journal, where its next owner finds it.
        if (released || !active()) {
          waiting = true;
          return new Promise(() => {});
        }
        waiting = false;
        return sendAs(user, () => send(variables, context));
      },
      retry: (_count, error) => {
        const status = statusOf(error);
        waiting = status === 0 || status === 401 || notNow.includes(status);
        if (status === 401) onLoggedOut();
        return waiting;
      },
      retryDelay: (count, error) => (statusOf(error) === 401 ? untilReload : backoff(count, error)),
    });
  }
  return {
    waiting: () => waiting,
    release: () => {
      released = true;
    },
  };
}
