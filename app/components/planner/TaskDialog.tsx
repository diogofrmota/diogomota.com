"use client";
import { useEffect, useId, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { DraftNote, FormFooter } from "@/components/common/parts";
import {
  CalendarIcon,
  ChevronUpIcon,
  DoneIcon,
  NoteIcon,
  RepeatIcon,
  TasksIcon,
  TrashIcon,
  UserIcon,
} from "@/components/common/icons";
import { newId } from "@/components/common/changes";
import { useOnce } from "@/components/common/form-guards";
import { Sheet } from "@/components/common/Sheet";
import { EmptyState } from "@/components/common/States";
import { Alert, Button } from "@/components/common/ui";
import ui from "@/components/common/ui.module.css";
import { ApiError } from "@/lib/api-request";
import { dropDraft, keepDraft, readDraft } from "@/lib/form-draft";
import type { Group } from "@/lib/group-types";
import { memberName } from "@/lib/names";
import {
  applyChecklist,
  clashes,
  partsText,
  repeats,
  repeatText,
  taskPartNames,
  type ChecklistChange,
  type ChecklistItem,
  type Task,
  type TaskFields,
  type TaskList,
  type TaskPart,
} from "@/lib/task-types";
import type { NewTask } from "./AddTaskForm";
import { DateField } from "./DateField";
import { MemberPicker } from "./MemberPicker";
import { RepeatField, Select, type RepeatValue } from "./RepeatField";
import { dayText, shortDate } from "./task-dates";
import { TaskChecklist } from "./TaskChecklist";
import { TaskCheck } from "./TaskItem";
import { TaskLinks } from "./TaskLinks";
import styles from "./TaskDialog.module.css";

/** What the page changes. */
export type TaskForm = Pick<Task, "title" | "notes" | "assigneeIds" | "listId"> &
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

// The page is the task as it is now, whoever changes it, with what was typed here over
// it, a part at a time: so what someone else changes in another part just shows, and in
// the same one is theirs beside yours, to choose.

type Part = TaskPart | "listId";
const partNames: Part[] = [...taskPartNames, "listId"];
/** How it repeats is one part, with its rule. */
const partOf = (form: TaskForm, part: Part): Partial<TaskForm> =>
  part === "repeat" ? { repeat: form.repeat, repeatRule: form.repeatRule } : { [part]: form[part] };
const same = (a: TaskForm, b: TaskForm, part: Part) =>
  part === "assigneeIds"
    ? [...a.assigneeIds].sort().join() === [...b.assigneeIds].sort().join()
    : JSON.stringify(partOf(a, part)) === JSON.stringify(partOf(b, part));
const sameForm = (a: TaskForm, b: TaskForm) => partNames.every((part) => same(a, b, part));
/** What was typed over each part, and what was there. */
type Typed = Partial<Record<Part, { mine: Partial<TaskForm>; was: Partial<TaskForm> }>>;
const typedIn = (fields: TaskForm, base: TaskForm): Typed =>
  Object.fromEntries(
    partNames
      .filter((part) => !same(fields, base, part))
      .map((part) => [part, { mine: partOf(fields, part), was: partOf(base, part) }]),
  );
const over = (form: TaskForm, typed: Typed, which: "mine" | "was"): TaskForm =>
  Object.assign({}, form, ...Object.values(typed).map((part) => part[which]));
/** As the API has it. */
const sent = ({ dueDate, ...form }: Partial<TaskForm>): TaskFields => ({
  ...form,
  ...(dueDate !== undefined && { dueDate: dueDate || null }),
});

/** Grows with what is typed in it, in browsers that don't do it by themselves (field-sizing). */
function useGrowing(value: string) {
  const field = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const at = field.current;
    if (!at || CSS.supports("field-sizing", "content")) return;
    at.style.height = "auto";
    at.style.height = `${at.scrollHeight}px`;
  }, [value]);
  return field;
}

/**
 * A task's page: its title and its tick, its checklist (saved as it changes), then when,
 * who, how often, which list and its notes, each changed in its place. Save is at the foot once one of those was. Closed
 * without saving, what was typed is there when it opens again, on this device. It never
 * goes while it is open: deleted by someone else (`gone`), it says so and offers to add
 * it again. And a new task's (NewTaskDialog, `isNew`), which is only there once it is added.
 */
