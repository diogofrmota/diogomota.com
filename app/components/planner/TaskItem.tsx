"use client";
import { memo, type CSSProperties, type ReactNode } from "react";
import { sparkle } from "@/components/common/confetti";
import { DoneIcon, GripIcon, NoteIcon, RepeatIcon, TrashIcon } from "@/components/common/icons";
import { InlineUndo } from "@/components/common/InlineUndo";
import { stagger } from "@/components/common/motion";
import type { useUndo } from "@/components/common/Undo";
import ui from "@/components/common/ui.module.css";
import type { Group } from "@/lib/group-types";
import { linkParts } from "@/lib/linkify";
import { memberName } from "@/lib/names";
import { checklistDone, repeatText, type ChecklistItem, type Task } from "@/lib/task-types";
import { Row } from "./parts/layout";
import { memberStyle, peopleOf } from "./parts/member-color";
import { MemberCircle, People } from "./parts/MemberCircle";
import { useSortableItem, type DragHandle } from "./Sortable";
import { dayText, doneText } from "./task-dates";
import { TaskLinks } from "./TaskLinks";
import { useSwipe } from "./TaskSwipe";
import styles from "./TaskItem.module.css";

type Member = Group["members"][number];

/** What a row can do. The same ones for as long as the list is there: a row is only drawn again when it changes. */
export type RowActions = {
  toggle: (task: Task, isComplete: boolean) => void;
  open: (task: Task) => void;
  remove: (task: Task) => void;
  tomorrow: (task: Task) => void;
  give: (task: Task, to: Member) => void;
};
export type RowProps = {
  task: Task;
  group: Group;
  /** YYYY-MM-DD in the calendar's time zone. */ today: string;
  /** Just ticked off: shown ticked and crossed out, where it is, until it moves to Done. */ ticking?: boolean;
  /** On its way there: fading out. */ leaving?: boolean;
  /** Someone else's tick, a moment ago. */ by?: Member;
  /** Which one it is, while the rows come in one after another (stagger). */ index?: number;
  /** Its list's name, where the tasks of several are together. */ list?: string;
  /** Under a heading that says it is overdue. */ underDue?: boolean;
  /** In a group of two, the other one: a task swiped right can go to them. */ other?: Member;
  /** Its own Undo, while it waits. */ undo?: ReturnType<typeof useUndo>;
  act: RowActions;
};

/** Each action behind the row is this wide. */
const actionWidth = 96;
const firstName = (member: Member) => memberName(member).split(/\s+/)[0];

/** A box to tick, drawn: a circle of 24px in a target of 44px, its tick drawn as it is ticked. */
export function TaskCheck({
  label,
  checked,
  ticking = false,
  by,
  onChange,
}: {
  label: string;
  checked: boolean;
  ticking?: boolean;
  by?: Member;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label
      className={styles.check}
      data-ticking={ticking || undefined}
      data-no-drag=""
      style={by && memberStyle(by.color)}
    >
      <input
        type="checkbox"
        checked={checked}
        aria-label={label}
        onChange={(e) => {
          if (e.target.checked) {
            navigator.vibrate?.(10);
            sparkle(e.target.nextElementSibling);
          }
          onChange(e.target.checked);
        }}
      />
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="m7 12.5 3.4 3.4L17 9.2" pathLength="1" />
      </svg>
    </label>
  );
}

/** The first words of the notes, in one line, without the links, which have their own. */
const noteText = (notes: string) =>
  linkParts(notes)
    .map(({ text, href }) => (href ? " " : text))
    .join("")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 140);

/** How far its checklist is: "2/5", with a small bar. */
function Steps({ items }: { items: readonly ChecklistItem[] }) {
  const done = checklistDone(items);
  return (
    <span className={`${styles.withIcon} ${styles.steps}`} data-all={done === items.length || undefined}>
      <DoneIcon />
      <span className={ui.srOnly}>
        {done} of {items.length} done
      </span>
      <span aria-hidden="true">
        {done}/{items.length}
      </span>
      <span className={styles.bar} aria-hidden="true">
        <span style={{ "--share": done / items.length } as CSSProperties} />
      </span>
    </span>
  );
}

/** The second line, always in this order: when, its checklist, how often, which list, the note, a link. Null with none of them. */
function secondLine({ task, today, list, underDue, by }: RowProps): ReactNode {
  if (by) return <span>{firstName(by)} ticked this off</span>;
  const { dueDate, repeat, completedAt } = task;
  const overdue = !!dueDate && dueDate < today && !task.isComplete;
  const note = noteText(task.notes);
  const hasLink = /[^\s]\.[^\s]/.test(task.title + task.notes);
  const checklist = task.checklist ?? [];
  if (!completedAt && !dueDate && !checklist.length && !repeat && !list && !note && !hasLink) return null;
  return (
    <span className={styles.line}>
      {completedAt ? (
        // Done, when it was done says more than when it was due.
        <span>{doneText(completedAt, today)}</span>
      ) : (
        dueDate && (
          <span data-due={overdue ? "overdue" : dueDate === today && !task.isComplete ? "today" : undefined}>
            {overdue && <span className={underDue ? ui.srOnly : undefined}>Overdue · </span>}
            {dayText(dueDate, today)}
          </span>
        )
      )}
      {checklist.length > 0 && <Steps items={checklist} />}
      {repeat && (
        <span className={styles.withIcon}>
          <RepeatIcon />
          {repeatText(repeat, task.repeatRule)}
        </span>
      )}
      {list && <span className={styles.listName}>{list}</span>}
      {note && (
        <span className={`${styles.withIcon} ${styles.note}`}>
          <NoteIcon />
          <span>{note}</span>
        </span>
      )}
      <TaskLinks title={task.title} notes={task.notes} most={1} />
    </span>
  );
}

