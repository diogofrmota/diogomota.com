"use client";
import { useId, useRef, useState, type FormEvent } from "react";
import { FormFooter, Segments, selectOnFocus } from "@/components/common/parts";
import { Sheet } from "@/components/common/Sheet";
import { FailedState, Loading, Skeleton } from "@/components/common/States";
import { Alert } from "@/components/common/ui";
import ui from "@/components/common/ui.module.css";
import {
  count,
  finishedIn,
  goalKinds,
  goalMax,
  goalNames,
  goalPace,
  goalProgress,
  goalYears,
  noGoals,
  nounOf,
  type GoalKind,
  type Journal,
  type YearGoals,
} from "@/lib/tracker-progress";
import { Meter } from "@/components/common/habit-parts";
import { useJournal, useSetGoals } from "./journal";
import styles from "@/components/common/Habits.module.css";

/** A goal as it is typed: null for none, NaN for what isn't one. */
function goalFrom(text: string): number | null {
  if (!text.trim()) return null;
  const goal = Number(text);
  return Number.isInteger(goal) && goal >= 1 && goal <= goalMax ? goal : NaN;
}

/** One kind's goal: the field, how far along it is, and what it takes. */
function GoalField({
  kind,
  year,
  today,
  journal,
  text,
  onText,
}: {
  kind: GoalKind;
  year: string;
  today: string;
  journal: Journal;
  text: string;
  onText: (text: string) => void;
}) {
  const id = useId();
  const target = goalFrom(text);
  const done = finishedIn(journal.days, year)[kind];
  const before = finishedIn(journal.days, String(Number(year) - 1))[kind];
  const begun = year <= today.slice(0, 4);
  const progress = target ? goalProgress(target, done, year, today) : null;
  const [one, many] = nounOf[kind];
  const wrong = Number.isNaN(target);
  return (
    <div className={styles.goal}>
      <label htmlFor={id}>{goalNames[kind]}</label>
      <input
        id={id}
        name={kind}
        className={ui.input}
        type="number"
        inputMode="numeric"
        min={1}
        max={goalMax}
        step={1}
        placeholder="No goal"
        value={text}
        aria-invalid={wrong || undefined}
        aria-describedby={`${id}-note`}
        onChange={(event) => onText(event.target.value)}
        onFocus={selectOnFocus}
      />
      {progress && begun && <Meter share={progress.share} />}
      <p id={`${id}-note`}>
        {wrong ? (
          <span>A whole number from 1 to {goalMax}, or nothing.</span>
        ) : (
          <>
            <span>{progress ? (begun ? progress.line : goalPace(progress.target)) : null}</span>
            <span>
              {begun
                ? `${count(done, one, many)} finished so far`
                : before > 0 && `${count(before, one, many)} in ${Number(year) - 1}`}
            </span>
          </>
        )}
      </p>
    </div>
  );
}

type Typed = Record<string, Partial<Record<GoalKind, string>>>;

function GoalsForm({ journal, today, onDone }: { journal: Journal; today: string; onDone: () => void }) {
  const { set } = useSetGoals();
  const years = goalYears(today);
  // The year to come once it is there to be thought of, unless this one has goals to look at.
  const [year, setYear] = useState(() => {
    const has = years.find((year) => goalKinds.some((kind) => journal.goals[year]?.[kind]));
    return has ?? years.at(-1)!;
  });
  const [typed, setTyped] = useState<Typed>({});
  const [error, setError] = useState("");
  const form = useRef<HTMLFormElement>(null);
  const saved = (year: string, kind: GoalKind) => String(journal.goals[year]?.[kind] ?? "");
  const textOf = (year: string, kind: GoalKind) => typed[year]?.[kind] ?? saved(year, kind);
  function save(event: FormEvent) {
    event.preventDefault();
    for (const at of years)
      if (goalKinds.some((kind) => Number.isNaN(goalFrom(textOf(at, kind))))) {
        setYear(at);
        setError(`A goal is a whole number from 1 to ${goalMax}. Leave it empty for none.`);
        requestAnimationFrame(() => form.current?.querySelector<HTMLElement>("[aria-invalid='true']")?.focus());
        return;
      }
    for (const at of years) {
      const fields: Partial<YearGoals> = {};
      const now = journal.goals[at] ?? noGoals;
      for (const kind of goalKinds) {
        const goal = goalFrom(textOf(at, kind));
        if (goal !== now[kind]) fields[kind] = goal;
      }
      if (Object.keys(fields).length) set(at, fields);
    }
    onDone();
  }
  return (
    <form ref={form} className={styles.goals} onSubmit={save} noValidate>
      {error && <Alert onDismiss={() => setError("")}>{error}</Alert>}
      {years.length > 1 && (
        <Segments
          label="Year"
          layoutId="goal-year"
          options={years.map((year) => ({ id: year, label: year }))}
          value={year}
          onChange={setYear}
          small
        />
      )}
      {goalKinds.map((kind) => (
        <GoalField
          key={`${year}/${kind}`}
          kind={kind}
          year={year}
          today={today}
          journal={journal}
          text={textOf(year, kind)}
          onText={(text) => {
            setError("");
            setTyped({ ...typed, [year]: { ...typed[year], [kind]: text } });
          }}
        />
      ))}
      <FormFooter />
    </form>
  );
}

/** The goals for the year (panel goals): how many movies, TV shows and books to finish, each with how far along it is. */
export function GoalsSheet({ onClose }: { onClose: () => void }) {
  const { journal, today, failed, reload } = useJournal();
  return (
    <Sheet title="Your goals" onClose={onClose} keepTyped styles={styles}>
      {failed ? (
        <FailedState message={failed} onRetry={reload} />
      ) : !journal ? (
        <Loading label="Loading your goals…">
          <Skeleton height="14rem" radius="var(--radius-xl)" />
        </Loading>
      ) : (
        <>
          <p className={styles.lead}>
            How many to finish in the year. What you finish counts on the day you finished it. Only you see this.
          </p>
          <GoalsForm journal={journal} today={today} onDone={onClose} />
        </>
      )}
    </Sheet>
  );
}