export function TaskDialog({
  task,
  isNew = false,
  gone,
  ticked,
  lists,
  group,
  userId,
  today,
  onClose,
  onSave,
  onLate,
  onChecklist,
  onMove,
  onToTop,
  onToggle,
  onAddAgain,
  onDelete,
}: {
  task: Task;
  isNew?: boolean;
  gone: boolean;
  /** Done, or just ticked. */
  ticked: boolean;
  lists: readonly TaskList[];
  group: Group;
  userId: string;
  today: string;
  onClose: () => void;
  /** Resolves once it is saved, or kept here to be sent later; rejects with why it was refused. */
  onSave: (fields: TaskFields, was: TaskFields, draft: { fields: TaskForm; base: TaskForm }) => Promise<unknown>;
  /** Refused after the page was closed. */
  onLate: (why: string) => void;
  /** Its checklist changes, each at once. */
  onChecklist: (changes: ChecklistChange[]) => void;
  /** To the end of another list. */
  onMove: (listId: string) => void;
  /** Before the others in its list; none for one that is there, or is done. */
  onToTop?: () => void;
  onToggle: (isComplete: boolean) => void;
  onAddAgain: (form: TaskForm) => void;
  onDelete: () => void;
}) {
  const now = formOf(task);
  const draftId = isNew ? "new" : task.id;
  const [opened] = useState(now);
  const [kept] = useState(() => {
    const draft = readDraft(userId, "task", draftId, isForm);
    // A new one's, when it starts as it did then: it isn't another task's.
    if (isNew && draft && !sameForm(draft.base, now)) return null;
    return draft && typedIn(draft.fields, draft.base);
  });
  const [typed, setTyped] = useState<Typed>(kept ?? {});
  const form = over(now, typed, "mine");
  const changed = partNames.filter((part) => typed[part] && !same(form, now, part));
  const [showsKept, setShowsKept] = useState(changed.length > 0);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const once = useOnce();
  const id = useId();
  const title = useGrowing(form.title);
  const notes = useGrowing(form.notes);
  // Closed before the answer: what it says then goes on the page.
  const isOpen = useRef(true);
  useEffect(() => {
    isOpen.current = true;
    return () => {
      isOpen.current = false;
    };
  }, []);

  const mine = changed.filter((part) => part !== "listId");
  const fields = sent(Object.assign({}, ...mine.map((part) => typed[part]!.mine)));
  const was = sent(Object.assign({}, ...mine.map((part) => typed[part]!.was)));
  // Someone else changed the same part, their own way.
  const clashing = new Set<Part>(gone || saving ? [] : clashes(task, fields, was));
  if (!gone && changed.includes("listId") && typed.listId!.was.listId !== now.listId) clashing.add("listId");
  // And others, which just show.
  const elsewhere = gone
    ? []
    : taskPartNames.filter((part) => !same(now, opened, part) && !clashing.has(part) && !typed[part]);

  function keep(next: Typed) {
    setTyped(next);
    setError("");
    keepDraft(userId, "task", draftId, over(now, next, "mine"), over(now, next, "was"));
  }
  function change(part: Part, value: Partial<TaskForm>) {
    keep({ ...typed, [part]: { mine: value, was: typed[part]?.was ?? partOf(now, part) } });
  }
  /** Of theirs and yours. */
  function choose(part: Part, whose: "theirs" | "mine") {
    const { [part]: own, ...rest } = typed;
    keep(whose === "mine" ? { ...rest, [part]: { mine: own!.mine, was: partOf(now, part) } } : rest);
    document.getElementById(id)?.querySelector<HTMLElement>("textarea")?.focus({ preventScroll: true });
  }

  function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!form.title.trim()) {
      setError("Enter a title.");
      title.current?.focus();
      return;
    }
    if (gone || isNew) {
      once(() => {
        dropDraft(userId, "task", draftId);
        onAddAgain({ ...form, title: form.title.trim() });
      });
      return;
    }
    if (clashing.size) {
      document.getElementById(id)?.querySelector<HTMLElement>("[data-clash] button")?.focus();
      return;
    }
    if (typeof fields.title === "string") fields.title = fields.title.trim();
    // Not someone who left the group since it was typed.
    fields.assigneeIds &&= fields.assigneeIds.filter((one) => group.members.some((member) => member.id === one));
    once(() => void send());
  }
  async function send() {
    dropDraft(userId, "task", task.id);
    if (Object.keys(fields).length) {
      setSaving(true);
      try {
        await onSave(fields, was, { fields: form, base: over(now, typed, "was") });
      } catch (err) {
        // Kept again by then (planner-data.ts, taskChanges).
        if (!isOpen.current) return onLate((err as Error).message);
        setSaving(false);
        once.again();
        // Not there any more: that shows by itself.
        if (!(err instanceof ApiError && err.status === 404)) setError((err as Error).message);
        return;
      }
      if (!isOpen.current) return;
    }
    if (changed.includes("listId") && lists.some((list) => list.id === form.listId)) onMove(form.listId);
    onClose();
  }

  const names = (ids: readonly string[]) =>
    new Intl.ListFormat("en-GB").format(group.members.filter((one) => ids.includes(one.id)).map(memberName));
  const listName = (listId: string) => lists.find((list) => list.id === listId)?.name ?? "another list";
  const theirs: Record<Part, () => string> = {
    title: () => `“${now.title}”`,
    dueDate: () => (now.dueDate ? dayText(now.dueDate, today) : "No date"),
    repeat: () => (now.repeat ? repeatText(now.repeat, now.repeatRule) : "Doesn’t repeat"),
    assigneeIds: () => names(now.assigneeIds) || "Nobody",
    notes: () => now.notes.trim() || "No notes",
    listId: () => listName(now.listId),
  };
  const clash = (part: Part) =>
    clashing.has(part) && (
      <Clash theirs={theirs[part]()} onTheirs={() => choose(part, "theirs")} onMine={() => choose(part, "mine")} />
    );

  const foot =
    changed.length || gone || isNew ? (
      <FormFooter form={id} save={gone ? "Add it again" : isNew ? "Add task" : "Save"} busy={saving} />
    ) : (
      <Button variant="soft" className={styles.close} onClick={onClose}>
        Done
      </Button>
    );
  return (
    <Sheet
      title={isNew ? "New task" : "Edit task"}
      onClose={onClose}
      keepTyped
      styles={{ dialogHeader: styles.header }}
      foot={foot}
    >
      <form id={id} className={styles.form} onSubmit={save} noValidate>
        {showsKept && (
          <DraftNote
            changedSince={false}
            onStartOver={() => {
              keep({});
              setShowsKept(false);
            }}
          />
        )}
        {gone && <Alert>This task has just been deleted. It is still here: add it again to keep it.</Alert>}
        {error && <Alert>{error}</Alert>}
        <p className={elsewhere.length ? styles.changed : ui.srOnly} role="status">
          {elsewhere.length > 0 && `${partsText(elsewhere)} changed while this was open.`}
        </p>
        <div className={styles.title}>
          {!gone && !isNew && (
            <TaskCheck
              label={`Tick off ${task.title}`}
              checked={ticked}
              ticking={ticked}
              onChange={(on) => {
                onToggle(on);
                if (on && !changed.length) onClose();
              }}
            />
          )}
          <textarea
            ref={title}
            aria-label="Title"
            rows={1}
            maxLength={200}
            value={form.title}
            data-done={ticked || undefined}
            data-autofocus={isNew && !form.title ? "" : undefined}
            enterKeyHint="done"
            onChange={(e) => change("title", { title: e.target.value.replace(/\s*\n\s*/g, " ") })}
            onKeyDown={(e) => {
              if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
              e.preventDefault();
              if (changed.length || isNew) e.currentTarget.form?.requestSubmit();
            }}
          />
        </div>
        {clash("title")}

        {!gone && (
          <Line icon={<DoneIcon />}>
            <TaskChecklist items={task.checklist ?? []} onChange={onChecklist} />
          </Line>
        )}

        <Line icon={<CalendarIcon />}>
          <div className={styles.date}>
            <DateField
              label="Due date"
              value={form.dueDate}
              onChange={(dueDate) => change("dueDate", { dueDate })}
              required={false}
            />
            {form.dueDate && (
              <Button variant="quiet" onClick={() => change("dueDate", { dueDate: "" })}>
                Clear
              </Button>
            )}
          </div>
          {/* Ticked off, a repeating task comes back with its next due date (lib/task-types.ts, nextDue). */}
          {form.repeat && form.dueDate && !isNew && !same(form, now, "dueDate") && (
            <p className={styles.hint}>The next ones follow from this date.</p>
          )}
          {form.repeat && task.movedFrom && same(form, now, "dueDate") && (
            <p className={styles.hint}>
              Moved from {shortDate(task.movedFrom, today)}, only this time: the next ones keep their day.
            </p>
          )}
          {clash("dueDate")}
        </Line>

        <Line icon={<UserIcon />}>
          <MemberPicker
            multiple
            hideLegend
            legend="Who?"
            name="assignee"
            members={group.members}
            values={form.assigneeIds}
            onChangeMany={(assigneeIds) => change("assigneeIds", { assigneeIds })}
          />
          {clash("assigneeIds")}
        </Line>

        <Line icon={<RepeatIcon />}>
          <RepeatField value={form} onChange={({ repeat, repeatRule }) => change("repeat", { repeat, repeatRule })} />
          {clash("repeat")}
        </Line>

        {lists.length > 1 && (
          <Line icon={<TasksIcon />}>
            <Select
              aria-label="List"
              value={lists.some((list) => list.id === form.listId) ? form.listId : lists[0].id}
              onChange={(e) => change("listId", { listId: e.target.value })}
            >
              {lists.map((list) => (
                <option key={list.id} value={list.id}>
                  {list.name}
                </option>
              ))}
            </Select>
            {clash("listId")}
          </Line>
        )}

        <Line icon={<NoteIcon />}>
          <textarea
            ref={notes}
            className={styles.notes}
            aria-label="Notes"
            placeholder="Notes"
            rows={2}
            maxLength={10000}
            value={form.notes}
            onChange={(e) => change("notes", { notes: e.target.value })}
          />
          <div className={styles.links}>
            <TaskLinks title={form.title} notes={form.notes} most={5} />
          </div>
          {clash("notes")}
        </Line>

        {!gone && !isNew && (
          <div className={styles.more}>
            {onToTop && (
              <Button variant="quiet" onClick={onToTop}>
                <ChevronUpIcon />
                Move to top
              </Button>
            )}
            <Button
              variant="remove"
              onClick={() => {
                dropDraft(userId, "task", task.id);
                onDelete();
              }}
            >
              <TrashIcon />
              Delete
            </Button>
          </div>
        )}
      </form>
    </Sheet>
  );
}

