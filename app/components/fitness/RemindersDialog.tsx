"use client";
import { useQuery } from "@tanstack/react-query";
import { useId } from "react";
import { ChevronDownIcon } from "@/components/common/icons";
import { SettingRow, SettingRows } from "@/components/common/parts";
import { Button, Notice } from "@/components/common/ui";
import { useAppView } from "@/hooks/useAppView";
import { deviceNotes, usePushDevice, type PushDevice } from "@/hooks/usePushDevice";
import { apiRequest } from "@/lib/api-request";
import type { FitnessSettings } from "@/lib/fitness-types";
import { useFitness } from "./fitness-data";
import { FormFooter } from "./parts";
import { Sheet } from "./Sheet";
import styles from "./Fitness.module.css";
import own from "./Streak.module.css";

type Asked = Pick<FitnessSettings, "eveningAt" | "trainDays" | "trainAt" | "recap">;

/** Whether anything is asked for: in the evening, on the days to train, or on Monday. */
export const remindersOn = ({ eveningAt, trainDays, trainAt, recap }: Asked) =>
  !!eveningAt || (!!trainAt && trainDays.length > 0) || recap;

const halfHours = (from: number, to: number) =>
  Array.from({ length: (to - from) * 2 + 1 }, (_, i) => {
    const minutes = from * 60 + i * 30;
    return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
  });
const evenings = halfHours(17, 23);
const trainingTimes = halfHours(6, 21);

const weekdays = [1, 2, 3, 4, 5, 6, 0].map((day) => {
  const name = new Date(Date.UTC(2026, 0, 4 + day)).toLocaleDateString("en-GB", { weekday: "long", timeZone: "UTC" });
  return { day, name, letter: name[0] };
});

/** When to be told, or Off. A time kept elsewhere that isn't among the choices is one of them too. */
function TimeSelect({
  label,
  value,
  choices,
  onChange,
}: {
  label: string;
  value: string | null;
  choices: readonly string[];
  onChange: (value: string | null) => void;
}) {
  return (
    <span className={`${styles.select} ${own.time}`}>
      <select aria-label={label} value={value ?? ""} onChange={(event) => onChange(event.target.value || null)}>
        <option value="">Off</option>
        {[...new Set([...choices, ...(value ? [value] : [])])].sort().map((time) => (
          <option key={time}>{time}</option>
        ))}
      </select>
      <ChevronDownIcon />
    </span>
  );
}

/** What this device says of it, while something is asked for: the way to turn notifications on, or why it can't. */
function Device({ device }: { device: PushDevice }) {
  if (device.state === "on") return device.asked ? <Notice>Notifications are on on this device.</Notice> : null;
  if (device.state === null) return null;
  return (
    <div className={own.device}>
      <p>
        {device.state === "off"
          ? "Notifications are off on this device, so nothing would show here."
          : deviceNotes[device.state]}
      </p>
      {device.state === "off" && (
        <Button variant="soft" busy={device.busy} onClick={device.turnOn}>
          Turn on notifications
        </Button>
      )}
      {device.error && <Notice error>{device.error}</Notice>}
    </div>
  );
}

/**
 * Reminders (panel reminders): in the evening, on the days to train and on Monday,
 * all off until asked for (lib/fitness-reminders.ts sends them). Asking for one asks
 * this device for notifications too, when it has none yet.
 */
export function RemindersDialog() {
  const { data, updateSettings } = useFitness();
  const { closePanel } = useAppView();
  const daysLabel = useId();
  // There before the press that needs it: the browser is asked in it.
  const { data: key } = useQuery({
    queryKey: ["push-key"],
    queryFn: ({ signal }) =>
      apiRequest<{ publicKey: string }>("/api/planner/notifications/devices", {
        signal,
        fallback: "Couldn't reach the server. Try again.",
      }),
    staleTime: Infinity,
  });
  const device = usePushDevice(key?.publicKey);
  if (!data) return null;
  const { eveningAt, trainDays, trainAt, recap } = data.settings;
  function change(fields: Partial<Asked>) {
    updateSettings(fields);
    if ((fields.eveningAt || fields.trainAt || fields.recap) && device.state === "off" && key) device.turnOn();
  }
  return (
    <Sheet title="Reminders" onClose={closePanel}>
      <p className={styles.sheetLead}>
        Each comes only when there is something to do or to tell. With nothing logged for two weeks, they stop by
        themselves.
      </p>
      {remindersOn(data.settings) && <Device device={device} />}
      <SettingRows>
        <SettingRow
          title="In the evening"
          note="When the day doesn’t count for your streak yet"
          control={
            <TimeSelect
              label="Remind me in the evening"
              value={eveningAt}
              choices={evenings}
              onChange={(time) => change({ eveningAt: time })}
            />
          }
        />
        <div className={own.training} role="group" aria-labelledby={daysLabel}>
          <p id={daysLabel}>Days I train</p>
          <div className={own.trainDays}>
            {weekdays.map(({ day, name, letter }) => (
              <button
                key={day}
                type="button"
                aria-label={name}
                aria-pressed={trainDays.includes(day)}
                onClick={() =>
                  change({
                    trainDays: trainDays.includes(day)
                      ? trainDays.filter((other) => other !== day)
                      : [...trainDays, day].sort((a, b) => a - b),
                  })
                }
              >
                {letter}
              </button>
            ))}
          </div>
        </div>
        {trainDays.length > 0 && (
          <SettingRow
            title="On those days"
            note="When you haven’t trained yet"
            control={
              <TimeSelect
                label="Remind me on the days I train"
                value={trainAt}
                choices={trainingTimes}
                onChange={(time) => change({ trainAt: time })}
              />
            }
          />
        )}
        <SettingRow
          title="How the week went"
          note="On Monday at 09:00"
          checked={recap}
          onChange={(on) => change({ recap: on })}
        />
      </SettingRows>
      <FormFooter save="Done" onSave={closePanel} />
    </Sheet>
  );
}
