"use client";
import { useId } from "react";
import { Meter } from "@/components/common/habit-parts";
import { RollingNumber } from "@/components/common/motion";
import { Alert, Button, SrOnly } from "@/components/common/ui";
import { useAppView } from "@/hooks/useAppView";
import {
  finishedIn,
  goalKinds,
  goalProgress,
  goalYears,
  nounOf,
  type GoalKind,
  type GoalProgress,
} from "@/lib/tracker-progress";
import cardStyles from "./Cards.module.css";
import styles from "./Goals.module.css";
import { useJournal, useSetGoals } from "./journal";

/** One kind's: how many of how many, its bar, and how far that is. */
function Goal({ kind, progress: { done, target, share, line } }: { kind: GoalKind; progress: GoalProgress }) {
  const id = useId();
  return (
    <li>
      <p id={id} className={styles.count}>
        <strong>
          <RollingNumber value={done} /> of {target}
        </strong>{" "}
        {nounOf[kind][target === 1 ? 0 : 1]}
      </p>
      <div
        role="progressbar"
        aria-labelledby={id}
        aria-valuemin={0}
        aria-valuemax={target}
        aria-valuenow={Math.min(done, target)}
      >
        <Meter share={share} />
      </div>
      <p className={styles.line}>{line}</p>
    </li>
  );
}

/**
 * On your own profile, and only there: how far along this year's goals are (the next year's,
 * once it is time to think of it and only that has some), and the way to set or change them
 * (the panel goals, HabitPanels). Without any, a line that invites to.
 */
export function Goals() {
  const { journal, today, failed, reload } = useJournal();
  const { error, dismissError } = useSetGoals();
  const { openPanel } = useAppView();
  const years = goalYears(today);
  const set = years.find((year) => goalKinds.some((kind) => journal?.goals[year]?.[kind]));
  const year = set ?? years.at(-1)!;
  if (!journal && !failed) return <div className={`${styles.loading} ${cardStyles.skeleton}`} aria-hidden="true" />;
  const finished = finishedIn(journal?.days ?? [], year);
  return (
    <section className={styles.all} aria-label={`Your goals for ${year}. Only you see this.`}>
      <div className={styles.head}>
        <h2>Goals for {year}</h2>
        {/* The same button whether there are any or not: closing the sheet gives it the focus back. */}
        <Button
          variant="soft"
          aria-haspopup={failed ? undefined : "dialog"}
          onClick={failed ? reload : () => openPanel("goals")}
        >
          {failed ? (
            "Retry"
          ) : set ? (
            <>
              Change<SrOnly> your goals</SrOnly>
            </>
          ) : (
            "Set a goal"
          )}
        </Button>
      </div>
      {error && <Alert onDismiss={dismissError}>{error}</Alert>}
      {journal && set ? (
        <ul className={styles.card}>
          {goalKinds.map((kind) => {
            const target = journal.goals[set][kind];
            return (
              target && <Goal key={kind} kind={kind} progress={goalProgress(target, finished[kind], set, today)} />
            );
          })}
        </ul>
      ) : (
        <p className={styles.card}>
          {failed || `How many movies, TV shows and books do you want to finish in ${year}?`}
        </p>
      )}
    </section>
  );
}
