"use client";
import { useQuery, type QueryClient } from "@tanstack/react-query";
import { createContext, use } from "react";
import { useAppView } from "@/hooks/useAppView";
import { apiRequest, type ApiError } from "@/lib/api-request";
import { titleKey, type MediaType, type TitleSummary } from "@/lib/show-types";

/** Calls /api/shows{path} and returns its data, or throws an ApiError with its message. */
export function showsRequest<T>(
  path: string,
  options: { method?: string; body?: object; signal?: AbortSignal; queued?: boolean } = {},
): Promise<T> {
  return apiRequest<T>(`/api/shows${path}`, { ...options, fallback: "Something went wrong. Try again." });
}

/** The query key of a GET of /api/shows{path} (TanStack Query, components/common/QueryProvider). */
export const showsKey = (path: string) => ["shows", path] as const;

/**
 * Makes the answers of the paths that pass `test` load again when next shown,
 * e.g. Added by Friends after a friendship changed.
 */
export function forgetShowsData(client: QueryClient, test: (path: string) => boolean) {
  void client.invalidateQueries({
    predicate: (query) =>
      query.queryKey[0] === "shows" && typeof query.queryKey[1] === "string" && test(query.queryKey[1]),
  });
}

const minute = 60 * 1000;
const day = 24 * 60 * minute;

/**
 * GETs /api/shows{path} (nothing while it is null). An answer this page
 * already loaded for the same path is shown at once (`keep`: one it no longer
 * shows is kept for a day, `false`: not at all); with `staleMs`, it is
 * loaded again only once it is that old (Discover's lists change slowly);
 * with 0, loaded again behind it every time it is shown, and when the page is.
 * With `persist`, it is also kept on this device (components/common/QueryProvider):
 * shown at once after a reload, and offline.
 */
export function useShowsData<T>(
  path: string | null,
  { staleMs = 10 * minute, keep = true, persist = false }: { staleMs?: number; keep?: boolean; persist?: boolean } = {},
) {
  const query = useQuery({
    queryKey: showsKey(path ?? ""),
    queryFn: ({ signal }) => showsRequest<T>(path!, { signal }),
    enabled: path !== null,
    staleTime: staleMs,
    // Kept for as long as the device keeps it (offline-client's 7 days), or a day.
    gcTime: !keep ? 0 : persist ? 7 * day : day,
    refetchOnWindowFocus: staleMs === 0,
    meta: persist ? { persist: true } : undefined,
    retry: false,
  });
  const error = query.data === undefined && query.error ? query.error.message : undefined;
  return {
    data: path === null ? undefined : query.data,
    error,
    /** The HTTP status of the error (0: the server couldn't be reached). */
    errorStatus: error === undefined ? undefined : (query.error as ApiError | null)?.status,
    loading: path !== null && query.data === undefined && !error,
    /** Nothing to show, and it waits for the connection to load. */
    offline: path !== null && query.data === undefined && query.fetchStatus === "paused",
    retry: () => void query.refetch(),
  };
}

/**
 * How TMDB's Discover lists are kept (the same for everyone, they change by the
 * day; the server keeps them too, lib/tmdb.ts): six hours, on this device too.
 */
export const discoverList = { staleMs: 6 * 60 * minute, persist: true } as const;

// The cards' titles by key, so a detail panel can show what the card showed
// while it loads the rest.
const seen = new Map<string, TitleSummary>();
export const seenTitle = (key: string) => seen.get(key);

/** Opens a title's detail panel (panel id "title:tv:123"). */
export function useOpenTitle() {
  const { openPanel } = useAppView();
  return (title: TitleSummary) => {
    seen.set(titleKey(title), title);
    openPanel(`title:${titleKey(title)}`);
  };
}

/** Which of Trackers' tabs this is: Movies (/movies) or TV Shows (/shows). */
export const ShowsTypeContext = createContext<MediaType>("tv");

/** Movies or TV shows: the tab this is (ShowsApp). */
export const useShowsType = () => use(ShowsTypeContext);

/** Its base path: /movies or /shows. */
export const showsPath = (type: MediaType) => (type === "movie" ? "/movies" : "/shows");
