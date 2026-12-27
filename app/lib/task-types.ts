import { datePlus } from "./calendar";
import { foldText } from "./quick-add";

/** How often a repeating task comes back (018_repeating_tasks.sql): with a RepeatRule, the unit of it. */
export const repeats = ["daily", "weekly", "monthly", "yearly"] as const;
export type Repeat = (typeof repeats)[number];
const repeatNames: Record<Repeat, string> = {
  daily: "Every day",
  weekly: "Every week",
  monthly: "Every month",
  yearly: "Every year",
};
/** More than every one of `repeat` (042): every so many of them, and with "weekly" on which days (0 is Sunday). */
export type RepeatRule = {
  every: number;
  /** In the week's order, from Monday. Empty: the day of its due date. */
  weekdays: number[];
};
/** The most weeks (or days, months, years) between two. */
export const everyMax = 99;
export const workdays = [1, 2, 3, 4, 5];
/** The week's days from Monday, 0 being Sunday. */
export const weekFromMonday = [1, 2, 3, 4, 5, 6, 0];
const dayNames = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
export const weekdayName = (day: number) => dayNames[day];
const unitNames: Record<Repeat, string> = { daily: "days", weekly: "weeks", monthly: "months", yearly: "years" };

/** "Every week", "Every 2 weeks", "On weekdays", "Every Mon and Thu", "Every 2 weeks on Mon and Thu". */
export function repeatText(repeat: Repeat, rule?: RepeatRule | null): string {
  if (!rule) return repeatNames[repeat];
  const { every, weekdays } = rule;
  const often = every > 1 ? `Every ${every} ${unitNames[repeat]}` : repeatNames[repeat];
  if (repeat !== "weekly" || !weekdays.length) return often;
  const isWorkdays = weekdays.join() === workdays.join();
  if (isWorkdays && every === 1) return "On weekdays";
  const names = weekdays.map((day) => (weekdays.length > 1 ? dayNames[day].slice(0, 3) : dayNames[day]));
  const days = isWorkdays ? "weekdays" : [names.slice(0, -1).join(", "), names.at(-1)].filter(Boolean).join(" and ");
  return every > 1 ? `${often} on ${days}` : `Every ${days}`;
}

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
  /** How it repeats, when that is more than `repeat` says. Null, or not sent: just `repeat`. */
  repeatRule?: RepeatRule | null;
  /** This occurrence alone was moved to dueDate: the day it was due on, which the next ones go by. */
  movedFrom?: string | null;
  /** When it was ticked off, a UTC instant. Null, or not sent: to do, or done before this was kept. */
  completedAt?: string | null;
  /** Who ticked it off in the last minute; not sent otherwise. */
  tickedBy?: string;
  /** Its smaller steps, in order. Not sent, or empty: none. */
  checklist?: ChecklistItem[];
};
export type ChecklistItem = { id: string; title: string; done: boolean };
/** What changes in a checklist, an item at a time: one that isn't there is added with both its title and `done`. */
export type ChecklistChange = { id: string; title?: string; done?: boolean; deleted?: boolean };
/** The most items in one, and the longest each is. */
export const checklistMax = 100;
export const checklistTitleMax = 200;

/**
 * A checklist with these changes, so what two people change in different items is all
 * kept. Safe to repeat; and a tick or new words for an item deleted meanwhile don't bring it back.
 */
export function applyChecklist(items: readonly ChecklistItem[], changes: readonly ChecklistChange[]): ChecklistItem[] {
  let next = [...items];
  for (const { id, title, done, deleted } of changes) {
    if (deleted) next = next.filter((item) => item.id !== id);
    else if (next.some((item) => item.id === id))
      next = next.map((item) => (item.id === id ? { id, title: title ?? item.title, done: done ?? item.done } : item));
    else if (title !== undefined && done !== undefined && next.length < checklistMax) next.push({ id, title, done });
  }
  return next;
}
/** How many of them are done. */
export const checklistDone = (items: readonly ChecklistItem[]) => items.filter((item) => item.done).length;

