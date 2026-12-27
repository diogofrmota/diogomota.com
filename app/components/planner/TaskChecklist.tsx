"use client";
import { useRef, useState, type ClipboardEvent, type KeyboardEvent } from "react";
import { newId } from "@/components/common/changes";
import { CloseIcon } from "@/components/common/icons";
import { InlineUndo } from "@/components/common/InlineUndo";
import { IconButton } from "@/components/common/parts";
import { useUndo } from "@/components/common/Undo";
import { Button } from "@/components/common/ui";
import { useCommitOnLeave } from "@/hooks/useCommitOnLeave";
import {
  checklistDone,
  checklistMax,
  checklistTitleMax,
  pastedTasks,
  type ChecklistChange,
  type ChecklistItem,
} from "@/lib/task-types";
import { TaskCheck } from "./TaskItem";
import styles from "./TaskChecklist.module.css";

const oneLine = (text: string) => text.replace(/\s+/g, " ").trim().slice(0, checklistTitleMax);

/** Enter leaves the field, which saves it: it would send the form it is in. */
function leaveOnEnter(e: KeyboardEvent<HTMLInputElement>) {
  if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
  e.preventDefault();
  e.currentTarget.blur();
}

/** One of them: its tick, its words, changed where they are, and its ×. */
function Item({
  item,
  onChange,
  onDelete,
}: {
  item: ChecklistItem;
  onChange: (change: Omit<ChecklistChange, "id">) => void;
  onDelete: () => void;
}) {
  const [typed, setTyped] = useState<string | null>(null);
  function save() {
    if (typed === null) return;
    const title = oneLine(typed);
    setTyped(null);
    // Emptied: as it was. The × deletes it.
    if (title && title !== item.title) onChange({ title });
  }
  useCommitOnLeave(save);
  return (
    <li className={styles.item} data-item={item.id}>
      <TaskCheck label={item.title} checked={item.done} onChange={(done) => onChange({ done })} />
      <input
        className={styles.words}
        aria-label={`Change ${item.title}`}
        value={typed ?? item.title}
        maxLength={checklistTitleMax}
        data-done={item.done || undefined}
        enterKeyHint="done"
        autoComplete="off"
        onChange={(e) => setTyped(e.target.value)}
        onBlur={save}
        onKeyDown={leaveOnEnter}
      />
      <IconButton label={`Delete ${item.title}`} onClick={onDelete}>
        <CloseIcon />
      </IconButton>
    </li>
  );
}

/**
 * A task's checklist, on its page: each item ticked, reworded and deleted where it
 * is, and more added at its end, one after another with Enter, or a list pasted.
 * Every change is saved at once, unlike the page's fields, so what two people tick in
 * it is never one's or the other's (lib/task-types.ts, applyChecklist). Deleting has its Undo here.
 */
export function TaskChecklist({
  items,
  onChange,
}: {
  items: readonly ChecklistItem[];
  onChange: (changes: ChecklistChange[]) => void;
}) {
  const [text, setText] = useState("");
  const undo = useUndo();
  const list = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const shown = items.filter((item) => item.id !== undo.pending?.id);
  const done = checklistDone(shown);
  const room = checklistMax - items.length;

  function add(titles: readonly string[]) {
    const added = titles.map(oneLine).filter(Boolean).slice(0, room);
    if (added.length) onChange(added.map((title) => ({ id: newId(), title, done: false })));
    setText("");
  }
  // Typed, and the page closed: added too.
  useCommitOnLeave(() => {
    if (text.trim()) add([text]);
  });
  function paste(e: ClipboardEvent<HTMLInputElement>) {
    const lines = text.trim() ? null : pastedTasks(e.clipboardData.getData("text/plain"));
    if (!lines) return;
    e.preventDefault();
    add(lines);
  }
  function remove(item: ChecklistItem) {
    const next = shown[shown.indexOf(item) + 1] ?? shown[shown.indexOf(item) - 1];
    undo.schedule({
      id: item.id,
      label: `Deleted “${item.title}”`,
      commit: () => onChange([{ id: item.id, deleted: true }]),
    });
    // Its × is gone: on to the one after it.
    const box = next && list.current?.querySelector<HTMLElement>(`[data-item="${next.id}"] input`);
    (box ?? list.current)?.focus({ preventScroll: true });
  }

  return (
    <div ref={list} className={styles.checklist} role="group" aria-label="Checklist" tabIndex={-1}>
      {shown.length > 0 && (
        <>
          <p className={styles.count} role="status">
            {done} of {shown.length} done
          </p>
          <ul>
            {shown.map((item) => (
              <Item
                key={item.id}
                item={item}
                onChange={(change) => onChange([{ id: item.id, ...change }])}
                onDelete={() => remove(item)}
              />
            ))}
          </ul>
        </>
      )}
      {undo.pending?.id && (
        <InlineUndo undo={undo} id={undo.pending.id}>
          {undo.pending.label}
        </InlineUndo>
      )}
      {room > 0 && (
        <div className={styles.add}>
          <input
            ref={field}
            className={styles.words}
            aria-label="Add to the checklist"
            placeholder={shown.length ? "Add an item" : "Add a checklist"}
            value={text}
            maxLength={checklistTitleMax}
            enterKeyHint="enter"
            autoComplete="off"
            onChange={(e) => setText(e.target.value)}
            onPaste={paste}
            onKeyDown={(e) => {
              if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
              e.preventDefault();
              add([text]);
            }}
          />
          {text.trim() && (
            <Button
              variant="quiet"
              onClick={() => {
                add([text]);
                field.current?.focus();
              }}
            >
              Add
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
