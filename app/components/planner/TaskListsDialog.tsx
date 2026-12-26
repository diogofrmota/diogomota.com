"use client";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { GripIcon, PlusIcon, TasksIcon, TrashIcon } from "@/components/common/icons";
import { useFormDraft, useOnce } from "@/components/common/form-guards";
import { FormFooter } from "@/components/common/parts";
import { Sheet } from "@/components/common/Sheet";
import { EmptyNote, Welcome } from "@/components/common/States";
import { Alert, Button } from "@/components/common/ui";
import { useTabToUndo, type useUndo } from "@/components/common/Undo";
import type { TaskList } from "@/lib/task-types";
import { SortableList, useHandleSensors, useSortableItem } from "./Sortable";
import type { DeletedList } from "./useTasks";
import styles from "./TaskListsDialog.module.css";

const isName = (value: unknown): value is { name: string } =>
  typeof (value as { name?: unknown } | null)?.name === "string";

/** Names to tap for a first list. */
const ideas = ["Groceries", "Home", "Trip"];

/** No lists yet: what they are for, a few names to tap, or one's own. */
export function FirstList({ onCreate }: { onCreate: (name: string) => void }) {
  const once = useOnce();
  const create = (name: string) => name && once(() => onCreate(name));
  return (
    <Welcome
      icon={<TasksIcon />}
      heading="Start your first list"
      actions={
        <form
          className={styles.first}
          onSubmit={(e) => {
            e.preventDefault();
            create(String(new FormData(e.currentTarget).get("name")).trim());
          }}
        >
          <div className={styles.ideas} role="group" aria-label="Ideas">
            {ideas.map((name) => (
              <Button key={name} variant="soft" onClick={() => create(name)}>
                {name}
              </Button>
            ))}
          </div>
          <label className={styles.field}>
            Or a name of your own
            <input name="name" aria-label="List name" required maxLength={80} autoComplete="off" />
          </label>
          <Button variant="go" type="submit">
            Create list
          </Button>
        </form>
      }
    >
      Groceries, chores, a trip: you can both add and tick off tasks.
    </Welcome>
  );
}

/** A new list: only its name. Kept while it isn't added, as every form's. */
export function NewListDialog({
  userId,
  onClose,
  onCreate,
}: {
  userId: string;
  onClose: () => void;
  onCreate: (name: string) => void;
}) {
  const id = useId();
  const once = useOnce();
  const draft = useFormDraft(userId, "list", "new", { name: "" }, isName);
  const [name, setName] = useState(draft.start.name);
  useEffect(() => draft.keep({ name }), [draft, name]);
  return (
    <Sheet title="New list" onClose={onClose} keepTyped foot={<FormFooter form={id} save="Create list" />}>
      <form
        id={id}
        className={styles.new}
        onSubmit={(e) => {
          e.preventDefault();
          if (!name.trim()) return;
          once(() => {
            draft.drop();
            onCreate(name.trim());
          });
        }}
      >
        <label className={styles.field}>
          Name
          <input
            aria-label="List name"
            required
            maxLength={80}
            placeholder="e.g. Groceries"
            autoComplete="off"
            enterKeyHint="done"
            value={name}
            onChange={(e) => setName(e.target.value)}
            data-autofocus=""
          />
        </label>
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
  onRename: (name: string, was: string) => void;
  onDelete: () => void;
}) {
  const { ref, style, isDragging, handle } = useSortableItem(list.id);
  // What is being typed, and the name it is typed over: someone else's meanwhile doesn't take its place.
  const [typed, setTyped] = useState<{ name: string; was: string } | null>(null);
  const [clash, setClash] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  function rename(e?: FormEvent) {
    e?.preventDefault();
    if (!typed) return;
    const name = typed.name.trim();
    const isNew = !!name && name !== list.name;
    if (isNew && typed.was !== list.name) return setClash(true);
    if (isNew) onRename(name, list.name);
    setTyped(null);
    setClash(false);
  }
  const toDo = list.tasks.filter((task) => !task.isComplete).length;
  return (
    <li ref={ref} style={style} className={styles.row} data-row={list.id} data-dragging={isDragging || undefined}>
      <button type="button" className={styles.icon} aria-label={`Reorder ${list.name}`} {...handle}>
        <GripIcon />
      </button>
      <form onSubmit={rename}>
        <input
          ref={field}
          aria-label={`Name of list ${list.name}`}
          value={typed?.name ?? list.name}
          maxLength={80}
          autoComplete="off"
          enterKeyHint="done"
          onChange={(e) => setTyped({ name: e.target.value, was: typed?.was ?? list.name })}
          onBlur={() => rename()}
          onKeyDown={(e) => {
            // Only the name goes back; the dialog stays.
            if (e.key !== "Escape" || !typed) return;
            e.preventDefault();
            e.stopPropagation();
            setTyped(null);
            setClash(false);
          }}
        />
      </form>
      <span className={styles.count}>
        {toDo}
        <span className={styles.words}> to do</span>
      </span>
      <button type="button" className={styles.icon} aria-label={`Delete ${list.name}`} onClick={onDelete}>
        <TrashIcon />
      </button>
      {clash && typed && (
        <div className={styles.clash} role="alert">
          <p>It was renamed “{list.name}” meanwhile.</p>
          <Button
            onClick={() => {
              setTyped(null);
              setClash(false);
            }}
          >
            Use that
          </Button>
          <Button
            onClick={() => {
              onRename(typed.name.trim(), list.name);
              setTyped(null);
              setClash(false);
            }}
          >
            Keep mine
          </Button>
        </div>
      )}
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
    <li className={`${styles.row} ${styles.deleted}`} role="status" {...undo.hold}>
      <span>{undo.pending?.label}</span>
      <Button ref={button} variant="quiet" aria-keyshortcuts="Control+Z Meta+Z" onClick={undo.undo}>
        Undo
      </Button>
    </li>
  );
}

