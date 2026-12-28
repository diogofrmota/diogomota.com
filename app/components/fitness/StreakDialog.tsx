"use client";
import { BellIcon, FlameIcon, MoonIcon } from "@/components/common/icons";
import { SettingRow, SettingRows } from "@/components/common/parts";
import { SrOnly } from "@/components/common/ui";
import { useAppView } from "@/hooks/useAppView";
import { datePlus } from "@/lib/calendar";
import { dayScore, firstDay, restDays, whatCounts, type DayScore, type Streak } from "@/lib/fitness-goals";
import { points } from "@/lib/fitness-levels";
import { milestoneName, nextMilestones } from "@/lib/fitness-stats";
import { countOf, formatNumber, mondayOf, type FitnessData } from "@/lib/fitness-types";
import { useFitness } from "./fitness-data";
import { levelIn, milestonesIn, scoresOf, streakIn } from "./habits";
import { GoalBar, Ring } from "./parts";
import { Medal, milestoneLooks } from "./ProgressMilestones";
import { remindersOn } from "./RemindersDialog";
import { Sheet } from "./Sheet";
import styles from "./Fitness.module.css";
import own from "./Streak.module.css";

/** What today means for the streak: that it counts, or what makes it. */
function todayLine({ current, best, today }: Streak, score: DayScore): string {
  if (today) return current === best && current > 1 ? "Today counts. Your longest so far." : "Today counts.";
  const needed = whatCounts(score);
  return current
    ? `Today isn’t over: ${needed} makes it ${current + 1}.`
    : `${needed[0].toUpperCase()}${needed.slice(1)} today starts one.`;
}

/**
 * Some weeks from a Monday, a row each: a flame on each day that counted, a moon where
 * a rest day was used. In words for screen readers: how many of each.
 */
export function DayGrid({
  data,
  today,
  from,
  weeks,
}: {
  data: FitnessData;
  today: string;
  from: string;
  weeks: number;
}) {
  const scores = scoresOf(data, today);
  const { rested: rests } = streakIn(data, today);
  const first = firstDay(data) ?? today;
  const days = Array.from({ length: 7 * weeks }, (_, i) => datePlus(from, i));
  const stateOf = (date: string) => {
    if (scores.get(date)?.counts) return "counted";
    if (rests.has(date)) return "rested";
    return date >= today || date < first ? "" : "missed";
  };
  const counted = days.filter((date) => stateOf(date) === "counted").length;
  const rested = days.filter((date) => stateOf(date) === "rested").length;
  return (
    <div>
      <SrOnly>
        In {weeks === 1 ? "the week" : `the last ${weeks} weeks`}, {countOf(counted, "day")} counted
        {rested > 0 && ` and ${countOf(rested, "rest day")} ${rested === 1 ? "was" : "were"} used`}.
      </SrOnly>
      <div className={own.weeks} aria-hidden="true">
        {["M", "T", "W", "T", "F", "S", "S"].map((name, i) => (
          <span key={i} className={own.weekday}>
            {name}
          </span>
        ))}
        {days.map((date) => {
          const state = stateOf(date);
          return (
            <span key={date} className={own.day} data-state={state} data-today={date === today || undefined}>
              {state === "counted" ? <FlameIcon /> : state === "rested" && <MoonIcon />}
            </span>
          );
        })}
      </div>
    </div>
  );
}

const weeksShown = 4;

/** What each of the sheet's facts is: a picture of it, its name, and what it does. */
function Fact({
  figure,
  title,
  value,
  children,
}: {
  figure: React.ReactNode;
  title: React.ReactNode;
  value?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className={own.fact}>
      <span className={own.figure} aria-hidden="true">
        {figure}
      </span>
      <div className={own.factText}>
        <div className={own.factHead}>
          <h3>{title}</h3>
          {value && <span>{value}</span>}
        </div>
        {children}
      </div>
    </section>
  );
}

/**
 * The days in a row and the level (panel streak): whether today counts and what
 * makes it, the last weeks, the rest days kept, how the points add up, the milestone
 * furthest along, and the reminders.
 */
export function StreakDialog() {
  const { counted: data, today } = useFitness();
  const { closePanel, openPanel } = useAppView();
  if (!data) return null;
  const streak = streakIn(data, today);
  const score = dayScore(data, today);
  const { level, into, size } = levelIn(data, today);
  const next = nextMilestones(milestonesIn(data, today)).find(({ value }) => value > 0);
  const { rests, toRest } = streak;
  return (
    <Sheet title="Your streak" onClose={closePanel}>
      <div className={own.top} data-on={streak.today || undefined}>
        <p className={own.count}>
          <FlameIcon />
          <strong>{formatNumber(streak.current)}</strong>
          <span>{streak.current === 1 ? "day" : "days"} in a row</span>
        </p>
        <p className={styles.sheetLead}>
          {todayLine(streak, score)}
          {streak.best > streak.current && ` Your best is ${formatNumber(streak.best)}.`}
        </p>
      </div>
      <DayGrid data={data} today={today} from={datePlus(mondayOf(today), -7 * (weeksShown - 1))} weeks={weeksShown} />
      <div className={own.facts}>
        <Fact
          figure={
            <span className={own.moons}>
              {Array.from({ length: restDays.kept }, (_, i) => (
                <span key={i} data-kept={i < rests || undefined}>
                  <MoonIcon />
                </span>
              ))}
            </span>
          }
          title="Rest days"
          value={`${rests} of ${restDays.kept}`}
        >
          <p className={styles.cardNote}>
            Miss a day and one is used, so your streak goes on. Every {restDays.every} days that count earn one
            {toRest !== null && toRest < restDays.every && `: ${countOf(toRest, "more day")} to the next`}.
          </p>
        </Fact>
        <Fact
          figure={<Ring share={into / size} size={48} width={6} />}
          title={`Level ${level}`}
          value={`${formatNumber(into)} of ${formatNumber(size)} points`}
        >
          <GoalBar value={into} goal={size} />
          <p className={styles.cardNote}>
            {points.goal} for each goal met, {points.workout} for a day with a workout, {points.run} with a run, and{" "}
            {points.record} for a record.
          </p>
        </Fact>
        {next && (
          <Fact
            figure={<Medal id={next.id} at={next.at} locked />}
            title={milestoneName(next.id, next.at)}
            value={`${formatNumber(Math.floor(next.value * 10) / 10)} of ${formatNumber(next.at)}`}
          >
            <span data-metric={milestoneLooks[next.id].metric}>
              <GoalBar value={next.value} goal={next.at} />
            </span>
            <p className={styles.cardNote}>Your next milestone. All of them are in Progress.</p>
          </Fact>
        )}
      </div>
      <SettingRows>
        <SettingRow
          icon={<BellIcon />}
          title="Reminders"
          value={remindersOn(data.settings) ? "On" : "Off"}
          onClick={() => openPanel("reminders")}
        />
      </SettingRows>
    </Sheet>
  );
}
