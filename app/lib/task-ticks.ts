import "server-only";
import type { PoolClient } from "pg";
import { datePlus, localParts } from "./calendar";
import { query } from "./db";
import type { DoneDay, PlannerProgress, Tick } from "./planner-progress";

// The tasks each person ticked off, by day (053_planner_habits.sql), for what
// finishing them reaches and the evening's message. Theirs alone: no other member of the group is ever shown any of it.

/** The user ticked a task off at `at`: once a day, however often. */
export async function addTick(db: PoolClient, userId: string, taskId: string, at: Date): Promise<void> {
  await db.query("INSERT INTO task_ticks (user_id, task_id, done_on) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING", [
    userId,
    taskId,
    localParts(at).date,
  ]);
}

/** The user put a task back they ticked off today or yesterday. One from before that stays: it was done then. */
export async function takeTickBack(db: PoolClient, userId: string, taskId: string, now = new Date()): Promise<void> {
  await db.query("DELETE FROM task_ticks WHERE user_id = $1 AND task_id = $2 AND done_on >= $3", [
    userId,
    taskId,
    datePlus(localParts(now).date, -1),
  ]);
}

/** What the user ticked off each day (GET /api/planner/progress), in all their groups. */
export async function readProgress(userId: string, now = new Date()): Promise<PlannerProgress> {
  const yesterday = datePlus(localParts(now).date, -1);
  const [days, ticks] = await Promise.all([
    query<DoneDay>(
      `SELECT done_on::text AS date, count(*)::int AS done FROM task_ticks
       WHERE user_id = $1 AND done_on < $2 GROUP BY done_on ORDER BY done_on`,
      [userId, yesterday],
    ),
    query<Tick>(
      `SELECT task_id AS "taskId", done_on::text AS date FROM task_ticks
       WHERE user_id = $1 AND done_on >= $2 ORDER BY done_on, task_id`,
      [userId, yesterday],
    ),
  ]);
  return { days: days.rows, ticks: ticks.rows };
}