/** A new one's checklist as it was left, and what its form started as. */
type KeptItems = { start: TaskForm; items: ChecklistItem[] };
const isKept = (value: unknown): value is KeptItems => {
  const kept = value as KeptItems | null;
  return (
    !!kept && isForm(kept.start) && Array.isArray(kept.items) && kept.items.every((item) => item?.id && item.title)
  );
};
const nothing = () => {};

/**
 * All there is to say about a task that isn't there yet: what was written and picked in
 * the field for a new one (AddTaskForm.tsx, More), in the same form as a task's page. It
 * is made when it is added, its checklist with it; left before that, the field still has
 * what it had, and what was typed here is back when More is pressed again.
 */
export function NewTaskDialog({
  start,
  listId,
  lists,
  group,
  userId,
  today,
  onAdd,
  onChecklist,
  onClose,
}: {
  /** What the field had. None when the page is loaded again with this open: as it was left. */
  start: NewTask | null;
  /** The list it goes in, unless `start` says. */
  listId: string;
  lists: readonly TaskList[];
  group: Group;
  userId: string;
  today: string;
  onAdd: (task: NewTask) => void;
  /** An item typed and left in its field as the task was added, which comes just after. */
  onChecklist: (id: string, changes: ChecklistChange[]) => void;
  onClose: () => void;
}) {
  const [task, setTask] = useState<Task>(() => {
    const kept = readDraft(userId, "task-items", "new", isKept)?.fields;
    const left = start ? null : (readDraft(userId, "task", "new", isForm)?.base ?? kept?.start);
    const form = start ?? left;
    const first: Task = {
      id: newId(),
      title: form?.title ?? "",
      notes: form?.notes ?? "",
      assigneeId: form?.assigneeIds[0] ?? null,
      assigneeIds: form?.assigneeIds ?? [],
      listId: form?.listId ?? listId,
      dueDate: form?.dueDate || null,
      repeat: form?.repeat ?? null,
      repeatRule: form?.repeatRule ?? null,
      isComplete: false,
    };
    return { ...first, checklist: kept && sameForm(kept.start, formOf(first)) ? kept.items : [] };
  });
  const items = useRef(task.checklist ?? []);
  const added = useRef(false);
  return (
    <TaskDialog
      task={task}
      isNew
      gone={false}
      ticked={false}
      lists={lists}
      group={group}
      userId={userId}
      today={today}
      onClose={onClose}
      onSave={() => Promise.resolve()}
      onLate={nothing}
      onMove={nothing}
      onToggle={nothing}
      onDelete={nothing}
      onChecklist={(changes) => {
        if (added.current) return onChecklist(task.id, changes);
        items.current = applyChecklist(items.current, changes);
        setTask((now) => ({ ...now, checklist: items.current }));
        const first = formOf(task);
        keepDraft(userId, "task-items", "new", { start: first, items: items.current }, { start: first, items: [] });
      }}
      onAddAgain={({ dueDate, ...form }) => {
        added.current = true;
        dropDraft(userId, "task-items", "new");
        onAdd({
          ...form,
          id: task.id,
          dueDate: dueDate || null,
          // Not someone who left the group since it was typed.
          assigneeIds: form.assigneeIds.filter((one) => group.members.some((member) => member.id === one)),
          checklist: items.current,
        });
      }}
    />
  );
}

