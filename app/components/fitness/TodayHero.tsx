"use client";
import { useMemo, useRef } from "react";
import {
  CheckIcon,
  ChevronDownIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  DropIcon,
  FlameIcon,
  PillIcon,
  ScaleIcon,
  StepsIcon,
} from "@/components/common/icons";
import { Button, SrOnly } from "@/components/common/ui";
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
 * today in the place of its date, so nothing under it moves, and its week, Monday
 * to Sunday, each day with how much of its goals was met and a flame when it counts
 * for the streak.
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
  const week = useRef<HTMLOListElement>(null);
  const pick = (date: string) => onChange(date >= today ? null : date);
  // Back on today, the button pressed is gone or can't be pressed any more: the focus goes to the day itself.
  const toToday = () => {
    onChange(null);
    requestAnimationFrame(() => week.current?.querySelector<HTMLElement>("[aria-current]")?.focus());
  };
  return (
    <div className={look.picker}>
      <div className={`${styles.dayBar} ${look.dayBar}`}>
        <button
          type="button"
          className={styles.dayStep}
          aria-label="Previous day"
          onClick={() => pick(datePlus(day, -1))}
        >
          <ChevronLeftIcon />
        </button>
        <div className={`${styles.dayLabel} ${look.dayLabel}`}>
          <div aria-live="polite">
            <h2>{dayName(day, today)}</h2>
            {day === today ? <p>{longDate(day)}</p> : <SrOnly>{longDate(day)}</SrOnly>}
          </div>
          {day !== today && (
            <Button variant="quiet" className={look.backToToday} onClick={toToday}>
              Back to today
            </Button>
          )}
        </div>
        <button
          type="button"
          className={styles.dayStep}
          aria-label="Next day"
          disabled={day >= today}
          onClick={() => (datePlus(day, 1) >= today ? toToday() : pick(datePlus(day, 1)))}
        >
          <ChevronRightIcon />
        </button>
      </div>
      <ol ref={week} className={look.week} aria-label="Week">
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
  const size = 128;
  const width = 9;
  return (
    <div className={look.rings}>
      <svg viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        {goals.map((goal, i) => {
          const ring = { cx: size / 2, cy: size / 2, r: size / 2 - width / 2 - i * (width + 2), strokeWidth: width };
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

/** The days in a row that count; opened, what makes today one, how a day counts, and the best. */
function Streak({ data, today }: { data: FitnessData; today: string }) {
  const streak = useMemo(() => streakOf(data, today), [data, today]);
  const { done, total } = dayScore(data, today);
  const needed = countOf(Math.ceil(total / 2) - done, done ? "more goal" : "goal");
  return (
    <details className={look.streak} data-on={streak.today || undefined}>
      <summary>
        <span className={look.flame} aria-hidden="true">
          <FlameIcon />
        </span>
        <span className={look.streakDays}>
          {streak.current ? `${countOf(streak.current, "day")} in a row` : "Start a streak today"}
        </span>
        <ChevronDownIcon />
      </summary>
      <p className={styles.cardNote}>
        {!streak.today && `${needed} today ${streak.current ? `makes it ${streak.current + 1}` : "starts it"}. `}A day
        counts when at least half its goals are met.
        {streak.best > 1 && ` Best: ${countOf(streak.best, "day")}.`}
      </p>
    </details>
  );
}

/**
 * The day at a glance: a ring for each of its goals, how many are met, and under
 * them the streak (for a day gone by, whether it counts). What is left is said in
 * words only where there is room: the numbers are already beside the rings.
 */
export function DayHero({ day, today, data }: { day: string; today: string; data: FitnessData }) {
  const score = dayScore(data, day);
  const { goals, done, total } = score;
  const { weightKg } = dayOf(data.days, day);
  if (!total) return null;
  const isToday = day === today;
  const untouched = goals.every((goal) => !goal.value);
  return (
    <section className={`${styles.card} ${look.hero}`} aria-label="Goals of the day">
      <div className={look.heroBody}>
        <GoalRings goals={goals}>
          <strong>{untouched ? total : done}</strong>
          <span>{untouched ? (total === 1 ? "goal" : "goals") : `of ${total}`}</span>
          {!untouched && <SrOnly> goals met</SrOnly>}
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
                        <SrOnly>, met</SrOnly>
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
          <p className={look.left} data-past={!isToday || undefined}>
            {leftLine(score, isToday)}
          </p>
          {isToday && <Streak data={data} today={today} />}
        </div>
      </div>
    </section>
  );
}