/** What is in a row's <li>, drawn again only when something of it changes: a list can have hundreds. */
const TaskBody = memo(function TaskBody({
  handle,
  lifted = false,
  ...props
}: Omit<RowProps, "leaving" | "index"> & { handle?: DragHandle; lifted?: boolean }) {
  const { task, group, ticking = false, by, other, undo, act } = props;
  const canGive = other && !(task.assigneeIds.length === 1 && task.assigneeIds[0] === other.id);
  // Behind the row, swiped right with a finger.
  const swipeActions = task.isComplete || by ? [] : canGive ? [undefined, other] : [undefined];
  const swipe = useSwipe(() => act.remove(task), swipeActions.length * actionWidth, lifted);
  const done = task.isComplete || ticking || !!by;
  const who = peopleOf(task.assigneeIds, group);
  return (
    <>
      {handle && (
        <button type="button" className={styles.handle} aria-label={`Reorder ${task.title}`} {...handle}>
          <GripIcon />
        </button>
      )}
      <div className={styles.frame} data-swipe-open={swipe.open}>
        {swipe.offset < 0 && (
          <div className={styles.swipeBehind} aria-hidden="true">
            <TrashIcon />
            Delete
          </div>
        )}
        {swipe.offset > 0 && (
          <div className={styles.swipeAhead}>
            {swipeActions.map((to) => (
              <button
                key={to?.id ?? "tomorrow"}
                type="button"
                data-member={to ? "" : undefined}
                style={to && memberStyle(to.color)}
                onClick={() => {
                  swipe.close();
                  if (to) act.give(task, to);
                  else act.tomorrow(task);
                }}
              >
                {to ? `To ${firstName(to)}` : "Tomorrow"}
              </button>
            ))}
          </div>
        )}
        <div
          className={styles.slide}
          data-held={swipe.held || undefined}
          data-moved={swipe.offset ? "" : undefined}
          style={swipe.offset ? { transform: `translateX(${swipe.offset}px)` } : undefined}
          {...swipe.handlers}
        >
          <Row
            id={task.id}
            className={styles.row}
            done={done}
            lead={
              <TaskCheck
                label={task.title}
                checked={done}
                ticking={ticking || !!by}
                by={by}
                onChange={(isComplete) => act.toggle(task, isComplete)}
              />
            }
            title={task.title}
            line={secondLine(props)}
            people={
              by ? (
                <MemberCircle member={by} named />
              ) : (
                (who.together || who.members.length > 0) && <People who={who} max={2} named />
              )
            }
            onOpen={() => act.open(task)}
            end={
              undo && (
                <div className={styles.undo}>
                  <InlineUndo undo={undo} id={task.id}>
                    {undo.pending?.label}
                  </InlineUndo>
                </div>
              )
            }
          />
        </div>
      </div>
      <button
        type="button"
        className={styles.remove}
        aria-label={`Delete ${task.title}`}
        onClick={() => act.remove(task)}
      >
        <TrashIcon />
      </button>
    </>
  );
});

const look = ({ index, leaving }: RowProps): { style?: CSSProperties; "data-leaving"?: true } => ({
  style: index === undefined ? undefined : stagger(index, false),
  "data-leaving": leaving || undefined,
});
/** Without what only the <li> goes by: its body isn't drawn again for it. */
function bodyOf(props: RowProps): Omit<RowProps, "leaving" | "index"> {
  const body = { ...props };
  delete body.leaving;
  delete body.index;
  return body;
}

/** A task in a list that isn't put in order here: due, done, found. */
export const TaskRow = memo(function TaskRow(props: RowProps) {
  return (
    <li className={styles.item} {...look(props)}>
      <TaskBody {...bodyOf(props)} />
    </li>
  );
});

/**
 * A task that is dragged to its place: with a finger, held for a moment, anywhere on it;
 * by its handle with a mouse (`anywhere`: a board's card, by all of it) or the keyboard.
 */
export const SortableTask = memo(function SortableTask({
  anywhere = false,
  ...props
}: RowProps & { anywhere?: boolean }) {
  const { ref, style, isDragging, handle, touch, mouse } = useSortableItem(props.task.id);
  const { style: enter, ...rest } = look(props);
  return (
    <li
      ref={ref}
      className={styles.item}
      data-dragging={isDragging || undefined}
      style={{ ...enter, ...style }}
      {...rest}
      {...touch}
      {...(anywhere && mouse)}
    >
      <TaskBody {...bodyOf(props)} handle={handle} lifted={isDragging} />
    </li>
  );
});
