"use client";
import { useEffect, useId, useRef } from "react";
import {
  CalendarIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  FlameIcon,
  MoonIcon,
  PencilIcon,
} from "@/components/common/icons";
import { Button } from "@/components/common/ui";
import ui from "@/components/common/ui.module.css";
import { datePlus } from "@/lib/calendar";
import { dayScore, trainingDay, weekOf, type DayGoal } from "@/lib/fitness-goals";
import { countOf, dayName, isDay, longDate, shortDate, type FitnessData } from "@/lib/fitness-types";
import { useDay } from "./day";
import { useFitness } from "./fitness-data";
import { streakIn } from "./habits";
import { ChangeError, LoadError } from "./parts";
import styles from "./Fitness.module.css";
import look from "./Day.module.css";

const weekdays = ["M", "T", "W", "T", "F", "S", "S"];

/** Once back on today, the button pressed is gone or can't be pressed any more: the focus goes to the day itself. */
const focusDay = (view: Element | null | undefined) =>
  requestAnimationFrame(() => view?.querySelector<HTMLElement>("[data-week] [aria-current]")?.focus());

/**
 * Any earlier day, from the device's own calendar: a date field over the day's name,
 * unseen, as the name says what it holds. A tap, Enter or the space bar opens it; typed
 * in, it goes to the day once it is a whole one.
 */
function AnyDay() {
  const { day, setDay } = useDay();
  const { today } = useFitness();
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (field.current && field.current.value !== day) field.current.value = day;
  }, [day]);
  const open = () => {
    try {
      field.current?.showPicker();
    } catch {
      // Where it can't be opened from here, the field opens its own.
    }
  };
  return (
    <input
      ref={field}
      type="date"
      className={look.anyDay}
      aria-label="Go to a day"
      title="Go to a day"
      defaultValue={day}
      min="1900-01-01"
      max={today}
      onClick={open}
      onKeyDown={(event) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        open();
      }}
      // Half typed it is a year like 0002, and cleared it is nothing: neither is a day to go to.
      onChange={(event) => {
        const { value } = event.target;
        if (isDay(value) && value >= "1900-01-01" && value <= today) setDay(value);
      }}
      onBlur={(event) => (event.target.value = day)}
    />
  );
}

/**
 * The day shown, as the view's title, its date over it: pressed, any other can be
 * picked; at the end of the line ‹ and › to the one before and after (not past
 * today). Under it its week, Monday to Sunday, each day with its goals' rings and, under
 * them, a flame when it counts for the streak, a moon when a rest day was used for it,
 * or a dot on a day to train (lib/fitness-types.ts, trainDays) still to come.
 */
function DayPicker({ data }: { data: FitnessData | null }) {
  const { today } = useFitness();
  const { day, isToday, setDay } = useDay();
  const picker = useRef<HTMLDivElement>(null);
  const rested = data && streakIn(data, today).rested;
  const next = () => {
    setDay(datePlus(day, 1));
    if (datePlus(day, 1) >= today) focusDay(picker.current);
  };
  return (
    <div ref={picker} className={look.picker}>
      <div className={look.dayBar}>
        <div className={look.dayLabel}>
          <div aria-live="polite">
            <h2>{dayName(day, today)}</h2>
            <p>{longDate(day)}</p>
          </div>
          <CalendarIcon />
          <AnyDay />
        </div>
        <div className={look.daySteps}>
          <button
            type="button"
            className={styles.dayStep}
            aria-label="Previous day"
            onClick={() => setDay(datePlus(day, -1))}
          >
            <ChevronLeftIcon />
          </button>
          <button type="button" className={styles.dayStep} aria-label="Next day" disabled={isToday} onClick={next}>
            <ChevronRightIcon />
          </button>
        </div>
      </div>
      <ol className={look.week} data-week="" aria-label="Week">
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
                onClick={() => setDay(date)}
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

/**
 * On a day gone by: which one is being filled in, and the way back to today. It stays in
 * sight while the cards scroll under it, so nothing is logged on the wrong day.
 */
function PastDay() {
  const { today } = useFitness();
  const { day, isToday, setDay } = useDay();
  if (isToday) return null;
  return (
    <div className={look.pastDay}>
      <PencilIcon />
      <p>
        Filling in <strong>{day === datePlus(today, -1) ? "yesterday" : shortDate(day, today)}</strong>
      </p>
      <Button
        variant="quiet"
        onClick={(event) => {
          const view = event.currentTarget.closest("[data-day-view]");
          setDay(today);
          focusDay(view);
        }}
      >
        Back to today
      </Button>
    </div>
  );
}

/** Diet's and Workout's frame: the view's name (for screen readers: the day is the title on screen), what went wrong, and the day, over what is logged on it. */
export function DayView({ name, children }: { name: string; children: React.ReactNode }) {
  const { counted } = useFitness();
  return (
    <div className={styles.view} data-day-view="">
      <h1 className={ui.srOnly}>{name}</h1>
      <ChangeError />
      <LoadError />
      <DayPicker data={counted} />
      <PastDay />
      {children}
    </div>
  );
}

/** A day's goals as thick rings, one in another, the first outermost. Decorative: the text by them says them. */
export function Rings({ goals }: { goals: DayGoal[] }) {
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
