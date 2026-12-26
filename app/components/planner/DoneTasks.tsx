"use client";
import { Fold } from "@/components/common/parts";
import { Button } from "@/components/common/ui";
import type { Task } from "@/lib/task-types";
import { TaskRow, type RowProps } from "./TaskItem";
import items from "./TaskItem.module.css";
import styles from "./Tasks.module.css";

/**
 * Done (3), folded away under a list's (or a board column's) tasks. Its tasks are
 * only on the page while it's open: a list keeps them all, and hundreds would slow
 * every tick. Clear done deletes the ones it shows, with Undo.
 */
export function DoneTasks({
  label,
  tasks,
  row,
  open,
  onOpen,
  onClear,
}: {
  label: string;
  tasks: readonly Task[];
  row: (task: Task) => RowProps;
  open: boolean;
  onOpen: (open: boolean) => void;
  onClear: () => void;
}) {
  return (
    <Fold label={`Done (${tasks.length})`} open={open} onToggle={onOpen} className={styles.done}>
      <ul className={items.items} aria-label={label}>
        {tasks.map((task) => (
          <TaskRow key={task.id} {...row(task)} />
        ))}
      </ul>
      <Button variant="quiet" className={styles.clear} onClick={onClear}>
        Clear done
      </Button>
    </Fold>
  );
}
