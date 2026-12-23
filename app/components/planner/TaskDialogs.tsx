"use client";
import { useEffect, useId, useState, type FormEvent } from "react";
import { Dialog } from "@/components/common/Dialog";
import { ChevronDownIcon, CloseIcon, GripIcon, TrashIcon } from "@/components/common/icons";
import { Alert, Button } from "@/components/common/ui";
import { useTabToUndo, type useUndo } from "@/components/common/Undo";
import ui from "@/components/common/ui.module.css";
import type { Group } from "@/lib/group-types";
import { repeats, type Task, type TaskFields, type TaskList } from "@/lib/task-types";
import { datePlus, localParts } from "@/lib/calendar";
import { dropDraft, keepDraft, overNow, readDraft } from "@/lib/form-draft";
import { DateField } from "./DateField";
import { MemberPicker } from "./MemberPicker";
import { RepeatField, type RepeatValue } from "./RepeatField";
import { SortableList, useSortableItem } from "./Sortable";
import { shortDate } from "./TaskItem";
import { TaskLinks } from "./TaskLinks";
import type { DeletedList } from "./useTasks";
import styles from "./Tasks.module.css";

// A modal dialog with a title and a close button, the whole screen on phones.
function Sheet({
  title,
  onClose,
  keepTyped,
  children,
}: {
  title: string;
  onClose: () => void;
  /** A tap outside doesn't close it once something was typed (Dialog). */
  keepTyped?: boolean;
  children: React.ReactNode;
}) {
  const heading = useId();
  return (
    <Dialog className={styles.dialog} aria-labelledby={heading} onClose={onClose} keepTyped={keepTyped}>
      <div className={styles.dialogBody}>
        <div className={styles.dialogHeader}>
          <h2 id={heading}>{title}</h2>
          <button type="button" className={styles.close} aria-label="Close" onClick={onClose}>
            <CloseIcon />
          </button>
        </div>
        {children}
      </div>
    </Dialog>
  );
}

/** The same people, in any order. */
const sameIds = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((id) => b.includes(id));

/** The due dates a tap away in a task's popup: today, tomorrow and a week from today. */
const quickDates = [
  { label: "Today", days: 0 },
  { label: "Tomorrow", days: 1 },
  { label: "Next week", days: 7 },
] as const;

/** The form's fields. */
type TaskForm = Pick<Task, "title" | "notes" | "assigneeIds" | "listId"> &
  RepeatValue & {
    /** "" for none. */
    dueDate: string;
  };
const formOf = (task: Task): TaskForm => ({
  title: task.title,
  notes: task.notes,
  assigneeIds: task.assigneeIds,
  listId: task.listId,
  dueDate: task.dueDate ?? "",
  repeat: task.repeat,
  repeatRule: task.repeatRule ?? null,
});
const sameRule = (a: RepeatValue, b: RepeatValue) =>
  a.repeat === b.repeat && JSON.stringify(a.repeatRule) === JSON.stringify(b.repeatRule);
/** Whether a draft kept in the browser is this form's (lib/form-draft.ts). */
function isForm(value: unknown): value is TaskForm {
  const form = value as TaskForm | null;
  return (
    !!form &&
    [form.title, form.notes, form.listId, form.dueDate].every((text) => typeof text === "string") &&
    Array.isArray(form.assigneeIds) &&
    (form.repeat === null || repeats.includes(form.repeat)) &&
    (form.repeatRule === null || Array.isArray(form.repeatRule?.weekdays))
  );
}

/**
 * A task's popup: its title, who it's for, when it's due (typed, picked, or Today,
 * Tomorrow, Next week), how often it repeats, its notes and its list (another
 * one moves it there, to the end), then Save and Delete. Closed without saving,
 * what was typed is there when it opens again, on this device.
 */
