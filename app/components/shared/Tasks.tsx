"use client";
import { useState, useSyncExternalStore, type FormEvent } from "react";
import { PlusIcon } from "@/components/common/icons";
import { SegmentThumb, stagger, useSettled } from "@/components/common/motion";
import { Spinner } from "@/components/common/Spinner";
import { Alert, Button } from "@/components/common/ui";
import ui from "@/components/common/ui.module.css";
import { UndoToast } from "@/components/common/Undo";
import { useAppView } from "@/hooks/useAppView";
import { useMedia } from "@/hooks/useMedia";
import { datePlus } from "@/lib/calendar";
import { memberName } from "@/lib/names";
import type { Space } from "@/lib/space-types";
import { dueTasks, noFilters, taskFilter, type Task, type TaskFields, type TaskFilters } from "@/lib/task-types";
import { AddTaskForm, type NewTask } from "./AddTaskForm";
import { SortableList } from "./Sortable";
import { TaskBoard, TaskFilterBar } from "./TaskBoard";
import { DoneTasks } from "./DoneTasks";
import { ListsDialog, TaskDialog } from "./TaskDialogs";
import { SortableTask, TaskRow } from "./TaskItem";
import { useTasks } from "./useTasks";
import { useToday } from "./useToday";
import styles from "./Tasks.module.css";

// The list that was open last, on this device.
const listKey = "shared-tasks-list";
function storedList() {
  try {
    return localStorage.getItem(listKey);
  } catch {
    return null;
  }
}

// The view picked last on this device: one list, or all of them as a board's
// columns (from 48rem up; a phone always shows the list). Kept in localStorage
// (in memory where that can't be written).
type View = "list" | "board";
const views: { id: View; label: string }[] = [
  { id: "list", label: "List" },
  { id: "board", label: "Board" },
];
const viewKey = "shared-tasks-view";
let viewHere: View | null = null;
const viewListeners = new Set<() => void>();
function subscribeView(onChange: () => void) {
  viewListeners.add(onChange);
  window.addEventListener("storage", onChange);
  return () => {
    viewListeners.delete(onChange);
    window.removeEventListener("storage", onChange);
  };
}
function storedView(): View | null {
  try {
    const value = localStorage.getItem(viewKey);
    return views.find((option) => option.id === value)?.id ?? viewHere;
  } catch {
    return viewHere;
  }
}
function storeView(view: View) {
  viewHere = view;
  try {
    localStorage.setItem(viewKey, view);
  } catch {}
  for (const listener of viewListeners) listener();
}

