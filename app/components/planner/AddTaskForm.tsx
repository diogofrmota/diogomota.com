"use client";
import {
  useId,
  useMemo,
  useRef,
  useState,
  type ClipboardEvent,
  type FormEvent,
  type MouseEvent,
  type ReactNode,
} from "react";
import { flushSync } from "react-dom";
import { holdKeyboard } from "@/components/common/hold-keyboard";
import { CalendarIcon, CloseIcon, NoteIcon, PlusIcon, RepeatIcon, UserIcon } from "@/components/common/icons";
import { FormFooter, ScrollRow } from "@/components/common/parts";
import { Sheet } from "@/components/common/Sheet";
import ui from "@/components/common/ui.module.css";
import { memberName } from "@/lib/names";
import { foldText, parseQuickAdd, type QuickAdd, type QuickAddKind } from "@/lib/quick-add";
import type { Group } from "@/lib/group-types";
import { pastedTasks, repeatText, ruleOf, type Repeat, type RepeatRule, type TaskList } from "@/lib/task-types";
import { DayPicker } from "./DateField";
import { MemberPicker } from "./MemberPicker";
import { MentionPicker } from "./MentionPicker";
import { peopleOf } from "./parts/member-color";
import { People } from "./parts/MemberCircle";
import { RepeatField, type RepeatValue } from "./RepeatField";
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
  notes: string;
};
/** What was picked beside the field, which goes over what the words say. Null: as they say. */
type Picked = {
  dueDate: string | null;
  assigneeIds: readonly string[] | null;
  repeat: RepeatValue | null;
  /** No words say these. */
  notes: string;
};
const nothingPicked: Picked = { dueDate: null, assigneeIds: null, repeat: null, notes: "" };

const repeatOf = { day: "daily", week: "weekly", month: "monthly", year: "yearly" } as const;

// A # being typed at the end, for the lists to pick from.
const typingTag = /(?<![\p{L}\p{N}])#([\p{L}\p{N}_-]*)$/u;

/** The most tasks made from what is pasted. */
const mostPasted = 100;

/** The task some words are, in `listId` unless they name another list. */
export function newTaskOf(read: QuickAdd, picked: Picked, listId: string, memberIds: readonly string[]): NewTask {
  // "Every 2 weeks", "every mon and thu": how it repeats, once it can be saved and isn't kept as words.
  const rule = read.tokens.some((token) => token.kind === "repeat") ? read.schedule : null;
  const { repeat, repeatRule }: RepeatValue = picked.repeat ?? {
    repeat: rule && repeatOf[rule.unit],
    repeatRule: rule,
  };
  const dueDate = picked.dueDate ?? read.date;
  const said = read.people?.everyone ? memberIds : (read.people?.ids ?? []);
  return {
    title: read.title,
    listId: read.listId ?? listId,
    dueDate,
    repeat,
    repeatRule: ruleOf(repeat, repeatRule, dueDate),
    // Not one who left the group since.
    assigneeIds: picked.assigneeIds ? picked.assigneeIds.filter((id) => memberIds.includes(id)) : [...said],
    notes: picked.notes.trim(),
  };
}

/** A button beside the field leaves the focus in it, and a phone's keyboard up. */
const keepsFocus = { onMouseDown: (e: MouseEvent) => e.preventDefault() };