export function TaskDialog({
  task,
  list,
  lists,
  group,
  userId,
  onClose,
  onSave,
  onMove,
  onDelete,
}: {
  task: Task;
  list: TaskList;
  lists: readonly TaskList[];
  group: Group;
  userId: string;
  onClose: () => void;
  onSave: (fields: TaskFields) => void;
  /** Moves the task to the end of another list. */
  onMove: (listId: string) => void;
  onDelete: () => void;
}) {
  // The task as the form opened with it. While it's open, `task` follows what someone else changes: only
  // what differs from this was changed here, and only that is saved.
  const [opened] = useState(() => formOf(task));
  const [kept] = useState(() => {
    const draft = readDraft(userId, "task", task.id, isForm);
    return draft && overNow(draft, opened);
  });
  const [form, setForm] = useState(kept?.fields ?? opened);
  const [showsKept, setShowsKept] = useState(!!kept);
  const [error, setError] = useState("");
  const today = localParts(new Date()).date;
  const { dueDate } = form;
  function change(fields: Partial<TaskForm>) {
    const next = { ...form, ...fields };
    setForm(next);
    keepDraft(userId, "task", task.id, next, opened);
  }
  function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const title = form.title.trim();
    if (!title) {
      setError("Enter a title.");
      return;
    }
    // Not someone who left the group since it was typed.
    const assigneeIds = form.assigneeIds.filter((id) => group.members.some((member) => member.id === id));
    const fields: TaskFields = {
      ...(title !== opened.title && { title }),
      ...(form.notes !== opened.notes && { notes: form.notes }),
      ...(dueDate !== opened.dueDate && { dueDate: dueDate || null }),
      ...(!sameIds(assigneeIds, opened.assigneeIds) && { assigneeIds }),
      ...(!sameRule(form, opened) && { repeat: form.repeat, repeatRule: form.repeatRule }),
    };
    dropDraft(userId, "task", task.id);
    if (Object.keys(fields).length) onSave(fields);
    if (form.listId !== opened.listId && lists.some((l) => l.id === form.listId)) onMove(form.listId);
    onClose();
  }
  return (
    <Sheet title="Edit task" onClose={onClose} keepTyped>
      <form className={styles.form} onSubmit={save}>
        {lists.length < 2 && <p className={ui.muted}>In {list.name}</p>}
        {showsKept && (
          <p className={styles.kept} role="status">
            {kept?.changedSince
              ? "What you typed before and didn’t save. The task has changed since: check it before you save."
              : "What you typed before and didn’t save."}{" "}
            <button
              type="button"
              onClick={() => {
                dropDraft(userId, "task", task.id);
                setForm(opened);
                setShowsKept(false);
              }}
            >
              Discard it
            </button>
          </p>
        )}
        {error && <Alert>{error}</Alert>}
        <label>
          Title
          <input
            name="title"
            required
            maxLength={200}
            value={form.title}
            onChange={(e) => change({ title: e.target.value })}
            autoComplete="off"
          />
        </label>
        <div className={styles.fields}>
          <MemberPicker
            multiple
            legend="Who?"
            name="assignee"
            members={group.members}
            values={form.assigneeIds}
            onChangeMany={(assigneeIds) => change({ assigneeIds })}
          />
          <div className={styles.when}>
            <div className={styles.due}>
              {/* The field names itself: it has a button in it, which a <label> can't. */}
              <span aria-hidden="true">Due date</span>
              <span className={styles.inputRow}>
                <DateField
                  label="Due date"
                  value={dueDate}
                  onChange={(dueDate) => change({ dueDate })}
                  required={false}
                />
                {dueDate && (
                  <button type="button" onClick={() => change({ dueDate: "" })}>
                    Clear
                  </button>
                )}
              </span>
            </div>
            <div className={styles.quickDates} role="group" aria-label="Due">
              {quickDates.map(({ label, days }) => {
                const value = datePlus(today, days);
                return (
                  <button
                    key={label}
                    type="button"
                    aria-pressed={dueDate === value}
                    onClick={() => change({ dueDate: value })}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
            {/* Ticked off, a repeating task comes back with its next due date (lib/task-types.ts, nextDue). */}
            <RepeatField value={form} onChange={({ repeat, repeatRule }) => change({ repeat, repeatRule })} />
            {form.repeat && dueDate && dueDate !== opened.dueDate && (
              <p className={ui.muted}>The next ones follow from this date.</p>
            )}
            {form.repeat && task.movedFrom && dueDate === opened.dueDate && (
              <p className={ui.muted}>
                Moved from {shortDate(task.movedFrom, today)}, only this time: the next ones keep their day.
              </p>
            )}
          </div>
        </div>
        <label>
          Notes
          <textarea
            name="notes"
            rows={4}
            maxLength={10000}
            value={form.notes}
            onChange={(e) => change({ notes: e.target.value })}
          />
        </label>
        <TaskLinks title={form.title} notes={form.notes} />
        {lists.length > 1 && (
          <label>
            List
            <span className={styles.select}>
              <select
                name="list"
                value={lists.some((l) => l.id === form.listId) ? form.listId : list.id}
                onChange={(e) => change({ listId: e.target.value })}
              >
                {lists.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
              </select>
              <ChevronDownIcon />
            </span>
          </label>
        )}
        {/* No Cancel: the × at the top closes it without saving. Delete offers Undo. */}
        <div className={ui.actions}>
          <Button variant="primary" type="submit">
            Save
          </Button>
          <Button
            variant="remove"
            onClick={() => {
              dropDraft(userId, "task", task.id);
              onDelete();
            }}
          >
            Delete
          </Button>
        </div>
      </form>
    </Sheet>
  );
}

function ListRow({
  list,
  onRename,
  onDelete,
}: {
  list: TaskList;
  onRename: (name: string) => void;
  onDelete: () => void;
}) {
  const { ref, style, isDragging, handle } = useSortableItem(list.id);
  const [name, setName] = useState(list.name);
  // Follow the saved name when it changes elsewhere (a rollback, another member).
  const [saved, setSaved] = useState(list.name);
  if (saved !== list.name) {
    setSaved(list.name);
    setName(list.name);
  }
  function rename() {
    const trimmed = name.trim();
    if (!trimmed) setName(list.name);
    else if (trimmed !== list.name) onRename(trimmed);
  }
  return (
    <li ref={ref} style={style} className={`${styles.listRow} ${isDragging ? styles.dragging : ""}`}>
      <button type="button" className={styles.handle} aria-label={`Reorder ${list.name}`} {...handle}>
        <GripIcon />
      </button>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          rename();
        }}
      >
        <input
          aria-label={`Name of list ${list.name}`}
          value={name}
          required
          maxLength={80}
          autoComplete="off"
          onChange={(e) => setName(e.target.value)}
          onBlur={rename}
        />
      </form>
      <button type="button" className={styles.iconButton} aria-label={`Delete ${list.name}`} onClick={onDelete}>
        <TrashIcon />
      </button>
    </li>
  );
}

/**
 * A list deleted in Edit lists: where it was, its row says so, with Undo, which
 * goes on over the page if the dialog closes first (Tasks, UndoToast).
 */
function DeletedRow({ undo }: { undo: ReturnType<typeof useUndo> }) {
  const button = useTabToUndo(true);
  // Closed with the pointer or focus on it, nothing would tell that they left.
  const { resume } = undo;
  useEffect(() => resume, [resume]);
  return (
    <li className={`${styles.listRow} ${styles.deletedRow}`} role="status" {...undo.hold}>
      <span>{undo.pending?.label}</span>
      <Button ref={button} aria-keyshortcuts="Control+Z Meta+Z" onClick={undo.undo}>
        Undo
      </Button>
    </li>
  );
}

export function ListsDialog({
  lists,
  undo,
  focusNew,
  onClose,
  onCreate,
  onRename,
  onDelete,
  onMove,
}: {
  lists: TaskList[];
  /** Tasks' own, for the list deleted here. */
  undo: ReturnType<typeof useUndo>;
  focusNew: boolean;
  onClose: () => void;
  onCreate: (name: string) => void;
  onRename: (id: string, name: string) => void;
  onDelete: (id: string) => void;
  onMove: (id: string, beforeId: string | null) => void;
}) {
  const [region, setRegion] = useState<HTMLDivElement | null>(null);
  const deleted = (undo.pending as DeletedList | null)?.deletedList;
  // At the end, too, when the list it was before has gone meanwhile.
  const deletedAt = deleted ? lists.findIndex((l) => l.id === deleted.beforeId) : -1;
  const deletedRow = deleted && <DeletedRow key={deleted.id} undo={undo} />;
  function create(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const input = e.currentTarget.elements.namedItem("name") as HTMLInputElement;
    const name = input.value.trim();
    if (!name) return;
    onCreate(name);
    input.value = "";
  }
  return (
    <Sheet title="Lists" onClose={onClose}>
      <div ref={setRegion} className={styles.form}>
        {lists.length > 0 || deleted ? (
          <SortableList
            id="task-list-order"
            items={lists.map((l) => ({ id: l.id, label: l.name }))}
            onMove={onMove}
            container={region}
          >
            <ul className={styles.listRows} aria-label="Your lists">
              {lists.flatMap((list, index) => [
                index === deletedAt && deletedRow,
                <ListRow
                  key={list.id}
                  list={list}
                  onRename={(name) => onRename(list.id, name)}
                  onDelete={() => onDelete(list.id)}
                />,
              ])}
              {deletedAt < 0 && deletedRow}
            </ul>
          </SortableList>
        ) : (
          <p className={ui.muted}>No lists yet.</p>
        )}
        <form className={styles.addList} onSubmit={create}>
          <label>
            New list
            <input
              name="name"
              required
              maxLength={80}
              placeholder="e.g. Groceries"
              autoComplete="off"
              data-autofocus={focusNew ? "" : undefined}
            />
          </label>
          <button type="submit">Add list</button>
        </form>
        <div className={ui.actions}>
          <Button variant="primary" onClick={onClose}>
            Done
          </Button>
        </div>
      </div>
    </Sheet>
  );
}
