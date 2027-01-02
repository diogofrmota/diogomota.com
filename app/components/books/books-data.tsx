"use client";
import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { createContext, useContext, useMemo, useRef } from "react";
import { defineChanges, newId, setupChanges, unlessGone, useChanges } from "@/components/common/changes";
import { Alert } from "@/components/common/ui";
import type { useUndo } from "@/components/common/Undo";
import { celebrate } from "@/components/trackers/moments";
import { journalNow, keepLog, logOf, setupJournal, type Log } from "@/components/trackers/journal";
import { useAppView } from "@/hooks/useAppView";
import { apiRequest } from "@/lib/api-request";
import type { BookList } from "@/lib/book-discovery";
import { localParts } from "@/lib/calendar";
import {
  finishDate,
  moveToShelf,
  normalizeProgress,
  shelfLabels,
  type Book,
  type BookInput,
  type CatalogBook,
  type CatalogBookDetail,
  type SentBook,
  type Shelf,
} from "@/lib/book-types";
import { movesBook } from "@/lib/library-tools";
import { bookStats } from "@/lib/social-types";
import { addToDays, bookDays, milestonesOf, nthOf, type Milestone } from "@/lib/tracker-progress";

// Books' data, as Shows' library (components/shows/library.tsx) is Shows': the
// user's books, kept in this browser for offline use, changed at once on screen
// and then on the server, waiting here for the connection
// (components/common/changes.ts). Removing a book hides it at once, with Undo,
// and deletes it once the Undo has gone.

const booksKey = ["books"] as const;

/** Calls one of Books' APIs and returns its data, or throws an ApiError with its message. */
function booksRequest<T>(
  url: string,
  options: { method?: string; body?: object; signal?: AbortSignal; queued?: boolean } = {},
) {
  return apiRequest<T>(url, { ...options, fallback: "Could not load or save your books. Please try again." });
}

// Without the last two, a copy or a change this browser kept from before they were there.
const inputOf = (book: SentBook): BookInput => ({
  catalogId: book.catalogId,
  title: book.title,
  author: book.author,
  coverId: book.coverId,
  totalPages: book.totalPages,
  pagesRead: book.pagesRead,
  percentRead: book.percentRead ?? null,
  shelf: book.shelf,
  finishedOn: book.finishedOn ?? null,
});

/** The day of a moment, in Lisbon. */
const dayOf = (at: string) => localParts(new Date(at)).date;
const today = () => dayOf(new Date().toISOString());

/** The user's thumb on a book, and whether it is hidden from friends. */
type ForFriends = Partial<Pick<Book, "thumb" | "hidden">>;

// A change to the shelves. An update has the whole book, so the last one made is the one kept.
// `log`: what it does to the days the goals and the recaps are made from
// (components/trackers/journal.ts); not sent.
type Change =
  | { kind: "create"; book: Book; log?: Log }
  | { kind: "update"; id: string; fields: BookInput; at: string; log?: Log }
  // What friends see of it: not in an update, which has the book as an older copy of this page knew it.
  | { kind: "friends"; id: string; fields: ForFriends }
  | { kind: "delete"; id: string };

const withBook = (books: Book[], book: Book) => [book, ...books.filter((other) => other.id !== book.id)];

