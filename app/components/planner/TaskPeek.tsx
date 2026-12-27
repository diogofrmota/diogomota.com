"use client";
import Link from "next/link";
import { useOnce } from "@/components/common/form-guards";
import { CalendarIcon, DoneIcon, NoteIcon, RepeatIcon, TasksIcon } from "@/components/common/icons";
import { Sheet } from "@/components/common/Sheet";
import { Button } from "@/components/common/ui";
import ui from "@/components/common/ui.module.css";
import type { Group } from "@/lib/group-types";
import { Linked } from "@/lib/linkify";
import { memberName } from "@/lib/names";
import { checklistDone, repeatText, type Task } from "@/lib/task-types";
import { Line, shortDate } from "./EventParts";
import { peopleOf } from "./parts/member-color";
import { People } from "./parts/MemberCircle";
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
  const once = useOnce();
  const who = group.members.filter((member) => task.assigneeIds.includes(member.id)).map(memberName);
  const inTasks = new URLSearchParams({ p: `task:${task.id}`, group: group.id });
  return (
    <Sheet
      title={task.title}
      onClose={onClose}
      styles={{ dialogHeader: styles.header }}
      foot={
        <div className={styles.buttons}>
          <Button variant="go" className={styles.edit} onClick={() => once(onTick)}>
            Tick off
          </Button>
          <Link className={`${ui.button} ${ui.soft} ${styles.move}`} href={`/tasks?${inTasks}`}>
            Open in Tasks
          </Link>
        </div>
      }
    >
      <div className={styles.details}>
        <Line icon={<TasksIcon />}>
          <p>A task in {list}</p>
        </Line>
        {task.dueDate && (
          <Line icon={<CalendarIcon />}>
            <p>
              Due <time dateTime={task.dueDate}>{shortDate(task.dueDate)}</time>
            </p>
          </Line>
        )}
        {who.length > 0 && (
          <Line icon={<People who={peopleOf(task.assigneeIds, group)} />}>
            <p>{new Intl.ListFormat("en-GB").format(who)}</p>
          </Line>
        )}
        {task.repeat && (
          <Line icon={<RepeatIcon />}>
            <p>{repeatText(task.repeat, task.repeatRule)}</p>
          </Line>
        )}
        {!!task.checklist?.length && (
          <Line icon={<DoneIcon />}>
            <p>
              {checklistDone(task.checklist)} of {task.checklist.length} done in its checklist
            </p>
          </Line>
        )}
        {task.notes && (
          <Line icon={<NoteIcon />}>
            <p className={styles.written}>
              <Linked text={task.notes} />
            </p>
          </Line>
        )}
      </div>
    </Sheet>
  );
}
