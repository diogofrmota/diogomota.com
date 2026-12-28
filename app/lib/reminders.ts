import "server-only";
import { groupSentence, runSentence } from "./activity-text";
import { itemColumns, toItems, type ActivityRow } from "./activity";
import { groupActivity } from "./activity-types";
import { calendarZone, datePlus, localParts, timesThere, type EventRepeat } from "./calendar";
import { occurrenceId, occurrencesIn, type RepeatingEvent } from "./event-repeats";
import { instantIn } from "./time-zones";
import { query, transaction } from "./db";
import { sendEpisodes } from "./episode-alerts";
import { sendFitness } from "./fitness-reminders";
import { memberName } from "./names";
import { morning, type PushMessage } from "./notification-types";
import { sendEvenings } from "./planner-evening";
import { sendPush } from "./push";
import { groupLabel } from "./group-types";
import { listGroups } from "./groups";
import { refreshAlerted } from "./shows";
import { sendSocialAlerts, sendStreaks } from "./social-alerts";
import { testHooksEnabled } from "./test-hooks";

// What the devices that asked for notifications are sent (lib/push.ts), looked for
// every minute: each user's events coming up, as long before as they chose; in the
// morning, their tasks due that day and the new episodes of their shows
// (lib/episode-alerts.ts); what they asked Fitness for (lib/fitness-reminders.ts); in the
// evening, that a streak in Trackers would end, and what friends do for them
// (lib/social-alerts.ts), and how the day's tasks went (lib/planner-evening.ts); and
// what the others in their groups changed, once they have stopped for a moment, so nine
// tasks added are one notification.

const minute = 60_000;
/** A reminder missed by longer than this (the server was down) isn't sent. */
const lateBy = 30 * minute;
/** How long the others' changes wait for the next one, and the longest they wait. */
const quietFor = "1 minute";
const waitAtMost = "10 minutes";

type Message = { userId: string; message: PushMessage; ttl: number };

/**
 * When it is, from now: "Now", "In 30 minutes, at 20:00", "Tomorrow at 20:00"; with a time zone of
 * its own, on its clock and then Lisbon's: "Tomorrow at 15:00 in New York (20:00 in Lisbon)".
 */
function whenText(event: { startsAt: Date; allDay: boolean; timeZone?: string | null }, now: Date): string {
  const [start, today] = [localParts(event.startsAt), localParts(now)];
  const days = Math.round((Date.parse(start.date) - Date.parse(today.date)) / 86_400_000);
  const day = days <= 0 ? "Today" : days === 1 ? "Tomorrow" : `In ${days} days`;
  if (event.allDay) return `${day}, all day`;
  const startsAt = event.startsAt.toISOString();
  const there = timesThere({ ...event, startsAt, endsAt: startsAt });
  const time = there ? `${there.start.time} in ${there.city} (${start.time} in Lisbon)` : start.time;
  const minutes = Math.round((event.startsAt.getTime() - now.getTime()) / minute);
  if (minutes <= 0) return `Now, at ${time}`;
  if (minutes < 60) return `In ${minutes} ${minutes === 1 ? "minute" : "minutes"}, at ${time}`;
  return `${day} at ${time}`;
}

type DueEvent = {
  userId: string;
  groupId: string;
  id: string;
  title: string;
  startsAt: Date;
  allDay: boolean;
  timeZone: string | null;
};
/** The longest before an event a reminder is, and an all-day one's morning. */
const longestBefore = 9 * 86_400_000;

/** As dueReminders' events, the dates of the repeating ones: worked out here, by the same rule as the calendar's. */
async function dueRepeating(from: Date, to: Date): Promise<DueEvent[]> {
  const { rows } = await query<DueEvent & { endsAt: Date; repeat: EventRepeat; skips: string[]; minutes: number }>(
    `SELECT u.id AS "userId", e.space_id AS "groupId", e.id, e.title, e.starts_at AS "startsAt", e.ends_at AS "endsAt",
       e.all_day AS "allDay", e.time_zone AS "timeZone", e.repeat, e.repeat_skips::text[] AS skips,
       u.event_reminder_minutes AS minutes
     FROM events e JOIN space_members m ON m.space_id = e.space_id JOIN users u ON u.id = m.user_id
     WHERE e.repeat IS NOT NULL AND u.event_reminder_minutes IS NOT NULL AND e.calendar_id IS NULL
       AND EXISTS (SELECT 1 FROM push_subscriptions p WHERE p.user_id = u.id)
       AND (e.is_group OR NOT EXISTS (SELECT 1 FROM event_assignees a WHERE a.event_id = e.id)
         OR EXISTS (SELECT 1 FROM event_assignees a WHERE a.event_id = e.id AND a.user_id = u.id))
       AND e.starts_at < $2 AND coalesce((e.repeat->>'until')::date >= ($1::timestamptz)::date - 2, true)`,
    [from, new Date(to.getTime() + longestBefore)],
  );
  const due: DueEvent[] = [];
  for (const { minutes, repeat, skips, endsAt, ...row } of rows) {
    const event: RepeatingEvent = {
      ...{ id: row.id, title: row.title, allDay: row.allDay, timeZone: row.timeZone, repeat, skips },
      ...{ startsAt: row.startsAt.toISOString(), endsAt: endsAt.toISOString(), isGroup: true, assigneeIds: [] },
    };
    const [first, last] = [from.getTime() - 2 * 86_400_000, to.getTime() + longestBefore];
    for (const date of occurrencesIn(event, new Date(first).toISOString(), new Date(last).toISOString())) {
      const startsAt = new Date(date.startsAt);
      const day = datePlus(localParts(startsAt).date, -Math.floor(minutes / 1440));
      const at = date.allDay
        ? instantIn(calendarZone, Date.parse(`${day}T${morning}:00Z`))
        : startsAt.getTime() - minutes * minute;
      if (at > from.getTime() && at <= to.getTime())
        due.push({ ...row, id: occurrenceId(row.id, date.series!.day), startsAt });
    }
  }
  return due;
}

