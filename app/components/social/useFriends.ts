"use client";
import { queryOptions, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useMemo } from "react";
import { ApiError } from "@/lib/api-request";
import type { FriendsState, FromFriends } from "@/lib/social-types";
import { socialRequest } from "./social-data";

// The user's friends and friend requests, one answer for every part of the page
// that shows them (Profile's tab, its requests and its friends): loaded again
// when one of them is shown or the browser tab is back in view, and replaced by
// the answer to every change.
const friendsQuery = queryOptions({
  queryKey: ["social", "/friends"],
  queryFn: ({ signal }) => socialRequest<FriendsState>("/friends", { signal }),
  staleTime: 0,
  retry: false,
});

export function useFriends() {
  const { data, error, fetchStatus, isFetched, refetch } = useQuery(friendsQuery);
  return {
    state: data,
    loadError: data ? "" : (error?.message ?? ""),
    /** Answered once, if only with an error: it stays so while it is asked for again. */
    answered: isFetched,
    /** Nothing to show, and it waits for the connection to load, by itself. */
    offline: !data && !error && fetchStatus === "paused",
    load: () => void refetch(),
  };
}

/**
 * What waits for the user on Profile, as its tab counts it: friend requests to answer, and
 * cheers they haven't seen. As many as the page was rendered with, until they have loaded here.
 */
export function useFromFriends(rendered: FromFriends = { requests: 0, cheers: 0 }): { count: number; counts: string } {
  const { data, isFetchedAfterMount } = useQuery(friendsQuery);
  const loaded = data && isFetchedAfterMount;
  const requests = loaded ? data.incoming.length : rendered.requests;
  const cheers = loaded ? (data.cheers ?? 0) : rendered.cheers;
  return useMemo(() => {
    const count = requests + cheers;
    const what = requests && cheers ? "things from friends" : cheers ? "cheer" : "friend request";
    return { count, counts: count === 1 || (requests && cheers) ? what : `${what}s` };
  }, [requests, cheers]);
}

// Changes go one at a time, in the order they were made.
let queue: Promise<unknown> = Promise.resolve();

/** Sends a change and returns the friends after it, or rejects with the server's error. */
export function useSendFriends() {
  const client = useQueryClient();
  return useCallback(
    (path: string, method: string, body?: object): Promise<FriendsState> => {
      const { queryKey } = friendsQuery;
      const sent = queue.then(async () => {
        try {
          // keepalive: a friend removed as the page is left, their Undo gone with it, is still removed.
          const next = await socialRequest<FriendsState>(path, { method, body, keepalive: true });
          // One still loading could be from before the change.
          await client.cancelQueries({ queryKey });
          client.setQueryData(queryKey, next);
          // The rest of the profile, such as friends' activity.
          void client.invalidateQueries({
            queryKey: ["social"],
            predicate: (query) => query.queryKey[1] !== queryKey[1],
          });
          return next;
        } catch (error) {
          // Changed meanwhile (by them, or in another tab): show what is there now.
          if (error instanceof ApiError && [404, 409].includes(error.status))
            void client.invalidateQueries({ queryKey });
          throw error;
        }
      });
      queue = sent.catch(() => {});
      return sent;
    },
    [client],
  );
}
