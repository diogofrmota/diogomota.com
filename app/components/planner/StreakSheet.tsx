"use client";
import { EveningReminder } from "@/components/common/EveningReminder";
import styles from "@/components/common/Habits.module.css";
import { DayGrid, Fact, Meter } from "@/components/common/habit-parts";
import { ChartIcon, FlagIcon, FlameIcon, MoonIcon, SunIcon, TrophyIcon } from "@/components/common/icons";
import { SettingRow, SettingRows } from "@/components/common/parts";
import { Sheet } from "@/components/common/Sheet";
import { FailedState, Loading, Skeleton } from "@/components/common/States";
import { useAppView } from "@/hooks/useAppView";
import { dateLabel, datePlus } from "@/lib/calendar";
import { mondayOf, nextMark } from "@/lib/day-streak";
import { evening } from "@/lib/notification-types";
import {
  bestDay,
  daysOffAWeek,
  doneInAll,
  doneOn,
  plannerDays,
  plannerStreakLine,
  tasksText,
  weekDone,
  weekLine,
} from "@/lib/planner-progress";
import { useProgress } from "./progress";

const weeksShown = 4;
/** A day with fewer than this is no record yet. */
const recordFrom = 2;

/**
 * The user's streak in Planner (panel `streak`): the days in a row with a task ticked off,
 * the last four weeks, how this one goes, their best day, the next mark, and the evening's
 * message. Only they see any of it.
 */
export function StreakSheet({ onClose }: { onClose: () => void }) {
  const { days, streak, today, failed, reload } = useProgress();
  const { openPanel } = useAppView();
  const next = streak && nextMark(streak.days);
  const week = days && weekDone(days, today);
  const best = days && bestDay(days);
  return (
    <Sheet title="Your streak" onClose={onClose} styles={styles}>
      {failed ? (
        <FailedState message={failed} onRetry={reload} />
      ) : !days || !streak || !week ? (
        <Loading label="Loading your streak…">
          <Skeleton height="20rem" radius="var(--radius-xl)" />
        </Loading>
      ) : (
        <>
          <div className={styles.top} data-on={streak.today || undefined}>
            <p className={styles.count}>
              <FlameIcon />
              <strong>{streak.days.toLocaleString("en-GB")}</strong>
              <span>{streak.days === 1 ? "day" : "days"} in a row</span>
            </p>
            <p className={styles.lead}>
              {plannerStreakLine(streak)}
              {streak.days > 0 &&
                streak.best > streak.days &&
                ` Your best is ${streak.best.toLocaleString("en-GB")} days.`}
            </p>
          </div>
          <DayGrid
            label={`The last ${weeksShown} weeks`}
            counts="with a task ticked off"
            shown={plannerDays(days, streak, today, datePlus(mondayOf(today), -7 * (weeksShown - 1)), 7 * weeksShown)}
            textOf={(date) => `${tasksText(doneOn(days, date))} ticked off`}
            today={today}
          />
          <div className={styles.facts}>
            <Fact figure={<ChartIcon />} title="This week" value={tasksText(week.done)}>
              <p className={styles.note}>{weekLine(week)}</p>
            </Fact>
            {best && best.done >= recordFrom && (
              <Fact figure={<TrophyIcon />} title="Your best day" value={tasksText(best.done)}>
                <p className={styles.note}>
                  {best.date === today
                    ? "Today."
                    : `${dateLabel(best.date, { weekday: "long", day: "numeric", month: "long" })}.`}{" "}
                  {tasksText(doneInAll(days))} ticked off so far.
                </p>
              </Fact>
            )}
            <Fact
              figure={<MoonIcon />}
              title="Days off"
              value={streak.daysOff.length ? `${streak.daysOff.length} of ${daysOffAWeek} used` : "Both free this week"}
            >
              <p className={styles.note}>
                Two days a week without a task done don&rsquo;t end your streak: the weekend, or any other two.
              </p>
            </Fact>
            {next && (
              <Fact figure={<FlagIcon />} title={`Next: ${next.mark} days`} value={`${next.left} to go`}>
                <Meter share={streak.days / next.mark} />
              </Fact>
            )}
          </div>
          <SettingRows>
            <SettingRow icon={<SunIcon />} title="Plan my day" onClick={() => openPanel("plan")} />
            <EveningReminder
              of="evening"
              title="Evening message"
              note={`At ${evening}: what you did, and what tomorrow has.`}
            />
          </SettingRows>
        </>
      )}
    </Sheet>
  );
}