/** Tasks in position order, done ones included (the view splits them off). */
export type TaskList = { id: string; name: string; tasks: Task[] };
export type TaskFields = Partial<
  Pick<Task, "title" | "notes" | "dueDate" | "assigneeId" | "assigneeIds" | "isComplete" | "repeat" | "repeatRule">
> & {
  /** With isComplete: the due date it was ticked off for, so a tick sent twice counts once. */
  expectedDueDate?: string | null;
  /** With isComplete: when it was ticked, a UTC instant, which may be days before it is sent. */
  tickedAt?: string;
  /** With dueDate: only this occurrence goes to it, and the next ones go by this day (Task.movedFrom). */
  movedFrom?: string | null;
  /** Only Undo says it, putting back a task's due date: otherwise it follows from the date. */
  repeatDay?: number | null;
  /** What changes in its checklist (applyChecklist). */
  checklistChange?: ChecklistChange[];
};

/** The parts of a task that a form changes, as they are said. How it repeats is one, with its rule. */
export const taskParts = { title: "title", dueDate: "date", repeat: "repeat", assigneeIds: "people", notes: "notes" };
export type TaskPart = keyof typeof taskParts;
export const taskPartNames = Object.keys(taskParts) as TaskPart[];

/** What a part says, to compare: people in any order, a rule that says no more than its repeat as none. */
function partOf(task: TaskFields, part: TaskPart, date: string | null): string | null | undefined {
  if (part === "assigneeIds") return task.assigneeIds && [...new Set(task.assigneeIds)].sort().join();
  if (part !== "repeat") return task[part];
  const rule = ruleOf(task.repeat ?? null, task.repeatRule, date);
  return [task.repeat ?? "never", rule?.every ?? 1, ...(rule?.weekdays ?? [])].join();
}

/**
 * The parts someone else changed since `was` that `mine` changes too, each their own way:
 * saved now, theirs would be lost. Only the ones `was` speaks of. Asked by the form,
 * to show both, and by the API as it saves (lib/tasks.ts).
 */
export function clashes(now: Task, mine: TaskFields, was: TaskFields): TaskPart[] {
  const date = mine.dueDate === undefined ? now.dueDate : mine.dueDate;
  return taskPartNames.filter((part) => {
    if (mine[part] === undefined || was[part] === undefined) return false;
    const theirs = partOf(now, part, date);
    return theirs !== partOf(was, part, date) && theirs !== partOf(mine, part, date);
  });
}

/** "The date and notes". */
export const partsText = (parts: readonly TaskPart[]) =>
  `The ${new Intl.ListFormat("en-GB").format(parts.map((part) => taskParts[part]))}`;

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

const dayMs = 86_400_000;
const numberOf = (date: string) => Date.parse(`${date}T00:00:00Z`) / dayMs;
const dateOf = (number: number) => new Date(number * dayMs).toISOString().slice(0, 10);
/** 0 is Sunday. */
const weekdayOf = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay();
const fromMonday = (day: number) => (day + 6) % 7;

/**
 * A rule as it is kept: its days in order, none but for weeks, and null when it
 * says no more than `repeat` does for a task due on `date` (every Monday, due on a Monday).
 */
export function ruleOf(
  repeat: Repeat | null,
  rule: RepeatRule | null | undefined,
  date: string | null,
): RepeatRule | null {
  if (!repeat || !rule) return null;
  let weekdays = repeat === "weekly" ? [...new Set(rule.weekdays)].sort((a, b) => fromMonday(a) - fromMonday(b)) : [];
  if (weekdays.length === 1 && date && weekdayOf(date) === weekdays[0]) weekdays = [];
  return rule.every > 1 || weekdays.length ? { every: rule.every, weekdays } : null;
}

/** What the next due date follows from. */
type Repeating = Pick<Task, "dueDate" | "repeatRule" | "movedFrom" | "repeatDay"> & { repeat: Repeat };

/**
 * When a repeating task is due next, once it is ticked off on `today`: the first
 * of its days after both today and its due date, counting from the day it was due
 * (from today, without one), so bins due on Monday and done late on Tuesday are
 * due next Monday. So are they when that Monday's were moved to Tuesday (movedFrom).
 * `repeatDay` is the task's: rent on the 31st, due on 28 February, is next due on 31 March.
 */
