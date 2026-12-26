import type { Task, TaskList } from "./task-types";

/** An ingredient as a task to add to a list (components/recipes/AddToTasks.tsx). */
export type NewTask = { id: string; title: string; notes: string };

/**
 * Of the tasks sent to a list, the ones its Undo takes off again: those still as
 * they were sent. One that somebody has ticked, edited, given a day or a person, or
 * moved to another list is theirs by now. `lists` is every list as it is now.
 */
export function stillAsSent(lists: readonly TaskList[], listId: string, sent: readonly NewTask[]): string[] {
  const there = new Map<string, Task>(
    lists.find(({ id }) => id === listId)?.tasks.map((task) => [task.id, task] as const),
  );
  return sent.flatMap(({ id, title, notes }) => {
    const task = there.get(id);
    const same =
      task &&
      task.title.trim() === title.trim() &&
      (task.notes ?? "").trim() === notes.trim() &&
      !task.isComplete &&
      !task.dueDate &&
      !task.assigneeIds.length &&
      !task.repeat;
    return same ? [id] : [];
  });
}
