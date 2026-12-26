"use client";
import { useMemo, useRef, useState, type ClipboardEvent, type FormEvent, type MouseEvent } from "react";
import { flushSync } from "react-dom";
import { CalendarIcon, CloseIcon, PlusIcon, UsersIcon } from "@/components/common/icons";
import { ScrollRow } from "@/components/common/parts";
import ui from "@/components/common/ui.module.css";
import { memberName } from "@/lib/names";
import { foldText, mentionOf, parseQuickAdd, type QuickAdd, type QuickAddKind } from "@/lib/quick-add";
import type { Group } from "@/lib/group-types";
import { pastedTasks, repeatText, ruleOf, type Repeat, type RepeatRule, type TaskList } from "@/lib/task-types";
import { everyoneIn } from "./parts/member-color";
import { MentionPicker } from "./MentionPicker";
import { MemberCircle } from "./parts/MemberCircle";
import { dueText } from "./task-dates";
import { whenStill } from "@/components/common/still";
import { useToday } from "./useToday";
import styles from "./AddTaskForm.module.css";

/** A task as quick add read it: "Pay rent every month on the 1st #home". */
export type NewTask = {
  title: string;
  listId: string;
  dueDate: string | null;
  repeat: Repeat | null;
  repeatRule: RepeatRule | null;
  assigneeIds: string[];
};

const repeatOf = { day: "daily", week: "weekly", month: "monthly", year: "yearly" } as const;

// A # being typed at the end, for the lists to pick from.
const typingTag = /(?<![\p{L}\p{N}])#([\p{L}\p{N}_-]*)$/u;

/** The most tasks made from what is pasted. */
const mostPasted = 100;
/** The days a tap away, as they are written in the field. */
const days = ["today", "tomorrow", "next week"];
/** A button beside the field leaves the focus in it, and a phone's keyboard up. */
const keepsFocus = { onMouseDown: (e: MouseEvent) => e.preventDefault() };

/**
 * A new task, in plain words: what they say besides the title (when it's due,
 * how often, for whom, which list: lib/quick-add.ts) shows in a row under the field as
 * it's typed, each with an × that keeps those words in the title instead. In the same
 * row, a day and the people to tap, which writes the words; a # that names no list
 * offers the lists, an @ the people. Added with Enter or Add; the field empties and
 * keeps the focus for the next one. Several lines pasted are a task each. The list's own
 * form, and one at the foot of each board column.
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
  /** The task some words are. */
  function taskOf(read: QuickAdd): NewTask {
    // "Every 2 weeks", "every mon and thu": how it repeats, once it can be saved and isn't kept as words.
    const rule = read.tokens.some((token) => token.kind === "repeat") ? read.schedule : null;
    const repeat = rule && repeatOf[rule.unit];
    return {
      title: read.title,
      listId: read.listId ?? listId,
      dueDate: read.date,
      repeat,
      repeatRule: ruleOf(repeat, rule, read.date),
      assigneeIds: read.people?.everyone ? group.members.map((member) => member.id) : (read.people?.ids ?? []),
    };
  }
  const { repeat, repeatRule, assigneeIds } = taskOf(parsed);

  // What each kind of words says, in a chip.
  function meaning(kind: QuickAddKind) {
    switch (kind) {
      case "date":
        return parsed.date && dueText(parsed.date, today, false);
      case "repeat": {
        // "every month on the 1st", "every tuesday": the day it starts on is the repeat's words too.
        const from = parsed.date && !parsed.tokens.some((token) => token.kind === "date");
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
  const kinds = (["date", "repeat", "people", "list"] as const).filter((kind) =>
    parsed.tokens.some((token) => token.kind === kind),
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

  const has = (kind: QuickAddKind) => parsed.tokens.some((token) => token.kind === kind);
  // What a tap writes: a day, while it has none, and who, while it is for nobody.
  const offers =
    lines || tag || /@[^@]*$/.test(text)
      ? []
      : [
          ...(has("date") || has("repeat")
            ? []
            : days.map((day) => ({
                words: day,
                label: `${day[0].toUpperCase()}${day.slice(1)}`,
                icon: <CalendarIcon />,
              }))),
          ...(has("people") || group.members.length < 2
            ? []
            : [
                ...group.members.map((member) => ({
                  words: `@${mentionOf({ id: member.id, name: memberName(member) }, members)}`,
                  label: member.id === userId ? "Me" : memberName(member).split(/\s+/)[0],
                  icon: <MemberCircle member={member} size="sm" />,
                })),
                { words: "@everyone", label: everyoneIn(group), icon: <UsersIcon /> },
              ]),
        ];

  function change(value: string) {
    setText(value);
    setLines(null);
    if (!value.trim()) setKeep([]);
  }
  /** The words go to the end, and what is typed next still goes before them, in the title. */
  function write(words: string) {
    const typed = text.trimEnd();
    flushSync(() => change(`${typed} ${words}`));
    input.current?.focus();
    input.current?.setSelectionRange(typed.length, typed.length);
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
    change("");
  }
  const open = used || !!text;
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
        <ScrollRow label="For this task" className={styles.beside}>
          {lines && (
            <button type="button" className={styles.offer} {...keepsFocus} onClick={() => setLines(null)}>
              Keep it as one task
            </button>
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
                      {...keepsFocus}
                      onClick={() => setKeep((kept) => [...kept, ...words])}
                    >
                      <CloseIcon />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          <span className={styles.offers} {...keepsFocus}>
            <MentionPicker
              text={text}
              parsed={parsed}
              members={members}
              className={styles.offers}
              onPick={(picked) => {
                change(picked);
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
            {offers.map(({ words, label, icon }) => (
              <button key={words} type="button" onClick={() => write(words)}>
                {icon}
                {label}
              </button>
            ))}
          </span>
        </ScrollRow>
      )}
      <p className={ui.srOnly} role="status">
        {said}
      </p>
    </form>
  );
}