export function nextDue({ repeat, repeatRule, dueDate, movedFrom, repeatDay }: Repeating, today: string): string {
  const from = movedFrom ?? dueDate ?? today;
  const after = dueDate && dueDate > today ? dueDate : today;
  const { every, weekdays } = repeatRule ?? { every: 1, weekdays: [] };
  if (repeat === "daily" || (repeat === "weekly" && !weekdays.length)) {
    const step = every * (repeat === "daily" ? 1 : 7);
    const start = numberOf(from);
    return dateOf(start + step * Math.max(1, Math.floor((numberOf(after) - start) / step) + 1));
  }
  if (repeat === "weekly") {
    // Its weeks are every so many from the one it was due in; the days are in each.
    const step = every * 7;
    const past = Math.max(numberOf(after), numberOf(from));
    const monday = numberOf(from) - fromMonday(weekdayOf(from));
    const week = monday + step * Math.floor((past - monday) / step);
    const days = weekdays.map(fromMonday).sort((a, b) => a - b);
    const next = [week, week + step].flatMap((start) => days.map((day) => start + day)).find((day) => day > past);
    return dateOf(next!);
  }
  // That day of the month or year, or its last day when that one is shorter (31 Jan, 28 Feb, 31 Mar).
  const day = keptDay(repeatDay, from) ?? dayOf(from);
  const step = every * (repeat === "monthly" ? 1 : 12);
  for (let months = step; ; months += step) {
    const first = new Date(Date.UTC(Number(from.slice(0, 4)), Number(from.slice(5, 7)) - 1 + months, 1));
    const month = first.toISOString().slice(0, 8);
    const next = `${month}${String(Math.min(day, lastDayOf(`${month}01`))).padStart(2, "0")}`;
    if (next > after) return next;
  }
}

/**
 * A task with `fields` changed, on `today` (for a tick, the day it was ticked): ticking
 * off a repeating task moves its due date on and leaves it to do, with its checklist to do again. Used by the API
 * and by the optimistic update.
 */
export function applyTaskFields(task: Task, fields: TaskFields, today: string): Task {
  const { expectedDueDate, tickedAt, checklistChange, ...changes } = fields;
  if (fields.isComplete && task.repeat && expectedDueDate !== undefined && expectedDueDate !== task.dueDate)
    return task;
  const next = { ...task, ...changes };
  if (checklistChange) next.checklist = applyChecklist(task.checklist ?? [], checklistChange);
  if (fields.assigneeIds !== undefined) {
    next.assigneeIds = [...new Set(fields.assigneeIds)];
    next.assigneeId = next.assigneeIds[0] ?? null;
  } else if (fields.assigneeId !== undefined) {
    next.assigneeIds = fields.assigneeId ? [fields.assigneeId] : [];
  }
  // One of the four alone, from an older release: just that.
  if (fields.repeat !== undefined && fields.repeatRule === undefined) next.repeatRule = null;
  // A new due date is the whole series', unless it says it is this one's.
  if (fields.dueDate !== undefined && fields.movedFrom === undefined) next.movedFrom = null;
  if (next.movedFrom && (!next.repeat || !next.dueDate || next.movedFrom === next.dueDate)) next.movedFrom = null;
  const series = next.movedFrom ?? next.dueDate;
  if (fields.dueDate !== undefined || fields.repeat !== undefined || fields.repeatRule !== undefined) {
    next.repeatRule = ruleOf(next.repeat, next.repeatRule, series);
    if (fields.repeatDay === undefined) next.repeatDay = repeatDayOf(next.repeat, series, task.repeatDay);
  }
  if (next.repeat && next.isComplete && !task.isComplete) {
    return {
      ...next,
      isComplete: false,
      dueDate: nextDue({ ...next, repeat: next.repeat }, today),
      movedFrom: null,
      ...(next.checklist && { checklist: next.checklist.map((item) => ({ ...item, done: false })) }),
      // The day it was due on (today's, without a due date), for a task from before it was kept too.
      repeatDay: repeatDayOf(next.repeat, series ?? today, next.repeatDay),
    };
  }
  if (next.isComplete !== task.isComplete) next.completedAt = next.isComplete ? (tickedAt ?? null) : null;
  return next;
}

