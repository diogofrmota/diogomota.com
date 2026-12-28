"use client";
import { useState, type FormEvent } from "react";
import { CheckIcon, PlusIcon } from "@/components/common/icons";
import { Segments } from "@/components/common/parts";
import { Sheet } from "@/components/common/Sheet";
import { Button } from "@/components/common/ui";
import ui from "@/components/common/ui.module.css";
import { datePlus } from "@/lib/calendar";
import { isMine, type Task, type TaskList } from "@/lib/task-types";
import { SectionHeading } from "./parts/layout";
import { useIsEvening } from "./plan-day";
import { shortDate } from "./task-dates";
import styles from "./PlanSheet.module.css";

/** Without a date, this many show at first: a long list to go through is no plan. */
const undatedShown = 8;
/** From this many on, it says so: a day has room for a few. */
const manyForADay = 7;

type Day = "today" | "tomorrow";

/**
 * Plan my day (panel `plan`): what is left over, what is due and what has no date, a tap each
 * to have it that day, and one button that says so. Nothing changes until then, and it has
 * one Undo (useTasks.ts, planDay). From the evening on it is tomorrow that is planned.
 */
export function PlanSheet({
  lists,
  userId,
  today,
  onAdd,
  onPlan,
  onClose,
}: {
  lists: readonly TaskList[];
  userId: string;
  today: string;
  /** A new task, due that day. */
  onAdd: (title: string, dueDate: string) => void;
  /** `picked`: all of the day's; `later`: what was due that day and is put off. */
  onPlan: (day: string, picked: Task[], later: Task[]) => void;
  onClose: () => void;
}) {
  const evening = useIsEvening();
  const [chosen, setDay] = useState<Day | null>(null);
  const day = chosen ?? (evening ? "tomorrow" : "today");
  const date = day === "today" ? today : datePlus(today, 1);
  // What was tapped: the rest is as it was, on the day when it is due then.
  const [tapped, setTapped] = useState<ReadonlyMap<string, boolean>>(() => new Map());
  const [all, setAll] = useState(false);
  const [title, setTitle] = useState("");

  const names = new Map(lists.map((list) => [list.id, list.name]));
  const tasks = lists.flatMap((list) => list.tasks).filter((task) => !task.isComplete && isMine(task, userId));
  const isPicked = (task: Task) => tapped.get(task.id) ?? task.dueDate === date;
  const byDate = (a: Task, b: Task) => a.dueDate!.localeCompare(b.dueDate!);
  const late = tasks.filter((task) => task.dueDate && task.dueDate < date).sort(byDate);
  const due = tasks.filter((task) => task.dueDate === date);
  const undated = tasks.filter((task) => !task.dueDate);
  const groups = [
    { name: `Due ${day}`, tasks: due },
    { name: "Left over", tasks: late },
    { name: "Without a date", tasks: undated, some: !all && undated.length > undatedShown + 1 },
  ].filter((group) => group.tasks.length > 0);
  const picked = [...late, ...due, ...undated].filter(isPicked);

  function pickDay(day: Day) {
    setDay(day);
    setTapped(new Map());
  }
  function add(event: FormEvent) {
    event.preventDefault();
    if (!title.trim()) return;
    onAdd(title.trim(), date);
    setTitle("");
  }
  const hint = !picked.length
    ? "Pick what matters most. Three is plenty."
    : picked.length >= manyForADay
      ? `${picked.length} is a full day. What could wait?`
      : `${picked.length} picked for ${day}.`;

  return (
    <Sheet
      title="Plan my day"
      onClose={onClose}
      styles={styles}
      foot={
        <div className={styles.commit}>
          <p role="status">{hint}</p>
          <Button
            variant="go"
            onClick={() =>
              onPlan(
                date,
                picked,
                due.filter((task) => !isPicked(task)),
              )
            }
          >
            {!picked.length
              ? `Keep ${day} clear`
              : picked.length === 1
                ? "I’ll do this one"
                : `I’ll do these ${picked.length}`}
          </Button>
        </div>
      }
    >
      <Segments
        label="Which day"
        layoutId="plan-day"
        options={[
          { id: "today", label: "Today" },
          { id: "tomorrow", label: "Tomorrow" },
        ]}
        value={day}
        onChange={pickDay}
      />
      <form className={styles.add} onSubmit={add}>
        <input
          type="text"
          className={ui.input}
          aria-label={`Something else for ${day}`}
          placeholder={`Something else for ${day}`}
          maxLength={200}
          autoComplete="off"
          enterKeyHint="done"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
        <Button type="submit" variant="soft" disabled={!title.trim()}>
          <PlusIcon /> Add
        </Button>
      </form>
      {groups.map(({ name, tasks, some }) => (
        <section key={name} aria-label={name}>
          <SectionHeading level={3} count={tasks.length}>
            {name}
          </SectionHeading>
          <ul className={styles.picks}>
            {(some ? tasks.slice(0, undatedShown) : tasks).map((task) => (
              <li key={task.id}>
                <button
                  type="button"
                  className={styles.pick}
                  data-press="wide"
                  aria-pressed={isPicked(task)}
                  onClick={() => setTapped(new Map([...tapped, [task.id, !isPicked(task)]]))}
                >
                  <span className={styles.mark} aria-hidden="true">
                    <CheckIcon />
                  </span>
                  <span className={styles.text}>
                    <span className={styles.title}>{task.title}</span>
                    <span className={styles.line}>
                      {names.get(task.listId)}
                      {task.dueDate && task.dueDate < date && ` · from ${shortDate(task.dueDate, today)}`}
                      {task.dueDate === date && !isPicked(task) && " · moves to the day after"}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {some && (
            <Button variant="quiet" onClick={() => setAll(true)}>
              Show all {tasks.length}
            </Button>
          )}
        </section>
      ))}
      {!groups.length && <p className={styles.nothing}>Nothing is waiting. Write what you’d like to get done above.</p>}
    </Sheet>
  );
}
