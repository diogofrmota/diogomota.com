"use client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { BellIcon, ChevronDownIcon, UsersIcon } from "@/components/common/icons";
import { Card, SettingRow, SettingRows } from "@/components/common/parts";
import {
  EmptyState,
  FailedState,
  Loading,
  OfflineLine,
  OfflineState,
  Skeleton,
  SkeletonRows,
  useOnline,
} from "@/components/common/States";
import { Button, Notice } from "@/components/common/ui";
import ui from "@/components/common/ui.module.css";
import { dayHeading } from "@/lib/activity-text";
import type { GroupItem } from "@/lib/activity-types";
import { localParts } from "@/lib/calendar";
import type { GroupSummary } from "@/lib/group-types";
import { memberName } from "@/lib/names";
import { reminderChoices, type Change, type Notifications, type NotificationSettings } from "@/lib/notification-types";
import { deviceState, turnOffDevice, turnOnDevice, type DeviceState } from "@/lib/push-client";
import { ChangeList } from "./ChangeRow";
import { InviteLink } from "./InviteLink";
import { SectionHeading } from "./parts/layout";
import { PlannerData } from "./PlannerData";
import { plannerKeys, plannerRequest } from "./planner-data";
import styles from "./Notifications.module.css";

/** How long what was new stays under New after the page is left: opening one and coming back, the others are still there. */
const stillNewFor = 10 * 60_000;
const lately = new Map<string, number>();
/** The changes as they are told here: new until the page is left, and for a while after. */
function keepNew(changes: readonly Change[]): Change[] {
  const now = Date.now();
  return changes.map((change) => {
    const isNew = change.isNew || now - (lately.get(change.id) ?? 0) < stillNewFor;
    if (isNew) lately.set(change.id, now);
    return isNew === change.isNew ? change : { ...change, isNew };
  });
}

/** How many changes show at first, over all the days. */
const firstShown = 25;
/** That many of them, and the rest of the run the last one is in: cut short, "added 13 events" would say 11. */
function firstOf(changes: readonly Change[]): readonly Change[] {
  let end = firstShown;
  while (
    changes[end] &&
    changes[end].kind === changes[end - 1].kind &&
    changes[end].person.id === changes[end - 1].person.id
  )
    end++;
  return changes.slice(0, end);
}

/** What the others changed: the ones not seen yet first and apart, then by day. Showing them is seeing them. */
function Changes({
  changes,
  groups,
  userId,
}: {
  changes: readonly Change[];
  groups: readonly GroupSummary[];
  userId: string;
}) {
  const client = useQueryClient();
  const router = useRouter();
  const newest = changes[0]?.createdAt;
  const anyNew = changes.some((change) => change.isNew);
  const [all, setAll] = useState(false);
  useEffect(() => {
    if (!newest || !anyNew) return;
    // They stay under New while the page is open: only the bell forgets them.
    plannerRequest("/notifications/seen", { method: "POST", body: { until: newest } }).then(
      () => {
        client.setQueryData(plannerKeys.unseen, 0);
        // The pages loaded ahead still count them.
        router.refresh();
      },
      // They are still new the next time.
      () => {},
    );
  }, [newest, anyNew, client, router]);
  const today = localParts(new Date()).date;
  const fresh = changes.filter((change) => change.isNew);
  const earlier = changes.filter((change) => !change.isNew);
  const shownEarlier = all ? earlier : firstOf(earlier);
  const days = Map.groupBy(shownEarlier, (change) => dayHeading(change.createdAt, today));
  const list = {
    groups,
    userId,
    severalGroups: groups.length > 1,
    groupOf: (item: GroupItem) => (item as Change).group,
  };
  return (
    <>
      {fresh.length > 0 && (
        <div>
          <SectionHeading count={fresh.length}>New</SectionHeading>
          <ChangeList {...list} items={fresh} limit={firstShown} label="New" />
        </div>
      )}
      {[...days].map(([day, items]) => (
        <div key={day}>
          <SectionHeading>{fresh.length > 0 && day === "Today" ? "Earlier today" : day}</SectionHeading>
          <ChangeList {...list} items={items} clock={day !== "Today"} label={day} />
        </div>
      ))}
      {shownEarlier.length < earlier.length && (
        <Button variant="soft" onClick={() => setAll(true)}>
          Show older
        </Button>
      )}
    </>
  );
}

