// What Planner tells you about: reminders, and what the others in your groups
// changed (lib/notifications.ts, lib/reminders.ts), and how your own day went
// (lib/planner-evening.ts); and Trackers of new episodes (lib/episode-alerts.ts), of
// what friends do for you and of a streak about to end (lib/social-alerts.ts), for the server and the browser.

import type { GroupItem } from "./activity-types";

export type NotificationSettings = {
  /** Minutes before an event it reminds you of it; 0 as it starts; null for no reminder. */
  reminderMinutes: number | null;
  /** The tasks due that day, in the morning. */
  tasks: boolean;
  /** What the others add, change and delete. */
  changes: boolean;
  /** New episodes of the TV shows you watch, in the morning. */
  episodes: boolean;
  /** What friends do for you in Trackers: requests, recommendations, cheers. */
  friends: boolean;
  /** In the evening, that a streak would end with the day. */
  streak: boolean;
  /** In the evening, the tasks done that day and what tomorrow has, to plan it. */
  evening: boolean;
};

/** The reminders to choose from, longest last. */
export const reminderChoices: readonly { minutes: number; label: string }[] = [
  { minutes: 0, label: "When it starts" },
  { minutes: 10, label: "10 minutes before" },
  { minutes: 30, label: "30 minutes before" },
  { minutes: 60, label: "1 hour before" },
  { minutes: 120, label: "2 hours before" },
  { minutes: 1440, label: "The day before" },
];

/** When all-day events are reminded of, and the day's tasks and new episodes told (in Lisbon). */
export const morning = "09:00";
/** When a streak that would end with the day is told of, and the day's tasks done, to whoever asked for it. */
export const evening = "20:00";

/** Something another member of one of your groups did. */
export type Change = GroupItem & {
  /** The group, and what it is called. */
  group: { id: string; label: string };
  /** Since the last time you looked. */
  isNew: boolean;
};

/** GET /api/planner/notifications. */
export type Notifications = {
  /** Newest first. */
  changes: Change[];
  settings: NotificationSettings;
  /** The key a browser asks for notifications with (Web Push). */
  publicKey: string;
};

/** What a device is sent to show (public/sw.js). */
export type PushMessage = {
  title: string;
  body: string;
  /** Where a tap goes: a path of the site. */
  url: string;
  /** One with the same tag takes its place. */
  tag: string;
  /** The number on the site's icon, from then on: the tasks due. */
  badge?: number;
};