/** Edit lists: put them in order, rename them where they are, delete them. */
export function ListsDialog({
  lists,
  undo,
  error,
  onDismiss,
  onClose,
  onNew,
  onRename,
  onDelete,
  onMove,
}: {
  lists: TaskList[];
  /** Tasks' own, for the list deleted here. */
  undo: ReturnType<typeof useUndo>;
  /** Why the last change was undone, which the page behind can't say. */
  error: string;
  onDismiss: () => void;
  onClose: () => void;
  onNew: () => void;
  onRename: (id: string, name: string, was: string) => void;
  onDelete: (id: string) => void;
  onMove: (id: string, beforeId: string | null) => void;
}) {
  const sensors = useHandleSensors();
  const [region, setRegion] = useState<HTMLDivElement | null>(null);
  const deleted = (undo.pending as DeletedList | null)?.deletedList;
  // At the end, too, when the list it was before has gone meanwhile.
  const deletedAt = deleted ? lists.findIndex((l) => l.id === deleted.beforeId) : -1;
  const deletedRow = deleted && <DeletedRow key={`deleted-${deleted.id}`} undo={undo} />;
  return (
    <Sheet title="Lists" onClose={onClose} foot={<FormFooter save="Done" onSave={onClose} />}>
      <div ref={setRegion} className={styles.lists}>
        {error && <Alert onDismiss={onDismiss}>{error}</Alert>}
        {lists.length > 0 || deleted ? (
          <SortableList
            id="task-list-order"
            sensors={sensors}
            items={lists.map((l) => ({ id: l.id, label: l.name }))}
            onMove={onMove}
            container={region}
          >
            <ul className={styles.rows} aria-label="Your lists">
              {lists.flatMap((list, index) => [
                index === deletedAt && deletedRow,
                <ListRow
                  key={list.id}
                  list={list}
                  onRename={(name, was) => onRename(list.id, name, was)}
                  onDelete={() => onDelete(list.id)}
                />,
              ])}
              {deletedAt < 0 && deletedRow}
            </ul>
          </SortableList>
        ) : (
          <EmptyNote icon={<TasksIcon />}>No lists yet.</EmptyNote>
        )}
        <Button className={styles.add} onClick={onNew}>
          <PlusIcon />
          New list
        </Button>
      </div>
    </Sheet>
  );
}
