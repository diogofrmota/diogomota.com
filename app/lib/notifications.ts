import "server-only";
import { itemColumns, keyColumns, sinceJoined, toGroupItems, type GroupRow } from "./activity";
import type { z } from "zod";
import { query } from "./db";
import type { Change, NotificationSettings } from "./notification-types";
import { groupLabel } from "./group-types";
import { listGroups } from "./groups";
import type { notificationSettings } from "./schemas";

// What the others in the user's groups changed (the groups' activity,
// lib/activity.ts), and which of it they haven't seen: space_members.activity_seen_at.

/**
 * Whether activity `a` is another's, in a group of space_members `m`, and since they
 * last looked. By the millisecond, as the browser has it.
 */
const unseen = `a.space_id = m.space_id AND a.user_id <> m.user_id
  AND date_trunc('milliseconds', a.created_at) > m.activity_seen_at`;

/** How many changes the user `me` hasn't seen (SQL). */
export const unseenChangesSql = `(SELECT count(*) FROM space_members m JOIN activity a ON ${unseen} WHERE m.user_id = me.id)::int`;

/** What Planner's bell counts. */
export async function unseenChanges(userId: string): Promise<number> {
  const { rows } = await query<{ count: number }>(
    `SELECT ${unseenChangesSql} AS count FROM users me WHERE me.id = $1`,
    [userId],
  );
  return rows[0]?.count ?? 0;
}

/** What the others did lately in every group of the user, since they joined it, newest first. */
export async function listChanges(userId: string, limit = 60): Promise<Change[]> {
  const [groups, { rows }] = await Promise.all([
    listGroups(userId),
    query<GroupRow & { isNew: boolean }>(
      `SELECT ${itemColumns}, ${keyColumns},
         date_trunc('milliseconds', a.created_at) > m.activity_seen_at AS "isNew"
       FROM space_members m JOIN activity a ON a.space_id = m.space_id AND a.user_id <> m.user_id
         JOIN users u ON u.id = a.user_id LEFT JOIN shows s ON s.id = a.show_id
       WHERE m.user_id = $1 AND ${sinceJoined} ORDER BY a.created_at DESC, a.id LIMIT $2`,
      [userId, limit],
    ),
  ]);
  const labels = new Map(groups.map((group) => [group.id, groupLabel(group, userId)]));
  const items = await toGroupItems(rows);
  return items.map((item, i) => ({
    ...item,
    group: { id: rows[i].groupId, label: labels.get(rows[i].groupId) ?? "" },
    isNew: rows[i].isNew,
  }));
}

/** The user has seen what the others did up to `until`: the newest they were shown. */
export async function seeChanges(userId: string, until: string): Promise<null> {
  await query(
    `UPDATE space_members SET activity_seen_at = greatest(activity_seen_at, least($2::timestamptz, now()))
     WHERE user_id = $1`,
    [userId, until],
  );
  return null;
}

export async function readNotificationSettings(userId: string): Promise<NotificationSettings> {
  const { rows } = await query<NotificationSettings>(
    `SELECT event_reminder_minutes AS "reminderMinutes", notify_tasks AS tasks, notify_changes AS changes,
       notify_episodes AS episodes, notify_friends AS friends, notify_streak AS streak,
       notify_evening AS evening
     FROM users WHERE id = $1`,
    [userId],
  );
  return rows[0];
}

export async function saveNotificationSettings(
  userId: string,
  { reminderMinutes, tasks, changes, episodes, friends, streak, evening }: z.infer<typeof notificationSettings>,
): Promise<NotificationSettings> {
  // Turned on again: what was done, or came out, meanwhile isn't sent.
  if (changes)
    await query(
      `UPDATE space_members SET notified_at = now()
       WHERE user_id = $1 AND EXISTS (SELECT 1 FROM users WHERE id = $1 AND NOT notify_changes)`,
      [userId],
    );
  if (episodes)
    await query(
      `UPDATE user_shows SET episodes_told = NULL
       WHERE user_id = $1 AND EXISTS (SELECT 1 FROM users WHERE id = $1 AND NOT notify_episodes)`,
      [userId],
    );
  await query(
    `UPDATE users SET event_reminder_minutes = $2, notify_tasks = $3, notify_changes = $4,
       notify_episodes = coalesce($5, notify_episodes), notify_friends = coalesce($6, notify_friends),
       notify_streak = coalesce($7, notify_streak), notify_evening = coalesce($8, notify_evening) WHERE id = $1`,
    [userId, reminderMinutes, tasks, changes, episodes ?? null, friends ?? null, streak ?? null, evening ?? null],
  );
  return readNotificationSettings(userId);
}
