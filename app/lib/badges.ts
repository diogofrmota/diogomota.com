import "server-only";
import { query } from "./db";
import { calendarZone } from "./calendar";
import { unseenChangesSql } from "./notifications";
import type { FromFriends } from "./social-types";

// The counts on home's app icons, and on their folders added up (app/page.tsx),
// read as the page renders: what is waiting for the user in each app.

type HomeBadges = {
  /** Tasks: open tasks due today or before (in Lisbon) in any of the user's groups, assigned to the user or to nobody. */
  tasks: number;
  /** Trackers: recommendations (movies, TV shows and books) of friends not seen yet in Discover. */
  shows: number;
  /** Social: incoming friend requests, and friends' cheers not seen yet. */
  social: number;
  /** Fitness: the supplements not ticked off yet today (in Lisbon), once the user allowed them to be kept, unless they hid that card. */
  fitness: number;
  /** Planner: what the others in the user's groups changed and they haven't seen. */
  changes: number;
  /** Whether they have a group open in Planner: without one, opening Planner makes one. */
  hasGroup: boolean;
};

/**
 * The due tasks of the user `me` in `group`, as SQL from its FROM on; $2 is the
 * calendar's zone (lib/task-types.ts, dueTasks, counts them the same in the browser).
 */
export const dueTasksFrom = (group: string) => `FROM tasks t JOIN task_lists l ON l.id = t.list_id
        WHERE l.space_id = ${group} AND NOT t.is_complete
          AND t.due_date <= (now() AT TIME ZONE $2)::date
          AND (NOT EXISTS (SELECT 1 FROM task_assignees a WHERE a.task_id = t.id)
               OR EXISTS (SELECT 1 FROM task_assignees a WHERE a.task_id = t.id AND a.user_id = me.id))`;
const tasksDueIn = (group: string) => `(SELECT count(*) ${dueTasksFrom(group)})::int`;

/** What Planner's Tasks tab counts, in the group the user has open, as a page of Planner renders. */
export async function tasksDue(userId: string): Promise<number> {
  const { rows } = await query<{ tasks: number }>(
    `SELECT ${tasksDueIn("me.space_id")} AS tasks FROM users me WHERE me.id = $1`,
    [userId, calendarZone],
  );
  return rows[0]?.tasks ?? 0;
}

// The friend requests waiting for the user `me`.
const friendRequestsSql = `(SELECT count(*) FROM friendships f WHERE f.friend_id = me.id AND f.status = 'pending')::int`;
/** The cheers the user `me` hasn't seen, a friend's for several things at once as one (SQL). */
const unseenCheersSql = `(SELECT count(DISTINCT (c.from_user, c.created_at)) FROM cheers c
    WHERE c.to_user = me.id AND c.seen_at IS NULL AND EXISTS (SELECT 1 FROM friendships f WHERE f.status = 'accepted'
      AND ((f.user_id = me.id AND f.friend_id = c.from_user) OR (f.user_id = c.from_user AND f.friend_id = me.id))))::int`;

/** What Trackers' Profile tab counts, as a page of Trackers renders. */
export async function fromFriends(userId: string): Promise<FromFriends> {
  const { rows } = await query<FromFriends>(
    `SELECT ${friendRequestsSql} AS requests, ${unseenCheersSql} AS cheers FROM users me WHERE me.id = $1`,
    [userId],
  );
  return rows[0] ?? { requests: 0, cheers: 0 };
}

export async function homeBadges(userId: string): Promise<HomeBadges> {
  const { rows } = await query<HomeBadges>(
    `SELECT
       me.space_id IS NOT NULL AS "hasGroup",
       ${unseenChangesSql} AS changes,
       ${tasksDueIn("ANY (SELECT space_id FROM space_members WHERE user_id = me.id)")} AS tasks,
       ${friendRequestsSql} + ${unseenCheersSql} AS social,
       (SELECT count(*) FROM recommendations r
           WHERE r.to_user = me.id AND r.seen_at IS NULL
             AND EXISTS (SELECT 1 FROM friendships f WHERE f.status = 'accepted'
               AND ((f.user_id = me.id AND f.friend_id = r.from_user) OR (f.user_id = r.from_user AND f.friend_id = me.id)))
             AND NOT EXISTS (SELECT 1 FROM user_shows us WHERE us.user_id = me.id AND us.show_id = r.show_id)
             AND NOT EXISTS (SELECT 1 FROM books b WHERE b.user_id = me.id AND b.catalog_id = r.catalog_id))::int AS shows,
       (SELECT count(*) FROM fitness_supplements s WHERE s.user_id = me.id AND me.health_consent_at IS NOT NULL
          AND NOT EXISTS (SELECT 1 FROM fitness_days d WHERE d.user_id = me.id
            AND d.date = (now() AT TIME ZONE $2)::date AND s.id = ANY (d.supplements_taken))
          AND NOT EXISTS (SELECT 1 FROM fitness_settings f WHERE f.user_id = me.id
            AND 'supplements' = ANY (f.hidden_cards)))::int AS fitness
     FROM users me WHERE me.id = $1`,
    [userId, calendarZone],
  );
  return rows[0] ?? { tasks: 0, shows: 0, social: 0, fitness: 0, changes: 0, hasGroup: false };
}
