import "server-only";
import { z } from "./zod";
import { query } from "./db";
import { apiRoute, HttpError, type ApiContext } from "./http";
import { showsRequestLimit } from "./rate-limit";
import { isUuid } from "./schemas";
import { avatarUrlSql } from "./users";
import { bothPlanned, friendsCte, lovedTitles, sharedLibrary } from "./shows";
import { listBooks } from "./books";
import type { Book } from "./book-types";
import { bookStats, type FriendWithBook, type Person, type SharedBook, type SocialProfile } from "./social-types";

export function socialRoute<Schema extends z.ZodType = z.ZodType<Record<string, never>>>(
  options: { body?: Schema; status?: number },
  handler: (context: ApiContext<z.output<Schema>>) => Promise<unknown>,
) {
  return apiRoute<Schema>({ ...options, label: "Social", limit: showsRequestLimit }, handler);
}

export async function socialPerson(viewerId: string, targetId: string): Promise<Person> {
  if (!isUuid(targetId)) throw new HttpError("Profile not found.", 404);
  const {
    rows: [person],
  } = await query<Person>(
    `SELECT u.id, u.username, u.name, ${avatarUrlSql("u")} AS "avatarUrl" FROM users u
     WHERE u.id = $2 AND (u.id = $1 OR EXISTS (
       SELECT 1 FROM friendships f WHERE f.status = 'accepted'
       AND ((f.user_id = $1 AND f.friend_id = u.id) OR (f.friend_id = $1 AND f.user_id = u.id))))`,
    [viewerId, targetId],
  );
  if (!person) throw new HttpError("Profile not found.", 404);
  return person;
}

/** A book as a friend sees it, without when it was finished. */
const sharedBook = (book: Book): SharedBook => ({
  id: book.id,
  catalogId: book.catalogId,
  title: book.title,
  author: book.author,
  coverId: book.coverId,
  totalPages: book.totalPages,
  pagesRead: book.pagesRead,
  percentRead: book.percentRead,
  shelf: book.shelf,
  thumb: book.thumb ?? null,
  ...(book.hidden && { hidden: true }),
});

/**
 * What a friend loved that the user doesn't have, and what both loved: titles, and books of
 * Open Library's, as only those are the same book to both.
 */
async function loved(userId: string, friendId: string, theirs: readonly Book[]) {
  const [titles, books] = await Promise.all([lovedTitles(userId, friendId), listBooks(userId)]);
  const mine = new Map(books.flatMap((book) => (book.catalogId ? [[book.catalogId, book]] : [])));
  const liked = theirs.filter((book) => book.catalogId && book.thumb === 1);
  return {
    theyLoved: {
      titles: titles.theyLoved,
      books: liked.filter((book) => !mine.has(book.catalogId!)).map(sharedBook),
    },
    bothLoved: {
      titles: titles.bothLoved,
      books: liked.filter((book) => mine.get(book.catalogId!)?.thumb === 1).map(sharedBook),
    },
  };
}

/** SocialProfile's inProgress, without what they hide on a friend's profile (`own` false). */
async function inProgress(userId: string, own: boolean): Promise<string[]> {
  const { rows } = await query<{ key: string }>(
    `SELECT key FROM (
       SELECT s.type || ':' || s.tmdb_id AS key, us.updated_at
       FROM user_shows us JOIN shows s ON s.id = us.show_id
       WHERE us.user_id = $1 AND us.status = 'watching' AND ($2 OR NOT us.hidden)
       UNION ALL
       SELECT id::text, updated_at FROM books
       WHERE user_id = $1 AND shelf = 'currently-reading' AND ($2 OR NOT hidden)) changed
     ORDER BY updated_at DESC, key`,
    [userId, own],
  );
  return rows.map(({ key }) => key);
}

/** A profile: a friend's without what they hide, which the user's own has, marked. */
export async function readSocialProfile(viewerId: string, targetId = viewerId): Promise<SocialProfile> {
  const person = await socialPerson(viewerId, targetId);
  const own = person.id === viewerId;
  const [shows, all, now, planned] = await Promise.all([
    sharedLibrary(person.id, own),
    listBooks(person.id),
    inProgress(person.id, own),
    own ? Promise.resolve([]) : bothPlanned(viewerId, person.id),
  ]);
  const books = all.filter((book) => own || !book.hidden);
  return {
    ...person,
    shows,
    books: {
      stats: bookStats(books),
      // As with titles: not what was given up on, unless it's said to be liked or not (lib/shows.ts, sharedLibrary).
      items: books.filter((book) => own || book.shelf !== "stopped" || book.thumb).map(sharedBook),
    },
    inProgress: now,
    bothPlanned: planned,
    ...(!own && (await loved(viewerId, person.id, books))),
  };
}

/** The user's friends who have a book of Open Library's and don't hide it, the latest change first. */
export async function friendsWithBook(userId: string, catalogId: string): Promise<FriendWithBook[]> {
  const { rows } = await query<FriendWithBook>(
    `WITH ${friendsCte}
     SELECT u.id, u.username, u.name, ${avatarUrlSql("u")} AS "avatarUrl", b.shelf, b.thumb
     FROM friends f JOIN users u ON u.id = f.id JOIN books b ON b.user_id = u.id AND b.catalog_id = $2
     WHERE NOT b.hidden AND (b.shelf <> 'stopped' OR b.thumb IS NOT NULL) ORDER BY b.updated_at DESC, u.id`,
    [userId, catalogId],
  );
  return rows;
}
