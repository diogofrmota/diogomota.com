"use client";
import { useIsMutating, useMutationState, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { newId, useChanges, useShown } from "@/components/common/changes";
import { focusAfterDelete, focusAfterUndo } from "@/components/common/refocus";
import { useUndo, type Undoable } from "@/components/common/Undo";
import { beforeLeaving } from "@/lib/before-leaving";
import { datePlus, localParts } from "@/lib/calendar";
import { exitMs, motion } from "@/lib/motion";
import { memberName } from "@/lib/names";
import type { Group } from "@/lib/group-types";
import { clashes, dueTasks, nextDue, type Task, type TaskFields, type TaskList } from "@/lib/task-types";
import { clearAtOnce, plannerKeys, plannerRequest, taskChanges, untickChanges, type TaskChange } from "./planner-data";
import { celebrateTicks } from "./progress";
import { shownGroup } from "./shown-group";
import { dueText } from "./task-dates";
import { showNow, whenStill, whenUp } from "@/components/common/still";
import { usePlannerVersion } from "./usePlannerVersion";
import { useToday } from "./useToday";

/**
 * How long after the last tick the tasks just ticked off stay in their list,
 * ticked and crossed out, before they leave together (Tasks.module.css,
 * .leaving) for Done (or, repeating, come back with their next due date).
 */
const tickedMs = 2000;
/** While Tasks is open, it asks the server this often whether the others changed something, and only then for the tasks. */
const liveMs = 3000;
/** And for the tasks all the same, this often. */
const safetyMs = 5 * 60_000;

/** What someone else ticks off stays this long, ticked, with their face, before it leaves too. */
const theirsMs = 2000;

const today = () => localParts(new Date()).date;
const tasksOf = (lists: readonly TaskList[] | undefined) => lists?.flatMap((list) => list.tasks) ?? [];
const noTasks: ReadonlyMap<string, Task> = new Map();

/**
 * As ticked rows leave, for one with the focus: it goes to the next row still to do, in its
 * own list first, at the same thing (a box, to tick on down the list), or to the list's name.
 */
function passFocusOn(gone: readonly string[]) {
  const had = document.activeElement;
  const row = had?.closest<HTMLElement>("[data-row]");
  if (!had || !row || !gone.includes(row.dataset.row!)) return;
  const rowsIn = (place?: Element | null) => [...(place?.querySelectorAll<HTMLElement>("[data-row]") ?? [])];
  const nearest = (rows: HTMLElement[]) => {
    const at = rows.indexOf(row);
    return [...rows.slice(at + 1), ...rows.slice(0, at).reverse()].find(
      (other) => !gone.includes(other.dataset.row!) && !other.querySelector("input:checked"),
    );
  };
  const next = nearest(rowsIn(row.closest("ul"))) ?? nearest(rowsIn(row.closest("main")));
  const to =
    next?.querySelector<HTMLElement>(had.matches("input") ? "input[type=checkbox]" : "[data-row-focus]") ??
    document.getElementById("task-list-name") ??
    row.closest("main")?.querySelector<HTMLElement>("h2");
  if (!to) return;
  if (to.matches("h2")) to.tabIndex = -1;
  // By a finger or a mouse the page may have gone on: it stays where it is.
  to.focus({ preventScroll: !had.matches(":focus-visible") });
}

/** What someone else has ticked off between two loads, each as it was before, with who did (Task.tickedBy). */
export function tickedByOthers(
  before: readonly TaskList[] | undefined,
  now: readonly TaskList[] | undefined,
  userId: string,
): Task[] {
  const ticked = tasksOf(now).filter((task) => task.tickedBy && task.tickedBy !== userId);
  if (!ticked.length) return [];
  const had = new Map(tasksOf(before).map((task) => [task.id, task]));
  return ticked.flatMap((task) => {
    const was = had.get(task.id);
    const gone = was && !was.isComplete && (task.isComplete || (!!was.repeat && was.dueDate !== task.dueDate));
    return gone ? [{ ...was, tickedBy: task.tickedBy }] : [];
  });
}

/** The Undo message for tasks ticked off: a repeating one alone says when it's due next, first (a long title is cut). */
function tickedLabel(tasks: readonly Task[], day: string) {
  const [task] = tasks;
  if (tasks.length > 1) return `Ticked off ${tasks.length} tasks`;
  const { repeat } = task;
  if (!repeat) return `Ticked off “${task.title}”`;
  return `Next ${dueText(nextDue({ ...task, repeat }, day), day, false).replace("Due", "due")}: “${task.title}”`;
}

/** The Undo of a change to a task still on screen: `placed`, the date it had, keeps it where it was meanwhile (dueFirst). */
export type ChangedTask = Undoable & { placed?: ReadonlyMap<string, string | null> };

/** The Undo of a deleted list: which, and the one it was before, for its place in Edit lists. */
export type DeletedList = Undoable & { deletedList: { id: string; beforeId: string | null } };

/** The task lists, kept in this browser for offline use. */
export const tasksQuery = {
  queryKey: plannerKeys.tasks,
  // Loaded again, it only comes in once no finger is on the page or has just been.
  queryFn: async ({ signal, client }: { signal: AbortSignal; client: QueryClient }) => {
    const lists = await plannerRequest<TaskList[]>("/tasks", { signal });
    if (client.getQueryData(plannerKeys.tasks)) await new Promise<void>((resolve) => void whenStill(resolve));
    return lists;
  },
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
export function useTasks(userId: string) {
  const client = useQueryClient();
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
  const { shown, latest: latestRef, change: make, save: send, undo, hidden } = tasks;
  // The Undo of what is still there, or only ticked off: apart, so a tick doesn't end a delete's.
  const near = useUndo();
  /** The tasks just ticked off, each with the date it was due then (see complete, below). */
  const ticked = useRef(new Map<string, string | null>());
  const change = useCallback(
    (next: TaskChange) => {
      // One's own new date for a task just ticked is the one its tick is of.
      if (next.kind === "updateTask" && next.fields.dueDate !== undefined && ticked.current.has(next.id))
        ticked.current.set(next.id, next.fields.dueDate);
      make({ ...next, group: shownGroup() });
    },
    [make],
  );

  // Ticked off, but only moved to Done (and sent) once nothing has been ticked
  // for tickedMs, all of them together: nothing moves under a finger going down
  // the list. Unticking one before then only cancels it. Once they have gone, the
  // Undo message puts them back.
  const { schedule } = near;
  const [ticking, setTicking] = useState<ReadonlySet<string>>(() => new Set());
  const [leaving, setLeaving] = useState<ReadonlySet<string>>(() => new Set());
  const settleTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const leaveTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const stopWaiting = useRef(() => {});

  const complete = useCallback(
    (ids: readonly string[], offerUndo: boolean) => {
      const before = latestRef.current ?? [];
      const tasks = stillToTick(before, new Map([...ticked.current].filter(([id]) => ids.includes(id))));
      for (const id of ids) ticked.current.delete(id);
      setTicking(new Set(ticked.current.keys()));
      setLeaving(new Set());
      if (!tasks.length) return;
      passFocusOn(tasks.map((task) => task.id));
      const day = today();
      const tickedAt = new Date().toISOString();
      const changes = tasks.map((task) => ({
        kind: "updateTask" as const,
        id: task.id,
        fields: { isComplete: true, tickedAt, ...(task.repeat && { expectedDueDate: task.dueDate }) },
        today: day,
      }));
      if (offerUndo) celebrateTicks(client, { lists: before, changes, userId, today: day });
      changes.forEach(change);
      if (!offerUndo) return;
      schedule({
        label: tickedLabel(tasks, day),
        commit: () => {},
        onUndo: () => {
          untickChanges(before, tasks, latestRef.current ?? [], day).forEach(change);
          focusAfterUndo(tasks[0].id);
        },
      });
    },
    [change, schedule, latestRef, client, userId],
  );
  // The wait, from the last tick (or untick): then the rows leave, and are completed once they have,
  // neither while a finger is on the page: the row under it would move, and what it presses be another.
  const settle = useCallback(() => {
    clearTimeout(settleTimer.current);
    stopWaiting.current();
    if (!ticked.current.size) return;
    settleTimer.current = setTimeout(() => {
      stopWaiting.current = whenStill(() => {
        const ids = [...ticked.current.keys()];
        setLeaving(new Set(ids));
        leaveTimer.current = setTimeout(() => {
          stopWaiting.current = whenStill(() =>
            complete(
              ids.filter((id) => ticked.current.has(id)),
              true,
            ),
          );
        }, exitMs(motion.base));
      });
    }, tickedMs);
  }, [complete]);
  const tickTask = useCallback(
    (id: string) => {
      if (ticked.current.has(id)) return;
      ticked.current.set(id, tasksOf(latestRef.current).find((task) => task.id === id)?.dueDate ?? null);
      setTicking(new Set(ticked.current.keys()));
      settle();
    },
    [settle, latestRef],
  );
  const untickTask = useCallback(
    (id: string) => {
      if (!ticked.current.delete(id)) return;
      setTicking(new Set(ticked.current.keys()));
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
      stopWaiting.current();
      if (ticked.current.size) complete([...ticked.current.keys()], offerUndo);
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

  // What the others tick off shows ticked, with their face, before it goes: seen in what
  // the server sends next to what it sent before. Not while a finger is on the page.
  const [loaded, setLoaded] = useState(query.data);
  const [theirs, setTheirs] = useState(noTasks);
  const [theirsLeaving, setTheirsLeaving] = useState(false);
  if (query.data !== loaded) {
    setLoaded(query.data);
    const found = tickedByOthers(loaded, query.data, userId);
    if (found.length) {
      setTheirs(new Map([...theirs, ...found.map((task) => [task.id, task] as const)]));
      setTheirsLeaving(false);
    }
  }
  useEffect(() => {
    if (!theirs.size) return;
    let stop = () => {};
    let timer = setTimeout(() => {
      stop = whenStill(() => {
        setTheirsLeaving(true);
        timer = setTimeout(() => {
          passFocusOn([...theirs.keys()]);
          setTheirs(noTasks);
        }, exitMs(motion.base));
      });
    }, theirsMs);
    return () => {
      clearTimeout(timer);
      stop();
    };
  }, [theirs]);
  const untickTheirs = useCallback(
    (task: Task) => {
      // Ticked here too, just before theirs came in.
      untickTask(task.id);
      setTheirs((now) => new Map([...now].filter(([id]) => id !== task.id)));
      if (!task.repeat) change({ kind: "updateTask", id: task.id, fields: { isComplete: false }, today: today() });
    },
    [change, untickTask],
  );

  const now = useMemo(
    () =>
      hidden.size || theirs.size
        ? shown?.map((list) => ({
            ...list,
            tasks: list.tasks.filter((task) => !hidden.has(task.id)).map((task) => theirs.get(task.id) ?? task),
          }))
        : shown,
    [shown, hidden, theirs],
  );
  // Whatever changes them (a load, a refusal, an Undo's end), nothing moves between a press and its release.
  const [lists, setLists] = useState(now);
  useLayoutEffect(() => whenUp(() => setLists(now)), [now]);
  // Back from a delete: the focus goes to it.
  const wasHidden = useRef(hidden);
  useEffect(() => {
    const [id] = wasHidden.current;
    wasHidden.current = hidden;
    if (id && !hidden.has(id) && tasksOf(latestRef.current).some((task) => task.id === id)) focusAfterUndo(id);
  }, [hidden, latestRef]);

  // The task whose page was refused last, after it was closed: what was typed is in it.
  const refused = useMutationState({
    filters: { mutationKey: taskChanges.changeKey, status: "error" },
    select: (mutation) => mutation.state.variables as TaskChange,
  }).at(-1);

  /** The task as it is now, for an Undo pressed later. */
  const taskNow = useCallback((id: string) => tasksOf(latestRef.current).find((task) => task.id === id), [latestRef]);
  // Changes tasks where they are, with one Undo for them all, which only puts back what is still as this left it:
  // someone else may have changed it since.
  const changeTasks = useCallback(
    (label: string, changed: readonly { task: Task; fields: TaskFields; before: TaskFields }[]) => {
      const day = today();
      const was = (from: TaskFields, { fields }: { fields: TaskFields }): TaskFields => ({
        ...(fields.dueDate !== undefined && { dueDate: from.dueDate ?? null }),
        ...(fields.assigneeIds && { assigneeIds: from.assigneeIds }),
      });
      for (const each of changed)
        change({ kind: "updateTask", id: each.task.id, fields: each.fields, today: day, was: was(each.task, each) });
      const [first] = changed;
      const undoable: ChangedTask = {
        ...(changed.length === 1 && {
          id: first.task.id,
          placed: new Map([[first.task.id, first.task.dueDate]]),
        }),
        label,
        commit: () => {},
        onUndo: () => {
          for (const each of changed) {
            const now = taskNow(each.task.id);
            const given = was(each.fields, each);
            if (now && !clashes(now, each.before, given).length)
              change({ kind: "updateTask", id: each.task.id, fields: each.before, today: today(), was: given });
          }
        },
      };
      schedule(undoable);
    },
    [change, schedule, taskNow],
  );

  const actions = useMemo(
    () => ({
      /** Returns the new list's id. */
      createList(name: string) {
        const id = newId();
        change({ kind: "createList", id, name });
        return id;
      },
      /** `was`: the name it had where it was typed over. */
      renameList: (id: string, name: string, was: string) =>
        change({ kind: "renameList", id, name, was: { name: was } }),
      /**
       * Deletes a list with its tasks at once, so nothing can bring it back but its Undo:
       * that puts it back whole, on the server too (lib/tasks.ts, restoreList).
       */
      deleteList(id: string) {
        // What was ticked off or deleted in it just before stays so if it comes back.
        complete([...ticked.current.keys()], false);
        undo.commit();
        near.commit();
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
          onUndo() {
            change({ kind: "restoreList", id, list, beforeId });
            focusAfterUndo(id);
          },
          deletedList: { id, beforeId },
        };
        undo.schedule(deleted);
      },
      moveList: (id: string, beforeId: string | null) => change({ kind: "moveList", id, beforeId }),
      /**
       * With what quick add read from the words, if anything: when it's due, how often, for whom.
       * `top`: before the others, where the field is; at the end, from a field at the foot.
       * Returns its id.
       */
      addTask(
        listId: string,
        title: string,
        fields: Partial<Pick<Task, "dueDate" | "repeat" | "repeatRule" | "assigneeIds" | "notes" | "checklist">> = {},
        top = true,
      ) {
        const assigneeIds = fields.assigneeIds ?? [];
        const task: Task = {
          id: newId(),
          listId,
          title,
          notes: fields.notes ?? "",
          dueDate: fields.dueDate ?? null,
          assigneeId: assigneeIds[0] ?? null,
          assigneeIds,
          isComplete: false,
          repeat: fields.repeat ?? null,
          repeatRule: fields.repeatRule ?? null,
          checklist: fields.checklist ?? [],
        };
        change({ kind: "addTask", task, top });
        return task.id;
      },
      updateTask: (id: string, fields: TaskFields) => change({ kind: "updateTask", id, fields, today: today() }),
      moveTask(listId: string, id: string, beforeId: string | null) {
        showNow();
        change({ kind: "moveTask", listId, id, beforeId });
      },
      /** A task's page saved: once the server has it, or it waits here (changes.ts, `save`); refused, what was typed is kept. */
      saveTask: (id: string, fields: TaskFields, was: TaskFields, draft: { fields: object; base: object }) =>
        send({
          kind: "updateTask",
          id,
          fields,
          was,
          today: today(),
          draft: { userId, ...draft },
          group: shownGroup(),
        }),
      /**
       * To another place: before beforeId in `listId`, or at its end. With Undo, which puts it back
       * where it was; `show` is the way to a list that isn't on screen.
       */
      moveTaskTo(id: string, listId: string, beforeId: string | null = null, show?: () => void) {
        const from = latestRef.current?.find((list) => list.tasks.some((task) => task.id === id));
        const to = latestRef.current?.find((list) => list.id === listId);
        if (!from || !to) return;
        showNow();
        const at = from.tasks.findIndex((task) => task.id === id);
        const { title } = from.tasks[at];
        const after = from.tasks.slice(at + 1).map((task) => task.id);
        const move = (list: string, before: string | null) =>
          change(
            list === taskNow(id)?.listId
              ? { kind: "moveTask", listId: list, id, beforeId: before }
              : { kind: "moveTaskTo", id, listId: list, beforeId: before },
          );
        move(listId, beforeId);
        schedule({
          id,
          label: from === to ? `Moved “${title}” to the top` : `Moved “${title}” to ${to.name}`,
          ...(show && { action: { label: "Show", run: show } }),
          commit: () => {},
          onUndo: () => {
            const back = latestRef.current?.find((list) => list.id === from.id);
            // Moved again by someone else, or its list gone: it stays.
            if (!back || taskNow(id)?.listId !== listId) return;
            move(back.id, after.find((next) => back.tasks.some((task) => task.id === next)) ?? null);
            focusAfterUndo(id);
          },
        });
      },
      /** To tomorrow; a repeating one keeps its day: only this one waits. */
      moveToTomorrow(task: Task) {
        changeTasks(`Moved “${task.title}” to tomorrow${task.repeat && task.dueDate ? ", only this time" : ""}`, [
          { task, ...toDay(task, datePlus(today(), 1)) },
        ]);
      },
      /** What is overdue, all to today. */
      moveToToday(tasks: readonly Task[]) {
        const day = today();
        changeTasks(
          `Moved ${tasks.length} ${tasks.length === 1 ? "task" : "tasks"} to today`,
          tasks.map((task) => ({ task, ...toDay(task, day) })),
        );
      },
      /** The day planned (PlanSheet): what was picked is due on it, what was put off the day after. One Undo for all of it. */
      planDay(label: string, day: string, picked: readonly Task[], later: readonly Task[]) {
        const moves = [
          ...picked.filter((task) => task.dueDate !== day).map((task) => ({ task, ...toDay(task, day) })),
          ...later.map((task) => ({ task, ...toDay(task, datePlus(day, 1)) })),
        ];
        if (moves.length) changeTasks(label, moves);
        else near.tell(label);
      },
      give(task: Task, to: Group["members"][number]) {
        changeTasks(`Gave “${task.title}” to ${memberName(to)}`, [
          { task, fields: { assigneeIds: [to.id] }, before: { assigneeIds: task.assigneeIds } },
        ]);
      },
      /** Ticks a task off: it moves to Done (or comes back, repeating) tickedMs after the last tick, with Undo. */
      tickTask,
      /** Unticks a task that hasn't left yet, which leaves it where it was. */
      untickTask,
      /** Unticks what someone else has just ticked off, while it still shows. */
      untickTheirs,
      deleteTask(task: Task) {
        // Deleted while ticked off: as it was, if the delete is undone.
        untickTask(task.id);
        showNow();
        focusAfterDelete(task.id);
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
    [
      change,
      send,
      complete,
      changeTasks,
      schedule,
      near,
      taskNow,
      tickTask,
      untickTask,
      untickTheirs,
      undo,
      latestRef,
      userId,
    ],
  );

  return {
    lists: lists ?? null,
    /** With what waits for its Undo: a task's page is for one that is there, or was deleted by someone else. */
    all: shown ?? null,
    /** Whether they are as the server has them, not only as kept from before: one that isn't there has gone. */
    fresh: query.isFetchedAfterMount && query.isSuccess,
    /** Waiting for the connection, with nothing kept. */
    offline: query.fetchStatus === "paused",
    asOf: query.dataUpdatedAt,
    // Also with lists kept from before (they may be out of date), which stay shown.
    loadError: query.error?.message ?? "",
    error: tasks.error,
    refused: refused?.kind === "updateTask" && refused.draft ? refused.id : null,
    dismissError: tasks.dismissError,
    undo,
    near,
    reload: tasks.reload,
    actions,
    /** The tasks just ticked off, still in the to-do list until tickedMs after the last tick. */
    ticking,
    /** The ones of them on their way out. */
    leaving,
    /** What the others have just ticked off, as it was, still in its place (Task.tickedBy), and whether it is on its way out. */
    theirs,
    theirsLeaving,
  };
}

/**
 * Of the tasks just ticked (id, and the date each was due then), the ones to tick off now:
 * not one deleted meanwhile, nor one someone else ticked off, which a repeating one's next
 * date tells: ticked again, that turn would be skipped.
 */
export const stillToTick = (lists: readonly TaskList[], ticked: ReadonlyMap<string, string | null>): Task[] =>
  tasksOf(lists).filter(
    (task) => ticked.has(task.id) && !task.isComplete && (!task.repeat || task.dueDate === ticked.get(task.id)),
  );

/** To another day: a repeating task keeps its own, only this one moves. With what puts it back. */
const toDay = (task: Task, dueDate: string): { fields: TaskFields; before: TaskFields } => ({
  fields: { dueDate, ...(task.repeat && { movedFrom: task.movedFrom ?? task.dueDate }) },
  before: {
    dueDate: task.dueDate,
    ...(task.repeat && { repeatDay: task.repeatDay ?? null, movedFrom: task.movedFrom ?? null }),
  },
});
