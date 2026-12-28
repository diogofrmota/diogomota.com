"use client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ChartIcon, FlagIcon, FlameIcon, MoonIcon, TargetIcon } from "@/components/common/icons";
import { SettingRow, SettingRows } from "@/components/common/parts";
import { Sheet } from "@/components/common/Sheet";
import { FailedState, Loading, Skeleton } from "@/components/common/States";
import { Button, Notice } from "@/components/common/ui";
import { useAppView } from "@/hooks/useAppView";
import { deviceNotes, usePushDevice } from "@/hooks/usePushDevice";
import { apiRequest } from "@/lib/api-request";
import { dateLabel, datePlus } from "@/lib/calendar";
import { evening, type Notifications, type NotificationSettings } from "@/lib/notification-types";
import { count, mondayOf, nextMark, periodName, streakDays, streakLine, type Streak } from "@/lib/tracker-progress";
import { DayGrid, Fact, Meter } from "./habit-parts";
import { useJournal } from "./journal";
import styles from "./Habits.module.css";

const settingsKey = ["notification-settings"] as const;
type Told = Pick<Notifications, "settings" | "publicKey">;
const settingsRequest = <T,>(options: { method?: string; body?: object; signal?: AbortSignal }) =>
  apiRequest<T>("/api/planner/notifications", { ...options, fallback: "Couldn't reach the server. Try again." });

/**
 * The evening's reminder, off until it is asked for: only when the streak would end with
 * the day (lib/social-alerts.ts). Turned on, this device is asked for notifications too,
 * as nothing would show on it without them.
 */
function EveningReminder() {
  const client = useQueryClient();
  const { data, isError } = useQuery({
    queryKey: settingsKey,
    queryFn: async ({ signal }): Promise<Told> => {
      const { settings, publicKey } = await settingsRequest<Notifications>({ signal });
      return { settings, publicKey };
    },
    staleTime: 60_000,
    retry: false,
  });
  const device = usePushDevice(data?.publicKey);
  const [error, setError] = useState("");
  const row = {
    icon: <MoonIcon />,
    title: "Evening reminder",
    note: `At ${evening}, only when your streak would end that night.`,
  };
  // Its place while it loads, so nothing under it moves; without what it is now, it can't be changed.
  if (!data) return isError ? null : <SettingRow {...row} checked={false} disabled />;
  const { settings } = data;
  const show = (settings: NotificationSettings) => client.setQueryData<Told>(settingsKey, { ...data, settings });
  async function set(streak: boolean) {
    // Before anything else: a browser wants to be asked in the press itself.
    if (streak && device.state === "off") device.turnOn();
    setError("");
    show({ ...settings, streak });
    try {
      await settingsRequest({ method: "PATCH", body: { ...settings, streak } });
    } catch (error) {
      show(settings);
      setError((error as Error).message);
    }
  }
  const missing = settings.streak && device.state !== null && device.state !== "on" ? device.state : null;
  return (
    <>
      <SettingRow {...row} checked={settings.streak} onChange={(streak) => void set(streak)} />
      {(missing || error || device.error) && (
        <div className={styles.deviceRow}>
          {missing === "off" ? (
            <Button variant="soft" busy={device.busy} onClick={device.turnOn}>
              Turn on notifications on this device
            </Button>
          ) : (
            missing && <p>{deviceNotes[missing]}</p>
          )}
          {(error || device.error) && <Notice error>{error || device.error}</Notice>}
        </div>
      )}
    </>
  );
}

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
            shown={streakDays(
              journal.days,
              streak,
              today,
              datePlus(mondayOf(today), -7 * (weeksShown - 1)),
              7 * weeksShown,
            )}
            days={journal.days}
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
            <EveningReminder />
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
