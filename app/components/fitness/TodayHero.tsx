"use client";
import { useMemo } from "react";
import {
  CheckIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  DropIcon,
  FlameIcon,
  PillIcon,
  ScaleIcon,
  StepsIcon,
} from "@/components/common/icons";
import { Button } from "@/components/common/ui";
import ui from "@/components/common/ui.module.css";
import { datePlus } from "@/lib/calendar";
import {
  dayGoalLabels,
  dayScore,
  streakOf,
  weekOf,
  type DayGoal,
  type DayGoalId,
  type DayScore,
} from "@/lib/fitness-goals";
import {
  countOf,
  dayName,
  dayOf,
  formatKg,
  formatMl,
  formatNumber,
  longDate,
  type FitnessData,
} from "@/lib/fitness-types";
import { Ring } from "./parts";
import styles from "./Fitness.module.css";
import look from "./Today.module.css";

const weekdays = ["M", "T", "W", "T", "F", "S", "S"];
const goalIcons: Record<DayGoalId, React.ReactNode> = {
  steps: <StepsIcon />,
  water: <DropIcon />,
  supplements: <PillIcon />,
  weight: <ScaleIcon />,
};
const listOf = new Intl.ListFormat("en-GB", { type: "conjunction" });

/**
 * The day shown: ‹ and › to the one before and after (not past today), Back to
 * today, and its week, Monday to Sunday, each day with how much of its goals was
 * met and a flame when it counts for the streak.
 */
