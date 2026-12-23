"use client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { ActivityFeed } from "@/components/common/ActivityFeed";
import { ChevronDownIcon } from "@/components/common/icons";
import { Spinner } from "@/components/common/Spinner";
import { Alert, Button, Notice } from "@/components/common/ui";
import ui from "@/components/common/ui.module.css";
import type { ActivityItem } from "@/lib/activity-types";
import { reminderChoices, type Change, type Notifications, type NotificationSettings } from "@/lib/notification-types";
import { deviceState, turnOffDevice, turnOnDevice, type DeviceState } from "@/lib/push-client";
import { PlannerData } from "./PlannerData";
import { plannerKeys, plannerRequest } from "./planner-data";
import styles from "./Notifications.module.css";

/** What the others changed, the ones not seen yet first and apart. Showing them is seeing them. */
function ChangesCard({ changes, severalGroups }: { changes: Change[]; severalGroups: boolean }) {
  const client = useQueryClient();
  const newest = changes[0]?.createdAt;
  const anyNew = changes.some((change) => change.isNew);
  useEffect(() => {
    if (!newest || !anyNew) return;
    // They stay under New while the page is open: only the bell forgets them.
    plannerRequest("/notifications/seen", { method: "POST", body: { until: newest } }).then(
      () => client.setQueryData(plannerKeys.unseen, 0),
      // They are still new the next time.
      () => {},
    );
  }, [newest, anyNew, client]);
  const where = severalGroups ? (item: ActivityItem) => (item as Change).group.label : undefined;
  const [fresh, earlier] = [changes.filter((change) => change.isNew), changes.filter((change) => !change.isNew)];
  return (
    <section className={ui.card} aria-labelledby="changes-heading">
      <h2 id="changes-heading" className={ui.cardHeading}>
        What the others changed
      </h2>
      {fresh.length > 0 && (
        <>
          <h3 className={styles.part}>New</h3>
          <ActivityFeed items={fresh} limit={20} empty="" where={where} />
        </>
      )}
      {fresh.length > 0 && earlier.length > 0 && <h3 className={styles.part}>Earlier</h3>}
      {(earlier.length > 0 || fresh.length === 0) && (
        <ActivityFeed
          items={earlier}
          limit={fresh.length ? 5 : 10}
          empty="Nothing yet: what the others in your group add, move and delete shows here."
          where={where}
        />
      )}
    </section>
  );
}

/** Notifications on this device: turning them on asks the browser, which asks the user. */
function DeviceCard({ publicKey }: { publicKey: string }) {
  const [state, setState] = useState<DeviceState | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    let shown = true;
    deviceState().then(
      (now) => shown && setState(now),
      () => shown && setState("unsupported"),
    );
    return () => {
      shown = false;
    };
  }, []);
  async function change(action: () => Promise<DeviceState>) {
    setBusy(true);
    setError("");
    try {
      setState(await action());
    } catch (error) {
      setError((error as Error).message);
      setState(await deviceState().catch(() => "off" as const));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className={ui.card} aria-labelledby="device-heading">
      <h2 id="device-heading" className={ui.cardHeading}>
        On this device
      </h2>
      {state === null && <Spinner label="Checking this device…" />}
      {state === "off" && (
        <>
          <p className={ui.muted}>
            Get your reminders and what the others change as notifications, even with Planner closed. Each device is
            turned on by itself.
          </p>
          <Button variant="primary" busy={busy} onClick={() => void change(() => turnOnDevice(publicKey))}>
            Turn on notifications
          </Button>
        </>
      )}
      {state === "on" && (
        <>
          <p role="status">Notifications are on here, while you&rsquo;re logged in.</p>
          <Button busy={busy} onClick={() => void change(turnOffDevice)}>
            Turn off
          </Button>
        </>
      )}
      {state === "blocked" && (
        <p>
          This browser blocks notifications from this site. Allow them in the browser&rsquo;s settings for the site,
          then load this page again.
        </p>
      )}
      {state === "install" && (
        <p>
          On an iPhone or iPad, notifications work once the site is on your Home Screen: in Safari, press Share, then
          Add to Home Screen, and turn them on from there.
        </p>
      )}
      {state === "unsupported" && (
        <p>
          This browser can&rsquo;t show notifications from here. Your phone&rsquo;s calendar can still remind you:
          subscribe to it from Group settings.
        </p>
      )}
      {error && <Notice error>{error}</Notice>}
    </section>
  );
}

