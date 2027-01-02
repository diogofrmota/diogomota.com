"use client";
import {
  closestCorners,
  DndContext,
  DragOverlay,
  useDroppable,
  type Announcements,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
  type UniqueIdentifier,
} from "@dnd-kit/core";
import { arrayMove, SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { useMemo, useRef, useState, type ComponentProps } from "react";
import { PlusIcon } from "@/components/common/icons";
import { useMedia } from "@/hooks/useMedia";
import { motion } from "@/lib/motion";
import { memberName } from "@/lib/names";
import type { Group } from "@/lib/group-types";
import { newestDone, type Task, type TaskFilters, type TaskList } from "@/lib/task-types";
import { AddTaskForm, type NewTask } from "./AddTaskForm";
import { DoneTasks } from "./DoneTasks";
import { SectionHeading } from "./parts/layout";
import { Select } from "./RepeatField";
import { useRowSensors } from "./Sortable";
import { SortableTask, TaskRow, type RowProps } from "./TaskItem";
import items from "./TaskItem.module.css";
import styles from "./TaskBoard.module.css";

// --- Filters -----------------------------------------------------------------

/** The board's filters, and how many tasks they leave to do: "22 to do · 2 overdue". */
export function TaskFilterBar({
  filters,
  group,
  toDo,
  overdue,
  onChange,
}: {
  filters: TaskFilters;
  group: Group;
  toDo: number;
  overdue: number;
  onChange: (filters: TaskFilters) => void;
}) {
  return (
    <div className={styles.filters}>
      <input
        type="search"
        className={styles.search}
        aria-label="Search all lists"
        placeholder="Search"
        autoComplete="off"
        value={filters.search}
        onChange={(e) => onChange({ ...filters, search: e.target.value })}
      />
      <Select
        className={styles.filter}
        aria-label="Who it's for"
        value={filters.who}
        onChange={(e) => onChange({ ...filters, who: e.target.value })}
      >
        <option value="">Anyone</option>
        {group.members.map((member) => (
          <option key={member.id} value={member.id}>
            {memberName(member)}
          </option>
        ))}
        <option value="nobody">Nobody</option>
      </Select>
      <Select
        aria-label="When it's due"
        value={filters.when}
        onChange={(e) => onChange({ ...filters, when: e.target.value as TaskFilters["when"] })}
      >
        <option value="">Any date</option>
        <option value="overdue">Overdue</option>
        <option value="today">Due today</option>
        <option value="week">Due this week</option>
        <option value="none">No date</option>
      </Select>
      <p className={styles.summary}>
        {toDo} to do
        {overdue > 0 && <span className={styles.overdue}> · {overdue} overdue</span>}
      </p>
    </div>
  );
}

// --- The board -----------------------------------------------------------------

const columnPrefix = "column:";
const settling = { duration: motion.move, easing: motion.easeInOut };
const instructions =
  "To move a task, press Space or Enter, then the arrow keys: up and down within its list, left and right to another list. Press Space or Enter again to drop it, or Escape to cancel.";

/** Each list's open tasks (ids, in order): as the board shows them, with the one held where it is now. */
type Columns = Record<string, string[]>;

function columnOf(id: string, columns: Columns) {
  if (id.startsWith(columnPrefix)) return id.slice(columnPrefix.length);
  return Object.keys(columns).find((listId) => columns[listId].includes(id)) ?? null;
}

/**
 * Every list as a column, side by side, its open tasks as cards and Done folded
 * away under them, then New list. A card is dragged by a mouse from anywhere on it, by a
 * finger that holds it, or by its handle with the keyboard, within its list or to a
 * place in another; while a filter is on, a place among some of the tasks would mean
 * little, so they don't move.
 */
export function TaskBoard({
  lists,
  filter,
  ticking,
  row,
  group,
  userId,
  onAdd,
  onMore,
  onMove,
  onMoveTo,
  onClear,
  onNewList,
}: {
  lists: TaskList[];
  filter: ((task: Task) => boolean) | null;
  ticking: ReadonlySet<string>;
  row: (task: Task, index?: number) => RowProps;
  group: Group;
  userId: string;
  onAdd: (tasks: NewTask[]) => void;
  onMore: (task: NewTask, added: (task: NewTask) => void) => void;
  onMove: (listId: string, id: string, beforeId: string | null) => void;
  onMoveTo: (id: string, listId: string, beforeId: string | null) => void;
  /** Clear done: these tasks, the ones a column shows under Done. */
  onClear: (tasks: Task[]) => void;
  onNewList: () => void;
}) {
  const sensors = useRowSensors();
  const still = useMedia("(prefers-reduced-motion: reduce)");
  const shows = (task: Task) => !filter || filter(task);
  const settled: Columns = Object.fromEntries(
    lists.map((list) => [list.id, list.tasks.filter((t) => !t.isComplete && shows(t)).map((t) => t.id)]),
  );
  // While a card is held: the columns with it where it is now, and the task that followed it where it was.
  const [drag, setDrag] = useState<{ id: string; from: string; wasBefore: string | null; columns: Columns } | null>(
    null,
  );
  const columns = drag?.columns ?? settled;
  // The same, for the announcements, which are made before the board shows a move.
  const latest = useRef(settled);
  const moved = useRef(false);
  // Into another list (over), it is where it was put there, not where the card it is over is;
  // dropped (end), where it ends up.
  const crossed = useRef(false);
  const dropped = useRef<string | null>(null);
  const tasks = new Map(lists.flatMap((list) => list.tasks.map((task) => [task.id, task])));

  const held = drag && tasks.get(drag.id);

  const label = (id: UniqueIdentifier) => tasks.get(String(id))?.title ?? "Task";
  function place(id: UniqueIdentifier) {
    const listId = columnOf(String(id), latest.current);
    const name = lists.find((list) => list.id === listId)?.name ?? "the list";
    if (!listId || String(id).startsWith(columnPrefix)) return `the end of ${name}`;
    const ids = latest.current[listId];
    return `position ${ids.indexOf(String(id)) + 1} of ${ids.length} in ${name}`;
  }
  const announcements: Announcements = {
    onDragStart: ({ active }) => `Picked up ${label(active.id)}, ${place(active.id)}.`,
    onDragOver: ({ active, over }) => {
      if (!over || (over.id === active.id && !moved.current)) return undefined;
      moved.current = true;
      const where = place(crossed.current ? active.id : over.id);
      crossed.current = false;
      return `${label(active.id)} moved to ${where}.`;
    },
    onDragEnd: ({ active, over }) =>
      over ? `${label(active.id)} dropped at ${dropped.current ?? place(over.id)}.` : `${label(active.id)} dropped.`,
    onDragCancel: ({ active }) => `Moving ${label(active.id)} was cancelled.`,
  };

  function start({ active }: DragStartEvent) {
    const id = String(active.id);
    const from = columnOf(id, settled);
    if (!from) return;
    latest.current = settled;
    moved.current = false;
    dropped.current = null;
    const ids = settled[from];
    setDrag({ id, from, wasBefore: ids[ids.indexOf(id) + 1] ?? null, columns: settled });
  }
  // Over another list: the card goes into it, before the card it is over (after,
  // past that one's middle), or at the end of the list, so the others there make room.
  function over({ active, over }: DragOverEvent) {
    if (!over) return;
    const id = String(active.id);
    const overId = String(over.id);
    const current = latest.current;
    const from = columnOf(id, current);
    const to = columnOf(overId, current);
    if (!from || !to || from === to) return;
    const target = current[to].filter((other) => other !== id);
    let index = target.indexOf(overId);
    if (index < 0) index = target.length;
    else {
      const held = active.rect.current.translated;
      if (held && held.top > over.rect.top + over.rect.height / 2) index += 1;
    }
    const next = {
      ...current,
      [from]: current[from].filter((other) => other !== id),
      [to]: [...target.slice(0, index), id, ...target.slice(index)],
    };
    latest.current = next;
    crossed.current = true;
    setDrag((drag) => drag && { ...drag, columns: next });
  }
  function end({ active, over }: DragEndEvent) {
    const held = drag;
    setDrag(null);
    if (!held || !over) return;
    const id = String(active.id);
    const overId = String(over.id);
    const to = columnOf(id, latest.current);
    if (!to) return;
    let ids = latest.current[to];
    if (overId !== id && ids.includes(overId)) ids = arrayMove(ids, ids.indexOf(id), ids.indexOf(overId));
    const beforeId = ids[ids.indexOf(id) + 1] ?? null;
    const name = lists.find((list) => list.id === to)?.name ?? "the list";
    dropped.current = `position ${ids.indexOf(id) + 1} of ${ids.length} in ${name}`;
    if (to !== held.from) onMoveTo(id, to, beforeId);
    else if (beforeId !== held.wasBefore) onMove(to, id, beforeId);
  }

  return (
    <DndContext
      id="task-board"
      sensors={sensors}
      collisionDetection={closestCorners}
      onDragStart={start}
      onDragOver={over}
      onDragEnd={end}
      onDragCancel={() => setDrag(null)}
      accessibility={{ announcements, screenReaderInstructions: { draggable: instructions } }}
    >
      <div className={styles.board}>
        {lists.map((list) => (
          <Column
            key={list.id}
            list={list}
            open={(columns[list.id] ?? []).flatMap((id) => tasks.get(id) ?? [])}
            done={newestDone(list.tasks).filter(shows)}
            filtering={!!filter}
            ticking={ticking}
            row={row}
            onClear={onClear}
            add={{ lists, group, userId, onAdd, onMore }}
          />
        ))}
        <button type="button" className={styles.newColumn} aria-label="New list" title="New list" onClick={onNewList}>
          <PlusIcon />
        </button>
      </div>
      {/* The card held, over the columns: in one, it would be cut off at its edge. */}
      <DragOverlay dropAnimation={still ? null : settling}>
        {held && (
          <ul className={`${items.items} ${styles.cards} ${styles.held}`} inert>
            <TaskRow {...row(held)} />
          </ul>
        )}
      </DragOverlay>
    </DndContext>
  );
}

function Column({
  list,
  open,
  done,
  filtering,
  ticking,
  row,
  onClear,
  add,
}: {
  list: TaskList;
  open: Task[];
  done: Task[];
  filtering: boolean;
  ticking: ReadonlySet<string>;
  row: (task: Task, index?: number) => RowProps;
  onClear: (tasks: Task[]) => void;
  add: Pick<ComponentProps<typeof AddTaskForm>, "lists" | "group" | "userId" | "onAdd" | "onMore">;
}) {
  // The whole column's tasks take a card dropped on them, an empty one's too.
  const { setNodeRef } = useDroppable({ id: columnPrefix + list.id, disabled: filtering });
  const [doneOpen, setDoneOpen] = useState(false);
  const heading = `column-${list.id}`;
  // The same array while they are the same: a new one draws every card again.
  const key = open.map((task) => task.id).join(" ");
  const ids = useMemo(() => key.split(" ").filter(Boolean), [key]);
  const toDo = open.filter((t) => !ticking.has(t.id)).length;
  return (
    <section className={styles.column} aria-labelledby={heading}>
      <SectionHeading id={heading} count={toDo}>
        {list.name}
      </SectionHeading>
      <div ref={setNodeRef} className={styles.columnBody}>
        {open.length > 0 ? (
          <SortableContext id={list.id} items={ids} strategy={verticalListSortingStrategy}>
            <ul className={`${items.items} ${styles.cards}`} aria-label={`To do in ${list.name}`}>
              {open.map((task, index) =>
                filtering ? (
                  <TaskRow key={task.id} {...row(task, index)} />
                ) : (
                  <SortableTask key={task.id} {...row(task, index)} anywhere />
                ),
              )}
            </ul>
          </SortableContext>
        ) : (
          <p className={styles.columnEmpty}>
            {filtering ? "None match" : done.length ? "All done" : "Nothing to do yet"}
          </p>
        )}
        {done.length > 0 && (
          <DoneTasks
            label={`Done in ${list.name}`}
            tasks={done}
            row={row}
            open={doneOpen}
            onOpen={setDoneOpen}
            onClear={() => onClear(done)}
          />
        )}
      </div>
      <AddTaskForm label={`Write a task in ${list.name}`} placeholder="Add a task" listId={list.id} {...add} />
    </section>
  );
}