/** Done tasks as they are shown: the last ticked off first, then those done before that was kept, in their order. */
export const newestDone = (tasks: readonly Task[]): Task[] =>
  tasks.filter((task) => task.isComplete).sort((a, b) => (b.completedAt ?? "").localeCompare(a.completedAt ?? ""));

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
    (task) => !task.isComplete && !!task.dueDate && task.dueDate <= today && isMine(task, userId),
  );
  return { count: due.length, overdue: due.some((task) => task.dueDate! < today) };
}

/** Whether a task is for this one of the group, or for nobody in particular. */
export const isMine = (task: Pick<Task, "assigneeIds">, userId: string) =>
  !task.assigneeIds.length || task.assigneeIds.includes(userId);

/**
 * A list's tasks to do as they are shown: what is due (overdue, then today) first, the
 * soonest on top, then the rest in the list's own order. Only on screen: their places
 * in the list stay. `placed` is the date to go by for one just changed there, so it
 * doesn't move away from the finger that changed it.
 */
export function dueFirst(
  tasks: readonly Task[],
  today: string,
  placed?: ReadonlyMap<string, string | null>,
): { due: Task[]; rest: Task[] } {
  const dateOf = (task: Task) => (placed?.has(task.id) ? placed.get(task.id)! : task.dueDate);
  const isDue = (task: Task) => {
    const date = dateOf(task);
    return !!date && date <= today;
  };
  return {
    due: tasks.filter(isDue).sort((a, b) => dateOf(a)!.localeCompare(dateOf(b)!)),
    rest: tasks.filter((task) => !isDue(task)),
  };
}

/** Pasted lines as the tasks they are, without what a list puts before each ("- ", "1. ", "[ ]"); null for one line. */
export function pastedTasks(text: string): string[] | null {
  const lines = text
    .split(/\r?\n/)
    .map((line) =>
      line
        .replace(/^\s*(?:(?:[-*+•–◦▪]|\d{1,3}[.)])\s+)?(?:\[[ xX]?\]\s*|[☐☑✓✔]\s*)?/u, "")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 200),
    )
    .filter(Boolean);
  return lines.length > 1 ? lines : null;
}

/**
 * What is due in all the lists, by when, the soonest first (Tasks' All lists): what
 * is overdue, due today and due later. Everyone's, unlike dueTasks.
 */
export function dueSections(tasks: readonly Task[], today: string) {
  const due = tasks
    .filter((task) => !task.isComplete && task.dueDate)
    .sort((a, b) => a.dueDate!.localeCompare(b.dueDate!));
  return [
    { name: "Overdue", tasks: due.filter((task) => task.dueDate! < today) },
    { name: "Today", tasks: due.filter((task) => task.dueDate === today) },
    { name: "Upcoming", tasks: due.filter((task) => task.dueDate! > today) },
  ].filter((section) => section.tasks.length);
}

// --- The board's filters (components/planner/TaskBoard.tsx) ---------------------

export type TaskFilters = {
  search: string;
  /** A member's id, "nobody", or "" for anyone. */
  who: string;
  when: "" | "overdue" | "today" | "week" | "none";
};
export const noFilters: TaskFilters = { search: "", who: "", when: "" };

/**
 * Whether a task shows with these filters, or null while none is on. The search
 * looks in titles, notes and checklists, ignoring case and accents; "this week" runs from
 * today to Sunday.
 */
export function taskFilter(filters: TaskFilters, today: string): ((task: Task) => boolean) | null {
  const search = foldText(filters.search.trim());
  if (!search && !filters.who && !filters.when) return null;
  const sunday = datePlus(today, (7 - new Date(`${today}T12:00:00Z`).getUTCDay()) % 7);
  return (task) => {
    const words = [task.title, task.notes, ...(task.checklist ?? []).map((item) => item.title)];
    if (search && !foldText(words.join("\n")).includes(search)) return false;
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
