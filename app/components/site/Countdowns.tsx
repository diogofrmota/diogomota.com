"use client";

import ui from "@/components/common/ui.module.css";
import { useToday } from "@/components/planner/useToday";
import { dateLabel, localParts } from "@/lib/calendar";
import { daysText, daysUntil } from "@/lib/countdown";
import type { Countdown } from "@/lib/home-today";
import styles from "./Countdowns.module.css";
import { PlannerLink } from "./PlannerLink";

/** "Fri 8 Jan at 19:00", with the year when it is another. */
function whenText({ startsAt, allDay }: Countdown, today: string) {
  const { date, time } = localParts(startsAt);
  const year = date.slice(0, 4) === today.slice(0, 4) ? undefined : "numeric";
  const day = dateLabel(date, { weekday: "short", day: "numeric", month: "short", year }).replace(",", "");
  return allDay ? day : `${day} at ${time}`;
}

/**
 * Under the apps on /, logged in: how many days until each event the user pinned
 * (from its page in Calendar), the soonest first, each a link to it. The days are
 * counted here, so a page left open, or kept to open offline, counts on.
 */
export function Countdowns({ countdowns }: { countdowns: readonly Countdown[] }) {
  const today = useToday();
  const shown = countdowns.flatMap((event) => {
    const days = daysUntil(event, today);
    return days === null ? [] : [{ ...event, days }];
  });
  if (!shown.length) return null;
  return (
    <section className={styles.countdowns} aria-label="Countdowns">
      <ul>
        {shown.map((event) => (
          <li key={event.id}>
            <PlannerLink href={event.href} otherGroup={event.otherGroup} className={styles.card}>
              <span className={styles.days} data-word={event.days < 2 || undefined}>
                {event.days < 2 ? (
                  daysText(event.days)
                ) : (
                  <>
                    <span className={ui.srOnly}>In </span>
                    <strong>{event.days}</strong> days
                  </>
                )}
              </span>
              <span className={styles.title}>{event.title}</span>
              <span className={styles.when}>
                {whenText(event, today)}
                {event.group && <> · {event.group}</>}
              </span>
            </PlannerLink>
          </li>
        ))}
      </ul>
    </section>
  );
}
