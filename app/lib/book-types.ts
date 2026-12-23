export const shelves = ["want-to-read", "currently-reading", "finished"] as const;
export type Shelf = (typeof shelves)[number];
/** The most pages a book has. */
export const maxPages = 100_000;
export const shelfLabels: Record<Shelf, string> = {
  "want-to-read": "Want to Read",
  "currently-reading": "Currently Reading",
  finished: "Finished",
};
/** Where room is short (a cover's shelf chooser, the shelf picker): "Reading". */
export const shelfShortLabels: Record<Shelf, string> = {
  "want-to-read": "Want to Read",
  "currently-reading": "Reading",
  finished: "Finished",
};

/** A book as it is added or saved; lib/schemas.ts (bookInput) checks it. Here without zod, which the browser would load for it. */
export type BookInput = {
  catalogId: string | null;
  title: string;
  author: string;
  coverId: number | null;
  totalPages: number | null;
  pagesRead: number;
  shelf: Shelf;
};
export type Book = BookInput & { id: string; createdAt: string; updatedAt: string };
export type CatalogBook = Pick<BookInput, "catalogId" | "title" | "author" | "coverId" | "totalPages">;
/** A catalogue book's page (/api/books/works/:id): its first publication, description and a few subjects. */
export type CatalogBookDetail = CatalogBook & { year: number | null; description: string; subjects: string[] };

/** An Open Library cover's URL, in its M (180px wide) or L size. */
export const coverUrl = (coverId: number, size: "M" | "L") =>
  `https://covers.openlibrary.org/b/id/${coverId}-${size}.jpg?default=false`;

/** How far through the book, 0 to 1: all of it once finished, none without a page count. */
export function shareRead(book: Pick<BookInput, "totalPages" | "pagesRead" | "shelf">): number {
  if (book.shelf === "finished") return 1;
  return book.totalPages ? Math.min(1, book.pagesRead / book.totalPages) : 0;
}

/** "75 of 200 pages · 38%", or "75 pages read" without a page count. */
export function pagesText(book: Pick<BookInput, "totalPages" | "pagesRead" | "shelf">): string {
  const percent = progressPercent(book);
  if (!book.totalPages) return `${book.pagesRead} ${book.pagesRead === 1 ? "page" : "pages"} read`;
  return `${book.pagesRead} of ${book.totalPages} pages${percent !== null ? ` · ${percent}%` : ""}`;
}

export function normalizeProgress(book: BookInput): BookInput {
  if (book.shelf === "want-to-read") return { ...book, pagesRead: 0 };
  if (book.shelf === "finished") return { ...book, pagesRead: book.totalPages ?? book.pagesRead };
  if (book.totalPages !== null && book.pagesRead === book.totalPages) return { ...book, shelf: "finished" };
  return book;
}

/**
 * What changes when a book moves to `shelf`. A finished one has all its pages
 * read, which would finish it again (normalizeProgress): back to Reading, it is
 * at the page it was on before, or at the start.
 */
export function moveToShelf(
  book: Pick<BookInput, "totalPages" | "shelf">,
  shelf: Shelf,
  pageBefore = 0,
): Partial<BookInput> {
  if (book.shelf !== "finished" || shelf !== "currently-reading" || book.totalPages === null) return { shelf };
  return { shelf, pagesRead: pageBefore < book.totalPages ? pageBefore : 0 };
}

/** The title to start Add a book yourself with, from what was searched: nothing for an ISBN. */
export const titleFromSearch = (text: string) =>
  /^(97[89])?\d{9}[\dx]$/i.test(text.replace(/[\s-]/g, "")) ? "" : text.trim();

export function progressPercent(book: Pick<BookInput, "totalPages" | "pagesRead" | "shelf">): number | null {
  if (book.shelf === "finished") return 100;
  return book.totalPages ? Math.round((book.pagesRead / book.totalPages) * 100) : null;
}
