import "server-only";
import { calendarZone, datePlus, localParts } from "./calendar";
import { query } from "./db";
import { evening, type PushMessage } from "./notification-types";
import { doneDays, doneOn, tasksText } from "./planner-progress";
import { sendPush } from "./push";
import { readProgress } from "./task-ticks";
import { instantIn } from "./time-zones";

// In the evening, for whoever asked for it (users.notify_evening, off until then): how many
// tasks they ticked off today and how many tomorrow has. Said as it went, never what wasn't done.

/** Without a task ticked off for this many days, nothing more is told. */
const quietAfterDays = 14;

/** The evening's message, from what was done and what there is; null when there is nothing to say. */
export function eveningMessage({
  done,
  tomorrow,
}: {
  done: number;
  /** The tasks due by the end of tomorrow, the ones left from today among them. */
  tomorrow: number;
}): PushMessage | null {
  if (!done && !tomorrow) return null;
  const next = tomorrow ? `Tomorrow has ${tasksText(tomorrow)}` : "Nothing is due tomorrow";
  return {
    title: done ? `${tasksText(done)} done today` : next,
    body: done ? `${next}.` : "See them in Tasks.",
    url: "/tasks",
    tag: "evening",
  };
}

/** Sends them, when the evening is after `from` and by `now`. */
export async function sendEvenings(from: Date, now: Date): Promise<void> {
  const today = localParts(now).date;
  const at = instantIn(calendarZone, Date.parse(`${today}T${evening}:00Z`));
  if (at <= from.getTime() || at > now.getTime()) return;
  const { rows } = await query<{ id: string; tomorrow: number }>(
    `SELECT u.id, (SELECT count(*)::int FROM space_members m JOIN task_lists l ON l.space_id = m.space_id
         JOIN tasks t ON t.list_id = l.id
       WHERE m.user_id = u.id AND NOT t.is_complete AND t.due_date <= $1
         AND (NOT EXISTS (SELECT 1 FROM task_assignees a WHERE a.task_id = t.id)
           OR EXISTS (SELECT 1 FROM task_assignees a WHERE a.task_id = t.id AND a.user_id = u.id))) AS tomorrow
     FROM users u WHERE u.notify_evening AND EXISTS (SELECT 1 FROM push_subscriptions p WHERE p.user_id = u.id)
       AND EXISTS (SELECT 1 FROM task_ticks k WHERE k.user_id = u.id AND k.done_on > $2)`,
    [datePlus(today, 1), datePlus(today, -quietAfterDays)],
  );
  for (const { id, tomorrow } of rows) {
    const days = doneDays(await readProgress(id, now));
    const message = eveningMessage({ done: doneOn(days, today), tomorrow });
    // Not once the evening is over.
    if (message) await sendPush(id, message, { ttl: 3 * 3600 });
  }
}
