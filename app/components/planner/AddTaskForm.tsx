"use client";
import { useMemo, useRef, useState, type ClipboardEvent, type FormEvent, type MouseEvent } from "react";
import { flushSync } from "react-dom";
import { CalendarIcon, CheckIcon, CloseIcon, PlusIcon } from "@/components/common/icons";
import { ScrollRow } from "@/components/common/parts";
import ui from "@/components/common/ui.module.css";
import { dropDraft } from "@/lib/form-draft";
import { memberName } from "@/lib/names";
import { foldText, parseQuickAdd, type QuickAdd, type QuickAddKind } from "@/lib/quick-add";
import type { Group } from "@/lib/group-types";
import {
  pastedTasks,
  repeatText,
  ruleOf,
  type Repeat,
  type RepeatRule,
  type ChecklistItem,
  type TaskList,
} from "@/lib/task-types";
import { DayPicker } from "./DateField";
import { MentionPicker } from "./MentionPicker";
import { MemberCircle } from "./parts/MemberCircle";
import { dayText, dayTextShort, dueText } from "./task-dates";
import { whenStill } from "@/components/common/still";
import { useToday } from "./useToday";
import styles from "./AddTaskForm.module.css";

/** A task as quick add read it ("Pay rent every month on the 1st #home"), with what was picked beside it. */
export type NewTask = {
  title: string;
  listId: string;
  dueDate: string | null;
  repeat: Repeat | null;
  repeatRule: RepeatRule | null;
  assigneeIds: string[];
  /** And from its whole form. */
  id?: string;
  notes?: string;
  checklist?: ChecklistItem[];
};
/** What was picked beside the field, which goes over what the words say. Null: as they say. */
type Picked = { dueDate: string | null; assigneeIds: readonly string[] | null };
const nothingPicked: Picked = { dueDate: null, assigneeIds: null };

const repeatOf = { day: "daily", week: "weekly", month: "monthly", year: "yearly" } as const;

// A # being typed at the end, for the lists to pick from.
const typingTag = /(?<![\p{L}\p{N}])#([\p{L}\p{N}_-]*)$/u;

/** The most tasks made from what is pasted. */
const mostPasted = 100;

/** The task some words are, in `listId` unless they name another list. */
export function newTaskOf(read: QuickAdd, picked: Picked, listId: string, memberIds: readonly string[]): NewTask {
  // "Every 2 weeks", "every mon and thu": how it repeats, once it can be saved and isn't kept as words.
  const rule = read.tokens.some((token) => token.kind === "repeat") ? read.schedule : null;
  const repeat = rule && repeatOf[rule.unit];
  const dueDate = picked.dueDate ?? read.date;
  const said = read.people?.everyone ? memberIds : (read.people?.ids ?? []);
  return {
    title: read.title,
    listId: read.listId ?? listId,
    dueDate,
    repeat,
    repeatRule: ruleOf(repeat, rule, dueDate),
    // Not one who left the group since.
    assigneeIds: picked.assigneeIds ? picked.assigneeIds.filter((id) => memberIds.includes(id)) : [...said],
  };
}

/** A button beside the field leaves the focus in it, and a phone's keyboard up. */
const keepsFocus = { onMouseDown: (e: MouseEvent) => e.preventDefault() };

/**
 * A new task, in plain words: what they say besides the title (when it's due,
 * how often, for whom, which list: lib/quick-add.ts) shows in a row under the field as
 * it's typed, each with an × that keeps those words in the title instead; a # that names
 * no list offers the lists, an @ the people. First in the same row, what is picked rather
 * than written: the day, from a calendar, and the people, by their pictures; and at its
 * end More, all there is to say about a task (TaskDialog.tsx, NewTaskDialog). Added with
 * Enter or Add; the field empties and keeps the focus for the next one. Several lines
 * pasted are a task each. The list's own form, and one at the foot of each board column.
 */
