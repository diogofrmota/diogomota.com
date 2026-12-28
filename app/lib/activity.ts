import "server-only";
import type { PoolClient } from "pg";
import { aboutOf, type Keyed } from "./activity-about";
import type { ActivityData, ActivityItem, ActivityKind, GroupItem, SocialItem } from "./activity-types";
import { getPool } from "./db";
import { avatarUrlSql } from "./users";

/** How long activity is kept. */
const keepFor = "60 days";
/** A change to the same thing within this long joins the earlier one, so editing an event five times shows once. */
const mergeWithin = "30 minutes";
/** How long a declined friend request can't be sent again (lib/friends.ts). */
export const declinedFor = "30 days";

type Record_<Kind extends ActivityKind> = {
  userId: string;
  kind: Kind;
  groupId?: string;
  showId?: string;
  bookId?: string;
  /** What it is about (an event's id, say): with `mergeWithin`, one line per thing. */
  key?: string;
} & (ActivityData[Kind] extends Record<string, never> ? { data?: ActivityData[Kind] } : { data: ActivityData[Kind] });

/**
 * Records what a user did, in their group's feed (groupId) or their friends'
 * (showId). Inside the transaction of the change when `db` is given, so it is
 * only there if the change is.
 */
export async function recordActivity<Kind extends ActivityKind>(
  db: PoolClient | null,
  { userId, kind, groupId, showId, bookId, key, data }: Record_<Kind>,
): Promise<void> {
  const client = db ?? getPool();
  let told: string = kind;
  let stored: Record<string, unknown> = { ...(data ?? {}), ...(key ? { key } : {}) };
  if (key) {
    const { rows } = await client.query<{
      kind: string;
      data: Record<string, unknown>;
      known: boolean;
      joinedSince: boolean;
    }>(
      `DELETE FROM activity a WHERE user_id = $1 AND data->>'key' = $2 AND created_at > now() - interval '${mergeWithin}'
       RETURNING kind, data, EXISTS (SELECT 1 FROM space_members m WHERE m.space_id = a.space_id AND m.user_id <> $1
         AND greatest(m.activity_seen_at, m.notified_at) >= date_trunc('milliseconds', a.created_at)) AS known,
         EXISTS (SELECT 1 FROM space_members m WHERE m.space_id = a.space_id AND m.user_id <> $1
           AND m.joined_at > a.created_at) AS "joinedSince"`,
      [userId, key],
    );
    const earlier = rows[0];
    // Added and then deleted before anyone else saw it: nothing to tell.
    if (earlier?.kind.endsWith("-added") && kind.endsWith("-deleted") && !earlier.known) return;
    // Added and then changed: still new to the others, as it is now.
    if (earlier?.kind.endsWith("-added") && kind.endsWith("-changed") && !earlier.known) {
      told = earlier.kind;
      stored = { ...earlier.data, ...stored };
      delete stored.was;
      delete stored.due;
    }
    // Moved twice: from where it was at first. Not once somebody has joined in between: this line is
    // theirs to read, and what was so before they came isn't (sinceJoined).
    else if (earlier?.kind === kind && !earlier.joinedSince) {
      if (earlier.data.was) stored.was = earlier.data.was;
      if (earlier.data.due !== undefined && stored.due === undefined) stored.due = earlier.data.due;
    }
  }
  await client.query(
    "INSERT INTO activity (user_id, space_id, show_id, kind, data, book_id) VALUES ($1, $2, $3, $4, $5, $6)",
    [userId, groupId ?? null, showId ?? null, told, stored, bookId ?? null],
  );
}

/** Takes back what friends' feeds say of a title or a book: it was hidden from them. */
export async function forgetActivity(
  userId: string,
  { showId = null, bookId = null }: { showId?: string | null; bookId?: string | null },
  db: PoolClient | null = null,
): Promise<void> {
  await (db ?? getPool()).query("DELETE FROM activity WHERE user_id = $1 AND (show_id = $2 OR book_id = $3)", [
    userId,
    showId,
    bookId,
  ]);
}

/** Deletes what is older than keepFor, cheers for it too, and the declined requests that can be sent again: every hour, with the logins that ended (lib/expired-logins.ts). */
export async function deleteOldActivity(): Promise<void> {
  await getPool().query(`DELETE FROM activity WHERE created_at < now() - interval '${keepFor}'`);
  await getPool().query(`DELETE FROM cheers WHERE created_at < now() - interval '${keepFor}'`);
  await getPool().query(`DELETE FROM declined_requests WHERE declined_at < now() - interval '${declinedFor}'`);
}

/** An activity row's columns as an ActivityItem's, from `activity a`, `users u` and `shows s` (toItems). */
export const itemColumns = `a.id, a.kind, a.data - 'key' AS data, a.created_at AS "createdAt",
  json_build_object('id', u.id, 'username', u.username, 'name', u.name, 'avatarUrl', ${avatarUrlSql("u")}) AS person,
  CASE WHEN s.id IS NULL THEN NULL ELSE json_build_object('type', s.type, 'tmdbId', s.tmdb_id, 'title', s.title,
    'year', s.year, 'posterPath', s.poster_url, 'rating', s.vote_average::float8) END AS title`;

export type ActivityRow = Omit<ActivityItem, "createdAt"> & { createdAt: Date };
export const toItems = (rows: ActivityRow[]) =>
  rows.map((row) => ({ ...row, createdAt: row.createdAt.toISOString() }) as ActivityItem);

/**
 * What a member of a group may know of it (SQL, `m` theirs in space_members): since they
 * joined, and what they did themselves. What was called what before that isn't theirs to read.
 */