const bookChanges = defineChanges<Book[], Change>({
  queryKey: booksKey,
  changeKey: ["books", "change"],
  scope: "books",
  apply: (books, change) => {
    switch (change.kind) {
      case "create":
        return withBook(books, change.book);
      case "update":
        return books.map((book) =>
          book.id === change.id
            ? { ...book, ...change.fields, updatedAt: movesBook(book, change.fields) ? change.at : book.updatedAt }
            : book,
        );
      case "friends":
        return books.map((book) => (book.id === change.id ? { ...book, ...change.fields } : book));
      case "delete":
        return books.filter((book) => book.id !== change.id);
    }
  },
  send: (change) => {
    switch (change.kind) {
      case "create": {
        const body = { id: change.book.id, ...inputOf(change.book) };
        return booksRequest<Book>("/api/books", { method: "POST", body, queued: true });
      }
      case "update":
        return booksRequest<Book>(`/api/books/${change.id}`, {
          method: "PATCH",
          // Kept offline, its pages were still read the day it was made.
          body: { ...change.fields, readOn: dayOf(change.at) },
          queued: true,
        });
      case "friends":
        return booksRequest<Book>(`/api/books/${change.id}/friends`, {
          method: "PATCH",
          body: change.fields,
          queued: true,
        });
      case "delete":
        return booksRequest<null>(`/api/books/${change.id}`, { method: "DELETE", queued: true }).catch(unlessGone);
    }
  },
  keep: (books, change, answer) =>
    change.kind === "delete" ? books.filter((book) => book.id !== change.id) : withBook(books, answer as Book),
  undone: ({ kind }) => (kind === "create" ? "It wasn’t added." : "Your change was undone."),
  // Not a thumb: that is nothing read.
  onSaved: (client, change) => {
    if (change.kind !== "friends") keepLog(client, "log" in change ? change.log : undefined, booksKey);
  },
});

/** QueryProvider's setup. */
export function setupBooks(client: QueryClient) {
  setupChanges(client, bookChanges);
  setupJournal(client);
}

/** Last changed first: what is being read now leads its shelf. */
const byUpdated = (a: Book, b: Book) => b.updatedAt.localeCompare(a.updatedAt) || a.id.localeCompare(b.id);

/** The id of the Undo of a book's move to another shelf: not the book's own, which would hide it. */
export const movedId = (bookId: string) => `moved:${bookId}`;

type Shelves = {
  /** The user's books, last changed first, without one just removed (its Undo showing); null while loading. */
  books: Book[] | null;
  loadError: string;
  reload: () => void;
  /** A book on the shelves, by its id. */
  byId: (id: string) => Book | undefined;
  /** The book on the shelves from this catalogue work, if any. */
  byCatalogId: (catalogId: string | null | undefined) => Book | undefined;
  /** Adds a book: on its shelf at once, then on the server, as the changes after it. */
  add: (input: BookInput) => void;
  /**
   * Changes a book: at once on screen, then on the server. One it refuses is undone.
   * A move to another shelf that loses the page it was on (or its finish date) has Undo.
   */
  change: (book: Book, changes: Partial<BookInput>) => void;
  /** Your thumb on it, or whether friends see it. */
  setForFriends: (book: Book, fields: ForFriends) => void;
  /** Removes a book, with Undo for a few seconds before it's deleted. */
  remove: (book: Book) => void;
  /** Why the last change was refused, if it was. */
  changeError: string;
  dismissError: () => void;
  undo: ReturnType<typeof useUndo>;
};

const ShelvesContext = createContext<Shelves | null>(null);