/**
 * The reminders whose time came after `from` and by `to`: the events for the user (theirs,
 * the whole group's, or nobody's in particular, but not a followed calendar's), an all-day one in the morning; and
 * in the morning the tasks due, as the Tasks tab counts them.
 */
async function dueReminders(from: Date, to: Date): Promise<Message[]> {
  const { rows: once } = await query<DueEvent>(
    `SELECT u.id AS "userId", e.space_id AS "groupId",
       coalesce(e.series_id || '_' || e.series_day, e.id::text) AS id, e.title, e.starts_at AS "startsAt",
       e.all_day AS "allDay", e.time_zone AS "timeZone"
     FROM users u JOIN space_members m ON m.user_id = u.id JOIN events e ON e.space_id = m.space_id
       CROSS JOIN LATERAL (SELECT CASE WHEN e.all_day
         THEN ((e.starts_at AT TIME ZONE $3)::date - u.event_reminder_minutes / 1440 + $4::time) AT TIME ZONE $3
         ELSE e.starts_at - make_interval(mins => u.event_reminder_minutes) END AS at) reminder
     WHERE u.event_reminder_minutes IS NOT NULL AND e.calendar_id IS NULL AND e.repeat IS NULL
       AND EXISTS (SELECT 1 FROM push_subscriptions p WHERE p.user_id = u.id)
       AND (e.is_group OR NOT EXISTS (SELECT 1 FROM event_assignees a WHERE a.event_id = e.id)
         OR EXISTS (SELECT 1 FROM event_assignees a WHERE a.event_id = e.id AND a.user_id = u.id))
       AND e.starts_at > $1::timestamptz - interval '2 days' AND e.starts_at < $2::timestamptz + interval '9 days'
       AND reminder.at > $1 AND reminder.at <= $2
     ORDER BY e.starts_at, e.id`,
    [from, to, calendarZone, morning],
  );
  const events = [...once, ...(await dueRepeating(from, to))].sort((a, b) => +a.startsAt - +b.startsAt);
  const { rows: tasks } = await query<{ userId: string; groupId: string; title: string }>(
    `SELECT u.id AS "userId", l.space_id AS "groupId", t.title
     FROM (SELECT ((($2::timestamptz AT TIME ZONE $3)::date + $4::time) AT TIME ZONE $3) AS at) today
       JOIN users u ON u.notify_tasks AND today.at > $1 AND today.at <= $2
       JOIN space_members m ON m.user_id = u.id JOIN task_lists l ON l.space_id = m.space_id JOIN tasks t ON t.list_id = l.id
     WHERE EXISTS (SELECT 1 FROM push_subscriptions p WHERE p.user_id = u.id)
       AND NOT t.is_complete AND t.due_date <= ($2::timestamptz AT TIME ZONE $3)::date
       AND (NOT EXISTS (SELECT 1 FROM task_assignees a WHERE a.task_id = t.id)
         OR EXISTS (SELECT 1 FROM task_assignees a WHERE a.task_id = t.id AND a.user_id = u.id))
     ORDER BY t.due_date DESC, l.position, t.position, t.id`,
    [from, to, calendarZone, morning],
  );
  const byUser = Map.groupBy(tasks, (task) => task.userId);
  return [
    ...events.map((event) => ({
      userId: event.userId,
      message: {
        title: event.title,
        body: whenText(event, to),
        url: `/calendar?${new URLSearchParams({ group: event.groupId, p: `event:${event.id}` })}`,
        tag: `event:${event.id}`,
      },
      // An event is worth knowing of until it starts, and a little after.
      ttl: Math.max(15 * 60, Math.round((event.startsAt.getTime() - to.getTime()) / 1000)),
    })),
    ...[...byUser].map(([userId, due]) => ({
      userId,
      message: {
        title: due.length === 1 ? "1 task due" : `${due.length} tasks due`,
        body: [
          ...due.slice(0, 4).map((task) => task.title),
          ...(due.length > 4 ? [`and ${due.length - 4} more`] : []),
        ].join("\n"),
        url: `/tasks?${new URLSearchParams({ group: due[0].groupId })}`,
        tag: "tasks-due",
        badge: due.length,
      },
      ttl: 12 * 3600,
    })),
  ];
}

