import type { MutationKey, QueryClient } from "@tanstack/react-query";
import { ApiError } from "./api-request";

// What becomes of a queued change (lib/offline-client.ts) the server didn't
// answer for, rather than refuse: it waits and is sent again, as when offline.

/**
 * The queued changes that can be sent twice: a 502 may come after the server made
 * the change. Each was read for that; the second time,
 * - Tasks: what is created is there already, a change sets the same values, a
 *   repeating task's tick names the date it was for, a move puts it before the
 *   same task, and a delete finds nothing to do (lib/tasks.ts);
 * - Shows: the title is there (409) or gone (404) already, or gets the same values;
 * - Recipes and Fitness: a create is answered with what is there, a delete of
 *   what's gone counts as done, and the rest set values.
 * A new kind of change goes here once it is as safe; until then only one that
 * never reached the server is sent again. (Books and Calendar queue nothing.)
 */
export const safeToRepeat: readonly MutationKey[] = [
  ["shared", "task-change"],
  ["shows", "library-change"],
  ["shows", "library-add"],
  ["recipes", "change"],
  ["fitness", "change"],
];

/** The proxy's answers while the app is down or restarting (a deploy). Not a 500: that is the app's own, and may come every time. */
const unavailable = [502, 503, 504];
const statusOf = (error: unknown) => (error instanceof ApiError ? error.status : -1);

/** The server wasn't reached at all. */
export const neverSent = (error: unknown) => statusOf(error) === 0;

/** 1 s, then twice as long each time, up to half a minute. */
const backoff = (count: number) => Math.min(1000 * 2 ** count, 30_000);
/** The longest a timer can be (24 days): until the page is loaded again. */
const untilReload = 2 ** 31 - 1;

/**
 * Makes `client`'s changes that are safe to repeat wait, instead of being
 * refused and undone, when the server can't be reached or the app is down, and
 * when the login has expired. They stay in their journal, which is the user's
 * own (its key has their id) and is kept when somebody logs in. After an expired
 * login nothing is sent again from this page (`onLoggedOut`), as whoever logs in
 * next may be someone else: the journal goes out once its user's page loads.
 *
 * `active` is whether this page's session still holds; `waiting` whether the
 * change being sent is only waiting for its next try, and `release` stops those,
 * for the journal's next owner to send.
 */
export function keepTrying(
  client: QueryClient,
  { active, onLoggedOut }: { active: () => boolean; onLoggedOut: () => void },
) {
  let released = false;
  // One at a time: each app's changes share a scope.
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
        return send(variables, context);
      },
      retry: (_count, error) => {
        const status = statusOf(error);
        waiting = status === 0 || status === 401 || unavailable.includes(status);
        if (status === 401) onLoggedOut();
        return waiting;
      },
      retryDelay: (count, error) => (statusOf(error) === 401 ? untilReload : backoff(count)),
    });
  }
  return {
    waiting: () => waiting,
    release: () => {
      released = true;
    },
  };
}