/** Nothing changed: what shows here, or, with nobody else in any group, the way to have someone. */
function NoChanges({
  groups,
  groupId,
  others,
}: {
  groups: readonly GroupSummary[];
  groupId: string;
  others: string[];
}) {
  const group = groups.find((group) => group.id === groupId);
  if (!others.length && group)
    return (
      <EmptyState
        icon={<UsersIcon />}
        text="Nobody else is here yet"
        hint="Once someone joins your group, what they add, move or delete shows here."
      >
        <div className={styles.invite}>
          <InviteLink group={group} variant="soft" />
        </div>
      </EmptyState>
    );
  return (
    <EmptyState
      icon={<BellIcon />}
      text="Nothing new"
      hint={`What ${others.length === 1 ? others[0] : "the others"} ${others.length === 1 ? "adds, moves or deletes" : "add, move or delete"} shows here.`}
    />
  );
}

/** This device's notifications: null while it is being asked. */
function useDevice(publicKey: string | undefined) {
  const [state, setState] = useState<DeviceState | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  /** Asked here, from the card over the changes: its answer stays there, where the button was. */
  const [asked, setAsked] = useState(false);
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
  return {
    state,
    busy,
    error,
    asked,
    turnOn: () => {
      setAsked(true);
      if (publicKey) void change(() => turnOnDevice(publicKey));
    },
    turnOff: () => {
      setAsked(false);
      void change(turnOffDevice);
    },
  };
}
type Device = ReturnType<typeof useDevice>;

const blockedText =
  "This browser blocks notifications from this site. Allow them in the browser’s settings for the site, then load this page again.";

/** Over the changes while notifications are off here: turning them on asks the browser, which asks the user. Then, what came of it. */
function AskCard({ device, others }: { device: Device; others: string[] }) {
  if (device.asked && device.state === "on") return <Notice focus>Notifications are on on this device.</Notice>;
  if (device.asked && device.state === "blocked")
    return (
      <Notice focus error>
        {blockedText}
      </Notice>
    );
  if (device.state !== "off") return null;
  return (
    <Card className={styles.ask} aria-labelledby="ask-heading">
      <span className={styles.askIcon} aria-hidden="true">
        <BellIcon />
      </span>
      <div className={styles.askWords}>
        <h2 id="ask-heading">
          {others.length === 1
            ? `Know when ${others[0]} changes something`
            : others.length
              ? "Know when the others change something"
              : "Be told before things start"}
        </h2>
        <p>
          {others.length
            ? "And before your events start, with Planner closed too. Only on this device."
            : "Your events and the tasks due, with Planner closed too. Only on this device."}
        </p>
      </div>
      <Button variant="go" busy={device.busy} onClick={device.turnOn}>
        Turn on notifications
      </Button>
      {device.error && <Notice error>{device.error}</Notice>}
    </Card>
  );
}

/** This device, once there is nothing to ask: on, with the way to turn it off, or why it can't be. */
function DeviceRow({ device }: { device: Device }) {
  const note: Partial<Record<DeviceState, string>> = {
    on: "Until you log out here",
    off: "Off",
    // Why is said over the changes, for who has just been refused.
    blocked: device.asked ? "Blocked by this browser" : blockedText,
    install:
      "On an iPhone or iPad, notifications work once the site is on your Home Screen: in Safari, press Share, then Add to Home Screen, and turn them on from there.",
    unsupported: "This browser can’t show notifications.",
  };
  if (!device.state) return null;
  return (
    <SettingRow
      title={device.state === "on" ? "On this device: on" : "On this device"}
      note={note[device.state]}
      control={
        device.state === "on" && (
          <Button variant="soft" busy={device.busy} onClick={device.turnOff}>
            Turn off
          </Button>
        )
      }
    />
  );
}

