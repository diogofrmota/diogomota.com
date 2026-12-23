import { datePlus } from "./calendar";
import { foldText } from "./quick-add";

/** How often a repeating task comes back (018_repeating_tasks.sql). */
export const repeats = ["daily", "weekly", "monthly", "yearly"] as const;
export type Repeat = (typeof repeats)[number];
export const repeatNames: Record<Repeat, string> = {
  daily: "Every day",
  weekly: "Every week",
  monthly: "Every month",
  yearly: "Every year",
};

export type Task = {
  id: string;
  listId: string;
  title: string;
  notes: string;
  /** YYYY-MM-DD, a calendar date without a time zone. */
  dueDate: string | null;
  /** The first of assigneeIds (lib/tasks.ts): a task had one assignee before 021. */
  assigneeId: string | null;
  /** Who it's for (task_assignees). */
  assigneeIds: string[];
  isComplete: boolean;
  /** Ticked off, a repeating task comes back with its next due date (nextDue) instead of moving to Done. */
  repeat: Repeat | null;
  /**
   * The day of the month it is due on, repeating monthly or yearly: 31, though it's due on 28 February
   * (035_task_repeat_day.sql). Null, or not sent, from before it was kept.
   */
  repeatDay?: number | null;
};
/** Tasks in position order, done ones included (the view splits them off). */
export type TaskList = { id: string; name: string; tasks: Task[] };
export type TaskFields = Partial<
  Pick<Task, "title" | "notes" | "dueDate" | "assigneeId" | "assigneeIds" | "isComplete" | "repeat">
> & {
  expectedDueDate?: string | null;
  /** Only Undo says it, putting back a task's due date: otherwise it follows from the date. */
  repeatDay?: number | null;
};

const dayOf = (date: string) => Number(date.slice(8));
const lastDayOf = (date: string) =>
  new Date(Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)), 0)).getUTCDate();
/** The day of the month to go by, when it is one that can be due on `date`: the 31st on 28 February, not on the 10th. */
const keptDay = (day: number | null | undefined, date: string | null) =>
  day && date && Math.min(day, lastDayOf(date)) === dayOf(date) ? day : null;

/** The day of the month a task due on `dueDate` repeats on (Task.repeatDay): the one it had, if it can be due then. */
export function repeatDayOf(repeat: Repeat | null, dueDate: string | null, had?: number | null): number | null {
  if (!dueDate || (repeat !== "monthly" && repeat !== "yearly")) return null;
  return keptDay(had, dueDate) ?? dayOf(dueDate);
}

function addPeriod(date: string, repeat: Repeat, day: number): string {
  const value = new Date(`${date}T12:00:00Z`);
  if (repeat === "daily") value.setUTCDate(value.getUTCDate() + 1);
  else if (repeat === "weekly") value.setUTCDate(value.getUTCDate() + 7);
  else {
    // That day of the next month or year, or its last day when that one is shorter (31 Jan, 28 Feb, 31 Mar).
    value.setUTCDate(1);
    if (repeat === "monthly") value.setUTCMonth(value.getUTCMonth() + 1);
    else value.setUTCFullYear(value.getUTCFullYear() + 1);
    const last = new Date(Date.UTC(value.getUTCFullYear(), value.getUTCMonth() + 1, 0)).getUTCDate();
    value.setUTCDate(Math.min(day, last));
  }
  return value.toISOString().slice(0, 10);
}

/**
 * When a repeating task is due next, once it is ticked off on `today`: a period
 * after its due date (after today, without one), skipping the periods already
 * past, so bins due on Monday and done late on Tuesday are due next Monday.
 * `repeatDay` is the task's: rent on the 31st, due on 28 February, is next due on 31 March.
 */
export function nextDue(repeat: Repeat, dueDate: string | null, today: string, repeatDay?: number | null): string {
  const day = keptDay(repeatDay, dueDate) ?? dayOf(dueDate ?? today);
  let next = addPeriod(dueDate ?? today, repeat, day);
  while (next <= today) next = addPeriod(next, repeat, day);
  return next;
}

