import "server-only";
import type { z } from "zod";
import { query } from "./db";
import { HttpError } from "./http";
import type { recommendInput, recommendationsSeenInput } from "./schemas";
import type { MediaType, TitleSummary } from "./show-types";
import { cachedTitle, friendsCte } from "./shows";
import type { RecommendedBook } from "./social-types";

// Recommending a movie, a TV show or a book to the friends picked, with a note
// if there is something to say. Only they see it: in Discover (Recommended by
// Friends) until they add it, in their friends' activity (lib/activity.ts) and
// counted on home (lib/badges.ts). While they are friends, which a block ends.

/** Sends a recommendation. Sent again, nothing is doubled, and a new note takes the old one's place. */
export async function recommend(userId: string, input: z.output<typeof recommendInput>): Promise<null> {
  const { rows } = await query<{ id: string }>(`WITH ${friendsCte} SELECT id FROM friends WHERE id = ANY ($2)`, [
    userId,
    input.friendIds,
  ]);
  if (rows.length !== input.friendIds.length)
    throw new HttpError("You can only recommend to your friends. Close this and try again.", 404);
  const about =
    input.type === "book"
      ? [null, input.catalogId, input.title, input.author, input.coverId]
      : [(await cachedTitle(input.type, input.tmdbId)).id, null, null, null, null];
  await query(
    `INSERT INTO recommendations (from_user, to_user, note, show_id, catalog_id, book_title, book_author, book_cover_id)
     SELECT $1, id, $3, $4, $5, $6, $7, $8 FROM unnest($2::uuid[]) id
     ON CONFLICT ${input.type === "book" ? "(from_user, to_user, catalog_id)" : "(from_user, to_user, show_id)"}
       DO UPDATE SET note = coalesce(EXCLUDED.note, recommendations.note)`,
    [userId, input.friendIds, input.note, ...about],
  );
  return null;
}

// Who sent it, and what the latest one to say something said.
const senders = `array_agg(coalesce(u.name, u.username) ORDER BY r.created_at DESC) AS "from",
  (array_agg(coalesce(u.name, u.username) || ': “' || r.note || '”' ORDER BY r.created_at DESC)
    FILTER (WHERE r.note IS NOT NULL))[1] AS message`;
type Sent<T> = T & { from: string[]; message: string | null };

const list = new Intl.ListFormat("en-GB", { type: "conjunction" });
const withSenders = <T>({ from, message, ...rest }: Sent<T>) => ({
  ...rest,
  note: `From ${list.format(from)}`,
  ...(message && { message }),
});

/**
 * The titles friends recommended to the user, the latest first, each saying who
 * it is from. Not the ones in their library already: they have seen the
 * recommendation. Nor those of someone who is no longer a friend.
 */
export async function recommendedTitles(userId: string, type: MediaType): Promise<TitleSummary[]> {
  const { rows } = await query<Sent<TitleSummary>>(
    `WITH ${friendsCte}
     SELECT s.type, s.tmdb_id AS "tmdbId", s.title, s.year, s.poster_url AS "posterPath",
       s.vote_average::float8 AS rating, ${senders}
     FROM recommendations r JOIN shows s ON s.id = r.show_id JOIN users u ON u.id = r.from_user
     WHERE r.to_user = $1 AND r.from_user IN (SELECT id FROM friends) AND s.type = $2
       AND NOT EXISTS (SELECT 1 FROM user_shows us WHERE us.user_id = $1 AND us.show_id = s.id)
     GROUP BY s.id ORDER BY max(r.created_at) DESC LIMIT 20`,
    [userId, type],
  );
  return rows.map((row) => withSenders(row) as TitleSummary);
}

/** The books, likewise. */
export async function recommendedBooks(userId: string): Promise<RecommendedBook[]> {
  const { rows } = await query<Sent<RecommendedBook>>(
    `WITH ${friendsCte}
     SELECT r.catalog_id AS "catalogId", (array_agg(r.book_title ORDER BY r.created_at DESC))[1] AS title,
       (array_agg(coalesce(r.book_author, '') ORDER BY r.created_at DESC))[1] AS author,
       (array_agg(r.book_cover_id ORDER BY r.created_at DESC))[1] AS "coverId", NULL AS "totalPages", ${senders}
     FROM recommendations r JOIN users u ON u.id = r.from_user
     WHERE r.to_user = $1 AND r.from_user IN (SELECT id FROM friends) AND r.catalog_id IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM books b WHERE b.user_id = $1 AND b.catalog_id = r.catalog_id)
     GROUP BY r.catalog_id ORDER BY max(r.created_at) DESC LIMIT 20`,
    [userId],
  );
  return rows.map((row) => withSenders(row) as RecommendedBook);
}

/** Discover showed those of this type: home's badge stops counting them. */
export async function recommendationsSeen(
  userId: string,
  { type }: z.output<typeof recommendationsSeenInput>,
): Promise<null> {
  await query(
    `UPDATE recommendations r SET seen_at = now() WHERE r.to_user = $1 AND r.seen_at IS NULL
       AND CASE WHEN $2 = 'book' THEN r.catalog_id IS NOT NULL
         ELSE EXISTS (SELECT 1 FROM shows s WHERE s.id = r.show_id AND s.type = $2) END`,
    [userId, type],
  );
  return null;
}
