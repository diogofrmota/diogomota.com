"use client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { deviceNotes, usePushDevice } from "@/hooks/usePushDevice";
import { apiRequest } from "@/lib/api-request";
import type { Notifications, NotificationSettings } from "@/lib/notification-types";
import styles from "./Habits.module.css";
import { MoonIcon } from "./icons";
import { SettingRow } from "./parts";
import { Button, Notice } from "./ui";

const settingsKey = ["notification-settings"] as const;
type Told = Pick<Notifications, "settings" | "publicKey">;
const settingsRequest = <T,>(options: { method?: string; body?: object; signal?: AbortSignal }) =>
  apiRequest<T>("/api/planner/notifications", { ...options, fallback: "Couldn't reach the server. Try again." });

/**
 * An evening's message, off until it is asked for: `streak`, Trackers' (lib/social-alerts.ts),
 * or `evening`, Planner's (lib/planner-evening.ts). Turned on, this device is asked for
 * notifications too, as nothing would show on it without them. In a SettingRows.
 */
export function EveningReminder({
  of,
  title = "Evening reminder",
  note,
}: {
  of: "streak" | "evening";
  title?: string;
  /** When, and what for. */
  note: string;
}) {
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
  const row = { icon: <MoonIcon />, title, note };
  // Its place while it loads, so nothing under it moves; without what it is now, it can't be changed.
  if (!data) return isError ? null : <SettingRow {...row} checked={false} disabled />;
  const { settings } = data;
  const show = (settings: NotificationSettings) => client.setQueryData<Told>(settingsKey, { ...data, settings });
  async function set(on: boolean) {
    // Before anything else: a browser wants to be asked in the press itself.
    if (on && device.state === "off") device.turnOn();
    setError("");
    show({ ...settings, [of]: on });
    try {
      await settingsRequest({ method: "PATCH", body: { ...settings, [of]: on } });
    } catch (error) {
      show(settings);
      setError((error as Error).message);
    }
  }
  const missing = settings[of] && device.state !== null && device.state !== "on" ? device.state : null;
  return (
    <>
      <SettingRow {...row} checked={settings[of]} onChange={(on) => void set(on)} />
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
