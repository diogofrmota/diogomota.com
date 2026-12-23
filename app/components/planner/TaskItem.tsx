"use client";
import { useEffect, useId, useRef, useState, type CSSProperties, type MouseEvent, type PointerEvent } from "react";
import { Avatar } from "@/components/common/Avatar";
import { elastic } from "@/lib/motion";
import { memberName } from "@/lib/names";
import { GripIcon, RepeatIcon, TrashIcon } from "@/components/common/icons";
import { dateLabel, datePlus, localParts } from "@/lib/calendar";
import type { Group } from "@/lib/group-types";
import { repeatText, type Task } from "@/lib/task-types";
import { useSortableItem } from "./Sortable";
import { TaskLinks } from "./TaskLinks";
import styles from "./Tasks.module.css";

export type RowProps = {
  task: Task;
  group: Group;
  /** YYYY-MM-DD in the calendar's time zone. */ today: string;
  /** Just ticked off: shown ticked and crossed out, where it is, until it moves to Done. */ ticking?: boolean;
  /** On its way there: fading out. */ leaving?: boolean;
  /** When it comes in: its --delay, one row after another the first time the list shows (stagger). */
  enter?: CSSProperties;
  /** Its list's name, where the tasks of several are together. */
  list?: string;
  onToggle: (isComplete: boolean) => void;
  onOpen: () => void;
  onDelete: () => void;
  /** Behind the row, swiped right with a finger: Tomorrow, and To the other member. */
  swipeActions?: SwipeAction[];
};
export type SwipeAction = { label: string; /** The member's color, for To <them>. */ color?: string; run: () => void };
/** Each action behind the row is this wide. */
const actionWidth = 96;

/** "16 Dec", and its year when that isn't this one. */
export const shortDate = (date: string, today: string) =>
  dateLabel(date, {
    day: "numeric",
    month: "short",
    ...(date.slice(0, 4) !== today.slice(0, 4) && { year: "numeric" }),
  });

/** "Due today", "Due tomorrow", "Due 16 Dec", "Overdue · 12 Dec". */
export function dueText(date: string, today: string, isComplete: boolean) {
  if (date === today) return "Due today";
  if (date === datePlus(today, 1)) return "Due tomorrow";
  const label = shortDate(date, today);
  return date < today && !isComplete ? `Overdue · ${label}` : `Due ${label}`;
}

/** "Done today", "Done yesterday", "Done 16 Dec". */
function doneText(completedAt: string, today: string) {
  const { date } = localParts(completedAt);
  if (date >= today) return "Done today";
  return date === datePlus(today, -1) ? "Done yesterday" : `Done ${shortDate(date, today)}`;
}

// Swipe left with a finger (or pen) to delete; a mouse uses the delete button.
// Swipe right, where the row has actions behind it (`tray`, their width), and
// let go past half of them: they stay showing, until a tap elsewhere or a swipe
// back. The row has touch-action: pan-y, so vertical moves still scroll the
// page. It follows the finger (no transition while held); taken past where it
// can go, it rubber-bands; let go, it eases to where it stays.
function useSwipe(onSwipe: () => void, tray: number) {
  const [held, setHeld] = useState<number | null>(null);
  const [open, setOpen] = useState(false);
  const start = useRef<{ x: number; y: number; pointer: number; swiping: boolean; from: number } | null>(null);
  const swiped = useRef(false);
  // A tap anywhere but on this row (its actions included) puts them away.
  const id = useId();
  useEffect(() => {
    if (!open) return;
    function away(e: Event) {
      if (!(e.target as Element).closest?.(`[data-swipe-open="${id}"]`)) setOpen(false);
    }
    document.addEventListener("pointerdown", away, true);
    return () => document.removeEventListener("pointerdown", away, true);
  }, [open, id]);
  function cancel() {
    start.current = null;
    setHeld(null);
  }
  return {
    /** Where the row is: under the finger, or open, or 0. */
    offset: held ?? (open && tray ? tray : 0),
    held: held !== null,
    open: open && tray > 0 ? id : undefined,
    close: () => setOpen(false),
    handlers: {
      onPointerDown(e: PointerEvent<HTMLElement>) {
        swiped.current = false;
        if (e.pointerType === "mouse" || (e.target as Element).closest("[data-drag-handle]")) return;
        start.current = { x: e.clientX, y: e.clientY, pointer: e.pointerId, swiping: false, from: open ? tray : 0 };
      },
      onPointerMove(e: PointerEvent<HTMLElement>) {
        const s = start.current;
        if (!s || e.pointerId !== s.pointer) return;
        const dx = e.clientX - s.x,
          dy = e.clientY - s.y;
        if (!s.swiping) {
          if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
          // A scroll, or a swipe to the right with nothing behind: not ours.
          if (Math.abs(dy) >= Math.abs(dx) || (dx > 0 && !tray)) {
            start.current = null;
            return;
          }
          s.swiping = true;
          e.currentTarget.setPointerCapture(e.pointerId);
        }
        const x = s.from + dx,
          width = e.currentTarget.offsetWidth;
        // Open, it only closes; closed, left is free (to delete) and right goes as far as the actions.
        setHeld(s.from ? elastic(x, 0, tray, width) : x <= 0 ? x : elastic(x, 0, tray, width));
      },
      onPointerUp(e: PointerEvent<HTMLElement>) {
        const s = start.current;
        if (!s?.swiping) {
          start.current = null;
          return;
        }
        swiped.current = true;
        const x = s.from + e.clientX - s.x;
        cancel();
        if (!s.from && -x > Math.min(120, e.currentTarget.offsetWidth * 0.35)) onSwipe();
        else setOpen(tray > 0 && x > tray / 2);
      },
      onPointerCancel: cancel,
      // A swipe that ends on a button isn't a tap on it; with the actions out, a tap puts them away.
      onClickCapture(e: MouseEvent) {
        if (swiped.current || (open && tray)) {
          swiped.current = false;
          setOpen(false);
          e.preventDefault();
          e.stopPropagation();
        }
      },
    },
  };
}