/** Sends the reminders due since the last look. Each once: whoever looks takes the time up to now. */
export async function sendReminders(now = new Date()): Promise<void> {
  const from = await transaction(async (db) => {
    const { rows } = await db.query<{ sentTo: Date }>(`SELECT sent_to AS "sentTo" FROM reminder_runs FOR UPDATE`);
    if (!rows[0] || rows[0].sentTo >= now) return null;
    await db.query("UPDATE reminder_runs SET sent_to = $1", [now]);
    return new Date(Math.max(rows[0].sentTo.getTime(), now.getTime() - lateBy));
  });
  if (!from) return;
  for (const { userId, message, ttl } of await dueReminders(from, now)) await sendPush(userId, message, { ttl });
  await sendEpisodes(from, now);
  await sendFitness(from, now);
  await sendStreaks(from, now);
  await sendEvenings(from, now);
}

/** What opens to show a change. */
const pageOf = (kind: string) =>
  kind.startsWith("event")
    ? "/calendar"
    : kind.startsWith("recipe")
      ? "/recipes"
      : /^(task|list)/.test(kind)
        ? "/tasks"
        : null;

/** Tells each user with a device what the others in their groups did since the last time, and that they haven't seen. */
export async function sendChanges(): Promise<void> {
  const { rows: waiting } = await query<{ userId: string; groupId: string; from: string; to: string }>(
    `SELECT m.user_id AS "userId", m.space_id AS "groupId", greatest(m.notified_at, m.activity_seen_at)::text AS "from",
       max(a.created_at)::text AS "to"
     FROM space_members m JOIN users u ON u.id = m.user_id
       JOIN activity a ON a.space_id = m.space_id AND a.user_id <> m.user_id
         AND a.created_at > m.notified_at AND date_trunc('milliseconds', a.created_at) > m.activity_seen_at
     WHERE u.notify_changes AND EXISTS (SELECT 1 FROM push_subscriptions p WHERE p.user_id = m.user_id)
     GROUP BY m.user_id, m.space_id
     HAVING max(a.created_at) <= now() - interval '${quietFor}' OR min(a.created_at) <= now() - interval '${waitAtMost}'`,
  );
  for (const { userId, groupId, from, to } of waiting) {
    // Each once: whoever moves notified_at on sends it.
    const taken = await query(
      "UPDATE space_members SET notified_at = $3 WHERE user_id = $1 AND space_id = $2 AND notified_at < $3::timestamptz",
      [userId, groupId, to],
    );
    if (!taken.rowCount) continue;
    const { rows } = await query<ActivityRow>(
      `SELECT ${itemColumns} FROM activity a JOIN users u ON u.id = a.user_id LEFT JOIN shows s ON s.id = a.show_id
       WHERE a.space_id = $1 AND a.user_id <> $2 AND a.created_at > $3::timestamptz AND a.created_at <= $4::timestamptz
       ORDER BY a.created_at DESC, a.id LIMIT 100`,
      [groupId, userId, from, to],
    );
    const runs = groupActivity(toItems(rows));
    if (!runs.length) continue;
    const lines = runs.map(
      (run) => `${memberName(run[0].person)} ${run.length > 1 ? runSentence(run) : groupSentence(run[0])}`,
    );
    const group = (await listGroups(userId)).find((group) => group.id === groupId);
    const pages = new Set(rows.map((row) => pageOf(row.kind)));
    const page = pages.size === 1 ? [...pages][0] : null;
    await sendPush(
      userId,
      {
        title: `Planner: ${group?.name ?? (group && groupLabel(group, userId)) ?? "your group"}`,
        body: [...lines.slice(0, 4), ...(lines.length > 4 ? [`and ${lines.length - 4} more changes`] : [])].join("\n"),
        url: page ? `${page}?${new URLSearchParams({ group: groupId })}` : "/planner/notifications",
        // The next ones show too, not in this one's place.
        tag: `changes:${groupId}:${to}`,
      },
      { ttl: 24 * 3600 },
    );
  }
}

const globalForReminders = globalThis as typeof globalThis & { reminders?: ReturnType<typeof setInterval> };

/** Looks every minute (at TMDB, for new episodes, every hour), from the server's start (instrumentation.ts). Not while the e2e tests run: they look themselves. */
export function startReminders() {
  if (globalForReminders.reminders || testHooksEnabled()) return;
  const look = () => {
    sendReminders().catch((error) => console.error("Sending the reminders failed", error));
    sendChanges().catch((error) => console.error("Telling what the others changed failed", error));
    sendSocialAlerts().catch((error) => console.error("Telling what friends did failed", error));
  };
  globalForReminders.reminders = setInterval(look, minute);
  globalForReminders.reminders.unref();
  const refresh = () => {
    refreshAlerted().catch((error) => console.error("Looking for new episodes failed", error));
  };
  refresh();
  setInterval(refresh, 60 * minute).unref();
}
