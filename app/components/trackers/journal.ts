"use client";
import {
  queryOptions,
  useMutationState,
  useQuery,
  type Mutation,
  type MutationKey,
  type QueryClient,
} from "@tanstack/react-query";
import { useMemo } from "react";
import { defineChanges, newId, setupChanges, useChanges, useShown } from "@/components/common/changes";
import { useToday } from "@/components/planner/useToday";
import { apiRequest } from "@/lib/api-request";
import { reloadAfter } from "@/lib/refetch-after-changes";
import {
  addToDays,
  noGoals,
  type Goals,
  type Journal,
  type Recap,
  type TrackedDay,
  type YearGoals,
} from "@/lib/tracker-progress";

// What the user watched and read each day, and their goals (lib/trackers.ts), in both of
// Trackers' apps' data (Shows' and Books'), kept in this browser as the rest of it. A
// change to a title or a book says itself what it does to the days (`log`: lib/tracker-progress.ts,
// titleDays and bookDays), so the goals move with the tick, offline too; once the server has
// it, the days are loaded again.

/** What a change does to the days. Its id says whether it is in them already. */
export type Log = { id: string; days: TrackedDay[] };
/** The journal, with the changes put in it here since it was loaded. */
type Kept = Journal & { logged?: string[] };

const journalKey = ["trackers", "journal"] as const;

function trackersRequest<T>(
  path: string,
  options: { method?: string; body?: object; signal?: AbortSignal; queued?: boolean } = {},
) {
  return apiRequest<T>(`/api/trackers${path}`, { ...options, fallback: "Something went wrong. Try again." });
}

const minute = 60_000;
const journalQuery = queryOptions<Kept>({
  queryKey: journalKey,
  queryFn: ({ signal }) => trackersRequest<Journal>("", { signal }),
  staleTime: minute,
  meta: { persist: true },
});

/** A change's days, as it keeps them; nothing for one that does nothing to them. */
export const logOf = (days: TrackedDay[]): Log | undefined => (days.length ? { id: newId(), days } : undefined);

type GoalChange = { year: string; fields: Partial<YearGoals> };
const goalChanges = defineChanges<Kept, GoalChange>({
  queryKey: journalKey,
  changeKey: ["trackers", "goals"],
  scope: "trackers-goals",
  apply: (journal, { year, fields }) => ({
    ...journal,
    goals: { ...journal.goals, [year]: { ...noGoals, ...journal.goals[year], ...fields } },
  }),
  send: ({ year, fields }) =>
    trackersRequest<Goals>("/goals", { method: "PATCH", body: { year: Number(year), ...fields }, queued: true }),
  keep: (journal, _change, goals) => ({ ...journal, goals: goals as Goals }),
  undone: () => "Your goals are as they were.",
});

/** In the setup of Shows' and Books' data. */
export const setupJournal = (client: QueryClient) => setupChanges(client, goalChanges);

const pendingLog = (mutation: Mutation<unknown, Error, unknown, unknown>) =>
  mutation.state.status === "pending" ? (mutation.state.variables as { log?: Log } | undefined)?.log : undefined;

const withLogs = (journal: Kept, logs: readonly Log[]): Kept => ({
  ...journal,
  days: logs.reduce((days, log) => (journal.logged?.includes(log.id) ? days : addToDays(days, log.days)), journal.days),
});

/**
 * For the onSaved of a change to a title or a book: its days go in the journal, and the
 * journal loads again once the last of the app's `changes` is saved, as the server has them.
 */
export function keepLog(client: QueryClient, log: Log | undefined, changes: MutationKey) {
  // One loading may be from before this change, or after it: it would be there twice.
  void client.cancelQueries({ queryKey: journalKey });
  if (log)
    client.setQueryData<Kept>(
      journalKey,
      (journal) => journal && { ...withLogs(journal, [log]), logged: [...(journal.logged ?? []), log.id] },
    );
  reloadAfter(client, journalKey, changes);
}

/** The days and the goals as they are now, with the changes not sent yet; null before they have loaded. */
export function journalNow(client: QueryClient): Pick<Journal, "days" | "goals"> | null {
  const journal = client.getQueryData<Kept>(journalKey);
  if (!journal) return null;
  const pending = client.getMutationCache().getAll();
  const isGoals = ({ options, state }: (typeof pending)[number]) =>
    state.status === "pending" && options.mutationKey?.join() === goalChanges.changeKey.join();
  const { goals } = pending
    .filter(isGoals)
    .reduce((now, { state }) => goalChanges.apply(now, state.variables as GoalChange, journalKey), journal);
  const logs = pending.flatMap((mutation) => pendingLog(mutation) ?? []);
  return { days: withLogs(journal, logs).days, goals };
}

/**
 * Has the journal loaded while either of Trackers' apps is open, whatever it shows: what a
 * tick reaches (milestonesOf, nthOf) is told from it. Nothing is drawn again as it comes.
 */
export const useJournalLoaded = () => void useQuery({ ...journalQuery, notifyOnChangeProps: [] });

/**
 * The user's journal with the changes not sent yet, and today's date. `journal` is null
 * until it has loaded; `failed`: it couldn't be, and there is no copy
 * here, with why and `reload`, which tries again.
 */
export function useJournal() {
  const today = useToday();
  const query = useQuery(journalQuery);
  const { shown } = useShown(goalChanges, query.data);
  const logs = useMutationState({
    filters: { predicate: (mutation) => !!pendingLog(mutation) },
    select: (mutation) => pendingLog(mutation)!,
  });
  const { refetch } = query;
  const failed = query.data
    ? ""
    : (query.error?.message ?? (query.fetchStatus === "paused" ? "You’re offline. Connect to see this." : ""));
  return useMemo(() => {
    const journal: Journal | null = shown ? withLogs(shown, logs) : null;
    return {
      journal,
      today,
      failed,
      reload: () => void refetch(),
    };
  }, [shown, logs, today, failed, refetch]);
}

/** Changing the goals of a year: at once on screen, then on the server. */
export function useSetGoals() {
  const { data } = useQuery(journalQuery);
  const { change, error, dismissError } = useChanges(goalChanges, data);
  return { set: (year: string, fields: Partial<YearGoals>) => change({ year, fields }), error, dismissError };
}

/** A look back at a year ("2026") or a month ("2026-12"). */
export function useRecap(period: string) {
  return useQuery({
    queryKey: ["trackers", "recap", period],
    queryFn: ({ signal }) => trackersRequest<Recap>(`/recap?period=${period}`, { signal }),
    staleTime: minute,
    retry: false,
  });
}
