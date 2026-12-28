import type { Thumb } from "./show-types";

export const shelves = ["want-to-read", "currently-reading", "finished", "stopped"] as const;
export type Shelf = (typeof shelves)[number];
/** The shelves a book is first put on: one is only Stopped later. */
export const firstShelves: readonly Shelf[] = shelves.filter((shelf) => shelf !== "stopped");
/** The most pages a book has. */
export const maxPages = 100_000;
export const shelfLabels: Record<Shelf, string> = {
  "want-to-read": "Want to Read",
  "currently-reading": "Currently Reading",
  finished: "Finished",
  stopped: "Stopped",
};
/** Where room is short (a cover's shelf chooser, the shelf picker): "Reading". */
export const shelfShortLabels: Record<Shelf, string> = {
  "want-to-read": "Want to Read",
  "currently-reading": "Reading",
  finished: "Finished",
  stopped: "Stopped",
};

/** A book as it is added or saved; lib/schemas.ts (bookInput) checks it. Here without zod, which the browser would load for it. */
export type BookInput = {
  catalogId: string | null;
  title: string;
  author: string;
  coverId: number | null;
  totalPages: number | null;
  pagesRead: number;
  /** How far, from 0 to 100, for a book followed by percentage; null for one followed by pages. */
  percentRead: number | null;
  shelf: Shelf;
  /** The day it was finished (YYYY-MM-DD, in Lisbon), on Finished; null when that isn't known. */
  finishedOn: string | null;
};
/**
 * One as it is sent: a page or a change kept from before the last two were there has neither (lib/books.ts,
 * asSent). `readOn`: the day it was changed, which a change kept offline is sent some days after.
 */
export type SentBook = Omit<BookInput, "percentRead" | "finishedOn"> &
  Partial<Pick<BookInput, "percentRead" | "finishedOn">> & { readOn?: string };
export type Book = BookInput & {
  id: string;
  createdAt: string;
  updatedAt: string;
  /** The user's thumb, which friends see, and whether the book is hidden from them (show-types.ts, LibraryEntry). */
  thumb?: Thumb;
  hidden?: boolean;
};
export type CatalogBook = Pick<BookInput, "catalogId" | "title" | "author" | "coverId" | "totalPages">;
/** A catalogue book's page (/api/books/works/:id): its first publication, description and a few subjects. */
export type CatalogBookDetail = CatalogBook & { year: number | null; description: string; subjects: string[] };

/** An Open Library cover's URL, in its M (180px wide) or L size. */
export const coverUrl = (coverId: number, size: "M" | "L") =>
  `https://covers.openlibrary.org/b/id/${coverId}-${size}.jpg?default=false`;

/**
 * How far a book is. `percentRead` is null for one followed by pages, and
 * missing from copies this browser kept from before it was sent.
 */
type Progress = Pick<BookInput, "totalPages" | "pagesRead" | "shelf"> & Partial<Pick<BookInput, "percentRead">>;

/** Whether a book is followed by percentage (an e-book, an audiobook), not by pages. */
export const isByPercent = (book: Progress) => typeof book.percentRead === "number";

/** How far in whole percent, 100 only once it's all read; null when followed by pages without a page count. */
export function progressPercent(book: Progress): number | null {
  if (book.shelf === "finished") return 100;
  if (typeof book.percentRead === "number") return book.percentRead;
  if (!book.totalPages) return null;
  return book.pagesRead >= book.totalPages ? 100 : Math.min(99, Math.round((book.pagesRead / book.totalPages) * 100));
}

/** How far through the book, 0 to 1: all of it once finished, none without a page count. */
export function shareRead(book: Progress): number {
  if (book.shelf === "finished") return 1;
  if (typeof book.percentRead === "number") return book.percentRead / 100;
  return book.totalPages ? Math.min(1, book.pagesRead / book.totalPages) : 0;
}

/** "75 of 200 pages · 38%", "75 pages read" without a page count, or "38% read" for one followed by percentage. */
export function pagesText(book: Progress): string {
  const percent = progressPercent(book);
  if (isByPercent(book)) return `${percent}% read`;
  if (!book.totalPages) return `${book.pagesRead} ${book.pagesRead === 1 ? "page" : "pages"} read`;
  return `${book.pagesRead} of ${book.totalPages} pages${percent !== null ? ` · ${percent}%` : ""}`;
}

/**
 * A book with its progress as its shelf has it: none on Want to Read, all of it
 * on Finished, where the last page (or 100%) moves one being read. One followed
 * by percentage has the pages that comes to, for the pages read in all; the page
 * it was on stays while it is the same percentage. Only a finished one has a
 * finish date. Doing it twice changes nothing.
 */
export function normalizeProgress<T extends Progress & Partial<Pick<BookInput, "finishedOn">>>(input: T): T {
  const book = input.shelf !== "finished" && input.finishedOn ? { ...input, finishedOn: null } : input;
  const { shelf, totalPages, percentRead } = book;
  const byPercent = typeof percentRead === "number";
  if (shelf === "want-to-read") return { ...book, pagesRead: 0, ...(byPercent && { percentRead: 0 }) };
  if (shelf === "finished")
    return { ...book, pagesRead: totalPages ?? book.pagesRead, ...(byPercent && { percentRead: 100 }) };
  const done = byPercent ? percentRead === 100 : totalPages !== null && book.pagesRead === totalPages;
  if (shelf === "currently-reading" && done) return normalizeProgress({ ...book, shelf: "finished" });
  if (byPercent && totalPages !== null && progressPercent({ ...book, percentRead: null }) !== percentRead)
    return { ...book, pagesRead: Math.floor((totalPages * percentRead) / 100) };
  return book;
}

/**
 * What changes when a book moves to `shelf`. A finished one has all of it read,
 * which would finish it again (normalizeProgress): back to Reading, or to
 * Stopped, it is where it was before, or at the start.
 */
export function moveToShelf(
  book: Progress,
  shelf: Shelf,
  before: Pick<BookInput, "pagesRead"> & Partial<Pick<BookInput, "percentRead">> = { pagesRead: 0 },
): Partial<BookInput> {
  if (book.shelf !== "finished" || (shelf !== "currently-reading" && shelf !== "stopped")) return { shelf };
  return {
    shelf,
    ...(book.totalPages !== null && { pagesRead: before.pagesRead < book.totalPages ? before.pagesRead : 0 }),
    ...(isByPercent(book) && { percentRead: before.percentRead ?? 0 }),
  };
}

/**
 * The finish date of a book as it is saved: `today` for one that has just moved
 * to Finished; for one already there, the date it has, known or not (never made
 * up); none on the other shelves.
 */
export function finishDate(
  before: Pick<BookInput, "shelf"> & Partial<Pick<BookInput, "finishedOn">>,
  shelf: Shelf,
  today: string,
): string | null {
  if (shelf !== "finished") return null;
  return before.shelf === "finished" ? (before.finishedOn ?? null) : today;
}

/** The title to start Add a book yourself with, from what was searched: nothing for an ISBN. */
export const titleFromSearch = (text: string) =>
  /^(97[89])?\d{9}[\dx]$/i.test(text.replace(/[\s-]/g, "")) ? "" : text.trim();
