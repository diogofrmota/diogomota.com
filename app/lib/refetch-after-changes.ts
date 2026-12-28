import type { MutationKey, QueryClient, QueryKey } from "@tanstack/react-query";

const owed = new WeakMap<QueryClient, Set<string>>();

/**
 * Loads `queryKey` again once the last of the app's `changes` is done with. For a
 * change's onSuccess or onSaved: it is still pending then, so it isn't too early.
 */
export function reloadAfter(client: QueryClient, queryKey: QueryKey, changes: MutationKey) {
  const id = JSON.stringify(queryKey);
  const waiting = owed.get(client) ?? new Set();
  owed.set(client, waiting);
  if (waiting.has(id)) return;
  waiting.add(id);
  const stop = client.getMutationCache().subscribe(() => {
    if (client.isMutating({ mutationKey: changes })) return;
    stop();
    waiting.delete(id);
    void client.invalidateQueries({ queryKey });
  });
}

/**
 * Stops loading `queryKey`, as a change's answer is about to be put in it (an
 * answer from before the change would undo it on screen), and loads it again
 * once the last of the app's `changes` is done with. Use it in a change's
 * onSuccess in place of client.cancelQueries, which would leave out what the
 * load was for: what someone else changed meanwhile.
 */
export async function pauseLoading(client: QueryClient, queryKey: QueryKey, changes: MutationKey): Promise<void> {
  const loading = client
    .getQueryCache()
    .findAll({ queryKey, predicate: (query) => query.state.fetchStatus !== "idle" });
  if (loading.length) reloadAfter(client, queryKey, changes);
  await client.cancelQueries({ queryKey });
}
