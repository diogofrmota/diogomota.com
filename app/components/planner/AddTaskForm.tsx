"use client";
import { useMemo, useRef, useState, type FormEvent } from "react";
import { CloseIcon } from "@/components/common/icons";
import { memberName } from "@/lib/names";
import { foldText, parseQuickAdd, type QuickAddKind } from "@/lib/quick-add";
import type { Group } from "@/lib/group-types";
import { repeatText, ruleOf, type Repeat, type RepeatRule, type TaskList } from "@/lib/task-types";
import { MentionPicker } from "./MentionPicker";
import { dueText } from "./TaskItem";
import { useToday } from "./useToday";
import styles from "./Tasks.module.css";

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

/**
 * A new task, in plain words: what they say besides the title (when it's due,
 * how often, for whom, which list: lib/quick-add.ts) shows under the field as
 * it's typed, each with an × that keeps those words in the title instead. A #
 * that names no list offers the lists, an @ the people. Added with Enter or Add;
 * the field empties for the next one, and a task that went into another list
 * says so (this one stays open, for the next). The list's own form, and one at the foot of each
 * board column.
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
  onShowList,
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
  onAdd: (task: NewTask) => void;
  /** Opens the list a task went into, where only one shows. */
  onShowList?: (listId: string) => void;
}) {
  const [text, setText] = useState("");
  // Words the reading took that are the title's after all (a chip's ×).
  const [keep, setKeep] = useState<string[]>([]);
  // The last task added, when it went into another list than this one.
  const [went, setWent] = useState<{ title: string; listId: string } | null>(null);
  const wentTo = went && went.listId !== listId ? lists.find((list) => list.id === went.listId) : undefined;
  const input = useRef<HTMLInputElement>(null);
  const today = useToday();
  const members = useMemo(
    () => group.members.map((member) => ({ id: member.id, name: memberName(member) })),
    [group.members],
  );
  const parsed = useMemo(
    () => parseQuickAdd(text, { today, userId, members, lists, keep, times: false, repeats: "all" }),
    [text, today, userId, members, lists, keep],
  );
  const assigneeIds = parsed.people?.everyone ? group.members.map((member) => member.id) : (parsed.people?.ids ?? []);

  // "Every 2 weeks", "every mon and thu": how it repeats, once it can be saved and isn't kept as words.
  const said = parsed.tokens.some((token) => token.kind === "repeat") ? parsed.schedule : null;
  const repeat = said && repeatOf[said.unit];
  const repeatRule = ruleOf(repeat, said, parsed.date);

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

  function change(value: string) {
    setText(value);
    if (!value.trim()) setKeep([]);
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!parsed.title) return;
    const to = parsed.listId ?? listId;
    setWent(to === listId ? null : { title: parsed.title, listId: to });
    onAdd({
      title: parsed.title,
      listId: to,
      dueDate: parsed.date,
      repeat,
      repeatRule,
      assigneeIds,
    });
    change("");
  }
  return (
    <form className={styles.add} onSubmit={submit}>
      <div className={styles.inputRow}>
        <input
          ref={input}
          id={id}
          name="title"
          aria-label={label}
          placeholder={placeholder}
          required
          maxLength={200}
          autoComplete="off"
          value={text}
          onChange={(e) => change(e.target.value)}
        />
        <button type="submit">Add</button>
      </div>
      {kinds.length > 0 && (
        <ul className={styles.quickChips} aria-label="Read from your words">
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
      <MentionPicker
        text={text}
        parsed={parsed}
        members={members}
        className={styles.quickLists}
        onPick={(picked) => {
          change(picked);
          input.current?.focus();
        }}
      />
      {tag && offered.length > 0 && (
        <div className={styles.quickLists} role="group" aria-label="Lists for it">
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
      {/* Always on the page, so screen readers say what comes in it. */}
      <p className={styles.wentTo} role="status">
        {wentTo && (
          <>
            Added “{went!.title}” to{" "}
            {onShowList ? (
              <button type="button" onClick={() => onShowList(wentTo.id)}>
                {wentTo.name}
              </button>
            ) : (
              wentTo.name
            )}
          </>
        )}
      </p>
    </form>
  );
}