/**
 * A task with `fields` changed, on `today`: ticking off a repeating task moves its
 * due date on and leaves it to do. Used by the API and by the optimistic update.
 */
export function applyTaskFields(task: Task, fields: TaskFields, today: string): Task {
  const { expectedDueDate, ...changes } = fields;
  if (fields.isComplete && task.repeat && expectedDueDate !== undefined && expectedDueDate !== task.dueDate)
    return task;
  const next = { ...task, ...changes };
  if (fields.assigneeIds !== undefined) {
    next.assigneeIds = [...new Set(fields.assigneeIds)];
    next.assigneeId = next.assigneeIds[0] ?? null;
  } else if (fields.assigneeId !== undefined) {
    next.assigneeIds = fields.assigneeId ? [fields.assigneeId] : [];
  }
  if (fields.repeatDay === undefined && (fields.dueDate !== undefined || fields.repeat !== undefined))
    next.repeatDay = repeatDayOf(next.repeat, next.dueDate, task.repeatDay);
  if (next.repeat && next.isComplete && !task.isComplete) {
    return {
      ...next,
      isComplete: false,
      dueDate: nextDue(next.repeat, next.dueDate, today, next.repeatDay),
      // The day it was due on (today's, without a due date), for a task from before it was kept too.
      repeatDay: repeatDayOf(next.repeat, next.dueDate ?? today, next.repeatDay),
    };
  }
  return next;
}

// Moves `id` to just before `beforeId`, or to the end when it is null. Used by
// the API and by the optimistic update, so both agree on the new order. Null
// when either item is missing (someone else changed the list meanwhile).
export function moveBefore<T extends { id: string }>(
  items: readonly T[],
  id: string,
  beforeId: string | null,
): T[] | null {
  const item = items.find((i) => i.id === id);
  const rest = items.filter((i) => i.id !== id);
  const index = beforeId === null ? rest.length : rest.findIndex((i) => i.id === beforeId);
  if (!item || index < 0) return null;
  return [...rest.slice(0, index), item, ...rest.slice(index)];
}

/**
 * Open tasks due today or before that are the user's or nobody's, as home's icon
 * counts them (lib/badges.ts), and whether any is overdue.
 */
export function dueTasks(tasks: readonly Task[], userId: string, today: string) {
  const due = tasks.filter(
    (task) =>
      !task.isComplete &&
      !!task.dueDate &&
      task.dueDate <= today &&
      (!task.assigneeIds.length || task.assigneeIds.includes(userId)),
  );
  return { count: due.length, overdue: due.some((task) => task.dueDate! < today) };
}

// --- The board's filters (components/shared/TaskBoard.tsx) ---------------------

export type TaskFilters = {
  search: string;
  /** A member's id, "nobody", or "" for anyone. */
  who: string;
  when: "" | "overdue" | "today" | "week" | "none";
};
export const noFilters: TaskFilters = { search: "", who: "", when: "" };

/**
 * Whether a task shows with these filters, or null while none is on. The search
 * looks in titles and notes, ignoring case and accents; "this week" runs from
 * today to Sunday.
 */
export function taskFilter(filters: TaskFilters, today: string): ((task: Task) => boolean) | null {
  const search = foldText(filters.search.trim());
  if (!search && !filters.who && !filters.when) return null;
  const sunday = datePlus(today, (7 - new Date(`${today}T12:00:00Z`).getUTCDay()) % 7);
  return (task) => {
    if (search && !foldText(`${task.title}\n${task.notes}`).includes(search)) return false;
    if (filters.who === "nobody" ? task.assigneeIds.length > 0 : filters.who && !task.assigneeIds.includes(filters.who))
      return false;
    const due = task.dueDate;
    switch (filters.when) {
      case "overdue":
        return !!due && due < today && !task.isComplete;
      case "today":
        return due === today;
      case "week":
        return !!due && due >= today && due <= sunday;
      case "none":
        return !due;
      default:
        return true;
    }
  };
}
