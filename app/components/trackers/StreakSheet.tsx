"use client";
import { EveningReminder } from "@/components/common/EveningReminder";
import { ChartIcon, FlagIcon, FlameIcon, MoonIcon, TargetIcon } from "@/components/common/icons";
import styles from "@/components/common/Habits.module.css";
import { DayGrid, Fact, Meter } from "@/components/common/habit-parts";
import { SettingRow, SettingRows } from "@/components/common/parts";
import { Sheet } from "@/components/common/Sheet";
import { FailedState, Loading, Skeleton } from "@/components/common/States";
import { useAppView } from "@/hooks/useAppView";
import { dateLabel, datePlus } from "@/lib/calendar";
import { evening } from "@/lib/notification-types";
import {
  count,
  dayText,
  mondayOf,
  nextMark,
  periodName,
  streakDays,
  streakLine,
  type Streak,
} from "@/lib/tracker-progress";
import { useJournal } from "./journal";

/** What this week's day off is worth, in a word. */
const dayOffText = ({ dayOff }: Streak) =>
  dayOff ? `Used on ${dateLabel(dayOff, { weekday: "long" })}` : "Free this week";

const weeksShown = 4;

/**
 * The streak (panel streak): the days in a row and what today means for them, the last four
 * weeks with what was done each day, the week's day off, the next mark, and the evening's
 * reminder; and on to the goals and the month so far.
 */
export function StreakSheet({ onClose }: { onClose: () => void }) {
  const { journal, streak, today, failed, reload } = useJournal();
  const { openPanel } = useAppView();
  const next = streak && nextMark(streak.days);
  const month = today.slice(0, 7);
  return (
    <Sheet title="Your streak" onClose={onClose} styles={styles}>
      {failed ? (
        <FailedState message={failed} onRetry={reload} />
      ) : !journal || !streak ? (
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
              {streakLine(streak)}
              {streak.days > 0 && streak.best > streak.days && ` Your best is ${count(streak.best, "day")}.`}
            </p>
          </div>
          <DayGrid
            label={`The last ${weeksShown} weeks`}
            counts="with something watched or read"
            shown={streakDays(
              journal.days,
              streak,
              today,
              datePlus(mondayOf(today), -7 * (weeksShown - 1)),
              7 * weeksShown,
            )}
            textOf={(date) => dayText(journal.days.find((day) => day.date === date)!)}
            today={today}
          />
          <div className={styles.facts}>
            <Fact figure={<MoonIcon />} title="Day off" value={dayOffText(streak)}>
              <p className={styles.note}>
                One day a week without anything doesn&rsquo;t end your streak. A new one comes every Monday.
              </p>
            </Fact>
            {next && (
              <Fact figure={<FlagIcon />} title={`Next: ${next.mark} days`} value={`${next.left} to go`}>
                <Meter share={streak.days / next.mark} />
              </Fact>
            )}
          </div>
          <SettingRows>
            <EveningReminder of="streak" note={`At ${evening}, only when your streak would end that night.`} />
            <SettingRow
              icon={<TargetIcon />}
              title={`Goals for ${today.slice(0, 4)}`}
              onClick={() => openPanel("goals")}
            />
            <SettingRow
              icon={<ChartIcon />}
              title={`${periodName(month).split(" ")[0]} so far`}
              onClick={() => openPanel(`recap:${month}`)}
            />
          </SettingRows>
        </>
      )}
    </Sheet>
  );
}
