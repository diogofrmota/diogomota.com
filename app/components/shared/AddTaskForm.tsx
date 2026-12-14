"use client";
import { useMemo, useRef, useState, type FormEvent } from "react";
import { CloseIcon } from "@/components/common/icons";
import { localParts } from "@/lib/calendar";
import { memberName } from "@/lib/names";
import { foldText, parseQuickAdd, type QuickAddKind } from "@/lib/quick-add";
import type { Space } from "@/lib/space-types";
import { repeatNames, type Repeat, type TaskList } from "@/lib/task-types";
import { dueText } from "./TaskItem";
import styles from "./Tasks.module.css";

/** A task as quick add read it: "Pay rent every month on the 1st #home". */
export type NewTask = {
  title: string;
  listId: string;
  dueDate: string | null;
  repeat: Repeat | null;
  assigneeIds: string[];
};

// A # being typed at the end, for the lists to pick from.
const typingTag = /(?<![\p{L}\p{N}])#([\p{L}\p{N}_-]*)$/u;

/**
 * A new task, in plain words: what they say besides the title (when it's due,
 * how often, for whom, which list: lib/quick-add.ts) shows under the field as
 * it's typed, each with an × that keeps those words in the title instead. A #
 * that names no list offers the lists. Added with Enter or Add; the field
 * empties for the next one. The list's own form, and one at the foot of each
 * board column.
 */
export function AddTaskForm({
  label,
  placeholder = label,
  id,
  listId,
  lists,
  space,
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
  space: Space;
  userId: string;
  onAdd: (task: NewTask) => void;
}) {
  const [text, setText] = useState("");
  // Words the reading took that are the title's after all (a chip's ×).
  const [keep, setKeep] = useState<string[]>([]);
  const input = useRef<HTMLInputElement>(null);
  const today = localParts(new Date()).date;
  const members = useMemo(
    () => space.members.map((member) => ({ id: member.id, name: memberName(member) })),
    [space.members],
  );
  const parsed = useMemo(
    () => parseQuickAdd(text, { today, userId, members, lists, keep, times: false }),
    [text, today, userId, members, lists, keep],
  );
  const assigneeIds = parsed.people?.everyone ? space.members.map((member) => member.id) : (parsed.people?.ids ?? []);

  // What each kind of words says, in a chip.
  function meaning(kind: QuickAddKind) {
    switch (kind) {
      case "date":
        return parsed.date && dueText(parsed.date, today, false);
      case "repeat": {
        // "every month on the 1st", "every tuesday": the day it starts on is the repeat's words too.
        const from = parsed.date && !parsed.tokens.some((token) => token.kind === "date");
        return (
          parsed.repeat && `${repeatNames[parsed.repeat]}${from ? ` · ${dueText(parsed.date!, today, false)}` : ""}`
        );
      }
      case "people":
        if (parsed.people?.everyone) return space.members.length === 2 ? "For both of you" : "For everyone";
        return `For ${assigneeIds
          .map((id) => (id === userId ? "you" : memberName(space.members.find((m) => m.id === id)!)))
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
    onAdd({
      title: parsed.title,
      listId: parsed.listId ?? listId,
      dueDate: parsed.date,
      repeat: parsed.repeat,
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
            const words = parsed.tokens.filter((token) => token.kind === kind).map((token) => token.text);
            return (
              <li key={kind}>
                {meaning(kind)}
                <button
                  type="button"
                  aria-label={`Keep “${words.join(" ")}” in the title`}
                  onClick={() => setKeep((kept) => [...kept, ...words])}
                >
                  <CloseIcon />
                </button>
              </li>
            );
          })}
        </ul>
      )}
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
    </form>
  );
}