export function DayPicker({
  day,
  today,
  data,
  onChange,
}: {
  day: string;
  today: string;
  data: FitnessData | null;
  onChange: (day: string | null) => void;
}) {
  const pick = (date: string) => onChange(date >= today ? null : date);
  return (
    <div className={look.picker}>
      <div className={styles.dayBar}>
        <button
          type="button"
          className={styles.dayStep}
          aria-label="Previous day"
          onClick={() => pick(datePlus(day, -1))}
        >
          <ChevronLeftIcon />
        </button>
        <div className={styles.dayLabel} aria-live="polite">
          <h2>{dayName(day, today)}</h2>
          <p>{longDate(day)}</p>
        </div>
        <button
          type="button"
          className={styles.dayStep}
          aria-label="Next day"
          disabled={day >= today}
          onClick={() => pick(datePlus(day, 1))}
        >
          <ChevronRightIcon />
        </button>
        {day !== today && (
          <Button variant="quiet" className={styles.backToToday} onClick={() => onChange(null)}>
            Back to today
          </Button>
        )}
      </div>
      <ol className={look.week} aria-label="Week">
        {weekOf(day).map((date, i) => {
          const score = data && date <= today ? dayScore(data, date) : null;
          const said = score?.total ? `, ${score.done} of ${countOf(score.total, "goal")} met` : "";
          return (
            <li key={date}>
              <button
                type="button"
                className={look.weekDay}
                aria-current={date === day ? "date" : undefined}
                data-today={date === today || undefined}
                data-counts={score?.counts || undefined}
                disabled={date > today}
                onClick={() => pick(date)}
              >
                {/* In full for screen readers, in place of what is drawn. */}
                <span className={ui.srOnly}>{`${longDate(date)}${said}`}</span>
                <span className={look.weekName} aria-hidden="true">
                  {weekdays[i]}
                </span>
                <Ring share={score?.share ?? 0} size={36} width={4}>
                  <span className={look.weekNumber} aria-hidden="true">
                    {Number(date.slice(8))}
                  </span>
                </Ring>
                <span className={look.weekFlame}>{score?.counts && <FlameIcon />}</span>
              </button>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/** The day's goals as rings, one in another, the first outermost. Decorative: the list by it says them. */
function GoalRings({ goals, children }: { goals: DayGoal[]; children: React.ReactNode }) {
  const size = 176;
  const width = 11;
  return (
    <div className={look.rings}>
      <svg viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        {goals.map((goal, i) => {
          const ring = { cx: size / 2, cy: size / 2, r: size / 2 - width / 2 - i * (width + 3), strokeWidth: width };
          return (
            <g key={goal.id} data-metric={goal.id}>
              <circle className={look.track} {...ring} />
              {goal.share > 0 && (
                <circle
                  className={look.arc}
                  {...ring}
                  pathLength={100}
                  strokeDasharray={100}
                  strokeDashoffset={100 * (1 - goal.share)}
                />
              )}
            </g>
          );
        })}
      </svg>
      <p className={look.score}>{children}</p>
    </div>
  );
}

/** A goal's number and what it is out of: "6,240 of 9,000"; only the goal before there is one. */
function goalText(goal: DayGoal, weightKg: number | null): [value: string, of: string] {
  if (goal.id === "weight") return weightKg === null ? ["", "Not logged"] : [formatKg(weightKg), ""];
  const out = goal.id === "water" ? formatMl(goal.goal) : formatNumber(goal.goal);
  return goal.value ? [formatNumber(goal.value), `of ${out}`] : ["", `Goal ${out}`];
}

/** What is left of the day's goals: "1,000 ml of water and a weigh-in to go." */
function leftLine({ goals, perfect, counts }: DayScore, isToday: boolean): string {
  if (perfect) return isToday ? "Every goal met today." : "Every goal met.";
  if (!isToday) return counts ? "This day counts for your streak." : "Forgot to log something? Add it below.";
  if (goals.every((goal) => !goal.value) && goals.some((goal) => goal.id === "water"))
    return "A glass of water is a good first step.";
  const left = goals
    .filter((goal) => !goal.done)
    .map(({ id, value, goal }) => {
      if (id === "steps") return countOf(goal - value, "step");
      if (id === "water") return `${formatMl(goal - value)} of water`;
      return id === "supplements" ? countOf(goal - value, "supplement") : "a weigh-in";
    });
  return `${listOf.format(left)} to go.`;
}

/** The days in a row that count, the best, and what makes today one. */
function Streak({ data, today }: { data: FitnessData; today: string }) {
  const streak = useMemo(() => streakOf(data, today), [data, today]);
  const { done, total } = dayScore(data, today);
  const needed = countOf(Math.ceil(total / 2) - done, done ? "more goal" : "goal");
  return (
    <div className={look.streak} data-on={streak.today || undefined}>
      <span className={look.flame} aria-hidden="true">
        <FlameIcon />
      </span>
      <div>
        <p className={look.streakDays}>
          {streak.current ? `${countOf(streak.current, "day")} in a row` : "Start a streak today"}
        </p>
        <p className={styles.cardNote}>
          {!streak.today && `${needed} today ${streak.current ? `makes it ${streak.current + 1}` : "starts it"}. `}A day
          counts when at least half its goals are met.
          {streak.best > 1 && ` Best: ${countOf(streak.best, "day")}.`}
        </p>
      </div>
    </div>
  );
}

/** The day at a glance: a ring for each of its goals, how many are met, what is left, and the streak. */
export function DayHero({ day, today, data }: { day: string; today: string; data: FitnessData }) {
  const score = dayScore(data, day);
  const { goals, done, total } = score;
  const { weightKg } = dayOf(data.days, day);
  if (!total) return null;
  const untouched = goals.every((goal) => !goal.value);
  return (
    <section className={`${styles.card} ${look.hero}`} aria-label="Goals of the day">
      <GoalRings goals={goals}>
        <strong>{untouched ? total : done}</strong>
        <span>{untouched ? (total === 1 ? "goal" : "goals") : `of ${total}`}</span>
        {!untouched && <span className={ui.srOnly}> goals met</span>}
      </GoalRings>
      <ul className={look.legend}>
        {goals.map((goal) => {
          const [value, of] = goalText(goal, weightKg);
          return (
            <li key={goal.id} data-metric={goal.id}>
              <span className={look.legendIcon} aria-hidden="true">
                {goalIcons[goal.id]}
              </span>
              <span className={look.legendText}>
                <span className={look.legendName}>
                  {dayGoalLabels[goal.id]}
                  {goal.done && (
                    <span className={look.met}>
                      <CheckIcon />
                      <span className={ui.srOnly}>, met</span>
                    </span>
                  )}
                </span>
                <span className={look.legendValue}>
                  {value && <strong>{value}</strong>} {of}
                </span>
              </span>
            </li>
          );
        })}
      </ul>
      <div className={look.heroText}>
        <p className={look.left} aria-live="polite">
          {leftLine(score, day === today)}
        </p>
        <Streak data={data} today={today} />
      </div>
    </section>
  );
}
