import "server-only";
import { z } from "./zod";
import { query } from "./db";
import { apiRoute, HttpError, type ApiContext } from "./http";
import { showsRequestLimit } from "./rate-limit";
import { isUuid } from "./schemas";
import { avatarUrlSql } from "./users";
import { bothPlanned, friendsCte, sharedLibrary } from "./shows";
import { listBooks } from "./books";
import { bookStats, type FriendWithBook, type Person, type SocialProfile } from "./social-types";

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

/** A profile: a friend's without what they hide, which the user's own has, marked. */
export async function readSocialProfile(viewerId: string, targetId = viewerId): Promise<SocialProfile> {
  const person = await socialPerson(viewerId, targetId);
  const own = person.id === viewerId;
  const [shows, all, planned] = await Promise.all([
    sharedLibrary(person.id, own),
    listBooks(person.id),
    own ? Promise.resolve([]) : bothPlanned(viewerId, person.id),
  ]);
  const books = all.filter((book) => own || !book.hidden);
  return {
    ...person,
    shows,
    books: {
      stats: bookStats(books),
      // As with titles: not what was given up on, unless it's said to be liked or not (lib/shows.ts, sharedLibrary).
      items: books
        .filter((book) => own || book.shelf !== "stopped" || book.thumb)
        .map(
          ({
            id,
            catalogId,
            title,
            author,
            coverId,
            totalPages,
            pagesRead,
            percentRead,
            shelf,
            thumb = null,
            hidden,
          }) => ({
            id,
            catalogId,
            title,
            author,
            coverId,
            totalPages,
            pagesRead,
            percentRead,
            shelf,
            thumb,
            ...(hidden && { hidden }),
          }),
        ),
    },
    bothPlanned: planned,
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
