"use client";
import { useIsMutating, useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { newId, useChanges, useShown } from "@/components/common/changes";
import type { Undoable } from "@/components/common/Undo";
import { useWaiting } from "@/components/common/WaitingChanges";
import { beforeLeaving } from "@/lib/before-leaving";
import { localParts } from "@/lib/calendar";
import { exitMs, motion } from "@/lib/motion";
import { dueTasks, nextDue, type Task, type TaskFields, type TaskList } from "@/lib/task-types";
import { clearAtOnce, plannerKeys, plannerRequest, taskChanges, untickChanges, type TaskChange } from "./planner-data";
import { shownGroup } from "./shown-group";
import { dueText } from "./TaskItem";
import { usePlannerVersion } from "./usePlannerVersion";
import { useToday } from "./useToday";

/**
 * How long after the last tick the tasks just ticked off stay in their list,
 * ticked and crossed out, before they leave together (Tasks.module.css,
 * .leaving) for Done (or, repeating, come back with their next due date).
 */
export const tickedMs = 2000;
/** While Tasks is open, it asks the server this often whether the others changed something, and only then for the tasks. */
const liveMs = 5000;
/** And for the tasks all the same, this often. */
const safetyMs = 5 * 60_000;

const today = () => localParts(new Date()).date;

/** The Undo message for tasks ticked off: a repeating one alone says when it's due next, first (a long title is cut). */
function tickedLabel(tasks: readonly Task[], day: string) {
  const [task] = tasks;
  if (tasks.length > 1) return `Ticked off ${tasks.length} tasks`;
  const { repeat } = task;
  if (!repeat) return `Ticked off “${task.title}”`;
  return `Next ${dueText(nextDue({ ...task, repeat }, day), day, false).replace("Due", "due")}: “${task.title}”`;
}

/** The Undo of a deleted list: which, and the one it was before, for its place in Edit lists. */
export type DeletedList = Undoable & { deletedList: { id: string; beforeId: string | null } };

/** The task lists, kept in this browser for offline use. */
export const tasksQuery = {
  queryKey: plannerKeys.tasks,
  queryFn: ({ signal }: { signal: AbortSignal }) => plannerRequest<TaskList[]>("/tasks", { signal }),
  meta: { persist: true },
};

/**
 * How many tasks are due (dueTasks), for Planner's Tasks tab in Calendar and
 * Tasks: what the page was rendered with, until the tasks have loaded here.
 */
export function useTasksDue(userId: string, rendered: number): number {
  const { data, isFetchedAfterMount } = useQuery(tasksQuery);
  const { shown: lists } = useShown(taskChanges, data);
  const now = useToday();
  if (!lists || !isFetchedAfterMount) return rendered;
  return dueTasks(
    lists.flatMap((list) => list.tasks),
    userId,
    now,
  ).count;
}

// The group's task lists, as they are shown and changed (components/common/changes.ts,
// planner-data.ts). While Tasks is shown, it loads again within a few seconds of the
// others changing something (and whenever the browser tab is back in view), so what
// they tick off in the shop shows up.
export function useTasks() {
  const busy = useIsMutating({ mutationKey: taskChanges.changeKey }) > 0;
  const query = useQuery({
    ...tasksQuery,
    // What the others change is asked about below; this is for a load that failed, and one that just missed a change.
    refetchInterval: ({ state }) => (busy ? false : state.error ? liveMs : safetyMs),
  });
  const tasks = useChanges(taskChanges, query.data);
  // Not while changes are going out: an answer from before them would show them undone for a moment.
  usePlannerVersion("tasks", { everyMs: liveMs, paused: busy, onChange: tasks.reload });
  // `undo`: a delete is only sent once its Undo has gone; `hidden`: the task it is about, or the tasks (Clear done).
  const { shown, latest: latestRef, change: make, undo, hidden } = tasks;
  const waiting = useWaiting() > 0;
  const change = useCallback(
    (next: TaskChange) => {
      if (next.kind === "updateTask" && next.fields.isComplete) {
        const id = next.id;
        const task = latestRef.current?.flatMap((list) => list.tasks).find((task) => task.id === id);
        if (task?.repeat) next = { ...next, fields: { ...next.fields, expectedDueDate: task.dueDate } };
      }
      make({ ...next, group: shownGroup() });
    },
    [make, latestRef],
  );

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
      // Not one deleted or ticked off meanwhile, by someone else too.
      const before = latestRef.current ?? [];
      const tasks = before.flatMap((list) => list.tasks).filter((task) => ids.includes(task.id) && !task.isComplete);
      if (!tasks.length) return;
      const day = today();
      const tickedAt = new Date().toISOString();
      for (const task of tasks)
        change({ kind: "updateTask", id: task.id, fields: { isComplete: true, tickedAt }, today: day });
      if (!offerUndo) return;
      schedule({
        label: tickedLabel(tasks, day),
        commit: () => {},
        onUndo: () => untickChanges(before, tasks, latestRef.current ?? [], today()).forEach(change),
      });
    },
    [change, schedule, latestRef],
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
    // Before the journal closes, so what can't be sent is kept there.
    beforeLeaving.add(leave);
    document.addEventListener("visibilitychange", hide);
    return () => {
      beforeLeaving.delete(leave);
      document.removeEventListener("visibilitychange", hide);
      leave();
    };
  }, [complete]);

  const lists = useMemo(
    () =>
      hidden.size
        ? shown?.map((list) => ({ ...list, tasks: list.tasks.filter((task) => !hidden.has(task.id)) }))
        : shown,
    [shown, hidden],
  );

  const actions = useMemo(
    () => ({
      /** Returns the new list's id. */
      createList(name: string) {
        const id = newId();
        change({ kind: "createList", id, name });
        return id;
      },
      renameList: (id: string, name: string) => change({ kind: "renameList", id, name }),
      /**
       * Deletes a list with its tasks at once, so nothing can bring it back but its Undo:
       * that puts it back whole, on the server too (lib/tasks.ts, restoreList).
       */
      deleteList(id: string) {
        // What was ticked off or deleted in it just before stays so if it comes back.
        complete([...ticked.current], false);
        undo.commit();
        const lists = latestRef.current ?? [];
        const index = lists.findIndex((l) => l.id === id);
        if (index < 0) return;
        const list = lists[index];
        const beforeId = lists[index + 1]?.id ?? null;
        change({ kind: "deleteList", id });
        const count = list.tasks.length;
        const deleted: DeletedList = {
          label: `Deleted “${list.name}”${count ? ` and its ${count} ${count === 1 ? "task" : "tasks"}` : ""}`,
          commit: () => {},
          onUndo: () => change({ kind: "restoreList", id, list, beforeId }),
          deletedList: { id, beforeId },
        };
        undo.schedule(deleted);
      },
      moveList: (id: string, beforeId: string | null) => change({ kind: "moveList", id, beforeId }),
      /**
       * With what quick add read from the words, if anything: when it's due, how often, for whom.
       * `top`: before the others, where the field is; at the end, from a field at the foot.
       */
      addTask(
        listId: string,
        title: string,
        fields: Partial<Pick<Task, "dueDate" | "repeat" | "repeatRule" | "assigneeIds">> = {},
        top = true,
      ) {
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
          repeatRule: fields.repeatRule ?? null,
        };
        change({ kind: "addTask", task, top });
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
    [change, complete, tickTask, untickTask, undo, latestRef],
  );

  return {
    lists: lists ?? null,
    // Also with lists kept from before (they may be out of date), which stay shown.
    loadError: query.error?.message ?? "",
    error: tasks.error,
    dismissError: tasks.dismissError,
    undo,
    reload: tasks.reload,
    actions,
    /** The tasks just ticked off, still in the to-do list until tickedMs after the last tick. */
    ticking,
    /** The ones of them on their way out. */
    leaving,
    /** Changes on their way out; not once they wait for the connection (WaitingChanges says so). */
    saving: tasks.pending.length > 0 && !waiting,
  };
}
