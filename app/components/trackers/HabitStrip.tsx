"use client";
import { FlameIcon, TargetIcon } from "@/components/common/icons";
import { RollingNumber } from "@/components/common/motion";
import { Alert } from "@/components/common/ui";
import { useAppView } from "@/hooks/useAppView";
import {
  finishedIn,
  goalProgress,
  goalYears,
  mondayOf,
  nounOf,
  streakDays,
  streakLine,
  type GoalKind,
  type Journal,
  type Streak,
  type TrackedDay,
} from "@/lib/tracker-progress";
import cardStyles from "./Cards.module.css";
import { Ring } from "@/components/common/habit-parts";
import { useJournal, useSetGoals } from "./journal";
import styles from "@/components/common/HabitStrip.module.css";

const letters = "MTWTFSS";

/** The streak, and how each day of this week went; opens its sheet. */
function StreakButton({ streak, days, today }: { streak: Streak; days: readonly TrackedDay[]; today: string }) {
  const { openPanel } = useAppView();
  const week = streakDays(days, streak, today, mondayOf(today), 7);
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
        <span className={styles.wide}> {streakLine(streak)}</span>
      </span>
      <span className={styles.week} aria-hidden="true">
        {week.map(({ date, state }, i) => (
          <span key={date} data-state={state} data-today={date === today || undefined} data-letter={letters[i]} />
        ))}
      </span>
    </button>
  );
}

/** This kind's goal: the year's, or the next one's when only that is set; opens the goals' sheet. */
function GoalButton({ kind, journal, today }: { kind: GoalKind; journal: Journal; today: string }) {
  const { openPanel } = useAppView();
  const thisYear = today.slice(0, 4);
  const year = goalYears(today).find((year) => journal.goals[year]?.[kind]);
  const target = year && journal.goals[year][kind];
  const progress = target ? goalProgress(target, finishedIn(journal.days, year)[kind], year, today) : null;
  return (
    <button
      type="button"
      className={`${styles.item} ${styles.goal}`}
      aria-haspopup="dialog"
      onClick={() => openPanel("goals")}
    >
      {progress ? (
        <>
          <Ring share={progress.share} />
          <span className={styles.text}>
            <strong>
              {year === thisYear ? (
                <>
                  <RollingNumber value={progress.done} /> of {progress.target}
                </>
              ) : (
                `${progress.target} in ${year}`
              )}
              <span className={styles.wide}> {nounOf[kind][1]}</span>
            </strong>
            <span className={styles.wide}> {progress.line}</span>
          </span>
        </>
      ) : (
        <>
          <TargetIcon />
          <span className={styles.text}>
            <strong>Set a goal</strong>
            <span className={styles.wide}> Of {nounOf[kind][1]} for the year</span>
          </span>
        </>
      )}
    </button>
  );
}

/**
 * Over a library: the streak and this kind's goal for the year, a button each that opens
 * its sheet (HabitPanels). One low row at every width, so the next thing to do stays in
 * reach, and its room is there while it loads. Without its data it isn't there: the library is what counts.
 */
export function HabitStrip({ kind }: { kind: GoalKind }) {
  const { journal, streak, today, failed } = useJournal();
  const { error, dismissError } = useSetGoals();
  if (failed) return null;
  return (
    <>
      <div className={styles.strip}>
        {journal && streak ? (
          <>
            <StreakButton streak={streak} days={journal.days} today={today} />
            <GoalButton kind={kind} journal={journal} today={today} />
          </>
        ) : (
          <span className={`${styles.loading} ${cardStyles.skeleton}`} aria-hidden="true" />
        )}
      </div>
      {error && (
        <Alert className={styles.error} onDismiss={dismissError}>
          {error}
        </Alert>
      )}
    </>
  );
}
