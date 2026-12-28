"use client";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { PencilIcon, PlusIcon, TasksIcon } from "@/components/common/icons";
import { holdKeyboard } from "@/components/common/hold-keyboard";
import { useUndoInPlace } from "@/components/common/InlineUndo";
import { useSettled } from "@/components/common/motion";
import { sparkle } from "@/components/common/confetti";
import { AddButton, IconButton, ScrollRow, Segments } from "@/components/common/parts";
import {
  EmptyNote,
  FailedState,
  Loading,
  OfflineLine,
  OfflineState,
  Skeleton,
  SkeletonRows,
} from "@/components/common/States";
import { Alert } from "@/components/common/ui";
import ui from "@/components/common/ui.module.css";
import { UndoToast } from "@/components/common/Undo";
import { useAddKey } from "@/components/common/useAddKey";
import { useAppView } from "@/hooks/useAppView";
import { useMedia } from "@/hooks/useMedia";
import type { Group } from "@/lib/group-types";
import { tasksText } from "@/lib/planner-progress";
import {
  dueFirst,
  dueTasks,
  newestDone,
  noFilters,
  taskFilter,
  type Task,
  type TaskFilters,
  type TaskList,
} from "@/lib/task-types";
import { AddTaskForm, type NewTask } from "./AddTaskForm";
import { AllLists } from "./AllLists";
import { DayStrip } from "./DayStrip";
import { DoneTasks } from "./DoneTasks";
import { PlannerBar, SectionHeading } from "./parts/layout";
import { dayPlanned } from "./plan-day";
import { PlanSheet } from "./PlanSheet";
import { SortableList, useRowSensors } from "./Sortable";
import { StreakSheet } from "./StreakSheet";
import { TaskBoard, TaskFilterBar } from "./TaskBoard";
import { NoTask, TaskDialog, type TaskForm } from "./TaskDialog";
import { SortableTask, TaskRow, type RowActions, type RowProps } from "./TaskItem";
import items from "./TaskItem.module.css";
import { FirstList, ListsDialog, NewListDialog } from "./TaskListsDialog";
import { newId } from "@/components/common/changes";
import { whenStill } from "@/components/common/still";
import { useTasks, type ChangedTask } from "./useTasks";
import { useToday } from "./useToday";
import styles from "./Tasks.module.css";

// The list that was open last, on this device.
const listKey = "shared-tasks-list";
/** In a list's id's place: all of them, with what is due and the search (AllLists). */
const allLists = "all";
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

/** The field for a new task: the list's, or a board's first column's. */
const addField = () => document.querySelector<HTMLInputElement>("[data-add-task] form input");

