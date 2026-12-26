"use client";
import {
  createContext,
  use,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { OfflineIcon } from "@/components/common/icons";
import { EmptyNote, FailedState, OfflineState } from "@/components/common/States";

// What a view made of lists (Discover, search) says when they can't load: once,
// for all of them, not a message or a grey row in each. Each list tells the
// view how it is doing (useListState).

export { FailedState, OfflineState };

type ListState = {
  /** It has something to show. */
  shown: boolean;
  /** Nothing to show, and it waits for the connection. */
  offline: boolean;
  /** Why it couldn't be loaded, if it couldn't. */
  error?: string;
  retry: () => void;
};

const ViewContext = createContext<{ report: (id: string, state: ListState | null) => void; oneError: boolean } | null>(
  null,
);

/**
 * Tells the view how a list is doing, and answers whether the list should show
 * nothing of its own: the view says it for it (ViewStates).
 */
export function useListState({ shown, offline, error, retry }: ListState): boolean {
  const id = useId();
  const view = use(ViewContext);
  const report = view?.report;
  const latest = useRef(retry);
  useEffect(() => {
    latest.current = retry;
  });
  // Before it's drawn: what the view says comes in the place of what the list would.
  useLayoutEffect(() => {
    report?.(id, { shown, offline, error, retry: () => latest.current() });
  }, [report, id, shown, offline, error]);
  useLayoutEffect(() => () => report?.(id, null), [report, id]);
  return !!view && (offline || (!!error && view.oneError));
}

/**
 * Around a view's lists. Offline: once, over the lists kept on this device, or
 * alone when there are none. When two or more couldn't be loaded: one error,
 * whose Retry loads them all again. One alone says so itself, where it is.
 */
export function ViewStates({ children }: { children: ReactNode }) {
  const [lists, setLists] = useState<Record<string, ListState>>({});
  const report = useCallback((id: string, state: ListState | null) => {
    setLists((was) => {
      const next = { ...was };
      if (state) next[id] = state;
      else delete next[id];
      return next;
    });
  }, []);
  const all = Object.values(lists);
  const failed = all.filter((list) => list.error);
  const oneError = failed.length > 1;
  const value = useMemo(() => ({ report, oneError }), [report, oneError]);
  return (
    <ViewContext value={value}>
      {all.some((list) => list.offline) ? (
        all.some((list) => list.shown) ? (
          <EmptyNote icon={<OfflineIcon />} role="status">
            You’re offline: these are the lists kept on this device. The rest load by themselves once you’re connected
            again.
          </EmptyNote>
        ) : (
          <OfflineState what="Discover loads" />
        )
      ) : (
        oneError && <FailedState message={failed[0].error!} onRetry={() => failed.forEach((list) => list.retry())} />
      )}
      {children}
    </ViewContext>
  );
}

/** How long the rest of a view waits for what goes above it. */
const holdMs = 2500;

/**
 * Whether the lists under one that may or may not be there still wait for it,
 * so it doesn't push them down as it comes; not for longer than `holdMs`.
 */
export function useHeld(known: boolean): boolean {
  const [over, setOver] = useState(false);
  useEffect(() => {
    if (known) return;
    const timer = setTimeout(() => setOver(true), holdMs);
    return () => clearTimeout(timer);
  }, [known]);
  // Once shown, they stay: loaded again later, it takes its place as it comes.
  const [shown, setShown] = useState(known);
  if ((known || over) && !shown) setShown(true);
  return !shown;
}
