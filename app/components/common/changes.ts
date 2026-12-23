"use client";
import {
  onlineManager,
  useMutation,
  useMutationState,
  useQueryClient,
  type MutationKey,
  type QueryClient,
  type QueryKey,
} from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ApiError } from "@/lib/api-request";
import { pauseLoading } from "@/lib/refetch-after-changes";
import { useUndo } from "./Undo";

// How every app changes its data: at once on screen, then on the server, one
// change at a time in the order made. A change is plain data ({ kind, … }), so it
// waits in this browser when it can't be sent (no connection, the server down, too
// many requests), even across a reload, and goes out later (lib/offline-client.ts).
// What is shown is what the server last sent with the changes it doesn't have yet
// applied on top: one it refuses is dropped, which undoes it, with why.
//
// To use it:
//
//   const noteChanges = defineChanges<Note[], NoteChange>({
//     queryKey: ["notes", "/"], changeKey: ["notes", "change"], scope: "notes", apply, send,
//   });
//   // QueryProvider's setup, outside any component, so changes kept from before a reload go out too:
//   export const setupNotes = (client: QueryClient) => setupChanges(client, noteChanges);
//   // In the app's provider:
//   const query = useQuery({ queryKey: noteChanges.queryKey, queryFn, meta: { persist: true } });
//   const { shown, change, error, dismissError, undo, hidden } = useChanges(noteChanges, query.data);
//   change({ kind: "rename", id, name });
//   undo.schedule({ id, label: "Deleted “Milk”", commit: () => change({ kind: "delete", id }) });
//
// And: add changeKey to lib/offline-retry.ts's safeToRepeat (a change may arrive
// twice: creates carry an id made here, deletes of what's gone are done: unlessGone),
// send with apiRequest's `queued`, leave `hidden` out of what is shown, and show
// <UndoToast undo={undo} />. How many are waiting shows by itself (WaitingChanges).
// A view that only shows the data takes it from useShown; a form that waits for its answer uses `save`.
// Never rename a changeKey or a kind, nor drop one: devices may hold some.

export type Changes<Data, Change> = {
  /** What the server sent, which the changes are applied on (every query that starts with it: a calendar's months). */
  queryKey: QueryKey;
  /** Names these changes in the browser, for good. */
  changeKey: MutationKey;
  /** Changes with the same scope go one at a time, in the order made. */
  scope: string;
  /** The changes with this prefix that a load waits for to be done (more than changeKey's, in the same scope). */
  waitFor?: MutationKey;
  /** The data with a change made: harmless when what it is about is gone, and safe to repeat. `key`: the query's. */
  apply: (data: Data, change: Change, key: QueryKey) => Data;
  send: (change: Change) => Promise<unknown>;
  /** The data with the server's answer put in; `apply` without it. */
  keep?: (data: Data, change: Change, answer: unknown, key: QueryKey) => Data;
  /** Whether it is about what is shown: not another group's, made before this one was opened. */
  isShown?: (change: Change) => boolean;
  /** The refusals (HTTP statuses) that say something changed elsewhere, so the data loads again. 404 and 409 without it. */
  reloadAfter?: readonly number[];
  /** The queries that load again then: `queryKey` without it. */
  reloadKey?: QueryKey;
  /** Once the server has one, and once it has refused one. */
  onSaved?: (client: QueryClient, change: Change, answer: unknown) => void;
  onRefused?: (client: QueryClient, change: Change, error: unknown) => void;
  /** After why it was refused: "Your change was undone." without it. */
  undone?: (change: Change) => string;
};

/** Only names the types: `send`, `apply` and the rest agree on what a change is. */
export const defineChanges = <Data, Change>(changes: Changes<Data, Change>) => changes;

/** For a delete's `send`: what is gone already is deleted, by this same change before (its answer lost) or by someone else. */
export const unlessGone = (error: unknown) => {
  if (error instanceof ApiError && error.status === 404) return null;
  throw error;
};

/** A random id for something made here. crypto.randomUUID() needs a secure context, which the dev server opened from a phone isn't. */
export function newId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** Registers how the changes are sent, and what their answers do. In QueryProvider's `setup`. */
export function setupChanges<Data, Change>(client: QueryClient, changes: Changes<Data, Change>) {
  const { queryKey, changeKey, isShown = () => true, reloadAfter = [404, 409] } = changes;
  client.setMutationDefaults<unknown, Error, Change>(changeKey, {
    mutationFn: (change) => changes.send(change),
    scope: { id: changes.scope },
    onSuccess: async (answer, change) => {
      if (!isShown(change)) return;
      // An answer from before the change would bring back what it deleted.
      await pauseLoading(client, queryKey, changes.waitFor ?? changeKey);
      const { apply, keep = (data, change, _answer, key) => apply(data, change, key) } = changes;
      const loaded: [QueryKey, Data | undefined][] = client.getQueriesData<Data>({ queryKey });
      const kept = loaded.filter(([, data]) => data !== undefined);
      for (const [key, data] of kept) client.setQueryData<Data>(key, keep(data!, change, answer, key));
      // Loading it had failed: what is there now has this change too.
      if (!kept.length) void client.invalidateQueries({ queryKey });
      changes.onSaved?.(client, change, answer);
    },
    onError: (error, change) => {
      changes.onRefused?.(client, change, error);
      if (error instanceof ApiError && reloadAfter.includes(error.status))
        void client.invalidateQueries({ queryKey: changes.reloadKey ?? queryKey });
    },
  });
}

