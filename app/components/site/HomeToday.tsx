"use client";

import type { ReactNode } from "react";
import { useAppBadge } from "@/components/common/app-badge";
import { useToday } from "@/components/planner/useToday";
import { dateLabel } from "@/lib/calendar";
import type { FitnessToday } from "@/lib/fitness-home";
import type { HomeToday as Today } from "@/lib/home-today";
import styles from "./HomeToday.module.css";
import { Card, Row } from "./TodayCard";
import { WatchNext } from "./WatchNext";

/** The days in a row, and that today is one once it is; on a day they train, until they do, the routine that is next. */
function fitnessRows({ streak, counts, training }: FitnessToday, past: boolean): ReactNode[] {
  return [
    <Row key="streak" href="/fitness" title={streak ? `${streak}-day streak` : "Today in Fitness"}>
      {counts && !past && "Today counts."}
    </Row>,
    ...(training && !past
      ? [
          <Row key="training" href={training.href} title={training.routine ?? "A workout or a run"}>
            Training day
          </Row>,
        ]
      : []),
  ];
}

/**
 * Today, under the apps on /, logged in: the events still to come, the tasks due, the days
 * in a row in Fitness and the next episodes to watch (lib/home-today.ts), each a link to it; an episode can be ticked off there. Only the
 * parts the user uses, and the tasks only with one due; without any part, nothing at all.
 * Opened offline on another day, it says which day it is of.
 */
export function HomeToday({ today }: { today: Today }) {
  const now = useToday();
  const { day, events, tasks, shows, fitness } = today;
  const past = day !== now;
  useAppBadge(past ? null : tasks ? tasks.items.length + tasks.more : 0);
  const due = tasks?.items.length ? tasks : null;
  if (!events && !due && !shows && !fitness) return null;
  const short = (date: string) => dateLabel(date, { day: "numeric", month: "short" });
  return (
    <section className={styles.today} aria-labelledby="home-today">
      <header className={styles.heading}>
        <h2 id="home-today">{past ? "Last update" : "Today"}</h2>
        <time dateTime={day}>{dateLabel(day, { weekday: "long", day: "numeric", month: "long" })}</time>
      </header>
      <div className={styles.cards}>
        {events && (
          <Card
            name="Events"
            empty={past ? "Nothing planned that day." : "Nothing else planned today."}
            more={{ count: events.more, href: "/calendar", where: "Calendar" }}
          >
            {events.items.map((event) => (
              <Row key={event.id} href={event.href} otherGroup={event.otherGroup} lead={event.when} title={event.title}>
                {event.group}
              </Row>
            ))}
          </Card>
        )}
        {due && (
          <Card name="Tasks due" more={{ count: due.more, href: "/tasks", where: "Tasks" }}>
            {due.items.map((task) => (
              <Row key={task.id} href={task.href} otherGroup={task.otherGroup} title={task.title}>
                {task.dueDate < day ? (
                  <span className={styles.overdue}>Overdue, {short(task.dueDate)}</span>
                ) : (
                  <>Due {past ? short(task.dueDate) : "today"}</>
                )}
                {" · "}
                {task.list}
                {task.group && <> · {task.group}</>}
              </Row>
            ))}
          </Card>
        )}
        {fitness && <Card name="Fitness">{fitnessRows(fitness, past)}</Card>}
        {shows && <WatchNext shows={shows} now={now} past={past} />}
      </div>
    </section>
  );
}
