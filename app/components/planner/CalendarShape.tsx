import { Loading, Skeleton, SkeletonRows } from "@/components/common/States";
import styles from "./CalendarShape.module.css";

// The calendar's grey shapes: what the server sends before the browser knows which view
// it opens on (CalendarShape), and the agenda's days while they load.

/** A day of the agenda: its name, the card of what is next, and rows. */
function DayShape({ rows, card = false }: { rows: number; card?: boolean }) {
  return (
    <div className={styles.day}>
      <Skeleton width="8rem" height="1.25rem" />
      {card && <Skeleton height="7.25rem" radius="var(--card-radius)" />}
      <div className={styles.rows}>
        <SkeletonRows rows={rows} lead={false} />
      </div>
    </div>
  );
}

const agenda = (
  <>
    <DayShape rows={2} card />
    <DayShape rows={3} />
  </>
);

export function AgendaShape() {
  return (
    <Loading label="Loading your calendar…" className={styles.agenda}>
      {agenda}
    </Loading>
  );
}

/** The whole calendar: a phone's agenda under its bar and week, or a month's grid (CalendarShape.module.css). */
export function CalendarShape() {
  return (
    <section aria-label="Shared calendar" className={styles.calendar}>
      <Loading label="Loading your calendar…" className={styles.fill}>
        <div className={styles.bar}>
          <Skeleton width="9rem" height="1.5rem" />
          <Skeleton width="11rem" height="2.25rem" round />
        </div>
        <div className={styles.phone}>
          <div className={styles.strip}>
            {Array.from({ length: 7 }, (_, i) => (
              <Skeleton key={i} width="2.125rem" height="2.125rem" round />
            ))}
          </div>
          <div className={styles.agenda}>{agenda}</div>
        </div>
        <div className={styles.computer}>
          <div className={styles.side}>
            {Array.from({ length: 6 }, (_, i) => (
              <Skeleton key={i} width={i ? "90%" : "60%"} height="1.25rem" />
            ))}
          </div>
          <div className={styles.grid} />
        </div>
      </Loading>
    </section>
  );
}