/**
 * `data` as it is shown: with the changes the server doesn't have yet. For a view
 * that only shows it (a count, a small month); useChanges also changes it. `key`:
 * the query's it is of, `changes.queryKey` without it.
 */
export function useShown<Data, Change>(
  { changeKey, isShown, apply, queryKey }: Changes<Data, Change>,
  data: Data | undefined,
  key: QueryKey = queryKey,
) {
  const pending = useMutationState({
    filters: {
      mutationKey: changeKey,
      status: "pending",
      predicate: (mutation) => isShown?.(mutation.state.variables as Change) ?? true,
    },
    select: (mutation) => mutation.state.variables as Change,
  });
  // Its key by value: a new array each render is the same query.
  const keyText = JSON.stringify(key);
  const shown = useMemo(
    () =>
      data === undefined
        ? undefined
        : pending.reduce<Data>((now, change) => apply(now, change, JSON.parse(keyText)), data),
    [data, pending, apply, keyText],
  );
  return { shown, pending };
}

/** A change that takes longer than this to be answered counts as waiting: the connection is too weak. */
export const slowMs = 5000;

/** Whether the server has the newest change: false once it is only kept here, to be sent later. Rejects with why it was refused. */
export function answered(client: QueryClient): Promise<boolean> {
  const cache = client.getMutationCache();
  const mutation = cache.getAll().at(-1)!;
  return new Promise((resolve, reject) => {
    const end = (settle: () => void) => {
      clearTimeout(timer);
      stop();
      settle();
    };
    const check = () => {
      const { status, error } = mutation.state;
      if (status === "success") end(() => resolve(true));
      else if (status === "error") end(() => reject(error));
      // One before it may be what can't be sent.
      else if (
        !onlineManager.isOnline() ||
        cache.getAll().some(({ state }) => state.status === "pending" && state.failureCount > 0)
      )
        end(() => resolve(false));
    };
    const timer = setTimeout(() => end(() => resolve(false)), slowMs);
    const stop = cache.subscribe(check);
    check();
  });
}

/**
 * The data as it is shown, and how to change it. `data` is what the server last
 * sent (undefined until then), of the query `key` (`changes.queryKey` without it).
 */
export function useChanges<Data, Change>(
  changes: Changes<Data, Change>,
  data: Data | undefined,
  key: QueryKey = changes.queryKey,
) {
  const client = useQueryClient();
  const { changeKey, apply } = changes;
  const { shown, pending } = useShown(changes, data, key);
  // The newest refused change says why, until the next change or a dismiss.
  const refused = useMutationState({
    filters: { mutationKey: changeKey, status: "error" },
    select: (mutation) => ({
      at: mutation.state.submittedAt,
      message: (mutation.state.error as Error | null)?.message,
      change: mutation.state.variables as Change,
    }),
  }).at(-1);
  const [dismissedAt, setDismissedAt] = useState(0);
  const error =
    refused && refused.at >= dismissedAt
      ? `${refused.message} ${changes.undone?.(refused.change) ?? "Your change was undone."}`
      : "";
  const dismissError = useCallback(() => setDismissedAt(Date.now()), [setDismissedAt]);

  const keyText = JSON.stringify(key);
  const latest = useRef<Data | undefined>(shown);
  useEffect(() => {
    latest.current = shown;
  }, [shown]);

  const { mutate } = useMutation<unknown, Error, Change>({ mutationKey: changeKey });
  const change = useCallback(
    (next: Change) => {
      dismissError();
      // At once, so one made before the next render (a second tap) builds on it.
      if (latest.current !== undefined) latest.current = apply(latest.current, next, JSON.parse(keyText));
      mutate(next);
    },
    [mutate, apply, keyText, dismissError],
  );
  const save = useCallback(
    async (next: Change) => {
      change(next);
      try {
        return await answered(client);
      } catch (error) {
        dismissError();
        throw error;
      }
    },
    [change, client, dismissError],
  );
  const undo = useUndo();
  const hiddenIds = undo.pending?.id ?? "";
  const hidden: ReadonlySet<string> = useMemo(() => new Set(hiddenIds.split(" ").filter(Boolean)), [hiddenIds]);
  const reloadKey = changes.reloadKey ?? changes.queryKey;

  return {
    /** The data with the changes the server doesn't have yet; undefined until it has loaded. */
    shown,
    /** `shown` as it is now, for a change made from it later (an Undo's commit, a tap after another). */
    latest,
    /** The changes the server doesn't have yet, in order. */
    pending,
    change,
    /**
     * For a form that stays open until the server has its change: resolves then (true), or
     * once it is only kept here to be sent later (false). Rejects with why it was refused,
     * which `error` then leaves to the form.
     */
    save,
    /** Why the last refused change was undone, or "". */
    error,
    dismissError,
    /** Loads the data again. */
    reload: useCallback(() => void client.invalidateQueries({ queryKey: reloadKey }), [client, reloadKey]),
    /** Deletes wait for their Undo (Undo.tsx), and are only then a change. */
    undo,
    /** The ids of what is waiting for its Undo, to leave out of what is shown meanwhile. */
    hidden,
  };
}
