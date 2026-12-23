"use client";
import Link from "next/link";
import { Sheet } from "@/components/common/Sheet";
import { CalendarIcon, RepeatIcon, TasksIcon, UsersIcon } from "@/components/common/icons";
import { Button } from "@/components/common/ui";
import ui from "@/components/common/ui.module.css";
import type { Group } from "@/lib/group-types";
import { Linked } from "@/lib/linkify";
import { memberName } from "@/lib/names";
import { repeatText, type Task } from "@/lib/task-types";
import { shortDate } from "./EventDialog";
import dialog from "./CalendarDialog.module.css";
import styles from "./EventDialog.module.css";

/** A task opened from the calendar: what it is, Tick off, and the way to it in Tasks, where it is changed. */
export function TaskPeek({
  task,
  list,
  group,
  onClose,
  onTick,
}: {
  task: Task;
  list: string;
  group: Group;
  onClose: () => void;
  onTick: () => void;
}) {
  const who = group.members.filter((member) => task.assigneeIds.includes(member.id)).map(memberName);
  return (
    <Sheet title={task.title} onClose={onClose} styles={dialog}>
      <div className={styles.details}>
        <div className={styles.whenDetails}>
          <p>
            <TasksIcon />
            <span className={styles.written}>A task in {list}</span>
          </p>
          {task.dueDate && (
            <p>
              <CalendarIcon />
              <span>
                Due <time dateTime={task.dueDate}>{shortDate(task.dueDate)}</time>
              </span>
            </p>
          )}
          {task.repeat && (
            <p>
              <RepeatIcon />
              <span>{repeatText(task.repeat, task.repeatRule)}</span>
            </p>
          )}
          {who.length > 0 && (
            <p>
              <UsersIcon />
              <span>{who.join(", ")}</span>
            </p>
          )}
          {task.notes && (
            <p>
              <span className={styles.written}>
                <Linked text={task.notes} />
              </span>
            </p>
          )}
        </div>
        <div className={ui.actions}>
          <Button variant="primary" onClick={onTick}>
            Tick off
          </Button>
          <Link className={`${ui.button} ${styles.toTask}`} href={`/tasks?p=${encodeURIComponent(`task:${task.id}`)}`}>
            Open in Tasks
          </Link>
        </div>
      </div>
    </Sheet>
  );
}
