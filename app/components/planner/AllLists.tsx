"use client";
import { useMemo, useState } from "react";
import { SearchIcon, TasksIcon } from "@/components/common/icons";
import { IconButton, Segments } from "@/components/common/parts";
import { EmptyNote } from "@/components/common/States";
import { Button } from "@/components/common/ui";
import { dueSections, isMine, newestDone, noFilters, taskFilter, type Task, type TaskList } from "@/lib/task-types";
import { SectionHeading } from "./parts/layout";
import { TaskRow, type RowProps } from "./TaskItem";
import items from "./TaskItem.module.css";
import styles from "./Tasks.module.css";

/** More rows than this would slow every letter typed: the rest are counted, for more of the word to find. */
const mostFound = 50;

type Whose = "everyone" | "mine";
const whose: { id: Whose; label: string }[] = [
  { id: "everyone", label: "Everyone" },
  { id: "mine", label: "Mine" },
];

/**
 * All the lists at once: what is due in them, overdue, today, then upcoming (for
 * whoever it is, or only what is the user's or nobody's), and a search of all their
 * tasks, done and without a date too. Each says its list. They aren't put in order
 * here: their place is in their list.
 */
export function AllLists({
  lists,
  today,
  userId,
  shared,
  row,
  add,
  end,
  onToToday,
}: {
  lists: readonly TaskList[];
  today: string;
  userId: string;
  /** More than one in the group. */
  shared: boolean;
  row: (task: Task, index?: number) => RowProps;
  /** The field for a new task. */
  add: React.ReactNode;
  /** At the end of the heading: List or Board. */
  end?: React.ReactNode;
  onToToday: (tasks: readonly Task[]) => void;
}) {
  const [search, setSearch] = useState("");
  const [searching, setSearching] = useState(false);
  const [who, setWho] = useState<Whose>("everyone");
  const tasks = useMemo(() => lists.flatMap((list) => list.tasks), [lists]);
  const names = new Map(lists.map((list) => [list.id, list.name]));
  const filter = taskFilter({ ...noFilters, search }, today);
  const found = filter ? [...tasks.filter((task) => !task.isComplete), ...newestDone(tasks)].filter(filter) : [];
  const due = dueSections(who === "mine" ? tasks.filter((task) => isMine(task, userId)) : tasks, today);
  let index = 0;
  return (
    <section className={styles.list} aria-labelledby="task-list-name">
      <SectionHeading id="task-list-name" end={end}>
        All lists
      </SectionHeading>
      {add}
      <div className={styles.look}>
        {shared && !searching && (
          <Segments compact label="Whose tasks" layoutId="tasks-whose" options={whose} value={who} onChange={setWho} />
        )}
        {searching && (
          <input
            type="search"
            aria-label="Search all lists"
            placeholder="Search all lists"
            autoComplete="off"
            autoFocus
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        )}
        <IconButton
          label={searching ? "Close the search" : "Search all lists"}
          aria-expanded={searching}
          onClick={() => {
            setSearching(!searching);
            setSearch("");
          }}
        >
          <SearchIcon />
        </IconButton>
      </div>
      {!filter &&
        due.map((section) => (
          <section key={section.name} className={styles.group} aria-label={section.name}>
            <SectionHeading
              level={3}
              count={section.tasks.length}
              end={
                section.name === "Overdue" && (
                  <Button variant="quiet" className={styles.inHeading} onClick={() => onToToday(section.tasks)}>
                    Move to today
                  </Button>
                )
              }
            >
              {section.name}
            </SectionHeading>
            <ul className={items.items} aria-label={section.name}>
              {section.tasks.map((task) => (
                <TaskRow
                  key={task.id}
                  {...row(task, index++)}
                  list={names.get(task.listId)}
                  underDue={section.name === "Overdue"}
                />
              ))}
            </ul>
          </section>
        ))}
      {!filter && !due.length && (
        <EmptyNote icon={<TasksIcon />}>Nothing is due. Search finds the tasks without a date.</EmptyNote>
      )}
      {filter && found.length > 0 && (
        <ul className={`${items.items} ${styles.group}`} aria-label="Found">
          {found.slice(0, mostFound).map((task) => (
            <TaskRow key={task.id} {...row(task)} list={names.get(task.listId)} />
          ))}
        </ul>
      )}
      {/* On the page while searching, so screen readers say how many as it's typed. */}
      {searching && (
        <p className={styles.found} role="status">
          {filter &&
            (!found.length
              ? "No tasks found."
              : found.length > mostFound
                ? `${found.length} tasks found, the first ${mostFound} shown. Type more to narrow it down.`
                : `${found.length} ${found.length === 1 ? "task" : "tasks"} found.`)}
        </p>
      )}
    </section>
  );
}
