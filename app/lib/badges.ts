import "server-only";
import { query } from "./db";
import { calendarZone } from "./calendar";

// The counts on home's app icons, and on their folders added up (app/page.tsx),
// read as the page renders: what is waiting for the user in each app.

export type HomeBadges = {
  /** Tasks: open tasks due today or before (in Lisbon), assigned to the user or to nobody. */
  tasks: number;
  /** Shows: recommendations of friends not seen yet in Discover. */
  shows: number;
  /** Social: incoming friend requests. */
  social: number;
  /** Fitness: the supplements not ticked off yet today (in Lisbon), once the user allowed them to be kept. */
  fitness: number;
  /** Whether the user is in a group: without one, Planner opens on creating or joining one. */
  inSpace: boolean;
};

// The due tasks of the user `me` (lib/task-types.ts, dueTasks, counts them the same in the browser).
const tasksDueSql = `(SELECT count(*) FROM tasks t JOIN task_lists l ON l.id = t.list_id
        WHERE l.space_id = me.space_id AND NOT t.is_complete
          AND t.due_date <= (now() AT TIME ZONE $2)::date
          AND (NOT EXISTS (SELECT 1 FROM task_assignees a WHERE a.task_id = t.id)
               OR EXISTS (SELECT 1 FROM task_assignees a WHERE a.task_id = t.id AND a.user_id = me.id)))::int`;

/** What Planner's Tasks tab counts, as a page of Planner renders. */
export async function tasksDue(userId: string): Promise<number> {
  const { rows } = await query<{ tasks: number }>(`SELECT ${tasksDueSql} AS tasks FROM users me WHERE me.id = $1`, [
    userId,
    calendarZone,
  ]);
  return rows[0]?.tasks ?? 0;
}

// The friend requests waiting for the user `me`.
const friendRequestsSql = `(SELECT count(*) FROM friendships f WHERE f.friend_id = me.id AND f.status = 'pending')::int`;

/** What Trackers' Profile tab counts, as a page of Trackers renders. */
export async function friendRequests(userId: string): Promise<number> {
  const { rows } = await query<{ requests: number }>(
    `SELECT ${friendRequestsSql} AS requests FROM users me WHERE me.id = $1`,
    [userId],
  );
  return rows[0]?.requests ?? 0;
}

export async function homeBadges(userId: string): Promise<HomeBadges> {
  const { rows } = await query<HomeBadges>(
    `SELECT
       me.space_id IS NOT NULL AS "inSpace",
       ${tasksDueSql} AS tasks,
       ${friendRequestsSql} AS social,
       (SELECT count(*) FROM recommendations r
           WHERE r.to_user = me.id AND r.seen_at IS NULL
             AND EXISTS (SELECT 1 FROM friendships f WHERE f.status = 'accepted'
               AND ((f.user_id = me.id AND f.friend_id = r.from_user) OR (f.user_id = r.from_user AND f.friend_id = me.id)))
             AND NOT EXISTS (SELECT 1 FROM user_shows us WHERE us.user_id = me.id AND us.show_id = r.show_id))::int AS shows,
       (SELECT count(*) FROM fitness_supplements s WHERE s.user_id = me.id AND me.health_consent_at IS NOT NULL
          AND NOT EXISTS (SELECT 1 FROM fitness_days d WHERE d.user_id = me.id
            AND d.date = (now() AT TIME ZONE $2)::date AND s.id = ANY (d.supplements_taken)))::int AS fitness
     FROM users me WHERE me.id = $1`,
    [userId, calendarZone],
  );
  return rows[0] ?? { tasks: 0, shows: 0, social: 0, fitness: 0, inSpace: false };
}
