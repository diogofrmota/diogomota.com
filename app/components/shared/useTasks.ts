"use client";
import { useIsMutating, useMutation, useMutationState, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useUndo } from "@/components/common/Undo";
import { localParts } from "@/lib/calendar";
import { exitMs, motion } from "@/lib/motion";
import { dueTasks, nextDue, type Task, type TaskFields, type TaskList } from "@/lib/task-types";
import {
  applyTaskChange,
  clearAtOnce,
  sharedKeys,
  sharedRequest,
  taskMutationKey,
  untickChanges,
  type TaskChange,
} from "./shared-data";
import { dueText } from "./TaskItem";
import { useToday } from "./useToday";

/**
 * How long after the last tick the tasks just ticked off stay in their list,
 * ticked and crossed out, before they leave together (Tasks.module.css,
 * .leaving) for Done (or, repeating, come back with their next due date).
 */
export const tickedMs = 2000;
/** While Tasks is open, it asks the server this often for what the others changed. */
const liveMs = 5000;

// A random v4 UUID. crypto.randomUUID() would need a secure context, which the
// dev server opened from a phone over the LAN isn't.
function newId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

const today = () => localParts(new Date()).date;

/** The Undo message for tasks ticked off: a repeating one alone says when it's due next, first (a long title is cut). */
function tickedLabel(tasks: readonly Task[], day: string) {
  const [task] = tasks;
  if (tasks.length > 1) return `Ticked off ${tasks.length} tasks`;
  if (!task.repeat) return `Ticked off “${task.title}”`;
  return `Next ${dueText(nextDue(task.repeat, task.dueDate, day, task.repeatDay), day, false).replace("Due", "due")}: “${task.title}”`;
}

/** The task lists, kept in this browser for offline use. */
const tasksQuery = {
  queryKey: sharedKeys.tasks,
  queryFn: ({ signal }: { signal: AbortSignal }) => sharedRequest<TaskList[]>("/tasks", { signal }),
  meta: { persist: true },
};

/** The changes to the tasks the server doesn't have yet, in order. */
const usePendingChanges = () =>
  useMutationState({
    filters: { mutationKey: taskMutationKey, status: "pending" },
    select: (mutation) => mutation.state.variables as TaskChange,
  });

/**
 * How many tasks are due (dueTasks), for Planner's Tasks tab in Calendar and
 * Tasks: what the page was rendered with, until the tasks have loaded here.
 */
export function useTasksDue(userId: string, rendered: number, enabled: boolean): number {
  const { data, isFetchedAfterMount } = useQuery({ ...tasksQuery, enabled });
  const pending = usePendingChanges();
  const now = useToday();
  if (!data || !isFetchedAfterMount) return rendered;
  const lists = pending.reduce(applyTaskChange, data);
  return dueTasks(
    lists.flatMap((list) => list.tasks),
    userId,
    now,
  ).count;
}