/** One thing about the task: its icon, and what changes it. */
function Line({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <div className={styles.line}>
      <span className={styles.icon} aria-hidden="true">
        {icon}
      </span>
      <div className={styles.what}>{children}</div>
    </div>
  );
}

/** Under what was typed: what someone else has made it meanwhile. */
function Clash({ theirs, onTheirs, onMine }: { theirs: string; onTheirs: () => void; onMine: () => void }) {
  return (
    <div className={styles.clash} role="alert" data-clash="">
      <p>
        <strong>Changed meanwhile to</strong> <span>{theirs}</span>
      </p>
      <div>
        <Button onClick={onTheirs}>Use that</Button>
        <Button onClick={onMine}>Keep mine</Button>
      </div>
    </div>
  );
}

/** A link to a task that isn't there any more; what was typed in it and not saved is offered. */
export function NoTask({
  id,
  userId,
  onAddAgain,
  onClose,
}: {
  id: string;
  userId: string;
  onAddAgain: (form: TaskForm) => void;
  onClose: () => void;
}) {
  const [draft] = useState(() => readDraft(userId, "task", id, isForm)?.fields);
  const typed = draft?.title.trim() ? draft : null;
  return (
    <Sheet
      title="Edit task"
      onClose={onClose}
      styles={{ dialogHeader: styles.header }}
      foot={
        typed ? (
          <FormFooter
            save="Add it again"
            onSave={() => {
              dropDraft(userId, "task", id);
              onAddAgain(typed);
            }}
          />
        ) : (
          <Button variant="soft" className={styles.close} onClick={onClose}>
            Done
          </Button>
        )
      }
    >
      <EmptyState
        status
        icon={<TasksIcon />}
        text="This task isn’t there any more."
        hint={
          typed
            ? `What you typed in “${typed.title.trim()}” is kept: you can add it again.`
            : "It was deleted, or its list was."
        }
      />
    </Sheet>
  );
}
