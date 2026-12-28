import "server-only";
import type { z } from "zod";
import { query } from "./db";
import { HttpError } from "./http";
import type { cheerInput } from "./schemas";
import { friendsCte } from "./shows";

// Cheering a friend for what they finished: a tap on that line of the activity
// (lib/activity.ts, socialActivity). Only they see it, as a line of their own, counted on
// home and Profile until they have looked, and told to their devices (lib/social-alerts.ts).

/** Cheers friends for what the lines with these ids say they finished, or takes it back. Twice is as once. */
export async function cheer(userId: string, { ids, on }: z.output<typeof cheerInput>): Promise<null> {
  const { rows } = await query<{ to: string; showId: string | null; bookId: string | null }>(
    `WITH ${friendsCte}
     SELECT DISTINCT a.user_id AS "to", a.show_id AS "showId", a.book_id AS "bookId" FROM activity a
       LEFT JOIN user_shows us ON us.user_id = a.user_id AND us.show_id = a.show_id
       LEFT JOIN books b ON b.id = a.book_id AND b.user_id = a.user_id
     WHERE a.id = ANY ($2) AND a.user_id IN (SELECT id FROM friends)
       AND ((a.kind = 'completed' AND us.hidden IS NOT TRUE) OR (a.kind = 'book-finished' AND NOT b.hidden))`,
    [userId, ids],
  );
  // Changed by them since, or hidden, or they aren't friends any more.
  if (!rows.length) throw new HttpError("This isn’t there any more.", 404);
  const values = [userId, rows.map((row) => row.to), rows.map((row) => row.showId), rows.map((row) => row.bookId)];
  const finished = `unnest($2::uuid[], $3::uuid[], $4::uuid[]) AS f (to_user, show_id, book_id)`;
  await query(
    on
      ? `INSERT INTO cheers (from_user, to_user, show_id, book_id)
         SELECT $1, f.to_user, f.show_id, f.book_id FROM ${finished} ON CONFLICT DO NOTHING`
      : `DELETE FROM cheers c USING ${finished} WHERE c.from_user = $1 AND c.to_user = f.to_user
           AND (c.show_id = f.show_id OR c.book_id = f.book_id)`,
    values,
  );
  return null;
}

/** The user has seen what their friends did, and their cheers, up to `until`: the newest line they were shown. */
export async function seeSocial(userId: string, until: string): Promise<null> {
  await query(
    `UPDATE users SET social_seen_at = greatest(social_seen_at, least($2::timestamptz, now())) WHERE id = $1`,
    [userId, until],
  );
  await query(
    `UPDATE cheers SET seen_at = now()
     WHERE to_user = $1 AND seen_at IS NULL AND date_trunc('milliseconds', created_at) <= $2::timestamptz`,
    [userId, until],
  );
  return null;
}
