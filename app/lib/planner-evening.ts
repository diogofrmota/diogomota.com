import "server-only";
import { calendarZone, datePlus, localParts } from "./calendar";
import { query } from "./db";
import { evening, type PushMessage } from "./notification-types";
import { doneDays, doneOn, plannerStreak, tasksText } from "./planner-progress";
import { sendPush } from "./push";
import { readProgress } from "./task-ticks";
import { instantIn } from "./time-zones";

// In the evening, for whoever asked for it (users.notify_evening, off until then): how many
// tasks they ticked off today and how many tomorrow has, with the way to plan it (the panel
// `plan` in Tasks). Said as it went, never what wasn't done.

/** Without a task ticked off for this many days, nothing more is told. */
const quietAfterDays = 14;

/** The evening's message, from what was done and what there is; null when there is nothing to say. */
export function eveningMessage({
  done,
  tomorrow,
  streak,
}: {
  done: number;
  /** The tasks due by the end of tomorrow, the ones left from today among them. */
  tomorrow: number;
  streak: { days: number; today: boolean; endsToday: boolean };
}): PushMessage | null {
  const keeps = streak.endsToday && streak.days >= 3;
  if (!done && !tomorrow && !keeps) return null;
  return {
    title: done
      ? `${tasksText(done)} done today`
      : keeps
        ? `One task keeps your ${streak.days}-day streak`
        : "Two minutes for tomorrow",
    body: tomorrow
      ? `Tomorrow has ${tasksText(tomorrow)}. Pick the ones that matter.`
      : "Nothing is planned for tomorrow yet. Pick what matters.",
    url: "/tasks?p=plan",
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
    const message = eveningMessage({ done: doneOn(days, today), tomorrow, streak: plannerStreak(days, today) });
    // Not once the evening is over.
    if (message) await sendPush(id, message, { ttl: 3 * 3600 });
  }
}
