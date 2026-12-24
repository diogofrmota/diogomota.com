"use client";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/api-request";

/** The app a profile or friends list is shown in. */
export type SocialApp = "shows" | "books";

export function socialRequest<T>(
  path: string,
  options: { method?: string; body?: object; signal?: AbortSignal; keepalive?: boolean } = {},
) {
  return apiRequest<T>(`/api/social${path}`, { ...options, fallback: "Could not load Social. Try again." });
}

// No offline persistence or stale profile fallback: an authorization failure hides previous data.
export function useSocialData<T>(path: string, enabled = true) {
  const result = useQuery({
    queryKey: ["social", path],
    queryFn: ({ signal }) => socialRequest<T>(path, { signal }),
    enabled,
    staleTime: 0,
    gcTime: 0,
    retry: false,
  });
  return {
    data: result.error ? undefined : result.data,
    error: result.error,
    loading: result.isPending,
    /** Nothing to show, and it waits for the connection to load, by itself. */
    offline: result.isPending && result.fetchStatus === "paused",
    retry: () => void result.refetch(),
  };
}