export const sinceJoined = "(a.created_at >= m.joined_at OR a.user_id = m.user_id)";
/** With itemColumns, in Planner's own feeds: what each line is about, for toGroupItems. */
export const keyColumns = `a.data->>'key' AS key, a.space_id AS "groupId"`;

export type GroupRow = ActivityRow & Keyed;
/** As toItems, each with what it is about while that is there to open. */
export async function toGroupItems(rows: GroupRow[], db: PoolClient | null = null): Promise<GroupItem[]> {
  const about = await aboutOf(rows, db ?? getPool());
  // Only a feed's own columns: not the key, nor what a query has more of.
  const items = toItems(
    rows.map(
      ({ id, kind, data, createdAt, person, title }) => ({ id, kind, data, createdAt, person, title }) as ActivityRow,
    ),
  );
  return items.map((item, i) => (about[i] ? { ...item, about: about[i] } : item));
}

/** A group's latest activity, newest first, as a member of it sees it. */
export async function groupActivity(db: PoolClient, groupId: string, userId: string, limit = 30): Promise<GroupItem[]> {
  const { rows } = await db.query<GroupRow>(
    `SELECT ${itemColumns}, ${keyColumns} FROM activity a JOIN space_members m ON m.space_id = a.space_id AND m.user_id = $3
       JOIN users u ON u.id = a.user_id LEFT JOIN shows s ON s.id = a.show_id
     WHERE a.space_id = $1 AND ${sinceJoined} AND a.created_at > now() - interval '${keepFor}'
     ORDER BY a.created_at DESC, a.id LIMIT $2`,
    [groupId, limit, userId],
  );
  return toGroupItems(rows, db);
}

/**
 * What the user's accepted friends watch and read, and what they recommended to
 * the user and cheered them for (nobody else sees those), newest first; never Planner's. Each
 * says whether it is since the user last looked, whether they cheered it, and whether they
 * had recommended it. Enough of it that someone adding a whole shelf, which is one line
 * (groupActivity), doesn't leave the others out.
 */
export async function socialActivity(userId: string, limit = 200): Promise<SocialItem[]> {
  const { rows } = await getPool().query<ActivityRow & Pick<SocialItem, "isNew" | "cheered" | "yours">>(
    `WITH friends AS (
       SELECT friend_id AS id FROM friendships WHERE user_id = $1 AND status = 'accepted'
       UNION ALL SELECT user_id FROM friendships WHERE friend_id = $1 AND status = 'accepted'
     ), a AS (
       (SELECT a.id, a.kind, a.data || jsonb_strip_nulls(jsonb_build_object('catalogId', b.catalog_id, 'coverId', b.cover_id)) AS data,
          a.created_at, a.user_id, a.show_id,
          CASE WHEN a.kind IN ('completed', 'book-finished') THEN EXISTS (SELECT 1 FROM cheers c
            WHERE c.from_user = $1 AND c.to_user = a.user_id AND (c.show_id = a.show_id OR c.book_id = a.book_id)) END AS cheered,
          EXISTS (SELECT 1 FROM recommendations r WHERE r.from_user = $1 AND r.to_user = a.user_id
            AND r.created_at < a.created_at AND (r.show_id = a.show_id OR r.catalog_id = b.catalog_id)) AS yours
        FROM activity a
          LEFT JOIN user_shows us ON us.user_id = a.user_id AND us.show_id = a.show_id
          LEFT JOIN books b ON b.id = a.book_id AND b.user_id = a.user_id
        WHERE a.user_id IN (SELECT id FROM friends) AND a.space_id IS NULL
          AND ((a.show_id IS NOT NULL AND us.hidden IS NOT TRUE
              AND a.kind IN ('watching', 'planned', 'completed', 'favourite'))
            OR (NOT b.hidden AND a.kind IN ('book-planned', 'book-reading', 'book-finished')))
          AND a.created_at > now() - interval '${keepFor}'
        ORDER BY a.created_at DESC, a.id LIMIT $2)
       UNION ALL
       (SELECT r.id, CASE WHEN r.show_id IS NULL THEN 'book-recommended' ELSE 'recommended' END,
          jsonb_strip_nulls(jsonb_build_object('note', r.note, 'title', r.book_title, 'catalogId', r.catalog_id,
            'coverId', r.book_cover_id)),
          r.created_at, r.from_user, r.show_id, NULL, false FROM recommendations r
        WHERE r.to_user = $1 AND r.from_user IN (SELECT id FROM friends)
          AND r.created_at > now() - interval '${keepFor}'
        ORDER BY r.created_at DESC, r.id LIMIT $2)
       UNION ALL
       (SELECT c.id, CASE WHEN c.show_id IS NULL THEN 'book-cheered' ELSE 'cheered' END,
          jsonb_strip_nulls(jsonb_build_object('title', b.title, 'catalogId', b.catalog_id, 'coverId', b.cover_id)),
          c.created_at, c.from_user, c.show_id, NULL, false FROM cheers c LEFT JOIN books b ON b.id = c.book_id
        WHERE c.to_user = $1 AND c.from_user IN (SELECT id FROM friends)
          AND c.created_at > now() - interval '${keepFor}'
        ORDER BY c.created_at DESC, c.id LIMIT $2)
     )
     SELECT ${itemColumns}, a.cheered, a.yours,
       date_trunc('milliseconds', a.created_at) > (SELECT social_seen_at FROM users WHERE id = $1) AS "isNew"
     FROM a JOIN users u ON u.id = a.user_id LEFT JOIN shows s ON s.id = a.show_id
     ORDER BY a.created_at DESC, a.id LIMIT $2`,
    [userId, limit],
  );
  return toItems(rows);
}