/**
 * A new task, in plain words: what they say besides the title (when it's due,
 * how often, for whom, which list: lib/quick-add.ts) shows in a row under the field as
 * it's typed, each with an × that keeps those words in the title instead; a # that names
 * no list offers the lists, an @ the people. In the same row, what is picked rather than
 * written, by the symbols a task's page has for them (TaskDialog.tsx): the day, the people,
 * how it repeats and notes. Added with Enter or Add; the field empties and keeps the focus
 * for the next one. Several lines pasted are a task each, all with what was picked. The
 * list's own form, and one at the foot of each board column.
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
}) {
  const [text, setText] = useState("");
  // Words the reading took that are the title's after all (a chip's ×).
  const [keep, setKeep] = useState<string[]>([]);
  // Several lines just pasted, a task each, until the text is changed.
  const [lines, setLines] = useState<string[] | null>(null);
  const [picked, setPicked] = useState(nothingPicked);
  // Which of them is open.
  const [picking, setPicking] = useState<"day" | "people" | "repeat" | "notes" | null>(null);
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
  const has = (kind: QuickAddKind) => parsed.tokens.some((token) => token.kind === kind);
  // "every month on the 1st", "every tuesday": the day it starts on is the repeat's words too.
  const startsOn = has("date") || picked.dueDate ? null : parsed.date;

  // What each kind of words says, in a chip.
  function meaning(kind: QuickAddKind) {
    switch (kind) {
      case "date":
        return parsed.date && dueText(parsed.date, today, false);
      case "repeat":
        // With another picked, the day is what is left of them.
        return [!picked.repeat && repeat && repeatText(repeat, repeatRule), startsOn && dueText(startsOn, today, false)]
          .filter(Boolean)
          .join(" · ");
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
  // Not what something picked goes over: that shows by itself.
  const over = { date: picked.dueDate, repeat: picked.repeat && !startsOn, people: picked.assigneeIds, list: null };
  const kinds = (["date", "repeat", "people", "list"] as const).filter((kind) => has(kind) && !over[kind]);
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
    // For nobody, or never again, over words that said otherwise: those are gone.
    setPicked((now) => ({
      ...now,
      assigneeIds: now.assigneeIds?.length ? now.assigneeIds : null,
      repeat: now.repeat?.repeat ? now.repeat : null,
    }));
  }
  function empty() {
    change("");
    setPicked(nothingPicked);
  }
  /**
   * On to what is typed next, once what was open has given the focus back to what opened it: in the
   * same tap, or an iPhone's keyboard stays down.
   */
  function backToField() {
    flushSync(() => setPicking(null));
    input.current?.focus();
  }
  function pickDay(dueDate: string | null) {
    setPicked((now) => ({ ...now, dueDate }));
    backToField();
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
    // One that went into another list says so on the page (Tasks.tsx).
    setSaid(
      tasks.length > 1 ? `Added ${tasks.length} tasks` : tasks[0].listId === listId ? `Added “${tasks[0].title}”` : "",
    );
    empty();
  }
  const open = used || !!picking || !!text || Object.values(picked).some(Boolean);
  const who = peopleOf(picked.assigneeIds ?? [], group);
  return (
    <div
      className={styles.add}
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
      <form onSubmit={submit}>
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
              {/* What the words just written could be is first: after the rest, a phone wouldn't show it. */}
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
              <div className={styles.picks}>
                <PickButton
                  icon={<CalendarIcon />}
                  label={picked.dueDate ? `Due date: ${dayText(picked.dueDate, today)}` : "Pick the due date"}
                  on={!!picked.dueDate}
                  onOpen={() => setPicking("day")}
                  after={
                    picked.dueDate && (
                      <button type="button" aria-label="Clear the due date" onClick={() => pickDay(null)}>
                        <CloseIcon />
                      </button>
                    )
                  }
                >
                  {picked.dueDate && dayTextShort(picked.dueDate, today)}
                </PickButton>
                {group.members.length > 1 && (
                  <PickButton
                    icon={who.members.length ? <People who={who} size="sm" /> : <UserIcon />}
                    label={
                      who.members.length
                        ? `For: ${new Intl.ListFormat("en-GB").format(who.members.map(memberName))}`
                        : "Pick who it is for"
                    }
                    on={!!who.members.length}
                    onOpen={() => setPicking("people")}
                  />
                )}
                <PickButton
                  icon={<RepeatIcon />}
                  label={
                    picked.repeat?.repeat
                      ? `Repeats: ${repeatText(picked.repeat.repeat, picked.repeat.repeatRule)}`
                      : "Pick how it repeats"
                  }
                  on={!!picked.repeat?.repeat}
                  onOpen={() => setPicking("repeat")}
                >
                  {picked.repeat?.repeat && repeatText(picked.repeat.repeat, picked.repeat.repeatRule)}
                </PickButton>
                <PickButton
                  icon={<NoteIcon />}
                  label={task.notes ? "Edit the notes" : "Add notes"}
                  on={!!task.notes}
                  onOpen={() => {
                    holdKeyboard();
                    setPicking("notes");
                  }}
                />
              </div>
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
            </ScrollRow>
          </div>
        )}
      </form>
      {/* Not inside the form: Enter in one of them would add the task. */}
      {picking === "day" && (
        <DayPicker label="Due date" value={task.dueDate ?? ""} onPick={pickDay} onClose={backToField} />
      )}
      {picking === "people" && (
        <PickSheet title="Who is it for?" onClose={backToField}>
          <MemberPicker
            multiple
            hideLegend
            legend="Who?"
            name="assignee"
            members={group.members}
            values={assigneeIds}
            onChangeMany={(ids) =>
              setPicked((now) => ({ ...now, assigneeIds: ids.length || has("people") ? ids : null }))
            }
          />
        </PickSheet>
      )}
      {picking === "repeat" && (
        <PickSheet title="Does it repeat?" onClose={backToField}>
          <RepeatField
            value={picked.repeat ?? { repeat, repeatRule }}
            onChange={(value) => setPicked((now) => ({ ...now, repeat: value.repeat || has("repeat") ? value : null }))}
          />
        </PickSheet>
      )}
      {picking === "notes" && (
        <PickSheet title="Notes" onClose={backToField}>
          <textarea
            className={styles.notes}
            aria-label="Notes"
            rows={4}
            maxLength={10000}
            value={picked.notes}
            data-autofocus=""
            onChange={(e) => setPicked((now) => ({ ...now, notes: e.target.value }))}
          />
        </PickSheet>
      )}
      <p className={ui.srOnly} role="status">
        {said}
      </p>
    </div>
  );
}

/** One thing to pick: only its symbol, until there is something, which then shows by it (`children`) and lights it (`on`). */
function PickButton({
  icon,
  label,
  on,
  onOpen,
  after,
  children,
}: {
  icon: ReactNode;
  label: string;
  on: boolean;
  onOpen: () => void;
  /** Another button in it, at its end. */
  after?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <span className={styles.pick} data-on={on ? "" : undefined}>
      <button type="button" aria-label={label} title={label} aria-haspopup="dialog" onClick={onOpen}>
        {icon}
        {children && <span className={styles.shown}>{children}</span>}
      </button>
      {after}
    </span>
  );
}

/** What a symbol opens. What is picked in it holds at once, so Done, the × and Escape are the same: back to the field. */
function PickSheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const id = useId();
  return (
    <Sheet
      title={title}
      onClose={onClose}
      styles={{ dialog: styles.sheet }}
      foot={<FormFooter form={id} save="Done" />}
    >
      <form
        id={id}
        className={styles.choices}
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          onClose();
        }}
      >
        {children}
      </form>
    </Sheet>
  );
}
