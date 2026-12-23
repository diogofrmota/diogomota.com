"use client";

import Link from "next/link";
import type { MouseEvent, ReactNode } from "react";
import { ChevronRightIcon } from "@/components/common/icons";
import { LinkPending } from "@/components/common/LinkPending";
import ui from "@/components/common/ui.module.css";
import { useToday } from "@/components/planner/useToday";
import { dateLabel } from "@/lib/calendar";
import type { HomeToday as Today, TodayEpisode } from "@/lib/home-today";
import { loadPlanner } from "@/lib/planner-pages";
import { airsWhen, formatEpisode } from "@/lib/show-types";
import styles from "./HomeToday.module.css";

/** A row: what it is, and what is said of it, all of it the link. */
function Row({
  href,
  otherGroup = false,
  lead,
  title,
  children,
}: {
  href: string;
  /** In a group that isn't open: opening it is another page load, without the pages kept of the one that is. */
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
  function open(event: MouseEvent) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || !navigator.onLine) return;
    event.preventDefault();
    void loadPlanner(href);
  }
  return (
    <li>
      {otherGroup ? (
        <a href={href} className={styles.row} onClick={open}>
          {face}
          <ChevronRightIcon />
        </a>
      ) : (
        <Link href={href} className={styles.row}>
          {face}
          <LinkPending icon={<ChevronRightIcon />} />
        </Link>
      )}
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

/**
 * Today, under the apps on /, logged in: the events still to come, the tasks due
 * and the next episodes to watch (lib/home-today.ts), each a link to it. Only the
 * parts the user uses; nothing at all for someone new. Opened offline on another
 * day, it says which day it is of.
 */
export function HomeToday({ today }: { today: Today }) {
  const now = useToday();
  const { day, events, tasks, shows } = today;
  if (!events && !tasks && !shows) return null;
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
