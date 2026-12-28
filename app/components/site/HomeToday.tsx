"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { ChevronRightIcon } from "@/components/common/icons";
import { LinkPending } from "@/components/common/LinkPending";
import ui from "@/components/common/ui.module.css";
import { useToday } from "@/components/planner/useToday";
import { dateLabel } from "@/lib/calendar";
import type { FitnessToday } from "@/lib/fitness-home";
import type { HomeToday as Today, TodayEpisode } from "@/lib/home-today";
import { airsWhen, formatEpisode } from "@/lib/show-types";
import styles from "./HomeToday.module.css";
import { PlannerLink } from "./PlannerLink";

/** A row: what it is, and what is said of it, all of it the link. */
function Row({
  href,
  otherGroup = false,
  lead,
  title,
  children,
}: {
  href: string;
  /** In a group that isn't the one open. */
  otherGroup?: boolean;
  lead?: string;
  title: string;
  children?: ReactNode;
}) {
  const face = (
    <>
      {lead && <span className={styles.lead}>{lead}</span>}
      <span className={styles.text}>
        <span className={styles.title}>{title}</span>
        {children && <span className={styles.meta}>{children}</span>}
      </span>
    </>
  );
  return (
    <li>
      <PlannerLink href={href} otherGroup={otherGroup} className={styles.row}>
        {face}
        {otherGroup ? <ChevronRightIcon /> : <LinkPending icon={<ChevronRightIcon />} />}
      </PlannerLink>
    </li>
  );
}

function Card({
  name,
  empty,
  children,
  more,
}: {
  name: string;
  /** Said with nothing in it. */
  empty: string;
  children: ReactNode[];
  more?: { count: number; href: string; where: string };
}) {
  return (
    <section className={styles.card} aria-label={name}>
      <h3>{name}</h3>
      {children.length ? <ul>{children}</ul> : <p className={ui.muted}>{empty}</p>}
      {!!more?.count && (
        <Link href={more.href} className={styles.more}>
          {more.count} more in {more.where}
          <LinkPending icon={<ChevronRightIcon />} />
        </Link>
      )}
    </section>
  );
}

const showHref = (show: TodayEpisode) => `/shows?${new URLSearchParams({ p: `title:${show.key}` })}`;

/** The days in a row, and whether today is one; on a day they train, until they do, the routine that is next. */
function fitnessRows({ streak, counts, needed, training }: FitnessToday, past: boolean): ReactNode[] {
  const today = counts
    ? "Today counts."
    : streak
      ? `${needed} makes it ${streak + 1}.`
      : `${needed} today starts a streak.`;
  return [
    <Row key="streak" href="/fitness" title={streak ? `${streak}-day streak` : "Today in Fitness"}>
      {!past && today}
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
 * in a row in Fitness and the next episodes to watch (lib/home-today.ts), each a link to it. Only the
 * parts the user uses; nothing at all for someone new. Opened offline on another
 * day, it says which day it is of.
 */
export function HomeToday({ today }: { today: Today }) {
  const now = useToday();
  const { day, events, tasks, shows, fitness } = today;
  if (!events && !tasks && !shows && !fitness) return null;
  const past = day !== now;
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
        {tasks && (
          <Card name="Tasks due" empty="Nothing due." more={{ count: tasks.more, href: "/tasks", where: "Tasks" }}>
            {tasks.items.map((task) => (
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
        {fitness && (
          <Card name="Fitness" empty="">
            {fitnessRows(fitness, past)}
          </Card>
        )}
        {shows && (
          <Card
            name="Watch next"
            empty={
              shows.waiting
                ? `${shows.waiting.title} ${formatEpisode(shows.waiting.episode)} airs ${airsWhen(shows.waiting.airDate, now)}.`
                : "You’re up to date."
            }
          >
            {shows.items.map((show) => (
              <Row key={show.key} href={showHref(show)} title={show.title}>
                {formatEpisode(show.episode)}
              </Row>
            ))}
          </Card>
        )}
      </div>
    </section>
  );
}