export function Tasks({ group, userId }: { group: Group; userId: string }) {
  // Loaded when Tasks is shown (Activity runs its effects again), every few
  // seconds while it is (what the others change shows up), and when the browser
  // tab comes back into view: useTasks.
  const { lists, all, loadError, error, undo, near, ticking, leaving, theirs, theirsLeaving, actions, ...tasks } =
    useTasks(userId);
  const { panels, openPanel, closePanel } = useAppView();
  const [selectedId, setSelectedId] = useState(storedList);
  const [doneOpen, setDoneOpen] = useState(false);
  const roomy = useMedia("(min-width: 48rem)");
  const wide = useMedia("(min-width: 64rem)");
  const savedView = useSyncExternalStore(subscribeView, storedView, () => null);
  const view: View = roomy ? (savedView ?? "list") : "list";
  const [filters, setFilters] = useState<TaskFilters>(noFilters);
  // The rows come in one after another the first time the tasks show; later ones at once.
  const settled = useSettled(!!lists);
  const sensors = useRowSensors();
  useAddKey(() => addField()?.focus());

  const today = useToday();
  const everyTask = useMemo(() => (lists ?? []).flatMap((list) => list.tasks), [lists]);
  // No list picked before, on this device: all of them, when something is due.
  if (selectedId === null && lists?.length)
    setSelectedId(dueTasks(everyTask, userId, today).count ? allLists : lists[0].id);
  // The list picked, or the first (also when the one stored is gone).
  const showsAll = selectedId === allLists;
  const list = showsAll ? undefined : (lists?.find((l) => l.id === selectedId) ?? lists?.[0]);

  const undoInRow = useUndoInPlace(near.pending?.id);
  // A task whose date was just changed where it is stays there while its Undo is beside it.
  const offered = (near.pending as ChangedTask | null)?.placed;
  const [placed, setPlaced] = useState(offered);
  if (offered && offered !== placed) setPlaced(offered);
  useEffect(() => {
    if (placed && !offered) return whenStill(() => setPlaced(undefined));
  }, [placed, offered]);
  // A task just ticked off stays here, ticked, until it moves to Done; it no
  // longer counts as one to do.
  const isTicked = (task: Task) => ticking.has(task.id) || theirs.has(task.id);
  const { due, rest } = useMemo(
    () => dueFirst(list?.tasks.filter((task) => !task.isComplete) ?? [], today, placed),
    [list, today, placed],
  );
  const order = useMemo(() => rest.map((task) => ({ id: task.id, label: task.title })), [rest]);
  const done = useMemo(() => newestDone(list?.tasks ?? []), [list]);
  const toDo = [...due, ...rest].filter((task) => !isTicked(task));
  const overdue = toDo.filter((task) => task.dueDate && task.dueDate < today).length;
  // The board's filters, and what they leave to do in all the lists.
  const filter = taskFilter(filters, today);
  const shown = everyTask.filter((task) => !task.isComplete && !isTicked(task) && (!filter || filter(task)));

  const select = useCallback((id: string) => {
    setSelectedId(id);
    try {
      localStorage.setItem(listKey, id);
    } catch {}
  }, []);
  /** Opens a list from the message about it: its name takes the focus. */
  const show = useCallback(
    (id: string) => {
      select(id);
      requestAnimationFrame(() => document.getElementById(`task-list-${id}`)?.focus());
    },
    [select],
  );
  function add(added: NewTask[]) {
    const top = view === "list";
    // New ones go on top, where the field is, in the order written; a board column's go to its foot.
    const ids = (top ? added.toReversed() : added).map((task) => actions.addTask(task.listId, task.title, task, top));
    const to = lists?.find((l) => l.id === added[0].listId);
    if (!top || !to) return;
    const what = `Added ${added.length > 1 ? `${added.length} tasks` : `“${added[0].title}”`}`;
    if (to.id !== list?.id) return near.tell(`${what} to ${to.name}`, { label: "Show", run: () => show(to.id) });
    // Under what is due it may be out of sight: said, with a way to it.
    setTimeout(() => {
      const row = document.querySelector(`[data-row="${ids.at(-1)}"]`);
      const end = (window.visualViewport?.height ?? window.innerHeight) - 72;
      if (!row || row.getBoundingClientRect().top < end) return;
      near.tell(what, {
        label: "Show",
        run() {
          row.scrollIntoView({ block: "center" });
          row.querySelector<HTMLElement>("[data-row-focus]")?.focus({ preventScroll: true });
        },
      });
    }, 100);
  }

  // In a group of two, the other one: a task swiped right can go to them.
  const other = group.members.length === 2 ? group.members.find((m) => m.id !== userId) : undefined;
  // The same ones all along, or every row would be drawn again after each change.
  const latest = useRef({ actions, openPanel, theirs });
  useEffect(() => {
    latest.current = { actions, openPanel, theirs };
  }, [actions, openPanel, theirs]);
  const act: RowActions = useMemo(
    () => ({
      toggle(task, isComplete) {
        const { actions, theirs } = latest.current;
        // Not by tickedBy: one's own tick of a moment ago has it too.
        if (theirs.has(task.id) && !isComplete) actions.untickTheirs(task);
        else if (task.isComplete) actions.updateTask(task.id, { isComplete });
        else if (isComplete) actions.tickTask(task.id);
        else actions.untickTask(task.id);
      },
      open: (task) => latest.current.openPanel(`task:${task.id}`),
      remove: (task) => latest.current.actions.deleteTask(task),
      tomorrow: (task) => latest.current.actions.moveToTomorrow(task),
      give: (task, to) => latest.current.actions.give(task, to),
    }),
    [],
  );
  const row = (task: Task, index?: number): RowProps => {
    const by = theirs.get(task.id)?.tickedBy;
    return {
      task,
      group,
      today,
      ticking: ticking.has(task.id),
      leaving: leaving.has(task.id) || (!!by && theirsLeaving),
      by: by ? group.members.find((member) => member.id === by) : undefined,
      index: settled ? undefined : index,
      other,
      // A card has no room for it: at the foot of the page.
      undo: near.pending?.id === task.id && view === "list" ? near : undefined,
      act,
    };
  };

  const panel = panels.at(-1);
  // The task whose page is open, as it is now; deleted by someone else meanwhile, as it was.
  const openId = panel?.startsWith("task:") ? panel.slice(5) : null;
  const found = openId ? all?.flatMap((l) => l.tasks).find((task) => task.id === openId) : undefined;
  const [lastOpen, setLastOpen] = useState<Task | null>(null);
  if (found && found !== lastOpen) setLastOpen(found);
  const opened = found ?? (openId && lastOpen?.id === openId ? lastOpen : undefined);
  const isDone = opened && (opened.isComplete || isTicked(opened));
  const first = found && all?.find((l) => l.id === found.listId)?.tasks.find((task) => !task.isComplete);
  function addAgain({ title, listId, dueDate, ...form }: TaskForm) {
    const to = lists?.find((l) => l.id === listId) ?? lists?.[0];
    // The items keep their words and ticks, under ids of their own.
    const checklist = opened?.checklist?.map((item) => ({ ...item, id: newId() }));
    if (to) actions.addTask(to.id, title, { ...form, dueDate: dueDate || null, checklist });
    closePanel();
  }
  function moveTo(id: string, listId: string) {
    actions.moveTaskTo(id, listId, null, view === "list" && listId !== list?.id ? () => show(listId) : undefined);
  }

  const viewSwitch = roomy && (
    <Segments compact label="Tasks view" layoutId="tasks-view" options={views} value={view} onChange={storeView} />
  );
  const editLists = (
    <IconButton label="Edit lists" onClick={() => openPanel("lists")}>
      <PencilIcon />
    </IconButton>
  );
  const picker = lists && lists.length > 0 && view === "list" && (
    <ListPicker
      lists={lists}
      selected={showsAll ? allLists : (list?.id ?? null)}
      side={wide}
      dueIn={(of) =>
        dueTasks(
          of.filter((task) => !isTicked(task)),
          userId,
          today,
        )
      }
      onSelect={select}
      onNew={() => {
        holdKeyboard();
        openPanel("lists:new");
      }}
      onEdit={() => openPanel("lists")}
    />
  );
  // Where a new one goes, with all the lists showing: the first.
  const into = list ?? lists?.[0];
  const field = into && (
    <div className={styles.adding} data-add-task="">
      <AddTaskForm
        key={into.id}
        label="Write a task"
        placeholder={showsAll ? `Write a task in ${into.name}` : undefined}
        listId={into.id}
        lists={lists!}
        group={group}
        userId={userId}
        onAdd={add}
      />
    </div>
  );

  /** The day planned: said with its Undo, and the strip says how it goes from here. */
  function plan(day: string, picked: Task[], later: Task[]) {
    const when = day === today ? "Today" : "Tomorrow";
    actions.planDay(picked.length ? `${when} has ${tasksText(picked.length)}` : `${when} is clear`, day, picked, later);
    dayPlanned(day);
    closePanel();
    requestAnimationFrame(() => sparkle(document.querySelector("[data-day] > :first-child")));
  }

  // The bar: the lists to pick from, with Edit lists after them (a column beside the tasks
  // on a wide screen), or the board's filters; then the tasks of the list picked, or the board.
  return (
    <section className={styles.tasks} aria-label="Shared tasks" data-view={view}>
      {/* The Tasks tab shows which view this is, as in the other views. */}
      <h1 className={ui.srOnly}>Tasks</h1>
      {lists && <OfflineLine asOf={tasks.asOf} />}
      {error && (
        <Alert className={styles.alert} onDismiss={tasks.dismissError}>
          {error}{" "}
          {tasks.refused && (
            <button type="button" className={styles.inAlert} onClick={() => openPanel(`task:${tasks.refused}`)}>
              Open it
            </button>
          )}
        </Alert>
      )}
      {loadError && lists && (
        <Alert className={styles.alert} onRetry={tasks.reload}>
          The latest tasks couldn’t be loaded.
        </Alert>
      )}
      {!lists &&
        (loadError ? (
          <FailedState message="Your tasks couldn’t be loaded." onRetry={tasks.reload} />
        ) : tasks.offline ? (
          <OfflineState what="This page loads" />
        ) : (
          <LoadingTasks board={view === "board"} />
        ))}
      {lists && lists.length > 0 && (
        <DayStrip
          ticking={ticking.size}
          due={
            dueTasks(
              everyTask.filter((task) => !isTicked(task)),
              userId,
              today,
            ).count
          }
        />
      )}
      {lists?.length === 0 && <FirstList onCreate={(name) => select(actions.createList(name))} />}
      {lists && lists.length > 0 && view === "board" && (
        <>
          <PlannerBar
            end={
              <>
                {editLists}
                {viewSwitch}
              </>
            }
          >
            <TaskFilterBar
              filters={filters}
              group={group}
              toDo={shown.length}
              overdue={shown.filter((task) => task.dueDate && task.dueDate < today).length}
              onChange={setFilters}
            />
          </PlannerBar>
          <div data-add-task="">
            <TaskBoard
              lists={lists}
              filter={filter}
              ticking={ticking}
              row={row}
              group={group}
              userId={userId}
              onAdd={add}
              onMove={actions.moveTask}
              onMoveTo={actions.moveTaskTo}
              onClear={actions.clearTasks}
              onNewList={() => openPanel("lists:new")}
            />
          </div>
        </>
      )}
      {lists && lists.length > 0 && view === "list" && (
        <div className={styles.layout}>
          {wide ? (
            picker
          ) : (
            <PlannerBar
              end={
                <>
                  {editLists}
                  {viewSwitch}
                </>
              }
            >
              {picker}
            </PlannerBar>
          )}
          {showsAll && (
            <AllLists
              lists={lists}
              today={today}
              userId={userId}
              shared={group.members.length > 1}
              row={row}
              add={field}
              end={wide && viewSwitch}
              onToToday={actions.moveToToday}
            />
          )}
          {list && (
            <section aria-labelledby="task-list-name">
              <SectionHeading
                id="task-list-name"
                count={toDo.length ? `${toDo.length} to do` : undefined}
                note={overdue > 0 && `${overdue} overdue`}
                end={wide && viewSwitch}
              >
                {list.name}
              </SectionHeading>
              {field}
              {/* What is due first, on screen only: its place in the list stays. */}
              {due.length > 0 && (
                <section className={styles.group} aria-label="Due">
                  <SectionHeading level={3}>Due</SectionHeading>
                  <ul className={items.items} aria-label="Due">
                    {due.map((task, index) => (
                      <TaskRow key={task.id} {...row(task, index)} />
                    ))}
                  </ul>
                </section>
              )}
              {rest.length > 0 && (
                <div className={styles.group}>
                  {due.length > 0 && <SectionHeading level={3}>Everything else</SectionHeading>}
                  <SortableList
                    id="task-order"
                    sensors={sensors}
                    items={order}
                    onMove={(id, beforeId) => actions.moveTask(list.id, id, beforeId)}
                  >
                    <ul className={items.items} aria-label="To do">
                      {rest.map((task, index) => (
                        <SortableTask key={task.id} {...row(task, due.length + index)} />
                      ))}
                    </ul>
                  </SortableList>
                </div>
              )}
              {!due.length && !rest.length && (
                <div className={styles.group}>
                  <EmptyNote icon={<TasksIcon />}>
                    {done.length ? "All done." : "Nothing to do yet. Write the first task above."}
                  </EmptyNote>
                </div>
              )}
              {done.length > 0 && (
                <DoneTasks
                  label="Done"
                  tasks={done}
                  row={row}
                  open={doneOpen}
                  onOpen={setDoneOpen}
                  onClear={() => actions.clearTasks(done)}
                />
              )}
            </section>
          )}
        </div>
      )}
      {/* Not over the Undo at the end of a row near the bottom, or of a second message. */}
      {lists && lists.length > 0 && !undoInRow && !(undo.pending && near.pending) && (
        <AddButton label="New task" undo={undo.pending ? undo : near} onClick={() => addField()?.focus()} />
      )}
      {/* A list just deleted says so in Edit lists while that is open, and here once it closes. A tick's goes over a delete's. */}
      <UndoToast undo={panel === "lists" ? { ...undo, pending: null } : undo} />
      <div className={undo.pending ? styles.above : undefined}>
        <UndoToast undo={near} />
      </div>
      {lists && opened && (
        <TaskDialog
          key={opened.id}
          task={opened}
          gone={!found}
          ticked={!!isDone}
          lists={lists}
          group={group}
          userId={userId}
          today={today}
          onClose={closePanel}
          onSave={(fields, was, draft) => actions.saveTask(opened.id, fields, was, draft)}
          onLate={(why) =>
            near.tell(`${why} What you typed is kept.`, {
              label: "Open",
              run: () => openPanel(`task:${opened.id}`),
            })
          }
          onChecklist={(checklistChange) => actions.updateTask(opened.id, { checklistChange })}
          onMove={(listId) => moveTo(opened.id, listId)}
          onToTop={
            found && !isDone && first?.id !== found.id
              ? () => {
                  actions.moveTaskTo(found.id, found.listId, first?.id ?? null);
                  closePanel();
                }
              : undefined
          }
          onToggle={(isComplete) => act.toggle(opened, isComplete)}
          onAddAgain={addAgain}
          onDelete={() => {
            actions.deleteTask(opened);
            closePanel();
          }}
        />
      )}
      {lists && openId && !opened && tasks.fresh && (
        <NoTask id={openId} userId={userId} onAddAgain={addAgain} onClose={closePanel} />
      )}
      {lists && panel === "lists" && (
        <ListsDialog
          lists={lists}
          undo={undo}
          error={error}
          onDismiss={tasks.dismissError}
          onClose={closePanel}
          onNew={() => {
            holdKeyboard();
            openPanel("lists:new");
          }}
          onRename={actions.renameList}
          onDelete={actions.deleteList}
          onMove={actions.moveList}
        />
      )}
      {panel === "streak" && <StreakSheet onClose={closePanel} />}
      {lists && into && panel === "plan" && (
        <PlanSheet
          lists={lists}
          userId={userId}
          today={today}
          onAdd={(title, dueDate) => actions.addTask(into.id, title, { dueDate })}
          onPlan={plan}
          onClose={closePanel}
        />
      )}
      {lists && panel === "lists:new" && (
        <NewListDialog
          userId={userId}
          onClose={closePanel}
          onCreate={(name) => {
            select(actions.createList(name));
            closePanel();
          }}
        />
      )}
    </section>
  );
}

