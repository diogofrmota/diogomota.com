import { allDayInstants, type CalendarEvent } from "@/lib/calendar";
import type { Task, TaskList } from "@/lib/task-types";

// Tasks on the calendar: each one still to do, on the day it is due, among the
// events of that day (its own calendar, to hide: CalendarSide). They stay tasks:
// never in a calendar link or a file, nor counted by the server among the events.

/** The panel of a task on the calendar: ?p=task:<id>. */
export const taskPanel = "task:";

/** The tasks to do with a due date, as all-day events. A repeating one is on its next date alone. */
export function taskEvents(lists: readonly TaskList[]): CalendarEvent[] {
  return lists
    .flatMap((list) => list.tasks.map((task) => ({ task, list: list.name })))
    .filter(({ task }) => !task.isComplete && !!task.dueDate)
    .flatMap(({ task, list }) => {
      const day = allDayInstants(task.dueDate!, task.dueDate!);
      return day
        ? [
            {
              id: `${taskPanel}${task.id}`,
              title: task.title,
              ...day,
              allDay: true,
              isGroup: false,
              assigneeIds: task.assigneeIds,
              task: { id: task.id, list, repeats: !!task.repeat },
            },
          ]
        : [];
    })
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
}

/** Ticking a task off, as Tasks does it: counted once for the date it was due, however often it is sent. */
export const tickedOff = (task: Task) => ({
  isComplete: true,
  tickedAt: new Date().toISOString(),
  ...(task.repeat && { expectedDueDate: task.dueDate }),
});
