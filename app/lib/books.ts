import "server-only";
import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { query, transaction } from "./db";
import { forgetActivity, recordActivity } from "./activity";
import { HttpError } from "./http";
import { isUuid } from "./schemas";
import { finishDate, normalizeProgress, progressPercent, type Book, type BookInput, type SentBook } from "./book-types";
import { localParts } from "./calendar";
import { movesBook } from "./library-tools";
import type { Thumb } from "./show-types";
import { logReading } from "./trackers";

const columns = `id, catalog_id AS "catalogId", title, author, cover_id AS "coverId",
  total_pages AS "totalPages", pages_read AS "pagesRead",
  percent_read AS "percentRead", shelf, finished_on::text AS "finishedOn",
  thumb, hidden, created_at AS "createdAt", updated_at AS "updatedAt"`;

export async function listBooks(userId: string): Promise<Book[]> {
  return (await query<Book>(`SELECT ${columns} FROM books WHERE user_id = $1 ORDER BY updated_at DESC, id`, [userId]))
    .rows;
}

const kinds = {
  "want-to-read": "book-planned",
  "currently-reading": "book-reading",
  finished: "book-finished",
  // Giving up on one is nobody's news.
  stopped: null,
} as const;

/** What friends see of it: a book put on a shelf. */
async function recordShelf(db: PoolClient, userId: string, book: Book) {
  const kind = kinds[book.shelf];
  if (!kind || book.hidden) return;
  await recordActivity(db, { userId, bookId: book.id, kind, key: `book:${book.id}`, data: { title: book.title } });
}

/** What was sent, with what it leaves out (SentBook) as it was, or as what it does change makes it. */
function asSent(input: SentBook, before: Omit<BookInput, "catalogId" | "title" | "author" | "coverId">): BookInput {
  let { percentRead, finishedOn } = input;
  if (percentRead === undefined) {
    percentRead = before.percentRead;
    // Another page is another percentage; one that is no longer finished starts again.
    if (percentRead !== null && input.totalPages !== null && input.pagesRead !== before.pagesRead)
      percentRead = progressPercent({ ...input, percentRead: null });
    else if (percentRead !== null && before.shelf === "finished" && input.shelf !== "finished") percentRead = 0;
  }
  const book = normalizeProgress({ ...input, percentRead, finishedOn: finishedOn ?? null });
  if (finishedOn === undefined) finishedOn = finishDate(before, book.shelf, localParts(new Date()).date);
  return { ...book, finishedOn: book.shelf === "finished" ? finishedOn : null };
}

const refuseDuplicate = (error: unknown): never => {
  if ((error as { code?: string }).code === "23505") throw new HttpError("This book is already on your shelves.", 409);
  throw error;
};

const valuesOf = (userId: string, id: string, book: BookInput) => [
  userId,
  id,
  book.catalogId,
  book.title,
  book.author,
  book.coverId,
  book.totalPages,
  book.pagesRead,
  book.percentRead,
  book.shelf,
  book.finishedOn,
];

/**
 * Adds a book. One added as finished has no finish date unless it was sent: it
 * may be from years ago. One sent twice (its answer was lost) is answered with
 * what is there; someone else's id is refused.
 */
export function createBook(
  userId: string,
  { id = randomUUID(), percentRead = null, finishedOn = null, ...input }: SentBook & { id?: string },
): Promise<Book> {
  const values = valuesOf(userId, id, normalizeProgress({ ...input, percentRead, finishedOn }));
  return transaction(async (db) => {
    const added = await db.query<Book>(
      `INSERT INTO books (user_id, id, catalog_id, title, author, cover_id, total_pages, pages_read, percent_read, shelf, finished_on)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) ON CONFLICT (id) DO NOTHING RETURNING ${columns}`,
      values,
    );
    if (added.rows[0]) {
      await recordShelf(db, userId, added.rows[0]);
      return added.rows[0];
    }
    const there = await db.query<Book>(`SELECT ${columns} FROM books WHERE user_id=$1 AND id=$2`, [userId, id]);
    if (!there.rows[0]) throw new HttpError("Could not save the book. Try again.", 409);
    return there.rows[0];
  }).catch(refuseDuplicate);
}

export async function saveBook(userId: string, input: SentBook, id: string): Promise<Book> {
  if (!isUuid(id)) throw new HttpError("Book not found.", 404);
  return transaction(async (db) => {
    const previous = await db.query<Book>(`SELECT ${columns} FROM books WHERE user_id=$1 AND id=$2 FOR UPDATE`, [
      userId,
      id,
    ]);
    if (!previous.rows[0]) throw new HttpError("Book not found.", 404);
    const book = asSent(input, previous.rows[0]);
    const { rows } = await db.query<Book>(
      `UPDATE books SET catalog_id=$3, title=$4, author=$5, cover_id=$6,
         total_pages=$7, pages_read=$8, percent_read=$9, shelf=$10, finished_on=$11,
         updated_at=CASE WHEN $12 THEN now() ELSE updated_at END
       WHERE user_id=$1 AND id=$2 RETURNING ${columns}`,
      [...valuesOf(userId, id, book), movesBook(previous.rows[0], book)],
    );
    if (previous.rows[0].shelf !== rows[0].shelf) await recordShelf(db, userId, rows[0]);
    await logReading(db, previous.rows[0], rows[0], input.readOn);
    return rows[0];
  }).catch(refuseDuplicate);
}

/** Deletes a book. The days before today it was read on still count in the recaps (tracker_days). */
export async function deleteBook(userId: string, id: string) {
  if (!isUuid(id)) throw new HttpError("Book not found.", 404);
  const result = await query(
    `WITH kept AS (
       INSERT INTO tracker_days (user_id, day)
       SELECT $1, day FROM (
         SELECT d.read_on AS day FROM reading_days d JOIN books b ON b.id = d.book_id
         WHERE b.user_id = $1 AND b.id = $2 AND (d.pages > 0 OR d.percent > 0)
         UNION SELECT finished_on FROM books WHERE user_id = $1 AND id = $2 AND shelf = 'finished') days
       WHERE day < $3::date
       ON CONFLICT DO NOTHING)
     DELETE FROM books WHERE user_id = $1 AND id = $2 RETURNING id`,
    [userId, id, localParts(new Date()).date],
  );
  if (!result.rowCount) throw new HttpError("Book not found.", 404);
}

/** Sets the user's thumb on a book, or whether it is hidden from friends: what their feeds say of it then goes. */
export function setBookForFriends(
  userId: string,
  id: string,
  change: { thumb?: Thumb; hidden?: boolean },
): Promise<Book> {
  if (!isUuid(id)) throw new HttpError("Book not found.", 404);
  return transaction(async (db) => {
    const { rows } = await db.query<Book>(
      `UPDATE books SET thumb = CASE WHEN $3 THEN $4::smallint ELSE thumb END, hidden = coalesce($5, hidden)
       WHERE user_id = $1 AND id = $2 RETURNING ${columns}`,
      [userId, id, change.thumb !== undefined, change.thumb ?? null, change.hidden ?? null],
    );
    if (!rows[0]) throw new HttpError("Book not found.", 404);
    if (change.hidden) await forgetActivity(userId, { bookId: id }, db);
    return rows[0];
  });
}