function Switch({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className={styles.row}>
      <span>{label}</span>
      <input
        type="checkbox"
        role="switch"
        className={styles.switch}
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />
    </label>
  );
}

/** What to be told, on every device: each change is saved at once, and undone if it can't be. */
function SettingsCard({ saved }: { saved: NotificationSettings }) {
  const client = useQueryClient();
  const [settings, setSettings] = useState(saved);
  const [error, setError] = useState("");
  async function change(fields: Partial<NotificationSettings>) {
    const before = settings;
    const next = { ...settings, ...fields };
    setSettings(next);
    setError("");
    try {
      await plannerRequest("/notifications", { method: "PATCH", body: next });
      client.setQueryData<Notifications>(plannerKeys.notifications, (all) => all && { ...all, settings: next });
    } catch (error) {
      setSettings(before);
      setError((error as Error).message);
    }
  }
  return (
    <section className={ui.card} aria-labelledby="settings-heading">
      <h2 id="settings-heading" className={ui.cardHeading}>
        What to tell you
      </h2>
      <div className={styles.rows}>
        <label className={styles.row}>
          <span>Remind me of events</span>
          <span className={styles.select}>
            <select
              className={ui.input}
              value={settings.reminderMinutes ?? "off"}
              onChange={(event) =>
                void change({ reminderMinutes: event.target.value === "off" ? null : Number(event.target.value) })
              }
            >
              <option value="off">Never</option>
              {reminderChoices.map(({ minutes, label }) => (
                <option key={minutes} value={minutes}>
                  {label}
                </option>
              ))}
            </select>
            <ChevronDownIcon />
          </span>
        </label>
        <Switch
          label="Tasks due that day, at 09:00"
          checked={settings.tasks}
          onChange={(tasks) => void change({ tasks })}
        />
        <Switch
          label="What the others add, move and delete"
          checked={settings.changes}
          onChange={(changes) => void change({ changes })}
        />
      </div>
      <p className={ui.muted}>
        Only for the events and tasks that are for you or for nobody in particular. All-day events are at 09:00. The
        same reminder is the alarm of the calendar you subscribe to from your phone.
      </p>
      {error && <Notice error>{error}</Notice>}
    </section>
  );
}

function Loaded({ severalGroups }: { severalGroups: boolean }) {
  const loaded = useQuery({
    queryKey: plannerKeys.notifications,
    queryFn: ({ signal }) => plannerRequest<Notifications>("/notifications", { signal }),
    // Once: loaded again behind the page, what is under New would jump to Earlier.
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    // Not the ones from the last visit, whose New are seen by now.
    gcTime: 0,
  });
  return (
    <div className={ui.view}>
      <h1 className={ui.heading}>Notifications</h1>
      <div className={ui.stack}>
        {loaded.isPending && <Spinner label="Loading your notifications…" />}
        {loaded.isError && <Alert onRetry={() => void loaded.refetch()}>{loaded.error.message}</Alert>}
        {loaded.data && (
          <>
            <ChangesCard changes={loaded.data.changes} severalGroups={severalGroups} />
            <DeviceCard publicKey={loaded.data.publicKey} />
            <SettingsCard saved={loaded.data.settings} />
          </>
        )}
      </div>
    </div>
  );
}

/**
 * Planner's notifications (/planner/notifications, from the bell on Planner): what
 * the others in all of the user's groups changed, notifications on this device, and
 * what to be told (lib/notifications.ts, lib/reminders.ts).
 */
export function NotificationsPage({
  userId,
  groupId,
  severalGroups,
  version,
}: {
  userId: string;
  groupId: string;
  severalGroups: boolean;
  version: string;
}) {
  return (
    <PlannerData key={groupId} groupId={groupId} userId={userId} version={version}>
      <Loaded severalGroups={severalGroups} />
    </PlannerData>
  );
}