export function ShelvesProvider({ children }: { children: React.ReactNode }) {
  const client = useQueryClient();
  const query = useQuery({
    queryKey: booksKey,
    queryFn: ({ signal }) => booksRequest<Book[]>("/api/books", { signal }),
    meta: { persist: true },
  });
  const {
    shown,
    latest,
    change: make,
    error: changeError,
    dismissError,
    undo,
    hidden,
  } = useChanges(bookChanges, query.data);
  // How far each book was when it was finished here, for one moved back to Reading (a stray tap).
  const beforeFinished = useRef(new Map<string, Pick<BookInput, "pagesRead" | "percentRead">>());
  const books = useMemo(() => shown?.filter((book) => !hidden.has(book.id)).sort(byUpdated) ?? null, [shown, hidden]);

  /** Sets a book to these, with what that does to the days. */
  function update(id: string, before: BookInput, fields: BookInput) {
    const at = new Date().toISOString();
    const days = bookDays(before, fields, dayOf(at));
    make({ kind: "update", id, fields, at, log: logOf(days) });
    return days;
  }
  const counts = () => {
    const { finished, pagesRead } = bookStats(latest.current ?? []);
    return { books: finished, pages: pagesRead };
  };

  /** A book just finished, and which one of the year it is. */
  const finishedNow = ({ title, finishedOn }: BookInput, after: Parameters<typeof nthOf>[2]): Milestone => ({
    kind: "finished",
    what: "book",
    title,
    ...nthOf("book", finishedOn, after, today()),
  });

  function change({ id }: Book, changes: Partial<BookInput>) {
    // As it is now: a second tap before the next render builds on the first.
    const book = latest.current?.find((entry) => entry.id === id);
    if (!book) return;
    // It would put back more than what it is about: this book's move (its id), or the pages read last (no id).
    if (undo.pending && (!undo.pending.id || undo.pending.id === movedId(id))) undo.commit();
    const before = inputOf(book);
    const moved = changes.shelf ? moveToShelf(book, changes.shelf, beforeFinished.current.get(id)) : {};
    const fields = normalizeProgress({ ...before, ...moved, ...changes });
    if (changes.finishedOn === undefined) fields.finishedOn = finishDate(before, fields.shelf, today());
    if (fields.shelf === "finished" && before.shelf !== "finished")
      beforeFinished.current.set(id, { pagesRead: before.pagesRead, percentRead: before.percentRead });
    // Said to have been finished today only after it was added (FinishedToday) counts as well.
    const justFinished =
      fields.shelf === "finished" &&
      (before.shelf !== "finished" || (!before.finishedOn && fields.finishedOn === today()));
    const [journal, had] = [journalNow(client), counts()];
    const days = update(id, before, fields);
    const now = journal && { ...journal, days: addToDays(journal.days, days), counts: counts() };
    celebrate([
      ...(now ? milestonesOf({ ...journal, counts: had }, now, today()) : []),
      ...(justFinished ? [finishedNow(fields, now)] : []),
    ]);

    const { shelf, pagesRead, percentRead, finishedOn } = before;
    const lost = (percentRead ?? 0) !== (fields.percentRead ?? 0) || pagesRead !== fields.pagesRead || !!finishedOn;
    if (!changes.shelf || changes.shelf === shelf || !lost) return;
    undo.schedule({
      id: movedId(id),
      label: `Moved “${book.title}” to ${shelfLabels[fields.shelf]}`,
      // Done already: only its Undo has something to do.
      commit: () => {},
      onUndo: () => {
        const now = latest.current?.find((entry) => entry.id === id);
        if (now) update(id, inputOf(now), { ...inputOf(now), shelf, pagesRead, percentRead, finishedOn });
      },
    });
  }

  function add(input: BookInput) {
    const there = input.catalogId && latest.current?.find((book) => book.catalogId === input.catalogId);
    if (there) {
      // Just removed, its Undo still showing: it is still on the server, so it is put back.
      if (hidden.has(there.id)) undo.undo();
      if (there.shelf !== input.shelf) change(there, { shelf: input.shelf });
      return;
    }
    const now = new Date().toISOString();
    const book = { ...normalizeProgress(inputOf(input)), id: newId(), createdAt: now, updatedAt: now };
    const finished = book.shelf === "finished" && book.finishedOn;
    const days = finished ? [{ date: finished, books: 1 }] : [];
    const [journal, had] = [journalNow(client), counts()];
    make({ kind: "create", book, log: logOf(days) });
    if (book.shelf !== "finished") return;
    const after = journal && { ...journal, days: addToDays(journal.days, days), counts: counts() };
    celebrate(
      [
        ...(after && finished ? milestonesOf({ ...journal, counts: had }, after, today()) : []),
        finishedNow(book, after),
      ],
      { added: true },
    );
  }

  function remove(book: Book) {
    dismissError();
    undo.schedule({
      id: book.id,
      label: `Removed “${book.title}”`,
      commit: () => make({ kind: "delete", id: book.id }),
    });
  }

  const value: Shelves = {
    books,
    loadError: query.data === undefined && query.error ? query.error.message : "",
    reload: () => void query.refetch(),
    byId: (id) => books?.find((book) => book.id === id),
    byCatalogId: (catalogId) => (catalogId ? books?.find((book) => book.catalogId === catalogId) : undefined),
    add,
    change,
    setForFriends: ({ id }, fields) => make({ kind: "friends", id, fields }),
    remove,
    changeError,
    dismissError,
    undo,
  };
  return <ShelvesContext value={value}>{children}</ShelvesContext>;
}