/** What to be told, on every device: each change is saved at once, and undone if it can't be. */
function Settings({ saved, device }: { saved: NotificationSettings; device: Device }) {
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
    <section aria-labelledby="settings-heading">
      <SectionHeading id="settings-heading">What to tell you</SectionHeading>
      <SettingRows>
        <SettingRow
          title="Remind me of events"
          control={
            <span className={styles.select}>
              <select
                className={ui.input}
                aria-label="Remind me of events"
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
          }
        />
        <SettingRow
          title="Tasks due that day, at 09:00"
          checked={settings.tasks}
          onChange={(tasks) => void change({ tasks })}
        />
        <SettingRow
          title="What the others add, move and delete"
          checked={settings.changes}
          onChange={(changes) => void change({ changes })}
        />
        <SettingRow
          title="New episodes of your TV shows, at 09:00"
          checked={settings.episodes}
          onChange={(episodes) => void change({ episodes })}
        />
        <DeviceRow device={device} />
      </SettingRows>
      {error && <Notice error>{error}</Notice>}
      <p className={styles.hint}>
        Only what is for you, or for nobody in particular. All-day events are at 09:00. Calendars you{" "}
        <Link href="/planner/settings?open=phone">subscribe to from your phone</Link> have the same reminder.
      </p>
    </section>
  );
}

/** Grey, in the shape and the place of the changes and of the settings beside them. */
function LoadingPage() {
  return (
    <Loading label="Loading your notifications…">
      <div className={styles.columns}>
        <div>
          <Skeleton className={styles.heading} width="7rem" height="1.5rem" />
          <div className={styles.card}>
            <SkeletonRows rows={5} />
          </div>
        </div>
        <div>
          <Skeleton className={styles.heading} width="10rem" height="1.5rem" />
          <div className={styles.card}>
            <SkeletonRows rows={3} lines={1} lead={false} />
          </div>
        </div>
      </div>
    </Loading>
  );
}

function Loaded({ userId, groupId, groups }: { userId: string; groupId: string; groups: readonly GroupSummary[] }) {
  const loaded = useQuery({
    queryKey: plannerKeys.notifications,
    queryFn: async ({ signal }) => {
      const all = await plannerRequest<Notifications>("/notifications", { signal });
      return { ...all, changes: keepNew(all.changes) };
    },
    // Once: loaded again behind the page, what is under New would jump to Earlier.
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    // Not the ones from the last visit: what changed since is what this page is for.
    gcTime: 0,
  });
  const online = useOnline();
  const device = useDevice(loaded.data?.publicKey);
  const others = [
    ...new Map(
      groups
        .flatMap((group) => group.members)
        .filter((member) => member.id !== userId)
        .map((member) => [member.id, memberName(member).split(/\s+/)[0]]),
    ).values(),
  ];
  // The device answers in a moment: the card that asks comes with the rest, not over it.
  const ready = loaded.data && device.state !== null;
  return (
    <div className={styles.page}>
      <h1 className={ui.heading}>Notifications</h1>
      {loaded.isError ? (
        <FailedState message={loaded.error.message} onRetry={() => void loaded.refetch()} />
      ) : !ready ? (
        online ? (
          <LoadingPage />
        ) : (
          <OfflineState what="What the others changed loads" />
        )
      ) : (
        <div className={styles.columns}>
          <div className={styles.changes}>
            <OfflineLine asOf={loaded.dataUpdatedAt} />
            <AskCard device={device} others={others} />
            <section className={styles.changes} aria-label="What the others changed">
              {loaded.data.changes.length ? (
                <Changes changes={loaded.data.changes} groups={groups} userId={userId} />
              ) : (
                <NoChanges groups={groups} groupId={groupId} others={others} />
              )}
            </section>
          </div>
          <div className={styles.settings}>
            <Settings saved={loaded.data.settings} device={device} />
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Planner's notifications (/planner/notifications, from the bell on Planner): turning
 * them on on this device, while they are off; what the others in all of the user's
 * groups changed, each a row that opens it; and what to be told (lib/notifications.ts,
 * lib/reminders.ts).
 */
export function NotificationsPage({
  userId,
  groupId,
  groups,
  version,
}: {
  userId: string;
  /** The group open now. */
  groupId: string;
  /** All of the user's, with their people. */
  groups: readonly GroupSummary[];
  version: string;
}) {
  return (
    <PlannerData key={groupId} groupId={groupId} userId={userId} version={version}>
      <Loaded userId={userId} groupId={groupId} groups={groups} />
    </PlannerData>
  );
}