// The space's task lists with optimistic updates (TanStack Query, set up in
// shared-data.ts). What is shown is the last state the server sent with the
// changes not yet confirmed applied on top, those waiting for the connection
// included; a change the server refuses is dropped, which rolls it back, with
// a message. Changes go one at a time in the order they were made, and clients
// choose the ids of new lists and tasks, so later changes can refer to them
// before the server has answered. While Tasks is shown, it loads again every
// few seconds (and whenever the browser tab is back in view), so what the
// others tick off in the shop shows up.
export function useTasks() {
  const client = useQueryClient();
  const busy = useIsMutating({ mutationKey: taskMutationKey }) > 0;
  const query = useQuery({
    ...tasksQuery,
    // Not while changes are going out: an answer from before them would show them undone for a moment.
    refetchInterval: busy ? false : liveMs,
  });
  const pending = usePendingChanges();
  // The newest refused change says why, until the next change or a dismiss.
  const refused = useMutationState({
    filters: { mutationKey: taskMutationKey, status: "error" },
    select: (mutation) => ({
      at: mutation.state.submittedAt,
      message: (mutation.state.error as Error | null)?.message,
    }),
  }).at(-1);
  const waiting = useMutationState({
    filters: { mutationKey: taskMutationKey, status: "pending" },
    select: (mutation) => mutation.state.isPaused,
  }).some(Boolean);
  const [dismissedAt, setDismissedAt] = useState(0);
  const error = refused && refused.at >= dismissedAt ? `${refused.message} Your change was undone.` : "";
  const { mutate } = useMutation<unknown, Error, TaskChange>({ mutationKey: taskMutationKey });
  const latestTasks = useRef<TaskList[]>([]);
  useEffect(() => {
    latestTasks.current = pending.reduce(applyTaskChange, query.data ?? []);
  }, [pending, query.data]);
  const change = useCallback(
    (next: TaskChange) => {
      if (next.kind === "updateTask" && next.fields.isComplete) {
        const id = next.id;
        const task = latestTasks.current.flatMap((list) => list.tasks).find((task) => task.id === id);
        if (task?.repeat) next = { ...next, fields: { ...next.fields, expectedDueDate: task.dueDate } };
      }
      setDismissedAt(Date.now());
      mutate(next);
    },
    [mutate],
  );

  // Deleted, but only sent once the Undo has gone (components/common/Undo).
  const undo = useUndo();
  // The task the Undo is about, or the tasks (Clear done): their ids, a space between them.
  const deleting = undo.pending?.id;

  // Ticked off, but only moved to Done (and sent) once nothing has been ticked
  // for tickedMs, all of them together: nothing moves under a finger going down
  // the list. Unticking one before then only cancels it. Once they have gone, the
  // Undo message puts them back.
  const { schedule } = undo;
  const ticked = useRef(new Set<string>());
  const [ticking, setTicking] = useState<ReadonlySet<string>>(() => new Set());
  const [leaving, setLeaving] = useState<ReadonlySet<string>>(() => new Set());
  const settleTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const leaveTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const complete = useCallback(
    (ids: readonly string[], offerUndo: boolean) => {
      for (const id of ids) ticked.current.delete(id);
      setTicking(new Set(ticked.current));
      setLeaving(new Set());
      // Not one deleted or ticked off meanwhile, by the other member too.
      const before = latestTasks.current;
      const tasks = before.flatMap((list) => list.tasks).filter((task) => ids.includes(task.id) && !task.isComplete);
      if (!tasks.length) return;
      const day = today();
      for (const task of tasks) change({ kind: "updateTask", id: task.id, fields: { isComplete: true }, today: day });
      if (!offerUndo) return;
      schedule({
        label: tickedLabel(tasks, day),
        commit: () => {},
        onUndo: () => untickChanges(before, tasks, latestTasks.current, today()).forEach(change),
      });
    },
    [change, schedule],
  );
  // The wait, from the last tick (or untick): then the rows leave, and are completed once they have.
  const settle = useCallback(() => {
    clearTimeout(settleTimer.current);
    if (!ticked.current.size) return;
    settleTimer.current = setTimeout(() => {
      const ids = [...ticked.current];
      setLeaving(new Set(ids));
      leaveTimer.current = setTimeout(
        () =>
          complete(
            ids.filter((id) => ticked.current.has(id)),
            true,
          ),
        exitMs(motion.base),
      );
    }, tickedMs);
  }, [complete]);
  const tickTask = useCallback(
    (id: string) => {
      if (ticked.current.has(id)) return;
      ticked.current.add(id);
      setTicking(new Set(ticked.current));
      settle();
    },
    [settle],
  );
  const untickTask = useCallback(
    (id: string) => {
      if (!ticked.current.delete(id)) return;
      setTicking(new Set(ticked.current));
      settle();
    },
    [settle],
  );
  // Leaving the Tasks view (or the page) moves the tasks just ticked off on at
  // once. So does putting the page away (another app, the screen locked): a
  // phone may never run it again. Back in it, the Undo is there.
  useEffect(() => {
    function finish(offerUndo: boolean) {
      clearTimeout(settleTimer.current);
      clearTimeout(leaveTimer.current);
      if (ticked.current.size) complete([...ticked.current], offerUndo);
    }
    const leave = () => finish(false);
    const hide = () => {
      if (document.visibilityState === "hidden") finish(true);
    };
    window.addEventListener("pagehide", leave);
    document.addEventListener("visibilitychange", hide);
    return () => {
      window.removeEventListener("pagehide", leave);
      document.removeEventListener("visibilitychange", hide);
      leave();
    };
  }, [complete]);

  const lists = useMemo(() => {
    if (!query.data) return null;
    const shown = pending.reduce(applyTaskChange, query.data);
    if (!deleting) return shown;
    const ids = new Set(deleting.split(" "));
    return shown.map((l) => ({ ...l, tasks: l.tasks.filter((t) => !ids.has(t.id)) }));
  }, [query.data, pending, deleting]);

  const actions = useMemo(
    () => ({
      /** Returns the new list's id. */
      createList(name: string) {
        const id = newId();
        change({ kind: "createList", id, name });
        return id;
      },
      renameList: (id: string, name: string) => change({ kind: "renameList", id, name }),
      deleteList(id: string) {
        // The list takes its tasks with it, the ones waiting for Undo too.
        const ids = new Set(deleting?.split(" "));
        if (latestTasks.current.find((l) => l.id === id)?.tasks.some((t) => ids.has(t.id))) undo.undo();
        change({ kind: "deleteList", id });
      },
      moveList: (id: string, beforeId: string | null) => change({ kind: "moveList", id, beforeId }),
      /** With what quick add read from the words, if anything: when it's due, how often, for whom. */
      addTask(listId: string, title: string, fields: Partial<Pick<Task, "dueDate" | "repeat" | "assigneeIds">> = {}) {
        const assigneeIds = fields.assigneeIds ?? [];
        const task: Task = {
          id: newId(),
          listId,
          title,
          notes: "",
          dueDate: fields.dueDate ?? null,
          assigneeId: assigneeIds[0] ?? null,
          assigneeIds,
          isComplete: false,
          repeat: fields.repeat ?? null,
        };
        change({ kind: "addTask", task });
      },
      updateTask: (id: string, fields: TaskFields) => change({ kind: "updateTask", id, fields, today: today() }),
      moveTask: (listId: string, id: string, beforeId: string | null) =>
        change({ kind: "moveTask", listId, id, beforeId }),
      /** To another list: before beforeId there, or at its end. */
      moveTaskTo: (id: string, listId: string, beforeId: string | null = null) =>
        change({ kind: "moveTaskTo", id, listId, beforeId }),
      /** Ticks a task off: it moves to Done (or comes back, repeating) tickedMs after the last tick, with Undo. */
      tickTask,
      /** Unticks a task that hasn't left yet, which leaves it where it was. */
      untickTask,
      deleteTask(task: Task) {
        // Deleted while ticked off: as it was, if the delete is undone.
        untickTask(task.id);
        undo.schedule({
          id: task.id,
          label: `Deleted “${task.title}”`,
          commit: () => change({ kind: "deleteTask", id: task.id }),
        });
      },
      /** Clear done: these done tasks, as they are shown, deleted once the Undo has gone. One ticked off meanwhile stays. */
      clearTasks(tasks: readonly Task[]) {
        const ids = tasks.map((task) => task.id);
        undo.schedule({
          id: ids.join(" "),
          label: `Cleared ${ids.length} done ${ids.length === 1 ? "task" : "tasks"}`,
          commit: () => {
            for (let i = 0; i < ids.length; i += clearAtOnce)
              change({ kind: "clearTasks", ids: ids.slice(i, i + clearAtOnce) });
          },
        });
      },
    }),
    [change, tickTask, untickTask, undo, deleting],
  );

  return {
    lists,
    // Also with lists kept from before (they may be out of date), which stay shown.
    loadError: query.error?.message ?? "",
    error,
    undo,
    reload: () => void client.invalidateQueries({ queryKey: sharedKeys.tasks }),
    actions,
    /** The tasks just ticked off, still in the to-do list until tickedMs after the last tick. */
    ticking,
    /** The ones of them on their way out. */
    leaving,
    saving: pending.length > 0,
    /** Changes waiting for the connection, which go out once it is back. */
    offline: waiting,
    dismissError: () => setDismissedAt(Date.now()),
  };
}
