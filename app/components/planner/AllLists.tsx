"use client";
import { useState } from "react";
import ui from "@/components/common/ui.module.css";
import { dueSections, newestDone, noFilters, taskFilter, type Task, type TaskList } from "@/lib/task-types";
import { TaskRow, type RowProps } from "./TaskItem";
import styles from "./Tasks.module.css";

/** More rows than this would slow every letter typed: the rest are counted, for more of the word to find. */
const mostFound = 50;

/**
 * All the lists at once: what is due in them, whoever it is for (overdue, today,
 * then upcoming), under a search of all their tasks, done and without a date
 * too. Each says its list. They don't reorder here: their place is in their list.
 */
export function AllLists({
  lists,
  today,
  row,
}: {
  lists: TaskList[];
  today: string;
  row: (task: Task, index: number) => RowProps;
}) {
  const [search, setSearch] = useState("");
  const tasks = lists.flatMap((list) => list.tasks);
  const names = new Map(lists.map((list) => [list.id, list.name]));
  const filter = taskFilter({ ...noFilters, search }, today);
  const found = filter ? [...tasks.filter((task) => !task.isComplete), ...newestDone(tasks)].filter(filter) : [];
  const sections = filter
    ? [{ name: "Found", tasks: found.slice(0, mostFound) }].filter((section) => section.tasks.length)
    : dueSections(tasks, today);
  let index = 0;
  return (
    <section className={styles.list} aria-labelledby="task-list-name">
      <div className={styles.listHeader}>
        <h2 id="task-list-name">All lists</h2>
      </div>
      <div className={styles.searchAll}>
        <input
          type="search"
          aria-label="Search all lists"
          placeholder="Search all lists"
          autoComplete="off"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>
      {sections.map((section) => (
        <section key={section.name} className={styles.dueSection} aria-label={section.name}>
          {!filter && (
            <h3 data-overdue={section.name === "Overdue" || undefined}>
              {section.name} <span className={styles.count}>({section.tasks.length})</span>
            </h3>
          )}
          <ul className={styles.items} aria-label={section.name}>
            {section.tasks.map((task) => (
              <TaskRow key={task.id} {...row(task, index++)} list={names.get(task.listId)} />
            ))}
          </ul>
        </section>
      ))}
      {!filter && !sections.length && <p className={styles.empty}>Nothing due. Search finds tasks without a date.</p>}
      {/* Always on the page, so screen readers say how many as it's typed. */}
      <p className={found.length > mostFound || (filter && !found.length) ? styles.found : ui.srOnly} role="status">
        {filter &&
          (!found.length
            ? "No tasks found."
            : found.length > mostFound
              ? `${found.length} tasks found, the first ${mostFound} shown. Type more to narrow it down.`
              : `${found.length} ${found.length === 1 ? "task" : "tasks"} found.`)}
      </p>
    </section>
  );
}