export function AddTaskForm({
  label,
  placeholder = label,
  id,
  listId,
  lists,
  group,
  userId,
  onAdd,
  onMore,
}: {
  label: string;
  placeholder?: string;
  /** The field's id, for a button elsewhere that focuses it. */
  id?: string;
  /** The list it goes in, unless the words name another. */
  listId: string;
  lists: TaskList[];
  group: Group;
  userId: string;
  /** In the order written. */
  onAdd: (tasks: NewTask[]) => void;
  /** Its whole form, with what is here so far (its title can be empty). `added`, once it is saved: the field empties. */
  onMore: (task: NewTask, added: (task: NewTask) => void) => void;
}) {
  const [text, setText] = useState("");
  // Words the reading took that are the title's after all (a chip's ×).
  const [keep, setKeep] = useState<string[]>([]);
  // Several lines just pasted, a task each, until the text is changed.
  const [lines, setLines] = useState<string[] | null>(null);
  const [picked, setPicked] = useState(nothingPicked);
  const [picking, setPicking] = useState(false);
  // For screen readers: what was added, as the list grows where they aren't.
  const [said, setSaid] = useState("");
  // The row under the field is there while it is used. Left empty, it goes once no finger is on the page,
  // which the rows under it are then still under.
  const [used, setUsed] = useState(false);
  const leaving = useRef(() => {});
  const input = useRef<HTMLInputElement>(null);
  const today = useToday();
  const members = useMemo(
    () => group.members.map((member) => ({ id: member.id, name: memberName(member) })),
    [group.members],
  );
  const context = useMemo(
    () => ({ today, userId, members, lists, keep, times: false, repeats: "all" as const }),
    [today, userId, members, lists, keep],
  );
  const parsed = useMemo(() => parseQuickAdd(text, context), [text, context]);
  const memberIds = members.map((member) => member.id);
  const taskOf = (read: QuickAdd) => newTaskOf(read, picked, listId, memberIds);
  const task = taskOf(parsed);
  const { repeat, repeatRule, assigneeIds } = task;

  // What each kind of words says, in a chip.
  function meaning(kind: QuickAddKind) {
    switch (kind) {
      case "date":
        return parsed.date && dueText(parsed.date, today, false);
      case "repeat": {
        // "every month on the 1st", "every tuesday": the day it starts on is the repeat's words too.
        const from = parsed.date && !picked.dueDate && !has("date");
        return repeat && `${repeatText(repeat, repeatRule)}${from ? ` · ${dueText(parsed.date!, today, false)}` : ""}`;
      }
      case "people":
        if (parsed.people?.everyone) return group.members.length === 2 ? "For both of you" : "For everyone";
        return `For ${assigneeIds
          .map((id) => (id === userId ? "you" : memberName(group.members.find((m) => m.id === id)!)))
          .join(" and ")}`;
      case "list":
        return `In ${lists.find((list) => list.id === parsed.listId)?.name}`;
      default:
        return null;
    }
  }
  const has = (kind: QuickAddKind) => parsed.tokens.some((token) => token.kind === kind);
  // Not a day or people that what was picked goes over: that shows by itself.
  const kinds = (["date", "repeat", "people", "list"] as const).filter(
    (kind) => has(kind) && !(kind === "date" && picked.dueDate) && !(kind === "people" && picked.assigneeIds),
  );
  // A # at the end that names no list yet: the lists it could be (all of them, if none starts so).
  const tag = typingTag.exec(text);
  const naming = tag && !parsed.tokens.some((token) => token.kind === "list" && token.end === text.length);
  const starting = naming
    ? lists.filter((list) =>
        foldText(list.name)
          .replace(/[^\p{L}\p{N}]/gu, "")
          .startsWith(foldText(tag[1]).replace(/[_-]/g, "")),
      )
    : [];
  const offered = naming ? (starting.length ? starting : lists) : [];

  function change(value: string) {
    setText(value);
    setLines(null);
    if (value.trim()) return;
    setKeep([]);
    // For nobody, over people who were in the words: those are gone.
    setPicked((now) => (now.assigneeIds?.length ? now : { ...now, assigneeIds: null }));
  }
  function empty() {
    change("");
    setPicked(nothingPicked);
  }
  /** On to what is typed next, once the calendar has given the focus back to what opened it. */
  function pickDay(dueDate: string | null) {
    flushSync(() => {
      setPicked((now) => ({ ...now, dueDate }));
      setPicking(false);
    });
    input.current?.focus();
  }
  function pickPerson(id: string) {
    const ids = assigneeIds.includes(id) ? assigneeIds.filter((each) => each !== id) : [...assigneeIds, id];
    setPicked((now) => ({ ...now, assigneeIds: ids.length || has("people") ? ids : null }));
  }
  function paste(e: ClipboardEvent<HTMLInputElement>) {
    const pasted = text.trim() ? null : pastedTasks(e.clipboardData.getData("text/plain"));
    if (!pasted) return;
    e.preventDefault();
    change(pasted.join(", ").slice(0, 200));
    setLines(pasted.slice(0, mostPasted));
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const tasks = (lines ? lines.map((line) => parseQuickAdd(line, context)) : [parsed])
      .filter((read) => read.title)
      .map(taskOf);
    input.current?.focus();
    if (!tasks.length) return;
    onAdd(tasks);
    // What was typed in its whole form and left.
    dropDraft(userId, "task", "new");
    // One that went into another list says so on the page (Tasks.tsx).
    setSaid(
      tasks.length > 1 ? `Added ${tasks.length} tasks` : tasks[0].listId === listId ? `Added “${tasks[0].title}”` : "",
    );
    empty();
  }
  const open = used || picking || !!text || !!picked.dueDate || !!picked.assigneeIds;
  return (
    <form
      className={styles.add}
      data-open={open || undefined}
      onSubmit={submit}
      onFocus={() => {
        leaving.current();
        setUsed(true);
      }}
      onBlur={(e) => {
        if (e.currentTarget.contains(e.relatedTarget)) return;
        leaving.current();
        leaving.current = whenStill(() => setUsed(false));
      }}
    >
      <div className={styles.field}>
        <PlusIcon />
        <input
          ref={input}
          id={id}
          name="title"
          aria-label={label}
          placeholder={placeholder}
          required
          maxLength={200}
          autoComplete="off"
          enterKeyHint="done"
          value={text}
          onChange={(e) => change(e.target.value)}
          onPaste={paste}
        />
        {text.trim() && (
          <button type="submit" className={styles.submit} {...keepsFocus}>
            {lines ? `Add ${lines.length} tasks` : "Add"}
          </button>
        )}
      </div>
      {open && (
        <div className={styles.beside} {...keepsFocus}>
          <ScrollRow label="For this task" className={styles.row}>
            <span className={styles.date} data-on={picked.dueDate ? "" : undefined}>
              <button
                type="button"
                aria-label={picked.dueDate ? `Due date: ${dayText(picked.dueDate, today)}` : "Pick the due date"}
                aria-haspopup="dialog"
                onClick={() => setPicking(true)}
              >
                <CalendarIcon />
                {picked.dueDate && dayTextShort(picked.dueDate, today)}
              </button>
              {picked.dueDate && (
                <button type="button" aria-label="Clear the due date" onClick={() => pickDay(null)}>
                  <CloseIcon />
                </button>
              )}
            </span>
            {lines && (
              <button type="button" className={styles.offer} onClick={() => setLines(null)}>
                Keep it as one task
              </button>
            )}
            <MentionPicker
              text={text}
              parsed={parsed}
              members={members}
              className={styles.offers}
              onPick={(written) => {
                change(written);
                input.current?.focus();
              }}
            />
            {tag && offered.length > 0 && (
              <div className={styles.offers} role="group" aria-label="Lists for it">
                {offered.map((list) => (
                  <button
                    key={list.id}
                    type="button"
                    onClick={() => {
                      change(`${text.slice(0, tag.index)}#${list.name.replace(/[^\p{L}\p{N}]+/gu, "-")} `);
                      input.current?.focus();
                    }}
                  >
                    #{list.name}
                  </button>
                ))}
              </div>
            )}
            {!lines && kinds.length > 0 && (
              <ul className={styles.read} aria-label="Read from your words">
                {kinds.map((kind) => {
                  const tokens = parsed.tokens.filter((token) => token.kind === kind);
                  const words = tokens.map((token) => token.text);
                  return (
                    <li key={kind}>
                      {meaning(kind)}
                      <button
                        type="button"
                        aria-label={
                          tokens.every((token) => token.inTitle)
                            ? `Don’t use “${words.join(" ")}”`
                            : `Keep “${words.join(" ")}” in the title`
                        }
                        onClick={() => setKeep((kept) => [...kept, ...words])}
                      >
                        <CloseIcon />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
            {group.members.length > 1 && (
              <div className={styles.people} role="group" aria-label="For whom">
                {group.members.map((member) => (
                  <button
                    key={member.id}
                    type="button"
                    aria-pressed={assigneeIds.includes(member.id)}
                    aria-label={memberName(member)}
                    title={memberName(member)}
                    onClick={(e) => {
                      pickPerson(member.id);
                      // With the keyboard, on to the next person.
                      if (e.detail) input.current?.focus();
                    }}
                  >
                    <MemberCircle member={member} />
                    <span className={styles.chosen} aria-hidden="true">
                      <CheckIcon />
                    </span>
                  </button>
                ))}
              </div>
            )}
          </ScrollRow>
          {!lines && (
            <button
              type="button"
              className={styles.offer}
              aria-haspopup="dialog"
              onClick={() => {
                // Where the focus comes back to: the row can be gone by then.
                input.current?.focus();
                onMore(task, (added) => {
                  if (added.listId === listId) setSaid(`Added “${added.title}”`);
                  empty();
                });
              }}
            >
              More
            </button>
          )}
        </div>
      )}
      {picking && (
        <DayPicker label="Due date" value={task.dueDate ?? ""} onPick={pickDay} onClose={() => setPicking(false)} />
      )}
      <p className={ui.srOnly} role="status">
        {said}
      </p>
    </form>
  );
}