export function useShelves(): Shelves {
  const shelves = useContext(ShelvesContext);
  if (!shelves) throw new Error("useShelves needs a ShelvesProvider");
  return shelves;
}

/** What a refused change was, with × to dismiss it. */
export function ChangeError({ className = "" }: { className?: string }) {
  const { changeError, dismissError } = useShelves();
  if (!changeError) return null;
  return (
    <Alert className={className} onDismiss={dismissError}>
      {changeError}
    </Alert>
  );
}

/** A catalogue book as a new book on `shelf`: none of it read yet (all of it, finished). */
export const catalogInput = (book: CatalogBook, shelf: Shelf): BookInput =>
  normalizeProgress({ ...book, pagesRead: 0, percentRead: null, shelf, finishedOn: null });

const hour = 60 * 60 * 1000;

/**
 * A Discover list (up to 12 books), the same for everyone: kept for six hours,
 * on this device too (shown at once after a reload, and offline). The server
 * keeps Open Library's lists too (lib/book-catalog.ts).
 */
export function useBookList(list: BookList, enabled = true) {
  return useQuery({
    queryKey: ["book-discover", list],
    queryFn: ({ signal }) => booksRequest<CatalogBook[]>(`/api/books/discover?list=${list}`, { signal }),
    enabled,
    staleTime: 6 * hour,
    meta: { persist: true },
    retry: false,
  });
}

/** Open Library's books for a search of at least 2 characters (nothing for a shorter one). */
export function useBookSearch(text: string) {
  return useQuery({
    queryKey: ["book-search", text],
    queryFn: ({ signal }) => booksRequest<CatalogBook[]>(`/api/books/search?q=${encodeURIComponent(text)}`, { signal }),
    enabled: text.length >= 2,
    staleTime: 10 * 60 * 1000,
    retry: false,
  });
}

/**
 * A catalogue book's page (its description and more), for its panel: kept for
 * a day, on this device too, so a book on the shelves opens at once.
 */
export function useCatalogBook(catalogId: string | null) {
  return useQuery({
    queryKey: ["book-work", catalogId],
    queryFn: ({ signal }) => booksRequest<CatalogBookDetail>(`/api/books/works/${catalogId}`, { signal }),
    enabled: catalogId !== null,
    staleTime: 24 * hour,
    meta: { persist: true },
    retry: false,
  });
}

// The catalogue's books as their cards showed them, so a book's panel shows
// that while it loads the rest.
const seen = new Map<string, CatalogBook>();
export const seenCatalogBook = (catalogId: string) => seen.get(catalogId);

/**
 * Opens a book's panel: "book:<id>" for one on the shelves, "work:OL…W" for
 * one from the catalogue (Discover, search), which shows it as on the shelves
 * once it is.
 */
export function useOpenBook() {
  const { openPanel } = useAppView();
  return (book: Book | CatalogBook) => {
    if ("id" in book) return openPanel(`book:${book.id}`);
    if (book.catalogId) {
      seen.set(book.catalogId, book);
      openPanel(`work:${book.catalogId}`);
    }
  };
}

// What Add a book yourself starts with: the title searched for, when opened from a search.
let formTitle = "";
export const bookFormTitle = () => formTitle;

/** Opens Add a book yourself (panel "new"), with this title in it to start with. */
export function useOpenBookForm() {
  const { openPanel } = useAppView();
  return (title = "") => {
    formTitle = title;
    openPanel("new");
  };
}
