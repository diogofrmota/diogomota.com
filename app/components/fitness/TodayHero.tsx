"use client";
import { useId, useRef } from "react";
import { CheckIcon, ChevronLeftIcon, ChevronRightIcon, FlameIcon, FlagIcon, MoonIcon } from "@/components/common/icons";
import { RollingNumber } from "@/components/common/motion";
import { Button, SrOnly } from "@/components/common/ui";
import ui from "@/components/common/ui.module.css";
import { useAppView } from "@/hooks/useAppView";
import { datePlus } from "@/lib/calendar";
import {
  dayGoalLabels,
  dayScore,
  goalsToCount,
  trainingDay,
  weekOf,
  type DayGoal,
  type DayScore,
  type Streak,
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
import type { ChallengeKind } from "@/lib/fitness-challenge";
import { challengeIn, levelIn, streakIn } from "./habits";
import { GoalBar, Ring, type Metric } from "./parts";
import styles from "./Fitness.module.css";
import look from "./Today.module.css";

const weekdays = ["M", "T", "W", "T", "F", "S", "S"];
const listOf = new Intl.ListFormat("en-GB", { type: "conjunction" });

/**
 * The day shown, as the view's title, its date over it; at the end of the line ‹
 * and › to the one before and after (not past today). On another day, Back to today
 * is in the place of the date, so nothing moves. Under it its week, Monday to
 * Sunday, each day with its goals' rings and, under them, a flame when it counts for
 * the streak, a moon when a rest day was used for it, or a dot on a day to train
 * (lib/fitness-types.ts, trainDays) still to come.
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
  const rested = data && streakIn(data, today).rested;
  const pick = (date: string) => onChange(date >= today ? null : date);
  // Back on today, the button pressed is gone or can't be pressed any more: the focus goes to the day itself.
  const toToday = () => {
    onChange(null);
    requestAnimationFrame(() => week.current?.querySelector<HTMLElement>("[aria-current]")?.focus());
  };
  return (
    <div className={look.picker}>
      <div className={look.dayBar}>
        <div className={look.dayLabel}>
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
        <div className={look.daySteps}>
          <button
            type="button"
            className={styles.dayStep}
            aria-label="Previous day"
            onClick={() => pick(datePlus(day, -1))}
          >
            <ChevronLeftIcon />
          </button>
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
      </div>
      <ol ref={week} className={look.week} aria-label="Week">
        {weekOf(day).map((date, i) => {
          const score = data && dayScore(data, date);
          const toTrain = !!data && !!score && date >= today && !score.trained && trainingDay(data.settings, date);
          const said = [
            score?.total && date <= today && `${score.done} of ${countOf(score.total, "goal")} met`,
            score?.counts && "counts for your streak",
            rested?.has(date) && "a rest day",
            toTrain && "a day to train",
          ].filter(Boolean);
          return (
            <li key={date}>
              <button
                type="button"
                className={look.weekDay}
                aria-current={date === day ? "date" : undefined}
                data-today={date === today || undefined}
                disabled={date > today}
                onClick={() => pick(date)}
              >
                {/* In full for screen readers, in place of what is drawn. */}
                <span className={ui.srOnly}>{[longDate(date), ...said].join(", ")}</span>
                <span className={look.weekName} aria-hidden="true">
                  {weekdays[i]}
                </span>
                <span className={look.weekRings}>{score && <Rings goals={score.goals} />}</span>
                <span className={look.weekMark}>
                  {score?.counts ? (
                    <FlameIcon />
                  ) : rested?.has(date) ? (
                    <span className={look.weekRest}>
                      <MoonIcon />
                    </span>
                  ) : (
                    toTrain && <span className={look.weekTrain} />
                  )}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/** A day's goals as thick rings, one in another, the first outermost. Decorative: the text by them says them. */
