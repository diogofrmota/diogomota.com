"use client";
import { FlameIcon, MoonIcon, SunIcon } from "@/components/common/icons";
import { Ring } from "@/components/common/habit-parts";
import styles from "@/components/common/HabitStrip.module.css";
import { RollingNumber } from "@/components/common/motion";
import { Skeleton } from "@/components/common/States";
import { useAppView } from "@/hooks/useAppView";
import { datePlus } from "@/lib/calendar";
import { mondayOf, type Run } from "@/lib/day-streak";
import { plannerDays, plannerStreakLine, tasksText, type DoneDay } from "@/lib/planner-progress";
import { useIsEvening, usePlanned } from "./plan-day";
import { useProgress } from "./progress";

const letters = "MTWTFSS";

/** The days in a row with something ticked off, and how each day of this week went; opens its sheet. */
function StreakButton({ streak, days, today }: { streak: Run; days: readonly DoneDay[]; today: string }) {
  const { openPanel } = useAppView();
  return (
    <button
      type="button"
      className={`${styles.item} ${styles.streak}`}
      data-on={streak.today || undefined}
      data-ends={streak.endsToday || undefined}
      data-none={!streak.days || undefined}
      aria-haspopup="dialog"
      onClick={() => openPanel("streak")}
    >
      <FlameIcon />
      <span className={styles.text}>
        <strong>
          {streak.days ? (
            <>
              <RollingNumber value={streak.days} /> {streak.days === 1 ? "day" : "days"}
              <span className={styles.wide}> in a row</span>
            </>
          ) : (
            "Start a streak"
          )}
        </strong>
        <span className={styles.wide}> {plannerStreakLine(streak)}</span>
      </span>
      <span className={styles.week} aria-hidden="true">
        {plannerDays(days, streak, today, mondayOf(today), 7).map(({ date, state }, i) => (
          <span key={date} data-state={state} data-today={date === today || undefined} data-letter={letters[i]} />
        ))}
      </span>
    </button>
  );
}

/**
 * Today: a way to plan it, then how much of it is done; and in the evening, with nothing
 * left, a way to plan tomorrow. All of it opens the plan (PlanSheet).
 */
function DayButton({ done, due, today }: { done: number; due: number; today: string }) {
  const { openPanel } = useAppView();
  const planned = usePlanned();
  const evening = useIsEvening();
  const tomorrow = evening && !due && planned !== datePlus(today, 1);
  const plan = tomorrow || (!done && (planned !== today || !due));
  return (
    <button
      type="button"
      className={`${styles.item} ${styles.goal}`}
      data-day=""
      aria-haspopup="dialog"
      onClick={() => openPanel("plan")}
    >
      {plan ? (
        <>
          {tomorrow ? <MoonIcon /> : <SunIcon />}
          <span className={styles.text}>
            <strong>{tomorrow ? "Plan tomorrow" : "Plan my day"}</strong>
            <span className={styles.wide}>
              {" "}
              {tomorrow
                ? done
                  ? `${tasksText(done)} done today`
                  : "Two minutes, and it’s set"
                : due
                  ? `${tasksText(due)} due`
                  : "Nothing is due yet"}
            </span>
          </span>
        </>
      ) : (
        <>
          <Ring share={done / (done + due)} />
          <span className={styles.text}>
            <strong>
              <RollingNumber value={done} /> of {done + due}
              <span className={styles.wide}> done today</span>
            </strong>
            <span className={styles.wide}> {due ? `${tasksText(due)} to go` : "Nothing else is due"}</span>
          </span>
        </>
      )}
    </button>
  );
}

/**
 * Over the tasks, one low row at every width, as Trackers has over a library
 * (components/trackers/HabitStrip.tsx): the user's streak, and today. `ticking`: how many
 * are ticked but not sent yet, which count at once; `due`: how many are still to do.
 */
export function DayStrip({ ticking, due }: { ticking: number; due: number }) {
  const { days, streak, done, today, failed } = useProgress();
  return (
    <div className={styles.strip}>
      {days && streak ? (
        <StreakButton streak={streak} days={days} today={today} />
      ) : (
        // Without it, the day can still be planned.
        !failed && <Skeleton className={styles.loading} height="auto" radius="var(--radius-xl)" />
      )}
      <DayButton done={done + ticking} due={due} today={today} />
    </div>
  );
}