/**
 * The lists to pick one of, All lists first: chips in a row that scrolls sideways, or
 * (`side`) rows in a column beside the tasks. Each with how many are due in it, as the
 * Tasks tab and home's icon count them.
 */
function ListPicker({
  lists,
  selected,
  side,
  dueIn,
  onSelect,
  onNew,
  onEdit,
}: {
  lists: readonly TaskList[];
  selected: string | null;
  side: boolean;
  dueIn: (tasks: readonly Task[]) => ReturnType<typeof dueTasks>;
  onSelect: (id: string) => void;
  onNew: () => void;
  onEdit: () => void;
}) {
  const choices = [
    { id: allLists, name: "All lists", tasks: lists.flatMap((list) => list.tasks) },
    ...lists.map(({ id, name, tasks }) => ({ id, name, tasks })),
  ];
  return (
    <ScrollRow label="Task lists" follow={selected} className={side ? styles.side : undefined}>
      {choices.map(({ id, name, tasks }) => {
        const due = dueIn(tasks);
        return (
          <button
            key={id}
            id={`task-list-${id}`}
            type="button"
            className={styles.pick}
            aria-pressed={id === selected}
            onClick={() => onSelect(id)}
          >
            <span className={styles.pickName}>{name}</span>{" "}
            {due.count > 0 && (
              <span className={styles.pickDue} data-overdue={due.overdue || undefined}>
                {due.count}
                <span className={ui.srOnly}> {due.overdue ? "due or overdue" : "due"}</span>
              </span>
            )}
          </button>
        );
      })}
      <button type="button" className={`${styles.pick} ${styles.quiet}`} onClick={onNew}>
        <PlusIcon />
        <span className={styles.pickName}>New list</span>
      </button>
      {side && (
        <button type="button" className={`${styles.pick} ${styles.quiet}`} onClick={onEdit}>
          <PencilIcon />
          <span className={styles.pickName}>Edit lists</span>
        </button>
      )}
    </ScrollRow>
  );
}

/** What is loading, in the shape and the place of what comes. */
function LoadingTasks({ board }: { board: boolean }) {
  return (
    <Loading label="Loading tasks…" className={styles.loading}>
      <div className={styles.loadingChips}>
        {["6rem", "5rem", "7rem", "6rem"].map((width, i) => (
          <Skeleton key={i} round width={width} height="var(--control-height)" />
        ))}
      </div>
      {board ? (
        <div className={styles.loadingBoard}>
          {["18rem", "14rem", "22rem", "12rem"].map((height, i) => (
            <Skeleton key={i} height={height} radius="var(--card-radius)" />
          ))}
        </div>
      ) : (
        <div className={styles.loadingList}>
          <Skeleton width="9rem" height="1.5rem" />
          <Skeleton height="3.25rem" radius="var(--radius-xl)" />
          <div className={styles.loadingRows}>
            <SkeletonRows rows={7} />
          </div>
        </div>
      )}
    </Loading>
  );
}