function Rings({ goals }: { goals: DayGoal[] }) {
  const id = useId();
  const size = 128;
  const width = 13;
  return (
    <svg viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
      {goals.map((goal, i) => {
        const ring = { cx: size / 2, cy: size / 2, r: size / 2 - width / 2 - i * (width + 1.5), strokeWidth: width };
        const color = `${id}-${goal.id}`;
        return (
          <g key={goal.id} data-metric={goal.id}>
            <linearGradient id={color} className={look.ringColors}>
              <stop offset="0" />
              <stop offset="1" />
            </linearGradient>
            <circle className={look.track} {...ring} />
            {goal.share > 0 && (
              <circle
                className={look.arc}
                {...ring}
                style={{ stroke: `url(#${color})` }}
                pathLength={100}
                strokeDasharray={100}
                strokeDashoffset={100 * (1 - goal.share)}
              />
            )}
          </g>
        );
      })}
    </svg>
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

/** Under the streak on Today: that today counts, that a rest day kept it over yesterday, or the least that makes it. */
function streakNote(streak: Streak, score: DayScore, today: string): string {
  if (streak.today) return "Today counts";
  if (streak.current && streak.rested.has(datePlus(today, -1))) return "Kept by a rest day";
  const goals = goalsToCount(score);
  const needed = goals ? countOf(goals, score.done ? "more goal" : "goal") : "A workout or a run";
  if (!streak.current) return goals ? `Meet ${countOf(goals, "goal")}, or train` : needed;
  return `${needed} ${goals > 1 ? "make" : "makes"} it ${streak.current + 1}`;
}

/** The days in a row that count, and the level: both open the sheet that says how they grow (StreakDialog). */
function StreakAndLevel({ data, today }: { data: FitnessData; today: string }) {
  const { openPanel } = useAppView();
  const streak = streakIn(data, today);
  const { level, into, size } = levelIn(data, today);
  return (
    <div className={look.tiles}>
      <button
        type="button"
        className={look.tile}
        data-on={streak.today || undefined}
        onClick={() => openPanel("streak")}
      >
        <span className={look.flame} aria-hidden="true">
          <FlameIcon />
        </span>
        <span className={look.tileText}>
          <strong>
            {streak.current ? (
              // All of it in one: beside a number that rolls, the rest would be read as a word of its own.
              <RollingNumber value={streak.current}>{formatNumber(streak.current)}-day streak</RollingNumber>
            ) : (
              "Start a streak"
            )}
          </strong>
          <span>{streakNote(streak, dayScore(data, today), today)}</span>
        </span>
      </button>
      <button type="button" className={look.tile} onClick={() => openPanel("streak")}>
        <Ring share={into / size} size={30} width={4} />
        <span className={look.tileText}>
          <strong>
            Level <RollingNumber value={level} />
          </strong>
          <span>{countOf(size - into, "point")} to go</span>
        </span>
      </button>
    </div>
  );
}

/**
 * The day at a glance: how many of its goals are met, a ring for each, and under
 * them the streak and the level (for a day gone by, whether it counts). What is left
 * is said in words only where there is room: the numbers are already beside the rings.
 * With every goal's card hidden, training still counts: today's streak and level alone.
 */
export function DayHero({ day, today, data }: { day: string; today: string; data: FitnessData }) {
  const id = useId();
  const { openPanel } = useAppView();
  const score = dayScore(data, day);
  const { goals, done, total } = score;
  const { weightKg } = dayOf(data.days, day);
  const isToday = day === today;
  if (!total)
    return isToday ? (
      <section className={`${styles.card} ${look.hero}`} aria-label="Your streak and level">
        <StreakAndLevel data={data} today={today} />
      </section>
    ) : null;
  return (
    <section className={`${styles.card} ${look.hero}`} aria-labelledby={id}>
      <div className={look.heroHead}>
        <h2 id={id}>Daily habits</h2>
        {data.days.length ? (
          <p className={look.score}>
            <RollingNumber value={done} /> of {total} met
          </p>
        ) : (
          // Nothing logged yet: these are the ones everybody starts with.
          <Button variant="quiet" className={styles.cardAction} onClick={() => openPanel("goals")}>
            Change goals
          </Button>
        )}
      </div>
      <div className={look.heroBody}>
        <div className={look.rings}>
          <Rings goals={goals} />
        </div>
        <ul className={look.legend}>
          {goals.map((goal) => {
            const [value, of] = goalText(goal, weightKg);
            return (
              <li key={goal.id} data-metric={goal.id}>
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
                  {value && (
                    <strong>
                      <RollingNumber value={(goal.id === "weight" ? weightKg : goal.value) ?? 0}>{value}</RollingNumber>
                    </strong>
                  )}{" "}
                  {of}
                </span>
              </li>
            );
          })}
        </ul>
        <div className={look.heroText}>
          <p className={look.left} data-past={!isToday || undefined}>
            {leftLine(score, isToday)}
          </p>
          {isToday && <StreakAndLevel data={data} today={today} />}
        </div>
      </div>
    </section>
  );
}

const challengeMetrics: Partial<Record<ChallengeKind, Metric>> = {
  steps: "steps",
  water: "water",
  distance: "running",
};

/** The week's challenge (lib/fitness-challenge.ts): what it is, how far it has got, and how long there is. */
export function WeekChallenge({ data, today }: { data: FitnessData; today: string }) {
  const id = useId();
  const challenge = challengeIn(data, today);
  if (!challenge) return null;
  const { kind, title, value, target, share, done, line } = challenge;
  const left = 7 - weekOf(today).indexOf(today);
  return (
    <section
      className={`${styles.card} ${look.challenge}`}
      data-metric={challengeMetrics[kind] ?? "lifting"}
      data-done={done || undefined}
      aria-labelledby={id}
    >
      <Ring share={share} size={56} width={6}>
        <span className={look.challengeIcon} aria-hidden="true">
          {done ? <CheckIcon /> : <FlagIcon />}
        </span>
      </Ring>
      <div className={look.challengeText}>
        <p>This week&rsquo;s challenge</p>
        <h3 id={id}>{title}</h3>
        <GoalBar value={value} goal={target} />
        <p>
          {done ? "Done. A new one comes on Monday." : `${line} · ${left === 1 ? "last day" : `${left} days left`}`}
        </p>
      </div>
    </section>
  );
}