export function TaskRow({
  task,
  group,
  today,
  ticking = false,
  leaving = false,
  enter,
  list,
  onToggle,
  onOpen,
  onDelete,
  swipeActions = [],
  sortable,
}: RowProps & { sortable?: ReturnType<typeof useSortableItem> }) {
  const swipe = useSwipe(onDelete, swipeActions.length * actionWidth);
  const members = group.members.filter((m) => task.assigneeIds.includes(m.id));
  // Done, when it was done says more than when it was due.
  const due = task.completedAt
    ? doneText(task.completedAt, today)
    : task.dueDate && dueText(task.dueDate, today, task.isComplete);
  return (
    <li
      ref={sortable?.ref}
      style={{ ...enter, ...sortable?.style }}
      className={`${styles.task} ${sortable?.isDragging ? styles.dragging : ""} ${task.isComplete || ticking ? styles.complete : ""} ${ticking ? styles.ticking : ""} ${leaving ? styles.leaving : ""}`}
      data-swipe-open={swipe.open}
    >
      {swipe.offset < 0 && (
        <div className={styles.swipeBehind} aria-hidden="true">
          <TrashIcon />
          Delete
        </div>
      )}
      {swipe.offset > 0 && (
        <div className={styles.swipeAhead}>
          {swipeActions.map((action) => (
            <button
              key={action.label}
              type="button"
              data-member={action.color ? "" : undefined}
              style={action.color ? ({ "--member-color": action.color } as CSSProperties) : undefined}
              onClick={() => {
                swipe.close();
                action.run();
              }}
            >
              {action.label}
            </button>
          ))}
        </div>
      )}
      <div
        className={`${styles.row} ${swipe.held ? styles.swiping : ""}`}
        style={swipe.offset ? { transform: `translateX(${swipe.offset}px)` } : undefined}
        {...swipe.handlers}
      >
        {sortable ? (
          <button type="button" className={styles.handle} aria-label={`Reorder ${task.title}`} {...sortable.handle}>
            <GripIcon />
          </button>
        ) : (
          <span className={styles.handle} />
        )}
        <label className={styles.check}>
          <input
            type="checkbox"
            checked={task.isComplete || ticking}
            aria-label={task.title}
            onChange={(e) => onToggle(e.target.checked)}
          />
        </label>
        {/* In one line, as far as it goes: the title, who it's for (their pictures),
            when it's due, how often it repeats and the notes; what doesn't fit goes under. */}
        <div className={styles.main}>
          <button type="button" className={styles.open} data-press="wide" onClick={onOpen}>
            <span className={styles.title}>{task.title}</span>
            {members.length > 0 && (
              <span className={styles.assignees}>
                {members.map((member) => (
                  <span
                    key={member.id}
                    className={styles.assignee}
                    title={memberName(member)}
                    style={{ "--member-color": member.color } as CSSProperties}
                  >
                    <Avatar
                      username={member.username}
                      name={member.name}
                      url={member.avatarUrl}
                      className={styles.taskAvatar}
                    />
                    <span className={styles.assigneeName}>{memberName(member)}</span>
                  </span>
                ))}
              </span>
            )}
            {due && (
              <span
                className={`${styles.meta} ${due.startsWith("Overdue") ? styles.overdue : due === "Due today" ? styles.dueToday : ""}`}
              >
                {due}
              </span>
            )}
            {task.repeat && (
              <span className={`${styles.meta} ${styles.repeat}`}>
                <RepeatIcon />
                {repeatText(task.repeat, task.repeatRule)}
              </span>
            )}
            {list && <span className={`${styles.meta} ${styles.inList}`}>{list}</span>}
            {task.notes && <span className={styles.notes}>{task.notes}</span>}
          </button>
          <TaskLinks title={task.title} notes={task.notes} />
        </div>
        <button type="button" className={styles.rowDelete} aria-label={`Delete ${task.title}`} onClick={onDelete}>
          <TrashIcon />
        </button>
      </div>
    </li>
  );
}

export function SortableTask(props: RowProps) {
  const sortable = useSortableItem(props.task.id);
  return <TaskRow {...props} sortable={sortable} />;
}