export function Tasks({ space, userId }: { space: Space; userId: string }) {
  // Loaded when Tasks is shown (Activity runs its effects again), every few
  // seconds while it is (what the others change shows up), and when the browser
  // tab comes back into view: useTasks.
  const { lists, loadError, error, undo, ticking, leaving, saving, offline, reload, actions, dismissError } =
    useTasks();
  const { panels, openPanel, closePanel } = useAppView();
  const [selectedId, setSelectedId] = useState(storedList);
  const [doneOpen, setDoneOpen] = useState(false);
  const roomy = useMedia("(min-width: 48rem)");
  const savedView = useSyncExternalStore(subscribeView, storedView, () => null);
  const view: View = roomy ? (savedView ?? "list") : "list";
  const [filters, setFilters] = useState<TaskFilters>(noFilters);
  // The rows come in one after another the first time the tasks show; later ones at once.
  const settled = useSettled(!!lists);

  const today = useToday();
  // The list picked, or the first (also when the one stored is gone).
  const list = lists?.find((l) => l.id === selectedId) ?? lists?.[0];
  // A task just ticked off stays here, ticked, until it moves to Done; it no
  // longer counts as one to do.
  const active = list?.tasks.filter((t) => !t.isComplete) ?? [];
  const toDo = active.filter((t) => !ticking.has(t.id)).length;
  const done = list?.tasks.filter((t) => t.isComplete) ?? [];
  // The board's filters, and what they leave to do in all the lists.
  const filter = taskFilter(filters, today);
  const shown = (lists ?? [])
    .flatMap((l) => l.tasks)
    .filter((t) => !t.isComplete && !ticking.has(t.id) && (!filter || filter(t)));
  const overdue = shown.filter((t) => t.dueDate && t.dueDate < today).length;
  // In a group of two, the other one: a task swiped right can go to them.
  const other = space.members.length === 2 ? space.members.find((m) => m.id !== userId) : undefined;
  const panel = panels.at(-1);
  const opened = panel?.startsWith("task:")
    ? lists?.flatMap((l) => l.tasks).find((t) => t.id === panel.slice(5))
    : undefined;
  function select(id: string) {
    setSelectedId(id);
    try {
      localStorage.setItem(listKey, id);
    } catch {}
  }
  function submitted(e: FormEvent<HTMLFormElement>, field: string) {
    e.preventDefault();
    const input = e.currentTarget.elements.namedItem(field) as HTMLInputElement;
    const value = input.value.trim();
    input.value = "";
    return value;
  }
  function add(task: NewTask) {
    actions.addTask(task.listId, task.title, task);
  }
  // A change from a swipe, at once, with Undo putting back what it was.
  function swipeChange(task: Task, label: string, fields: TaskFields, before: TaskFields) {
    actions.updateTask(task.id, fields);
    undo.schedule({ label, commit: () => {}, onUndo: () => actions.updateTask(task.id, before) });
  }
  const swipeActions = (task: Task) =>
    task.isComplete
      ? undefined
      : [
          {
            label: "Tomorrow",
            run: () =>
              swipeChange(
                task,
                `Moved “${task.title}” to tomorrow`,
                { dueDate: datePlus(today, 1) },
                { dueDate: task.dueDate, ...(task.repeat && { repeatDay: task.repeatDay ?? null }) },
              ),
          },
          ...(other && !(task.assigneeIds.length === 1 && task.assigneeIds[0] === other.id)
            ? [
                {
                  label: `To ${memberName(other).split(/\s+/)[0]}`,
                  color: other.color,
                  run: () =>
                    swipeChange(
                      task,
                      `Gave “${task.title}” to ${memberName(other)}`,
                      { assigneeIds: [other.id] },
                      { assigneeIds: task.assigneeIds },
                    ),
                },
              ]
            : []),
        ];
  const rowProps = (task: Task, index: number) => ({
    task,
    space,
    today,
    ticking: ticking.has(task.id),
    leaving: leaving.has(task.id),
    enter: stagger(index, settled),
    onToggle: (isComplete: boolean) =>
      task.isComplete
        ? actions.updateTask(task.id, { isComplete })
        : isComplete
          ? actions.tickTask(task.id)
          : actions.untickTask(task.id),
    onOpen: () => openPanel(`task:${task.id}`),
    onDelete: () => actions.deleteTask(task),
    swipeActions: swipeActions(task),
  });

  // The view's title (for screen readers); from 48rem up, List or Board (with
  // the board's filters); then the lists to pick from, with Edit lists at their
  // end, and the tasks of the one picked, or the board.
  return (
    <section className={styles.tasks} aria-label="Shared tasks" data-view={view}>
      {/* The Tasks tab shows which view this is, as in the other views. */}
      <h1 className={ui.srOnly}>Tasks</h1>
      {error && <Alert onDismiss={dismissError}>{error}</Alert>}
      {loadError && <Alert onRetry={reload}>{loadError}</Alert>}
      {offline && (
        <p role="status" className={styles.offline}>
          You&rsquo;re offline. Your changes are kept here and go out once you&rsquo;re back online.
        </p>
      )}
      {!lists && !loadError && <Spinner label="Loading tasks…" />}
      {lists?.length === 0 && (
        <form
          className={styles.card}
          onSubmit={(e) => {
            const name = submitted(e, "name");
            if (name) select(actions.createList(name));
          }}
        >
          <h2>Start your first list</h2>
          <p className={ui.muted}>Groceries, chores, a trip: you can both add and tick off tasks.</p>
          <label>
            List name
            <input name="name" required maxLength={80} placeholder="e.g. Groceries" autoComplete="off" />
          </label>
          <Button variant="primary" type="submit">
            Create list
          </Button>
        </form>
      )}
      {lists && lists.length > 0 && roomy && (
        <div className={styles.head}>
          {view === "board" && (
            <>
              <TaskFilterBar
                filters={filters}
                space={space}
                toDo={shown.length}
                overdue={overdue}
                onChange={setFilters}
              />
              {saving && !offline && <span className={styles.saving}>Saving…</span>}
              <button type="button" className={styles.editLists} onClick={() => openPanel("lists")}>
                Edit lists
              </button>
            </>
          )}
          <div className={styles.viewSwitch} role="group" aria-label="Tasks view">
            {views.map((option) => (
              <button
                key={option.id}
                type="button"
                aria-pressed={view === option.id}
                onClick={() => storeView(option.id)}
              >
                <span className={styles.switchLabel}>
                  <span>{option.label}</span>
                  <span aria-hidden="true">{option.label}</span>
                </span>
                {view === option.id && <SegmentThumb layoutId="tasks-view" className={styles.thumb} />}
              </button>
            ))}
          </div>
        </div>
      )}
      {lists && lists.length > 0 && view === "board" && (
        <TaskBoard
          lists={lists}
          filter={filter}
          ticking={ticking}
          row={rowProps}
          space={space}
          userId={userId}
          onAdd={add}
          onMove={actions.moveTask}
          onMoveTo={actions.moveTaskTo}
          onClear={actions.clearTasks}
          onNewList={() => openPanel("lists:new")}
        />
      )}
      {lists && lists.length > 0 && view === "list" && (
        // The lists to pick from (each list, then New list and Edit): chips in a row that scrolls sideways,
        // or a column beside the tasks on a wide screen. Then the tasks of the one picked.
        <div className={styles.layout}>
          <div className={styles.toolbar}>
            <div className={styles.chips} role="group" aria-label="Task lists">
              {lists.map((l) => {
                // How many are due in it, as the Tasks tab and home's icon count them.
                const due = dueTasks(
                  l.tasks.filter((t) => !ticking.has(t.id)),
                  userId,
                  today,
                );
                return (
                  <button key={l.id} type="button" aria-pressed={l.id === list?.id} onClick={() => select(l.id)}>
                    {l.name}{" "}
                    {due.count > 0 && (
                      <span className={styles.chipDue} data-overdue={due.overdue || undefined}>
                        {due.count}
                        <span className={ui.srOnly}> {due.overdue ? "due or overdue" : "due"}</span>
                      </span>
                    )}
                  </button>
                );
              })}
              <button type="button" className={styles.newList} onClick={() => openPanel("lists:new")}>
                <PlusIcon />
                New list
              </button>
            </div>
            <button type="button" className={styles.editLists} onClick={() => openPanel("lists")}>
              Edit
            </button>
          </div>
          {list && (
            <section className={styles.list} aria-labelledby="task-list-name">
              {/* The list's name with how many tasks are left to do: "Groceries (3)". */}
              <div className={styles.listHeader}>
                <h2 id="task-list-name">
                  {list.name} <span className={styles.count}>({toDo})</span>
                </h2>
                {saving && !offline && <span className={styles.saving}>Saving…</span>}
              </div>
              <AddTaskForm
                label="Write a task"
                listId={list.id}
                lists={lists}
                space={space}
                userId={userId}
                onAdd={(task) => {
                  add(task);
                  // Into another list (#home): that one opens, to show it there.
                  if (task.listId !== list.id) select(task.listId);
                }}
              />
              {active.length > 0 ? (
                <SortableList
                  id="task-order"
                  items={active.map((t) => ({ id: t.id, label: t.title }))}
                  onMove={(id, beforeId) => actions.moveTask(list.id, id, beforeId)}
                >
                  <ul className={styles.items} aria-label="To do">
                    {active.map((task, index) => (
                      <SortableTask key={task.id} {...rowProps(task, index)} />
                    ))}
                  </ul>
                </SortableList>
              ) : (
                <p className={styles.empty}>
                  {done.length ? "All done — nice work!" : "Nothing to do yet — add your first task!"}
                </p>
              )}

              {done.length > 0 && (
                <DoneTasks
                  open={doneOpen}
                  onOpen={setDoneOpen}
                  count={done.length}
                  onClear={() => actions.clearTasks(done)}
                >
                  <ul className={styles.items} aria-label="Done">
                    {done.map((task, index) => (
                      <TaskRow key={task.id} {...rowProps(task, index)} />
                    ))}
                  </ul>
                </DoneTasks>
              )}
            </section>
          )}
        </div>
      )}
      <UndoToast undo={undo} />
      {lists && opened && (
        <TaskDialog
          key={opened.id}
          task={opened}
          list={lists.find((l) => l.id === opened.listId)!}
          lists={lists}
          space={space}
          onClose={closePanel}
          onSave={(fields) => actions.updateTask(opened.id, fields)}
          onMove={(listId) => actions.moveTaskTo(opened.id, listId)}
          onDelete={() => {
            actions.deleteTask(opened);
            closePanel();
          }}
        />
      )}
      {lists && panel?.startsWith("lists") && (
        <ListsDialog
          lists={lists}
          focusNew={panel === "lists:new"}
          onClose={closePanel}
          onCreate={(name) => select(actions.createList(name))}
          onRename={actions.renameList}
          onDelete={actions.deleteList}
          onMove={actions.moveList}
        />
      )}
    </section>
  );
}
